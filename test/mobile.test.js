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
import { exportOriginal } from '../mobile/media.js'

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
  const tap = async (id, index = 0) => invoke(await action(id, index))
  const submit = async (id, override) => {
    const act = await action(id)
    return invoke(act, { values: valueMap({ ...data.form, ...override }) })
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

test('原生配置只写凭据，明确绑定到核对过的地址，不把密钥放入面板和连接文件', async (t) => {
  const f = await fixture(t, { profile: null })
  assert.throws(() => Config({ mobile: { apiKey: key } }))
  await f.tap('new')
  await f.tap('preset', Object.keys(providers).indexOf('grok'))
  await f.submit('checkConnection', { name: 'Grok 主站' })
  await f.tap('save')
  await f.ready('save')
  assert.equal((await f.service.connections.list()).profiles.length, 0)
  f.records.set(INBOX, key)
  await f.tap('reloadKey')
  await f.tap('save')
  await f.ready('review')
  assert.equal(f.records.has(INBOX), false)
  assert.ok(!(await readFile(join(f.root, 'connections.json'), 'utf8')).includes(key))
  assert.equal((await f.service.connections.resolve()).key, key)
  await f.tap('connections')
  await f.tap('manage')
  await f.tap('edit')
  await f.submit('checkConnection', { base })
  assert.match(JSON.stringify(await f.view()), /更改地址/)
  assert.equal((await f.service.connections.resolve()).p.base, providers.grok.base)
  assert.equal(f.requests.length, 0)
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

test('绑定前密钥变化会阻止复用，可改用一次文件导入，保存后保留其他待用密钥', async (t) => {
  const f = await fixture(t, { profile: null })
  f.records.set(INBOX, 'old-secret')
  await f.tap('new')
  await f.tap('preset')
  await f.submit('checkConnection', { name: 'OpenAI' })
  f.records.set(INBOX, 'different-secret')
  await f.tap('save')
  assert.match(JSON.stringify(await f.ready('save')), /变化/)
  assert.equal((await f.service.connections.list()).profiles.length, 0)
  const [effect] = await f.tap('pickKey')
  assert.equal(effect.type, 'pickFile')
  const picked = await f.invoke({ id: 'picked' }, {
    status: 'selected', files: [{ handle: 'secret', name: 'model.txt', bytes: 20 }],
  })
  assert.ok(!JSON.stringify(picked).includes(key))
  assert.match(JSON.stringify(await f.view()), /已读取密钥/)
  await f.tap('save')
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
