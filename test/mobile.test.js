import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { createService } from '../lib/service.js'
import { definitions } from '../lib/tools.js'
import { decode } from '../lib/images.js'
import { providers, NODE } from '../lib/catalog.js'
import { installStudio } from '../mobile/studio.js'
import { Config, INBOX } from '../mobile/config.js'
import { exportOriginal, exportResponse } from '../mobile/media.js'

const sdk = process.env.DSH_GO_SDK
const kit = (module) => import(pathToFileURL(resolve(sdk, 'lib', module + '.js')))
const { checkView } = sdk ? await kit('check') : {}
const { createTestHost } = sdk ? await kit('testing') : {}
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAEElEQVR4AQEFAPr/AP////8J+wP9o9FJCgAAAABJRU5ErkJggg=='
const bytes = Buffer.from(png, 'base64')
const base = 'https://mock.test/v1'
const key = 'sk-fixture-only'
const defaults = { action: 'save', kind: 'relay', name: '图片中转', base, models: ['example'], key }
const nodes = (o) => o && typeof o === 'object' ? [o, ...Object.values(o).flatMap(nodes)] : []
const valueMap = (v) => Object.fromEntries(Object.entries(v).map(([k, value]) => ['data.form.' + k, value]))
const scope = { sessionId: 'mobile-1' }
const features = ['files', 'attach']

async function fixture(t, { send, profile = defaults, caps = features } = {}) {
  const root = await mkdtemp(join(import.meta.dirname, '.ig-test-'))
  const records = new Map(), requests = [], attached = []
  const credentials = {
    resolve: async (name) => ({ value: records.get(name) }),
    describe: async (name) => ({ configured: records.has(name) }),
    set: async (name, value) => records.set(name, value),
    unset: async (name) => records.delete(name),
  }
  const services = { credentials }
  const host = createTestHost?.({ dir: resolve(import.meta.dirname, '..'), services, caps: { features: caps } })
  let panel, on, data, feed
  const bridge = host?.ctx.get('dshGo') ?? {
    panel(id, v) { assert.equal(id, 'studio'); panel = v },
    on(id, fn) { assert.equal(id, 'studio'); on = fn },
    refresh() {},
    stageAttachment(spec) { attached.push(spec); return 'stage:' + 'b'.repeat(32) },
  }
  bridge.readPickedFile = (handle) => handle === 'bad' ? new Uint8Array([1, 2]) :
    handle === 'secret' ? Buffer.from(key + '\n') : bytes
  const ctx = { credentials, dshGo: bridge, get: (name) => name === 'dshGo' ? bridge : services[name] }
  const service = createService(ctx, {
    root, pollMs: 1, timeout: 5000, fetcher: async (url, options) => {
      requests.push({ url, options })
      return send ? send(url, options) : Response.json({ data: [{ b64_json: png }] })
    },
  })
  if (profile) await service.connections.update(profile)
  const dispose = installStudio(ctx, service)
  let cleanup
  if (host) feed = host.subscribe('studio', scope)
  else cleanup = panel.data(scope, (v) => { data = v })
  t.after(async () => {
    cleanup?.()
    feed?.stop()
    dispose()
    host?.dispose()
    service.dispose()
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 70 })
  })

  const view = async (target = scope) => {
    const result = host ? (await host.view('studio', target)).view : await panel.view(target, { features: caps })
    assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 32768)
    if (target === scope) {
      data = host ? feed.data : data
      assert.ok(Buffer.byteLength(JSON.stringify(data)) <= 32768)
      assert.ok(!JSON.stringify([result, data]).includes(key))
      if (checkView) {
        const checked = checkView(result, { data, budget: 'panel' })
        // SDK 会自动为浅色和深色背景校正对比度，其他问题均作为失败处理。
        assert.deepEqual(checked.issues.filter((i) => i.kind !== 'note' || !i.message.includes('对比度')), [])
        assert.deepEqual(feed.errors, [])
      }
    }
    return result
  }
  async function invoke(act, extra = {}, target = scope) {
    const event = { action: act.id, value: { ...act.args, ...extra }, surface: 'panel', userGesture: true, scope: target }
    if (host) {
      const { effects, issues } = await host.invoke('studio', event)
      assert.deepEqual(issues, [])
      return effects
    }
    const result = await (panel.actions[act.id] ?? on)(target, event)
    return Array.isArray(result) ? result : [result]
  }
  const action = async (id, index = 0) => {
    const v = await view()
    const target = nodes(v).filter((n) => n.id === id && n.args)[index]
    assert.ok(target, id + ' not found: ' + JSON.stringify(v).slice(0, 520))
    return target
  }
  const tap = async (id, index = 0) => {
    if (['create', 'history', 'connections'].includes(id))
      return invoke(await action('navigate'), { bind: 'data.tabs.area', value: id })
    return invoke(await action(id, index))
  }
  const submit = async (id, override, apiKey) => {
    const act = await action(id)
    const values = valueMap({ ...data.form, ...override })
    if (apiKey !== undefined) {
      const input = nodes(await view()).find((n) => n.bind?.startsWith('data.form.apiKey_'))
      assert.ok(input && !input.onChange && !input.value)
      assert.ok(!Object.keys(data.form).some((k) => k.startsWith('apiKey_')))
      values[input.bind] = apiKey
    }
    const result = await invoke(act, { values })
    assert.ok(!JSON.stringify(result).includes(key))
    return result
  }
  const until = async (predicate) => {
    for (let i = 0; i < 200; i++) {
      const v = await view()
      if (predicate(v, data)) return v
      await wait(25)
    }
    assert.fail('等待面板超时 ' + JSON.stringify(await view()).slice(0, 580))
  }
  const ready = (actionId) => until((v) => nodes(v).some((n) => n.id === actionId))
  const pick = async (id = 'pick', handle = 'img') => {
    const [effect] = await tap(id)
    assert.equal(effect.type, 'pickImage')
    return invoke({ id: 'picked' }, { status: 'selected', files: [{ handle, name: '图.png' }] })
  }
  return { root, service, requests, records, services, view, tap, action, submit, invoke, ready, until, pick, attached, host }
}

test('默认入口无需启用画布即可切换原生分区、操作参考图和改张数', async (t) => {
  const f = await fixture(t, { caps: ['files'] })
  const [nav, source, form] = (await f.view()).children
  assert.equal(nav.type, 'segmented')
  assert.deepEqual(nav.options.map((x) => x.value), ['create', 'history', 'connections'])
  assert.equal(source.items[0].action.id, 'models')
  assert.equal(form.children[0].bind, 'data.form.prompt')
  assert.equal(form.children[1].type, 'collapsible')
  const count = nodes(form).find((x) => x.bind === 'data.form.n')
  const [result] = await f.invoke(count.onChange, { bind: count.bind, value: 2 })
  assert.equal((result.data ?? result.patch).tabs.parameters, '生成参数 · 2 张')
  await f.tap('history')
  await f.invoke(nav.onChange, { bind: nav.bind, value: 'connections' })
  assert.match(JSON.stringify(await f.view()), /还没有作品/)
  await f.tap('connections')
  await f.action('manage')
  await f.tap('create')
  await f.pick()
  assert.match(JSON.stringify(await f.view()), /管理参考图/)
  assert.equal(f.requests.length, 0)
})

test('添加页填写 Key 后即可读取 Grok 模型，选好才保存，面板和连接文件不回显密钥', async (t) => {
  const f = await fixture(t, { profile: null, send: () => Response.json({ models: ['available-image'] }) })
  assert.throws(() => Config({ mobile: { apiKey: key } }))
  await f.tap('new')
  await f.tap('preset', Object.keys(providers).indexOf('grok'))
  await f.submit('readModels', { name: 'Grok 主站' })
  assert.match(JSON.stringify(await f.view()), /请填写 API Key/)
  assert.equal(f.requests.length, 0)
  await f.submit('readModels', { name: 'Grok 主站' }, key)
  const listed = await f.ready('saveModels')
  assert.match(JSON.stringify(listed), /available-image/)
  assert.equal(f.requests.length, 1)
  assert.equal(f.requests[0].url, providers.grok.base + '/image-generation-models')
  assert.equal(f.requests[0].options.method, 'GET')
  assert.equal(f.requests[0].options.headers.Authorization, 'Bearer ' + key)
  assert.equal(f.records.size, 0)
  assert.equal((await f.service.connections.list()).profiles.length, 0)
  await f.tap('toggleModel')
  await f.tap('saveModels')
  await f.ready('review')
  assert.equal((await f.service.connections.resolve()).model, 'available-image')
  assert.ok(!(await readFile(join(f.root, 'connections.json'), 'utf8')).includes(key))
  assert.equal((await f.service.connections.resolve()).key, key)
  await f.tap('connections')
  await f.tap('manage')
  await f.tap('edit')
  await f.submit('readModels', { base })
  assert.match(JSON.stringify(await f.view()), /地址或鉴权已更改/)
  assert.equal((await f.service.connections.resolve()).p.base, providers.grok.base)
  assert.equal(f.requests.length, 1)
})

test('面板生成保存一次，隔离会话、抵抗重复提交，历史可复用参数并用原图编辑', async (t) => {
  const f = await fixture(t)
  await f.submit('review', { prompt: '月下花园', n: 1, quality: 'high' })
  assert.equal(f.requests.length, 0)
  const submit = await f.action('submit')
  await f.invoke(submit, {}, { sessionId: 'other' })
  assert.equal(f.requests.length, 0)
  await Promise.all([f.invoke(submit), f.invoke(submit)])
  await f.ready('reference')
  assert.equal(f.requests.length, 1)
  assert.equal(JSON.parse(f.requests[0].options.body).quality, 'high')
  const [job] = (await f.service.gallery.page()).items
  assert.equal(job.source, 'mobile')
  assert.equal(job.pending, undefined)
  assert.deepEqual((await f.service.gallery.image(job.images[0].id)).bytes, bytes)
  await f.until((v, data) => JSON.stringify(data).includes('data:image/jpeg;base64,'))
  const [attached] = await f.tap('attach')
  assert.equal(attached.type, 'attach')
  const original = f.host?.stagedAttachment?.(attached.src) ?? f.attached[0]
  assert.deepEqual(Buffer.from(original.body), bytes)
  await f.tap('history')
  await f.tap('detail')
  await f.tap('reuse')
  assert.match(JSON.stringify(await f.view()), /月下花园/)
  await f.tap('history')
  await f.tap('detail')
  await f.tap('reference')
  await f.submit('review', { prompt: '将背景换成蓝色' })
  await f.tap('submit')
  await f.ready('reference')
  assert.equal(f.requests.length, 2)
  assert.equal(f.requests[1].url, base + '/images/edits')
  assert.deepEqual(Buffer.from(await f.requests[1].options.body.get('image').arrayBuffer()), bytes)
})

test('相册选择、PNG 蒙版、取消和非法图片不会提前上传', async (t) => {
  const f = await fixture(t)
  await f.pick('pick', 'bad')
  assert.match(JSON.stringify(await f.view()), /未识别/)
  await f.tap('pick')
  await f.invoke({ id: 'picked' }, { status: 'cancelled', files: [] })
  await f.pick()
  await f.pick('pickMask')
  await f.submit('review', { prompt: '修复透明区域' })
  assert.match(JSON.stringify(await f.view()), /蒙版/)
  assert.equal(f.requests.length, 0)
  await f.tap('submit')
  await f.ready('reference')
  const body = f.requests[0].options.body
  assert.deepEqual(Buffer.from(await body.get('mask').arrayBuffer()), bytes)
  assert.deepEqual(Buffer.from(await body.get('image').arrayBuffer()), bytes)
})

test('切换连接版本后旧核对页不能扣费；不支持文件的主机不显示相册按钮', async (t) => {
  const f = await fixture(t, { caps: [] })
  assert.ok(!JSON.stringify(await f.view()).includes('相册选图'))
  await f.submit('review', { prompt: '测试' })
  const [profile] = (await f.service.connections.list()).profiles
  await f.service.connections.update({ ...profile, action: 'save', name: '已变化' })
  await f.tap('submit')
  const view = await f.ready('review')
  assert.match(JSON.stringify(view), /连接已更新/)
  assert.equal(f.requests.length, 0)
})

test('全部协议的模型相关参数均可渲染，默认值交给共用校验器', async (t) => {
  const f = await fixture(t, { profile: null })
  for (const [kind, preset] of Object.entries(providers)) {
    const models = preset.models.length ? preset.models : ['venice-one', 'venice-edit']
    const specs = {
      'venice-one': { type: 'image', constraints: { steps: { max: 40 }, widthHeightDivisor: 8 } },
      'venice-edit': { type: 'inpaint', constraints: { maxInputImages: 2 } },
    }
    const state = await f.service.connections.update({ ...defaults, name: kind, kind, base: preset.base || base, models, specs })
    await f.tap('models')
    await f.tap('profiles')
    if (state.profiles.length > 8) await f.tap('page')
    await f.tap('select', (state.profiles.length - 1) % 8)
    for (let i = 0; i < models.length; i++) {
      if (i) await f.tap('models')
      if (i >= 8) await f.tap('page')
      await f.tap('model', i % 8)
      const v = await f.view()
      if (JSON.stringify(v).includes('这个模型需要参考图')) await f.pick()
      await f.submit('review', { prompt: '森林' })
      await f.action('submit')
      await f.tap('create')
      if (nodes(await f.view()).some((n) => n.id === 'clearRefs')) await f.tap('clearRefs')
    }
  }
  assert.equal(f.requests.length, 0)
})

test('用户确认只接受唯一指定答案，媒体工作区可读并保留原始文件，拒绝后无网络请求', async (t) => {
  const f = await fixture(t)
  const [, tool] = definitions(f.service)
  let granted = false
  const services = {
    ...f.services,
    userQuestions: { ask: async ({ questions: [q] }) => {
      assert.equal(q.intent.kind, 'approval')
      assert.ok(q.detail.includes('山谷') && q.detail.includes(base))
      assert.ok(!q.detail.includes(key))
      return { answers: [{ id: q.id, selected: [granted ? q.intent.approve : q.intent.reject] }] }
    } },
    approval: { request() { throw new Error('不能降级') } },
    workingDirectory: { ensure: () => f.root, get: () => f.root },
    sandboxPolicy: { resolve: () => ({ mode: 'workspace-write', workspaceRoot: f.root }) },
    fs: { resolve: (v) => ({ targetKey: v }), processPath: (r) => r.targetKey, processPathFromHostPath: (v) => v },
  }
  const exec = { agent: { ctx: { get: (name) => services[name] }, session: { id: scope.sessionId } } }
  const input = { prompt: '山谷' }
  await assert.rejects(tool.execute(input, exec), /拒绝/)
  assert.equal(f.requests.length, 0)
  granted = true
  const result = await tool.execute(input, exec)
  const meta = tool.output.presentationMeta(input, result)
  assert.equal(meta.kind, NODE)
  const [item] = meta['dsh-go/media'].items
  assert.equal(item.path, join(f.root, 'generated', result.images[0].name))
  assert.equal(item.mime, 'image/png')
  assert.deepEqual(await readFile(item.path), bytes)
  assert.ok(!JSON.stringify(meta).includes(key))
  assert.ok(!JSON.stringify(meta).includes(png))
  assert.equal(f.requests.length, 1)
  services.sandboxPolicy.resolve = () => ({ mode: 'read-only', workspaceRoot: f.root })
  const fallback = await tool.execute(input, exec)
  const card = tool.output.presentationMeta(input, fallback)
  assert.equal(card['dsh-go/media'], undefined)
  assert.match(card['dsh-go/view'].text, /历史/)
  assert.equal(f.requests.length, 2)
})

test('导出到下载目录时保留字节，不覆盖同名文件', async (t) => {
  const f = await fixture(t)
  const dir = join(f.root, 'Download')
  await mkdir(dir)
  const id = 'a'.repeat(32)
  await exportOriginal(id, decode(png), dir)
  const file = join(dir, 'DSH-Image-Gen', id + '.png')
  assert.deepEqual(await readFile(file), bytes)
  await writeFile(file, '用户文件')
  await assert.rejects(exportOriginal(id, decode(png), dir), /同名/)
  assert.equal(await readFile(file, 'utf8'), '用户文件')
})

test('手填模型时可在添加页导入文件，绑定前待用凭据变化会被拒绝', async (t) => {
  const f = await fixture(t, { profile: null })
  f.records.set(INBOX, 'old-secret')
  await f.tap('new')
  await f.tap('preset')
  await f.tap('toggleManual')
  await f.tap('useInbox')
  f.records.set(INBOX, 'different-secret')
  await f.submit('saveConnection', { name: 'OpenAI' })
  assert.match(JSON.stringify(await f.ready('saveConnection')), /变化/)
  assert.equal((await f.service.connections.list()).profiles.length, 0)
  const [effect] = await f.tap('pickKey')
  assert.equal(effect.type, 'pickFile')
  const picked = await f.invoke({ id: 'picked' }, {
    status: 'selected', files: [{ handle: 'secret', name: 'model.txt', bytes: 20 }],
  })
  assert.ok(!JSON.stringify(picked).includes(key))
  assert.match(JSON.stringify(await f.view()), /已暂存/)
  await f.submit('saveConnection', {})
  await f.ready('review')
  assert.equal((await f.service.connections.resolve()).key, key)
  assert.equal(f.records.get(INBOX), 'different-secret')
  assert.ok(!(await readFile(join(f.root, 'connections.json'), 'utf8')).includes(key))
  assert.equal(f.requests.length, 0)
})

test('模型目录可搜索、增选、保存，多连接能切换默认值并二次确认删除', async (t) => {
  const f = await fixture(t, {
    send: () => Response.json({ data: Array.from({ length: 25 }, (_, i) => ({ id: 'model-' + i })) }),
  })
  await f.service.connections.update({ ...defaults, name: 'B' })
  await f.tap('connections')
  await f.tap('manage', 1)
  await f.tap('default')
  assert.equal((await f.service.connections.resolve()).p.name, 'B')
  await f.tap('manage', 1)
  await f.tap('discover')
  await f.ready('saveModels')
  await f.submit('filter', { keyword: 'MODEL-23' })
  assert.match(JSON.stringify(await f.view()), /model-23/)
  await f.tap('toggleModel')
  await f.tap('saveModels')
  assert.deepEqual((await f.service.connections.resolve()).p.models, ['example', 'model-23'])
  assert.equal(f.requests.length, 1)
  assert.equal(f.requests[0].options.method, 'GET')
  await f.tap('manage', 1)
  await f.tap('askRemove')
  assert.equal((await f.service.connections.list()).profiles.length, 2)
  await f.tap('remove')
  assert.equal((await f.service.connections.resolve()).p.name, defaults.name)
})

test('读取失败不写凭据，手动填模型可沿用同站暂存 Key，无需再查一次', async (t) => {
  const f = await fixture(t, {
    profile: null, caps: [], send: () => Response.json({ error: { message: '拒绝访问 ' + key } }, { status: 401 }),
  })
  await f.tap('new')
  await f.tap('preset')
  await f.submit('readModels', { name: '自定义站', base, auth: 'xkey' }, key)
  const edit = await f.ready('readModels')
  assert.match(JSON.stringify(edit), /401/)
  assert.equal(f.requests[0].options.headers['x-api-key'], key)
  assert.equal(f.records.size, 0)
  assert.equal((await f.service.connections.list()).profiles.length, 0)
  await f.tap('toggleManual')
  await f.submit('saveConnection', { models: 'image-1\nimage-2' }, '')
  await f.ready('review')
  assert.equal(f.requests.length, 1)
  const saved = await f.service.connections.resolve()
  assert.equal(saved.key, key)
  assert.equal(saved.p.name, '自定义站')
  assert.deepEqual(saved.p.models, ['image-1', 'image-2'])
})

test('临时 Key 不进入变更补丁、模型名或其他站点，取消后不沿用', async (t) => {
  const f = await fixture(t, { profile: null, send: () => Response.json({ data: [key, 'safe-id'] }) })
  await f.tap('new')
  await f.tap('preset')
  const keyField = nodes(await f.view()).find((n) => n.bind?.startsWith('data.form.apiKey_'))
  const change = await f.action('change')
  const result = await f.invoke(change, { bind: keyField.bind, value: key })
  assert.ok(!JSON.stringify(result).includes(key))
  assert.ok(!result.some((e) => e.patch))
  await f.submit('readModels', { base }, key)
  assert.match(JSON.stringify(await f.ready('toggleModel')), /safe-id/)
  await f.tap('discardModels')
  assert.ok(!JSON.stringify(await f.view()).includes(keyField.bind))
  await f.submit('readModels', { auth: 'google' }, '')
  assert.match(JSON.stringify(await f.view()), /地址或鉴权已更改/)
  await f.submit('readModels', { base: 'https://different.test/v1', auth: 'bearer' }, '')
  assert.match(JSON.stringify(await f.view()), /地址或鉴权已更改/)
  await f.tap('connections')
  await f.tap('new')
  await f.tap('preset')
  await f.submit('readModels', { base }, '')
  assert.match(JSON.stringify(await f.view()), /请填写 API Key/)
  assert.equal(f.requests.length, 1)
  assert.equal(f.records.size, 0)
})

test('原生编辑留空保留原密钥，新密钥读取模型后才确认更换', async (t) => {
  const f = await fixture(t, { send: () => Response.json({ data: ['example', 'new-id'] }) })
  await f.tap('connections')
  await f.tap('manage')
  await f.tap('edit')
  await f.submit('readModels', {}, '')
  await f.ready('toggleModel')
  assert.equal(f.requests[0].options.headers.Authorization, 'Bearer ' + key)
  await f.tap('discardModels')
  await f.submit('readModels', { base: 'https://new.test' }, 'sk-replacement')
  await f.ready('toggleModel')
  assert.equal(f.requests[1].url, 'https://new.test/v1/models')
  assert.equal(f.requests[1].options.headers.Authorization, 'Bearer sk-replacement')
  assert.equal((await f.service.connections.resolve()).key, key)
  await f.tap('toggleModel', 1)
  await f.tap('saveModels')
  await f.ready('review')
  const saved = await f.service.connections.resolve()
  assert.equal(saved.key, 'sk-replacement')
  assert.deepEqual(saved.p.models, ['example', 'new-id'])
  assert.equal(f.records.size, 1)
})

test('添加页允许无需鉴权的站点和直接手填模型，未保存前不生成图片', async (t) => {
  const f = await fixture(t, { profile: null, send: () => Response.json({ data: ['local-only'] }) })
  await f.tap('new')
  await f.tap('preset', Object.keys(providers).indexOf('relay'))
  await f.submit('readModels', { base, auth: 'none' })
  await f.ready('toggleModel')
  assert.deepEqual(f.requests[0].options.headers, {})
  await f.tap('toggleModel')
  await f.tap('saveModels')
  await f.ready('review')
  assert.equal(f.records.size, 0)
  assert.equal((await f.service.connections.resolve()).key, '')
  await f.tap('connections')
  await f.tap('new')
  await f.tap('preset')
  await f.tap('toggleManual')
  await f.submit('saveConnection', { name: '手填', models: 'manual-image' }, key)
  await f.ready('review')
  assert.equal((await f.service.connections.resolve('手填')).key, key)
  assert.equal(f.requests.length, 1)
})

const responseBody = (view) => nodes(view).find((n) => n.type === 'codeBlock')?.code

test('失败后直接看脱敏原文，历史可重开，复制和保存不请求上游，不接受自选路径或过期动作', async (t) => {
  const text = '<script>example()</script> ' + key + ' https://img.example/a?sig=test'
  const f = await fixture(t, { send: () => new Response(text, { status: 502 }) })
  await f.submit('review', { prompt: '测试失败' })
  await f.tap('submit')
  const failure = await f.ready('review')
  assert.match(JSON.stringify(failure), /查看原始响应/)
  assert.doesNotMatch(JSON.stringify(failure), /example\(\)/)
  await f.invoke(await f.action('response'), { id: '../other', stage: 'query' })
  const view = await f.view()
  const expected = text.replace(key, '[REDACTED]')
  assert.match(JSON.stringify(view), /HTTP 502/)
  assert.equal(responseBody(view), expected)
  const copy = await f.action('copyResponse')
  const [result] = await f.invoke(copy)
  assert.equal(result.copy ?? result.text, expected)
  await f.tap('responseBack')
  assert.ok(!(await f.invoke(copy)).some((r) => r.copy || r.type === 'copy'))
  await f.tap('history')
  await f.tap('detail')
  await f.tap('response')
  assert.equal(responseBody(await f.view()), expected)
  const { responses } = f.service.gallery
  const [job] = (await f.service.gallery.page()).items
  await exportResponse(responses, job, 'submit', f.root)
  const file = join(f.root, 'DSH-Image-Gen', job.id + '-submit.txt')
  assert.equal(await readFile(file, 'utf8'), expected)
  await assert.rejects(exportResponse(responses, job, 'submit', f.root), /同名/)
  await f.tap('responseBack')
  await responses.remove(job.id)
  await f.tap('response')
  const missing = await f.view()
  assert.match(JSON.stringify(missing), /丢失/)
  assert.equal(responseBody(missing), undefined)
  await f.tap('responseBack')
  assert.equal(f.requests.length, 1)
})

test('大响应分页保留跨边界的中文、表情和末页，不将正文放入详情或草稿', async (t) => {
  const text = 'a'.repeat(3071) + '🌈' + 'b'.repeat(3067) + '月末'
  const f = await fixture(t, { send: () => new Response(text, { status: 500 }) })
  await f.submit('review', { prompt: '夜空' })
  await f.tap('submit')
  await f.ready('response')
  await f.tap('response')
  const first = responseBody(await f.view())
  assert.ok(first.endsWith('🌈'))
  await f.tap('response')
  const middle = responseBody(await f.view())
  await f.tap('response', 1)
  const last = responseBody(await f.view())
  assert.equal(first + middle + last, text)
  await f.tap('response', 1)
  assert.equal(responseBody(await f.view()), first)
  await f.tap('response', 1)
  assert.equal(responseBody(await f.view()), last)
  await f.tap('responseBack')
  assert.doesNotMatch(JSON.stringify(await f.view()), /a{100}/)
  await f.tap('create')
  assert.match(JSON.stringify(await f.view()), /夜空/)
  assert.equal(f.requests.length, 1)
})

test('万相等待中断后从历史续查，整个流程只发一次付费请求', async (t) => {
  let polls = 0
  const f = await fixture(t, {
    profile: { ...defaults, kind: 'wan', models: ['wan2.7-image'] },
    send: (url, { method }) => {
      if (method === 'POST') return Response.json({ output: { task_id: 'wan-42', task_status: 'PENDING' } })
      if (!polls++) throw new Error('断开连接')
      return Response.json({ output: { task_status: 'SUCCEEDED', results: [{ url: 'data:image/png;base64,' + png }] } })
    },
  })
  await f.submit('review', { prompt: '小狗', async: 'true' })
  await f.tap('submit')
  await f.ready('review')
  await f.tap('history')
  await f.tap('detail')
  await f.tap('resume')
  await f.ready('reference')
  await f.tap('response')
  assert.match(responseBody(await f.view()), /SUCCEEDED/)
  await f.tap('response')
  assert.match(responseBody(await f.view()), /wan-42/)
  await f.tap('response')
  assert.match(responseBody(await f.view()), /SUCCEEDED/)
  assert.deepEqual(f.requests.map((r) => r.options.method), ['POST', 'GET', 'GET'])
  const [job] = (await f.service.gallery.page()).items
  assert.equal(job.task, undefined)
  assert.equal(job.pending, undefined)
  assert.equal(job.images.length, 1)
})

test('离开面板不影响后台请求，失败会留下历史，旧确认按钮无法重新提交', async (t) => {
  const gate = Promise.withResolvers()
  const started = Promise.withResolvers()
  const f = await fixture(t, {
    send() {
      started.resolve()
      return gate.promise
    },
  })
  await f.submit('review', { prompt: '海面' })
  const approval = await f.action('submit')
  await f.invoke(approval)
  await started.promise
  const [job] = (await f.service.gallery.page()).items
  assert.equal(job.pending, true)
  await f.tap('history')
  await f.invoke(approval)
  assert.equal(f.requests.length, 1)
  gate.reject(new Error('socket error'))
  await f.until((v) => JSON.stringify(v).includes('失败'))
  await f.tap('detail')
  assert.match(JSON.stringify(await f.view()), /不要重复提交/)
  assert.match(JSON.stringify(await f.view()), /没有保存原始响应/)
  assert.equal(f.requests.length, 1)
})

test('拒绝、取消、组合答案和审批服务不可用均不发请求，兼容旧宿主的单次审批', async (t) => {
  const f = await fixture(t)
  const [, tool] = definitions(f.service)
  const services = {
    userQuestions: { ask: async ({ questions: [q] }) => ({
      answers: [{ id: q.id, selected: [q.intent.approve, q.intent.reject] }],
    }) },
    approval: { request: async () => 'allowed-once' },
  }
  const exec = { agent: { ctx: { get: (name) => services[name] } } }
  const input = { prompt: '正午' }
  await assert.rejects(tool.execute(input, exec), /拒绝/)
  services.userQuestions.ask = async () => { throw Object.assign(new Error(), { code: 'ASK_CANCELLED' }) }
  await assert.rejects(tool.execute(input, exec), /拒绝/)
  services.userQuestions.ask = async () => { throw Object.assign(new Error(), { code: 'NO_PROVIDER' }) }
  delete services.approval
  await assert.rejects(tool.execute(input, exec), /未获得本次批准/)
  assert.equal(f.requests.length, 0)
  services.approval = { request: async ({ reason }) => {
    assert.ok(reason.includes(input.prompt) && reason.includes(base))
    return 'allowed-once'
  } }
  await tool.execute(input, exec)
  assert.equal(f.requests.length, 1)
})
