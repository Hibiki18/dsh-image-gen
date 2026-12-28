import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, mkdtemp, rm, readdir, rename, truncate, writeFile } from 'node:fs/promises'

import { join } from 'node:path'
import { createService } from '../lib/service.js'
import { definitions } from '../lib/tools.js'
import { handlerFor } from '../lib/http.js'
import { PREFIX, GENERATE, NODE } from '../lib/catalog.js'
import { decode } from '../lib/images.js'
import { apply } from '../index.js'

const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
const omitted = '<base64，已省略>'
const prompt = '提示词：测试\n第二行 <script>不渲染</script>'
const sample = { data: [{ b64_json: b64 }] }
const key = 'sk-very-private'
const base = 'https://mock.test/v1'
const response = (body) => Response.json(body)
const prefs = { action: 'save', name: '中转 A', kind: 'relay', base, models: ['custom'], key }
async function fixture(t, over = {}, setup = {}) {
  const root = await mkdtemp(join(import.meta.dirname, '.ig-test-'))
  const records = new Map()
  const requests = []
  const ctx = {
    credentials: {
      async set(k, v) {
        records.set(k, v)
      },
      async resolve(k) {
        return { value: records.get(k) }
      },
      async unset(k) {
        records.delete(k)
      },
    },
  }
  const create = () =>
    createService(ctx, {
      root,
      pollMs: 1,
      fetcher: async (url, o) => {
        requests.push([url, o])
        return response(sample)
      },
      ...setup,
    })
  const service = create()
  const state = await service.connections.update({ ...prefs, ...over })
  const profile = state.profiles[0]
  const [models, tool] = definitions(service)
  const asks = []
  const approval = {
    async request(query) {
      asks.push(query)
      return 'allowed-once'
    },
  }
  const exec = { callId: 'call1', agent: { ctx: { get: () => approval } }, signal: new AbortController().signal }
  const manual = (input, signal) => service.generate({ prompt, ...input }, { revision: profile.revision, signal })
  t.after(async () => {
    service.dispose()
    // Windows 偶尔延迟释放子目录，短暂重试以免清理时误报 ENOTEMPTY。
    await rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  })
  return { service, create, records, root, requests, profile, models, tool, asks, approval, exec, manual }
}
async function listen(t, handler) {
  const server = createServer(handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve)
        server.closeAllConnections()
      })
  )
  return 'http://127.0.0.1:' + server.address().port
}

test('Venice 能力随连接持久化，会话本地查参，审批与真实请求路径一致，兼容多张与二进制结果', async (t) => {
  const calls = []
  const specs = {
    gen: { type: 'image', constraints: { resolutions: ['1K', '2K'] } },
    edit: { type: 'inpaint', constraints: { maxInputImages: 4, aspectRatios: ['1:1'] } },
    other: { type: 'inpaint', constraints: {} },
  }
  const f = await fixture(t, { kind: 'venice', models: ['gen', 'edit'], specs }, {
    fetcher: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) })
      assert.equal(init.headers.Authorization, 'Bearer ' + key)
      if (url.endsWith('/generate')) return response({ images: [b64, b64] })
      return new Response(Buffer.from(b64, 'base64'), { headers: { 'content-type': 'image/png' } })
    },
  })
  const saved = (await f.service.connections.list()).profiles[0]
  assert.deepEqual(Object.keys(saved.specs), ['gen', 'edit'])
  const [lookup] = definitions(f.service)
  const info = JSON.parse((await lookup.execute({ ref_count: 2 })).info)[0]
  assert.deepEqual(info.compatibleModels, ['edit'])
  assert.deepEqual(info.firstModelOptions.fields.area, ['1K', '2K'])
  assert.equal(JSON.parse((await lookup.execute({ model: 'edit', ref_count: 2 })).info)[0].firstModelOptions.maxRefs, 4)
  await assert.rejects(f.manual({ model: 'edit' }), /参考图/)
  await assert.rejects(f.manual({ model: 'gen', area: '4K' }), /可选值/)
  assert.equal(calls.length, 0)
  assert.equal((await f.manual({ model: 'gen', n: 2, area: '2K' })).images.length, 2)
  const images = ['https://example.com/a.png', 'https://example.com/b.png']
  await assert.rejects(f.manual({ model: 'edit', images: ['data:image/png;base64,' + b64] }), /总像素/)
  for (const count of [1, 2]) {
    const result = await f.tool.execute({ model: 'edit', prompt, images: images.slice(0, count) }, f.exec)
    assert.ok(result.images[0].id)
    assert.ok(result.rawResponses[0].body.endsWith('.png'))
    assert.equal(calls[count].url, base + (count === 1 ? '/image/edit' : '/image/multi-edit'))
    assert.ok(f.asks[count - 1].reason.includes(calls[count].url))
  }
  assert.deepEqual(calls[2].body, { modelId: 'edit', images, prompt })
  f.approval.request = async () => 'rejected'
  await assert.rejects(f.tool.execute({ model: 'edit', prompt, images }, f.exec), /拒绝/)
  assert.equal(calls.length, 3)
})

test('Grok 读取图片模型，侧栏生成和会话编辑使用原生 JSON 并保存结果', async (t) => {
  const origin = 'https://api.grok.com/v1'
  const image2 = 'grok-imagine-image-2.0'
  const calls = []
  const f = await fixture(t, { kind: 'grok', base: origin, models: [image2, 'grok-imagine-image'] }, {
    fetcher: async (url, init) => {
      assert.equal(init.headers.Authorization, 'Bearer ' + key)
      assert.equal(init.redirect, 'error')
      calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body) })
      if (init.method === 'GET') return response({ models: [{ id: image2 }] })
      assert.equal(init.headers['Content-Type'], 'application/json')
      return response(sample)
    },
  })
  assert.deepEqual(await f.service.models({ id: f.profile.id }, f.exec.signal), [image2])
  assert.deepEqual(calls[0], { url: origin + '/image-generation-models', method: 'GET', body: undefined })

  const gallery = await f.manual({ ratio: '16:9', area: '1.5K', quality: 'low', response_format: 'b64_json' })
  assert.ok(gallery.images[0].id)
  assert.deepEqual(calls[1], {
    url: origin + '/images/generations',
    method: 'POST',
    body: { model: image2, prompt, n: 1, aspect_ratio: '16:9', resolution: '1.5k', quality: 'low', response_format: 'b64_json' },
  })

  const file = join(f.root, 'source.png')
  await writeFile(file, decode(b64).bytes)
  const inline = 'data:image/png;base64,' + b64
  await f.tool.execute({ prompt, images: [file], area: '2K' }, f.exec)
  assert.match(f.asks[0].reason, /api\.grok\.com\/v1\/images\/edits/)
  assert.deepEqual(calls[2].body, {
    model: image2, prompt, n: 1, resolution: '2k', image: { type: 'image_url', url: inline },
  })

  const remote = 'https://example.org/reference.webp'
  const result = await f.tool.execute({ prompt, images: [remote, file], ratio: '3:2' }, f.exec)
  assert.ok(result.images[0].id)
  assert.equal(calls[3].url, origin + '/images/edits')
  assert.deepEqual(calls[3].body, {
    model: image2, prompt, n: 1, aspect_ratio: '3:2',
    images: [{ type: 'image_url', url: remote }, { type: 'image_url', url: inline }],
  })
  assert.equal(f.asks.length, 2)

  const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
  await assert.rejects(f.manual({ images: [gif] }), /PNG、JPEG 或 WebP/)
  await assert.rejects(f.manual({ images: [remote], ratio: '1:1' }), /不支持参数 ratio/)
  await assert.rejects(f.manual({ images: Array(6).fill(remote) }), /最多支持 5 张/)
  await assert.rejects(f.manual({ model: 'grok-imagine-image', quality: 'low' }), /不支持参数 quality/)
  const edit = { ...f.profile, action: 'save' }
  await assert.rejects(f.service.connections.update({ ...edit, auth: 'none' }), /Bearer API Key/)
  await assert.rejects(f.service.connections.update({ ...edit, path: '/images/edits' }), /留空固定请求路径/)
  assert.equal(calls.length, 4)
})

test('内置 imagegen 由技能目录发现，支持模型与手动加载，正文不进入目录', async () => {
  let provider
  const ctx = {
    credentials: {},
    effect: (f) => f(),
    inject: (deps, f) => { if (deps.includes('skills')) f(ctx) },
    skills: { registerProvider: (create) => { provider = create() } },
  }
  apply(ctx)
  const [entry] = await provider.list()
  assert.equal(entry.name, 'imagegen')
  assert.equal(entry.provider, provider.name)
  assert.equal(entry.source, 'bundled')
  assert.equal(entry.rank, 600)
  assert.deepEqual(entry.invocation, { modelInvocable: true, userInvocable: true })
  assert.ok(entry.description && !entry.content)
  assert.equal(await provider.get({ locator: 'other' }), undefined)
  const skill = await provider.get(entry)
  const markdown = (await readFile(entry.path, 'utf8')).replaceAll('\r\n', '\n')
  assert.equal(markdown.trim(), '---\nname: ' + entry.name + '\ndescription: ' + entry.description + '\n---\n\n' + skill.content)
  // 技能里提到的每个插件工具都能在同一版本找到。
  const tools = new Set(definitions({}).map(({ name }) => name))
  assert.deepEqual(new Set(skill.content.match(/image_gen_\w+/g)), tools)
})

test('按参考图数量和组图模式查询真实选项，不读密钥也不发请求', async (t) => {
  const f = await fixture(t, { kind: 'wan', models: ['wan2.7-image-pro', 'wan2.6-t2i', 'wanx-custom'] })
  f.records.clear()
  const options = async (args) => JSON.parse((await f.models.execute(args)).info)[0].firstModelOptions
  assert.ok((await options({})).fields.size.includes('4K'))
  const edit = await options({ ref_count: 2 })
  assert.ok(!edit.fields.size.includes('4K'))
  assert.equal(edit.fields.thinking_mode, undefined)
  assert.equal((await options({ sequential: true })).count, 12)
  assert.equal((await options({ model: 'wan2.6-t2i' })).maxRefs, 0)
  assert.equal((await options({ model: 'wanx-custom' })).maxRefs, 0)
  assert.match((await f.models.execute({ model: 'other' })).info, /暂无匹配/)
  for (const ref_count of [-1, 1.5, 17]) await assert.rejects(f.models.execute({ ref_count }), /ref_count/)
  assert.equal(f.requests.length, 0)
  assert.equal(f.asks.length, 0)
})

test('重排两张参考图时审批顺序与实际文件一致，原文和换行不被二次增强', async (t) => {
  const f = await fixture(t)
  const images = ['attachment:2', 'attachment:1']
  const original = '图 1 只参考人物。图 2 只参考画风。\n画面文字“第六驱逐队”'
  const bytes = [Buffer.from(b64, 'base64'), await readFile(new URL('../docs/attachment.png', import.meta.url))]
  const content = bytes.map((_, i) => ({ type: 'image', attachment: { i } }))
  f.exec.agent.session = {
    deriveMessages: () => [
      { role: 'user', source: { kind: 'user' }, content },
      { role: 'user', source: { kind: 'skill-invocation' }, content: [{ type: 'text', text: 'skill' }] },
    ],
  }
  f.exec.agent.ctx.get = (name) => name === 'approval'
    ? f.approval
    : { readImage: async ({ i }) => ({ data: bytes[i] }) }
  await f.tool.execute({ prompt: original, images }, f.exec)
  assert.equal(f.asks.length, 1)
  const { reason } = f.asks[0]
  const { refs } = JSON.parse(reason.split('\n')[1])
  assert.match(refs[0].label, /^图 1 · 会话附件 2/)
  assert.match(refs[1].label, /^图 2 · 会话附件 1/)
  assert.ok(reason.endsWith(original))
  assert.equal(f.requests.length, 1)
  const { body } = f.requests[0][1]
  assert.equal(body.get('prompt'), original)
  const parts = body.getAll('image[]')
  assert.deepEqual(await Promise.all(parts.map(async (file) => Buffer.from(await file.arrayBuffer()))), [bytes[1], bytes[0]])
})

test('没有技能服务时仍注册两项工具与需要鉴权的专属路由，卸载回收', () => {
  const registered = [],
    routes = [],
    cleanup = []
  const ctx = {
    credentials: {},
    effect: (f) => cleanup.push(f()),
    inject: (deps, f) => { if (deps.every((name) => ctx[name])) f(ctx) },
    tools: { register: (t) => registered.push(t.name) },
    webServer: {
      register: (r) => {
        routes.push(r)
        return () => {}
      },
    },
  }
  apply(ctx)
  assert.deepEqual(registered, ['image_gen_models', GENERATE])
  assert.equal(routes[0].auth, 'required')
  assert.equal(routes[0].path, PREFIX)
  cleanup.forEach((f) => f())
})
test('批准前禁止访问参考链接及生成，拒绝、无服务、取消和未知授权均关闭', async (t) => {
  let downloads = 0
  const f = await fixture(
    t,
    {},
    {
      loadURL: async () => {
        downloads++
        return decode(b64)
      },
    }
  )
  for (const outcome of ['allowed', 'rejected', 'unavailable', 'cancelled', true, undefined]) {
    f.approval.request = async () => outcome
    await assert.rejects(f.tool.execute({ prompt, images: ['https://cdn.example/test.png'] }, f.exec))
  }
  await assert.rejects(f.tool.execute({ prompt }, { agent: {} }))
  const ctrl = new AbortController()
  f.approval.request = async () => {
    ctrl.abort()
    return 'allowed-once'
  }
  await assert.rejects(f.tool.execute({ prompt }, { ...f.exec, signal: ctrl.signal }))
  assert.equal(downloads, 0)
  assert.equal(f.requests.length, 0)
})
test('一次同意仅提交一次，模型收到本地图片地址和编号，卡片只引用响应记录', async (t) => {
  const f = await fixture(t)
  const args = { prompt, quality: 'high', n: 1 }
  const outcome = await f.tool.execute(args, f.exec)
  const output = f.tool.output
  const meta = output.presentationMeta(args, outcome)
  assert.equal(meta.kind, NODE)
  assert.equal(f.requests.length, 1)
  assert.equal(f.requests[0][1].headers.Authorization, 'Bearer ' + key)
  assert.equal(f.requests[0][1].redirect, 'error')
  assert.equal(f.asks[0].toolName, GENERATE)
  assert.ok(f.asks[0].reason.endsWith(prompt))
  assert.ok(f.asks[0].reason.includes(base))
  const rendered = output.render(args, outcome)[0].text
  assert.ok(rendered.includes('asset:' + meta.images[0].id))
  const path = join(f.root, 'images', outcome.images[0].name)
  const body = JSON.stringify({ data: [{ b64_json: path }] })
  assert.ok(rendered.endsWith(body))
  assert.equal((await readFile(path)).toString('base64'), b64)
  assert.deepEqual(outcome.rawResponses, [
    { stage: 'submit', status: 200, type: 'application/json', redacted: false, body },
  ])
  assert.equal(meta.rawResponses, undefined)
  const exposed = JSON.stringify([outcome, meta, rendered, await f.models.execute({})])
  for (const secret of [key, base, b64]) assert.ok(!exposed.includes(secret))
  const next = f.create()
  const [job] = (await next.gallery.page()).items
  assert.equal(job.opts.prompt, prompt)
  assert.equal((await next.gallery.image(meta.images[0].id)).bytes.toString('base64'), b64)
  await f.tool.execute({ prompt, images: ['asset:' + meta.images[0].id] }, f.exec)
  assert.equal(f.asks.length, 2)
  assert.ok(f.requests[1][1].body instanceof FormData)
  await next.remove(job.id)
  await assert.rejects(next.gallery.image(meta.images[0].id))
  await assert.rejects(next.gallery.image('../connections.json'))
  next.dispose()
})
test('本地参考图与上轮返回路径按顺序预览，审批期间替换文件不改变提交内容', async (t) => {
  const f = await fixture(t)
  const first = await f.tool.execute({ prompt }, f.exec)
  const savedPath = JSON.parse(first.rawResponses[0].body).data[0].b64_json
  const file = join(f.root, '场景 图.png')
  const original = await readFile(new URL('../docs/attachment.png', import.meta.url))
  await writeFile(file, original)
  const images = [file.replaceAll('\\', '/'), savedPath]
  let refs
  f.approval.request = async ({ reason }) => {
    refs = JSON.parse(reason.split('\n')[1]).refs
    assert.equal(f.requests.length, 1)
    assert.ok(refs[0].label.includes(file) && refs[1].label.includes(savedPath))
    assert.deepEqual(f.service.preview(refs[0].token).bytes, original)
    assert.equal(f.service.preview(refs[1].token).bytes.toString('base64'), b64)
    await writeFile(file, Buffer.from(b64, 'base64'))
    return 'allowed-once'
  }
  await f.tool.execute({ prompt, images }, f.exec)
  for (const ref of refs) assert.throws(() => f.service.preview(ref.token), /过期/)
  assert.equal(f.requests.length, 2)
  const [url, { body }] = f.requests[1]
  assert.equal(url, base + '/images/edits')
  const parts = body.getAll('image[]')
  assert.deepEqual(parts.map((part) => part.name), ['ref-1.png', 'ref-2.png'])
  assert.deepEqual(Buffer.from(await parts[0].arrayBuffer()), original)
  assert.equal(Buffer.from(await parts[1].arrayBuffer()).toString('base64'), b64)
})
test('JSON 编辑混用本地图片、公网链接和本地蒙版，只提交图片内容与链接', async (t) => {
  const f = await fixture(t, { edits: 'json' })
  const file = join(f.root, '底图.png')
  const mask = join(f.root, '蒙版.png')
  const url = 'https://cdn.example/scene.png'
  const data = 'data:image/png;base64,' + b64
  await writeFile(file, Buffer.from(b64, 'base64'))
  await writeFile(mask, Buffer.from(b64, 'base64'))
  await f.tool.execute({ prompt, images: [file, url], mask }, f.exec)
  const { refs } = JSON.parse(f.asks[0].reason.split('\n')[1])
  assert.match(refs[2].label, /^编辑蒙版 · 本地图片/)
  const body = JSON.parse(f.requests[0][1].body)
  assert.deepEqual(body.images, [{ image_url: data }, { image_url: url }])
  assert.deepEqual(body.mask, { image_url: data })
  assert.ok(!JSON.stringify(body).includes('底图.png'))
  assert.ok(!JSON.stringify(await f.service.gallery.page()).includes('底图.png'))
})
test('本机路径仅供审批后的会话提交，拒绝、非法文件和超限图片均不发送', async (t) => {
  const f = await fixture(t)
  const file = join(f.root, '参考图.png')
  const run = (path) => f.tool.execute({ prompt, images: [path] }, f.exec)
  for (const path of ['../image.png', '\\\\server\\share\\image.png', f.root, file]) {
    await assert.rejects(run(path))
  }
  await writeFile(file, '不是图片')
  await assert.rejects(run(file), /未识别/)
  await truncate(file, 32 * 1024 * 1024 + 1)
  await assert.rejects(run(file), /32 MiB/)
  await writeFile(file, Buffer.from(b64, 'base64'))
  await assert.rejects(f.manual({ images: [file] }))
  assert.equal(f.asks.length, 0)
  let token
  f.approval.request = async ({ reason }) => {
    token = JSON.parse(reason.split('\n')[1]).refs[0].token
    assert.equal(f.service.preview(token).ext, 'png')
    return 'rejected'
  }
  await assert.rejects(run(file), /拒绝/)
  assert.throws(() => f.service.preview(token), /过期/)
  assert.equal(f.requests.length, 0)
})
test('附件预览只在审批过程中开放，拒绝无效附件、文件 URL 及内联数据', async (t) => {
  const f = await fixture(t)
  const ref = { attachmentId: 'session-image' }
  f.exec.agent.session = {
    deriveMessages: () => [
      { role: 'user', source: { kind: 'user' }, content: [{ type: 'image', attachment: ref }] },
    ],
  }
  f.exec.agent.ctx.get = (name) =>
    name === 'approval'
      ? f.approval
      : {
          readImage: async (item) => {
            assert.equal(item, ref)
            return { data: Buffer.from(b64, 'base64') }
          },
        }
  let token
  f.approval.request = async ({ reason }) => {
    token = JSON.parse(reason.split('\n')[1]).refs[0].token
    assert.equal(f.service.preview(token).ext, 'png')
    assert.ok(!reason.includes(b64))
    return 'allowed-once'
  }
  await f.tool.execute({ prompt, images: ['attachment:1'] }, f.exec)
  assert.throws(() => f.service.preview(token))
  for (const value of ['file:///test.png', 'attachment:2', 'data:image/png;base64,' + b64])
    await assert.rejects(f.tool.execute({ prompt, images: [value] }, f.exec))
  assert.equal(f.requests.length, 1)
})
test('读取站点模型时不保存草稿，换站不复用旧凭据', async (t) => {
  const calls = []
  const f = await fixture(
    t,
    {},
    {
      fetcher: async (url, r) => {
        calls.push([url, r.headers.Authorization])
        return response({ data: [{ id: 'image-new' }, 'image-new', null, '<div>'] })
      },
    }
  )
  const draft = { ...f.profile, base: 'https://another.example/v1' }
  await assert.rejects(f.service.models({ draft }), /更改/)
  assert.equal(calls.length, 0)
  assert.deepEqual(await f.service.models({ draft: { ...draft, key: 'other' } }), ['image-new'])
  assert.deepEqual(calls, [['https://another.example/v1/models', 'Bearer other']])
  assert.deepEqual([...f.records.values()], [key])
  assert.equal((await f.service.connections.list()).profiles[0].base, base)
})
test('跨站密钥隔离、默认连接切换和删除', async (t) => {
  const f = await fixture(t)
  const state = await f.service.connections.update({
    ...prefs,
    name: 'B',
    kind: 'gemini',
    auth: 'google',
    models: ['new-1'],
    key: 'second',
  })
  const second = state.profiles[1]
  await f.service.connections.update({ ...second, action: 'default' })
  const chosen = await f.service.connections.resolve()
  assert.equal(chosen.key, 'second')
  assert.equal(chosen.model, 'new-1')
  await f.service.connections.update({ ...second, action: 'remove' })
  assert.equal((await f.service.connections.resolve()).key, key)
  assert.deepEqual([...f.records.values()], [key])
})
test('工具的蒙版与首图一并审批，审批后提交 PNG 表单', async (t) => {
  const f = await fixture(t)
  await f.service.gallery.init()
  const item = await f.service.gallery.save(decode(b64))
  const img = 'asset:' + item.id
  await f.tool.execute({ prompt, images: [img], mask: img }, f.exec)
  assert.match(f.asks[0].reason, /编辑蒙版/)
  assert.equal(f.requests[0][1].body.get('mask').type, 'image/png')
  await assert.rejects(f.tool.execute({ prompt, mask: img }, f.exec), /蒙版/)
  assert.equal(f.asks.length, 1)
  assert.equal(f.requests.length, 1)
})
test('MiniMax 侧栏与工具按同一规则直取 Base64，保留逐次审批且不自动重试', async (t) => {
  const calls = []
  let downloads = 0
  const f = await fixture(
    t,
    {
      kind: 'minimax',
      base: 'https://api.minimax.cn/v1',
      models: ['MiniMax-H3-Image', 'image-01'],
    },
    {
      fetcher: async (_, req) => {
        const body = JSON.parse(req.body)
        calls.push(body.response_format)
        if (body.response_format === 'url')
          return response({ data: [{ url: 'https://filecdn.minimax.chat/test' }] })
        return response(body.model === 'image-01' ? { data: { image_base64: [b64] } } : sample)
      },
      loadURL: async (_, signal, base, kind) => {
        downloads++
        assert.equal(base, 'https://api.minimax.cn/v1')
        assert.equal(kind, 'minimax')
        throw new Error('模拟下载失败')
      },
    }
  )
  assert.ok((await f.manual({})).images[0].id)
  assert.ok((await f.manual({ model: 'image-01' })).images[0].id)
  assert.ok((await f.tool.execute({ prompt }, f.exec)).images[0].id)
  assert.equal(f.asks.length, 1)
  assert.match(f.asks[0].reason, /"response_format":"b64_json"/)
  assert.equal(downloads, 0)
  await assert.rejects(f.manual({ response_format: 'url' }), /下载/)
  assert.equal(downloads, 1)
  assert.deepEqual(calls, ['b64_json', 'base64', 'b64_json', 'url'])
})
test('审批快照与变化检测，修改地址必须重填密钥', async (t) => {
  const f = await fixture(t)
  const edit = { action: 'save', ...f.profile }
  await assert.rejects(f.service.connections.update({ ...edit, base: 'https://new.example/v1' }), /输入密钥/)
  f.approval.request = async () => {
    await f.service.connections.update({ ...edit, key: 'sk-new-test' })
    return 'allowed-once'
  }
  await assert.rejects(f.tool.execute({ prompt }, f.exec), /变更/)
  await assert.rejects(f.manual({}), /更新/)
  assert.equal(f.requests.length, 0)
  const stored = await readFile(join(f.root, 'connections.json'), 'utf8')
  assert.ok(!stored.includes(key) && !stored.includes('sk-new-test'))
  assert.deepEqual([...f.records.values()], ['sk-new-test'])
  await assert.rejects(f.service.connections.update(edit), /已变化/)
})
test('上游错误不暴露密钥，部分成功仍保存，提示可见', async (t) => {
  let fail = true
  const f = await fixture(
    t,
    {},
    {
      fetcher: async () =>
        fail
          ? Response.json({ error: { message: 'error ' + key + ' https://img.test?sig=12345' } }, { status: 400 })
          : response({ data: [{ b64_json: b64 }, { error: 'bad' }, { b64_json: 'invalid' }] }),
    }
  )
  await assert.rejects(
    f.manual({}),
    (e) => e.message.includes('400') && !e.message.includes(key) && !e.message.includes('12345')
  )
  fail = false
  const result = await f.manual({ n: 3 })
  assert.ok(result.images[0].id)
  assert.ok(result.images[1].error && result.images[2].error && result.notice)
  const partial = await f.tool.execute({ prompt, n: 3 }, f.exec)
  const rendered = f.tool.output.render({}, partial)[0].text
  assert.ok(rendered.includes(partial.notice))
  assert.deepEqual(JSON.parse(partial.rawResponses[0].body).data, [
    { b64_json: join(f.root, 'images', partial.images[0].name) },
    { error: 'bad' },
    { b64_json: omitted },
  ])
  assert.ok(rendered.endsWith(partial.rawResponses[0].body))
})
test('工具失败时回传 HTTP、业务及非 JSON 错误原文，脱敏凭据，无响应时只报本次错误', async (t) => {
  const denied = { error: { message: 'denied ' + key }, api_key: 'another', request_id: 'req-403' }
  const business = { base_resp: { status_code: 1001, status_msg: '额度不足' }, trace: '错误详情'.repeat(128) }
  const html = '<html>Bad Gateway</html>\n'
  const replies = [
    Response.json(denied, { status: 403 }),
    response(business),
    new Response(html, { status: 502, headers: { 'content-type': 'text/html' } }),
  ]
  const f = await fixture(t, {}, {
    fetcher: async () => {
      if (!replies.length) throw new Error('network ' + key)
      return replies.shift()
    },
  })
  const run = () => f.tool.execute({ prompt }, f.exec)
  await assert.rejects(run, ({ message }) => {
    assert.ok(!message.includes(key) && !message.includes('another'))
    assert.match(message, /HTTP 403.*凭据已遮盖/)
    return message.endsWith(JSON.stringify({
      error: { message: 'denied [REDACTED]' }, api_key: '[REDACTED]', request_id: 'req-403',
    }))
  })
  await assert.rejects(run, ({ message }) => message.includes('HTTP 200') && message.endsWith(JSON.stringify(business)))
  await assert.rejects(run, ({ message }) => message.includes('HTTP 502') && message.endsWith(html))
  await assert.rejects(run, ({ message }) => {
    assert.ok(!message.includes(key) && !message.includes('原始响应') && !message.includes(html))
    return message.includes('请勿自动重试')
  })
})
test('万相会话成功和失败均附提交和最后一次查询原文', async (t) => {
  const submit = { output: { task_id: 'wan-123', task_status: 'PENDING' } }
  const running = { output: { task_status: 'RUNNING' } }
  const success = { output: { task_status: 'SUCCEEDED', results: [{ b64_json: b64 }] } }
  const failed = { output: { task_status: 'FAILED', message: '任务失败' }, request_id: 'req-failed' }
  const replies = [submit, running, success, submit, running, failed]
  const f = await fixture(t, { kind: 'wan', models: ['wan2.6-t2i'] }, { fetcher: async () => response(replies.shift()) })
  const args = { prompt, async: true }
  const result = await f.tool.execute(args, f.exec)
  assert.deepEqual(result.rawResponses.map((r) => r.stage), ['submit', 'query'])
  const rendered = f.tool.output.render(args, result)[0].text
  const final = JSON.parse(result.rawResponses[1].body)
  assert.equal(final.output.results[0].b64_json, join(f.root, 'images', result.images[0].name))
  assert.ok(rendered.includes(JSON.stringify(submit)) && rendered.endsWith(result.rawResponses[1].body))
  assert.ok(!rendered.includes('RUNNING') && !rendered.includes(b64))
  await assert.rejects(f.tool.execute(args, f.exec), ({ message }) => {
    assert.ok(!message.includes('RUNNING') && !message.includes(b64))
    return message.includes(JSON.stringify(submit)) && message.endsWith(JSON.stringify(failed))
  })
  assert.equal(replies.length, 0)
})
test('真实本机 HTTP 中转、发现模型、图片 URL 无凭据下载、二进制图片响应', async (t) => {
  const calls = []
  const origin = await listen(t, (req, res) => {
    calls.push([req.method, req.url, req.headers['x-api-key']])
    if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'custom' }] }))
    if (req.url === '/result' || calls.length > 3) {
      res.setHeader('Content-Type', 'image/png')
      return res.end(Buffer.from(b64, 'base64'))
    }
    res.end(JSON.stringify({ data: [{ url: origin + '/result' }] }))
  })
  const f = await fixture(t, { auth: 'xkey', base: origin }, { fetcher: fetch })
  assert.deepEqual(await f.service.models({ id: f.profile.id }), ['custom'])
  assert.ok((await f.manual({})).images[0].id)
  assert.ok((await f.manual({})).images[0].id)
  assert.deepEqual(calls, [
    ['GET', '/v1/models', key],
    ['POST', '/v1/images/generations', key],
    ['GET', '/result', undefined],
    ['POST', '/v1/images/generations', key],
  ])
})
test('万相中断后从历史恢复，轮询只 GET 不重复提交', async (t) => {
  const calls = []
  const f = await fixture(
    t,
    { kind: 'wan', models: ['wan2.6-t2i'] },
    {
      fetcher: async (url, r) => {
        calls.push([url, r.method])
        if (calls.length === 1) {
          assert.equal(r.headers['X-DashScope-Async'], 'enable')
          return response({ output: { task_id: 'demo-123', task_status: 'PENDING' } })
        }
        if (calls.length === 2) throw new Error('interrupted')
        return response({
          output:
            calls.length === 3
              ? { task_status: 'RUNNING' }
              : { task_status: 'SUCCEEDED', results: [{ b64_json: b64 }] },
        })
      },
    }
  )
  const original = (await f.service.gallery.setDirectory(join(f.root, 'wan-old'))).directory
  await assert.rejects(f.manual({ async: true }), /demo-123/)
  const [job] = (await f.service.gallery.page()).items
  assert.equal(job.responses.length, 1)
  assert.match((await f.service.gallery.responses.read(job, 'submit')).body.toString(), /demo-123/)
  await f.service.gallery.setDirectory(join(f.root, 'wan-other'))
  const restored = f.create()
  const result = await restored.resume(job.id)
  assert.ok(result.images[0].id && !result.task)
  assert.equal(result.directory, original)
  assert.equal(result.error, undefined)
  assert.equal((await readdir(original)).length, 1)
  assert.deepEqual(
    result.responses.map((r) => r.stage),
    ['submit', 'query']
  )
  assert.match((await restored.gallery.responses.read(result, 'query')).body.toString(), /SUCCEEDED/)
  assert.equal((await readdir(join(f.root, 'responses'))).length, 2)
  await assert.rejects(restored.resume(job.id), /已完成/)
  assert.equal(calls.filter((c) => c[1] === 'POST').length, 1)
  assert.ok(calls.slice(1).every(([url]) => url === base + '/tasks/demo-123'))
  restored.dispose()
})

test('共用目录变更后按实际文件路径替换，超出申请张数的图片省略，历史保留原文', async (t) => {
  let f
  f = await fixture(
    t,
    {},
    {
      fetcher: async () => {
        await f.service.gallery.setDirectory(join(f.root, 'next'))
        return response({ data: [{ b64_json: b64 }, { b64_json: b64 }], some_provider_field: 'private metadata' })
      },
    }
  )
  const location = (await f.service.gallery.setDirectory(join(f.root, 'first'))).directory
  const result = await f.manual({ n: 2 })
  assert.equal(result.directory, location)
  assert.deepEqual((await readdir(location)).sort(), result.images.map((i) => i.name).sort())
  const args = { prompt }
  const tool = await f.tool.execute(args, f.exec)
  const meta = f.tool.output.presentationMeta(args, tool)
  assert.equal((await readdir(join(f.root, 'next'))).length, 1)
  const job = await f.create().gallery.get(meta.responseId)
  const payload = await f.service.gallery.responses.read(job, 'submit')
  assert.match(payload.body.toString(), /private metadata/)
  const rendered = f.tool.output.render(args, tool)[0].text
  assert.ok(payload.body.toString().includes(b64))
  const expected = {
    data: [{ b64_json: join(f.root, 'next', tool.images[0].name) }, { b64_json: omitted }],
    some_provider_field: 'private metadata',
  }
  assert.ok(rendered.endsWith(JSON.stringify(expected)))
  assert.ok(!JSON.stringify(meta).includes('private metadata'))
  const exposed = JSON.stringify([meta, tool, rendered])
  for (const secret of [b64, key]) assert.ok(!exposed.includes(secret))
  assert.ok(!JSON.stringify(await f.service.gallery.page()).includes(b64))
})

test('目标文件夹消失时在提交前阻止生成', async (t) => {
  const f = await fixture(t)
  const directory = join(f.root, 'gone')
  await f.service.gallery.setDirectory(directory)
  await rename(directory, join(f.root, 'moved'))
  await assert.rejects(f.manual({}), /目录不可用/)
  assert.equal(f.requests.length, 0)
})

test('响应归档不成功时仍交付已经生成的图片和会话原文', async (t) => {
  const f = await fixture(t)
  f.service.gallery.responses.save = async () => {
    throw new Error('写入失败')
  }
  const job = await f.manual({})
  assert.ok(job.images[0].id)
  assert.match(job.responseWarning, /原始响应/)
  const result = await f.tool.execute({ prompt }, f.exec)
  assert.ok(result.images[0].id)
  assert.equal(result.responseId, undefined)
  assert.equal(JSON.parse(result.rawResponses[0].body).data[0].b64_json, join(f.root, 'images', result.images[0].name))
  assert.equal(f.requests.length, 2)
})

test('图片下载失败时模型收到原始签名链接，工具保留历史入口且不重试', async (t) => {
  const sig = 'https://cdn.example/test.jpg?token=123456&sign=keep'
  let submitted = 0
  const f = await fixture(
    t,
    {},
    {
      fetcher: async () => {
        submitted++
        return response({ data: [{ url: sig }] })
      },
      loadURL: async () => {
        throw new Error('下载网络错误')
      },
    }
  )
  await assert.rejects(
    f.tool.execute({ prompt }, f.exec),
    (e) => e.message.includes('历史') && e.message.endsWith(JSON.stringify({ data: [{ url: sig }] }))
  )
  assert.equal(submitted, 1)
  const [job] = (await f.create().gallery.page()).items
  assert.match(job.error, /下载/)
  assert.ok(!JSON.stringify(job).includes(sig))
  const { body } = await f.service.gallery.responses.read(job, 'submit')
  assert.equal(JSON.parse(body).data[0].url, sig)
})

test('HTTP 失败和非 JSON 响应可查，文本只以下载附件提供，删除后不可再读', async (t) => {
  const html = '<html><script>alert("test")</script></html>\n'
  const failJSON = JSON.stringify({
    error: { message: 'denied ' + key },
    authorization: 'Bearer test-value',
    api_key: 'another',
    id: 'trace123',
  })
  const replies = [
    new Response(failJSON, { status: 403, headers: { 'Content-Type': 'application/json' } }),
    new Response(html, { headers: { 'Content-Type': 'text/html' } }),
  ]
  const f = await fixture(t, {}, { fetcher: async () => replies.shift() })
  const handler = handlerFor(f.service)
  const origin = await listen(t, (req, res) =>
    handler(req, res, { principal: { kind: req.headers['x-role'] || 'owner' } })
  )
  const root = origin + PREFIX
  const headers = { cookie: 'dsh-desktop-session=' + 's'.repeat(43), 'content-type': 'application/json' }
  const post = (path, data) => fetch(root + '/' + path, { method: 'POST', headers, body: JSON.stringify(data) })
  const stored = await (await post('storage', { directory: join(f.root, '导出目录') })).json()
  assert.equal((await (await fetch(root + '/config', { headers })).json()).directory, stored.directory)
  const rejected = await fetch(root + '/storage', {
    method: 'POST',
    headers: { ...headers, 'x-role': 'peer' },
    body: '{"directory":""}',
  })
  assert.equal(rejected.status, 403)
  for (const status of [403, 200]) {
    const res = await post('generate', {
      revision: f.profile.revision,
      input: { prompt },
      requestId: crypto.randomUUID(),
    })
    assert.equal(res.status, 502)
    const { recordId } = await res.json()
    assert.ok(recordId)
    const url = root + '/responses/' + recordId
    const meta = await (await fetch(url, { headers })).json()
    assert.equal(meta.responses[0].status, status)
    assert.equal(meta.responses[0].redacted, status === 403)
    assert.equal((await fetch(url + '/submit', { headers: { ...headers, 'x-role': 'peer' } })).status, 403)
    assert.equal((await fetch(url + '/other', { headers })).status, 404)
    const raw = await fetch(url + '/submit', { headers })
    assert.equal(raw.headers.get('content-type'), 'application/octet-stream')
    assert.match(raw.headers.get('content-disposition'), /^attachment;/)
    assert.equal(raw.headers.get('x-content-type-options'), 'nosniff')
    const text = await raw.text()
    if (status === 403) {
      for (const value of [key, 'test-value', 'another']) assert.ok(!text.includes(value))
      assert.equal(JSON.parse(text).id, 'trace123')
    } else assert.equal(text, html)
    assert.ok((await post('remove', { id: recordId })).ok)
    assert.equal((await fetch(url + '/submit', { headers })).status, 404)
    assert.deepEqual(await readdir(join(f.root, 'responses')), [])
  }
})

test('二进制、纯 Base64 和带空白的 JSON 归档保留字节，模型结果只替换图片内容', async (t) => {
  const json = Buffer.from('   {\n  "id": 12345678901234567890,\n  "data": [{"b64_json": "' + b64 + '"}]\n}\n')
  for (const [type, bytes] of [
    ['image/png', Buffer.from(b64, 'base64')],
    ['text/plain', Buffer.from(b64)],
    ['application/json', json],
  ]) {
    const f = await fixture(
      t,
      {},
      { fetcher: async () => new Response(bytes, { headers: { 'content-type': type } }) }
    )
    const job = await f.manual({})
    const { body, info } = await f.service.gallery.responses.read(job, 'submit')
    assert.deepEqual(body, bytes)
    assert.equal(info.binary, type === 'image/png')
    assert.equal(info.type, type)
    const result = await f.tool.execute({ prompt }, f.exec)
    const value = result.rawResponses[0].body
    const path = type === 'application/json' ? JSON.parse(value).data[0].b64_json : value
    assert.equal(path, join(f.root, 'images', result.images[0].name))
    if (type === 'application/json') assert.equal(value, json.toString().replace(JSON.stringify(b64), JSON.stringify(path)))
    assert.ok(!f.tool.output.render({}, result)[0].text.includes(b64))
  }
})
test('兼容多种图片字段与 Markdown，保留文字、图片链接和其他响应字段', async (t) => {
  const url = 'https://cdn.example/image?signature=' + 'a'.repeat(256)
  const dataUri = 'data:image/png;base64,' + b64
  const shapes = [
    (src) => ({ data: { image_base64: [src] } }),
    (src) => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: src } }] } }] }),
    (src) => ({ predictions: [{ bytesBase64Encoded: src }] }),
    (src) => ({ output: [{ type: 'image_generation_call', result: src }] }),
    (src) => ({ choices: [{ message: { content: '结果 ![成图](' + src + ') 完成' } }] }),
  ]
  for (const shape of shapes) {
    const payload = { ...shape(dataUri), metadata: { url }, usage: { images: 1 } }
    const f = await fixture(t, {}, { fetcher: async () => response(payload) })
    const result = await f.tool.execute({ prompt }, f.exec)
    const path = join(f.root, 'images', result.images[0].name)
    assert.deepEqual(JSON.parse(result.rawResponses[0].body), { ...payload, ...shape(path) })
    assert.ok(!JSON.stringify(result).includes(b64))
  }
})

test('同一编码重复返回时按实际保存结果匹配，失败项不借用下一张的路径', async (t) => {
  const payload = { data: [{ b64_json: b64 }, { b64_json: b64 }, { b64_json: b64 }] }
  const f = await fixture(t, {}, { fetcher: async () => response(payload) })
  const save = f.service.gallery.save
  let count = 0
  f.service.gallery.save = (...args) => {
    if (++count === 2) throw new Error('保存失败')
    return save(...args)
  }
  const result = await f.tool.execute({ prompt, n: 3 }, f.exec)
  assert.deepEqual(JSON.parse(result.rawResponses[0].body).data, [
    { b64_json: join(f.root, 'images', result.images[0].name) },
    { b64_json: omitted },
    { b64_json: join(f.root, 'images', result.images[2].name) },
  ])
})

test('未保存的 Base64 在上游报错、嵌套回显、纯文本和落盘失败时均省略', async (t) => {
  const encoded = 'A'.repeat(1024 * 1024)
  const payload = {
    error: { message: 'denied', preview: encoded },
    data: { image_base64: [b64, 'invalid'] },
    inline_data: { mime_type: 'image/png', data: 'AAAA' },
    debug: 'preview data:image/png;base64,' + b64 + ' end',
  }
  const replies = [
    Response.json(payload, { status: 400 }),
    new Response('preview data:image/png;base64,' + b64 + ' end', { status: 502 }),
    response(sample),
    new Response(Buffer.from(b64, 'base64'), { headers: { 'content-type': 'image/png' } }),
  ]
  const f = await fixture(t, {}, { fetcher: async () => replies.shift() })
  f.service.gallery.save = async () => { throw new Error('磁盘空间不足') }
  for (const expected of [
    JSON.stringify({
      error: { message: 'denied', preview: omitted },
      data: { image_base64: [omitted, omitted] },
      inline_data: { mime_type: 'image/png', data: omitted },
      debug: 'preview ' + omitted + ' end',
    }),
    'preview ' + omitted + ' end',
    JSON.stringify({ data: [{ b64_json: omitted }] }),
    omitted,
  ]) {
    await assert.rejects(f.tool.execute({ prompt }, f.exec), ({ message }) => {
      assert.ok(!message.includes(b64) && message.length < 1024)
      return message.endsWith(expected)
    })
  }
})

test('浏览器接口校验本机所有者、请求来源、重复提交及受控媒体读取', async (t) => {
  const f = await fixture(t)
  const handler = handlerFor(f.service)
  const origin = await listen(t, (req, res) =>
    handler(req, res, { principal: { kind: req.headers['x-role'] || 'owner' } })
  )
  const url = origin + PREFIX
  const headers = { cookie: 'dsh-desktop-session=' + 'x'.repeat(43), 'content-type': 'application/json' }
  for (const bad of [
    { cookie: '' },
    { 'x-role': 'peer' },
    { authorization: 'Bearer dummy' },
    { origin: 'https://foreign.test' },
  ]) {
    assert.equal((await fetch(url + '/config', { headers: { ...headers, ...bad } })).status, 403)
  }
  const config = await (await fetch(url + '/config', { headers })).json()
  assert.ok(!JSON.stringify(config).includes(key))
  const body = JSON.stringify({ revision: f.profile.revision, input: { prompt }, requestId: crypto.randomUUID() })
  const send = () => fetch(url + '/generate', { method: 'POST', headers, body })
  const [a, b] = await Promise.all([send(), send()])
  assert.deepEqual([a.status, b.status].sort(), [200, 409])
  const job = await (a.ok ? a : b).json()
  const media = await fetch(url + '/media/' + job.images[0].id, { headers })
  assert.equal(media.headers.get('content-type'), 'image/png')
  assert.equal(Buffer.from(await media.arrayBuffer()).toString('base64'), b64)
  assert.equal(f.requests.length, 1)
})
