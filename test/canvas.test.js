import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { setTimeout as wait } from 'node:timers/promises'
import { createService } from '../lib/service.js'
import { canvasFrame } from '../mobile/canvas.js'
import { installStudio } from '../mobile/studio.js'
import { compactView } from '../ui/go/layout.js'

const sdk = process.env.DSH_GO_SDK
const kit = sdk && await import(pathToFileURL(resolve(sdk, 'lib/testing.js')))
const dir = resolve(import.meta.dirname, '..')
const walk = (obj) => obj && typeof obj === 'object' ? [obj, ...Object.values(obj).flatMap(walk)] : []
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAEElEQVR4AQEFAPr/AP////8J+wP9o9FJCgAAAABJRU5ErkJggg=='
const scope = { sessionId: 'compact-test' }

test('生图只打开原生面板，画布为独立可选入口，生产脚本不打入模拟服务', async () => {
  const { files, dshGo } = JSON.parse(await readFile(join(dir, 'package.json')))
  const [canvas] = dshGo.contributes.canvases
  assert.ok(dshGo.capabilities.includes('canvas'))
  assert.ok(files.includes(canvas.root))
  assert.equal(dshGo.contributes['composer.actions'][0].effect.page, 'panel:studio')
  assert.equal(canvas.fallbackPanel, 'studio')
  assert.deepEqual(canvas.placement, ['features'])
  assert.ok(dshGo.contributes.panels.some((p) => p.id === canvas.fallbackPanel))
  const asset = (path) => readFile(join(dir, canvas.root, path), 'utf8')
  const html = await asset(canvas.entry)
  assert.match(html, /<script src="app.js" defer><\/script>/)
  assert.match(html, /href="app.css"/)
  assert.match(await asset('app.css'), /\.reference-row/)
  const js = await asset('app.js')
  assert.ok(html.indexOf('src="start.js"') > 0 && html.indexOf('src="start.js"') < html.indexOf('href="app.css"'))
  assert.match(await asset('start.js'), /dshCanvas/)
  assert.match(js, /startImageStudio/)
  assert.match(js, /password/)
  assert.doesNotMatch(js, /createHost\(|sk-fixture|api\.demo\.cc|landscape\(|fetch\(|输入 demo 试用/)
})

test('画布状态按 32 KiB 限制裁剪缩略图，始终保留表单、动作和绑定', () => {
  const text = '图'.repeat(600)
  const view = { type: 'textField', bind: 'data.form.prompt', value: text, onChange: { id: 'change' } }
  const pictures = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['p' + i, 'a'.repeat(3000)]))
  const frame = canvasFrame(view, 'create', 'snapshot', { form: { prompt: text }, pictures })
  assert.ok(Buffer.byteLength(JSON.stringify(frame)) <= 32768)
  assert.equal(frame.form.prompt, text)
  assert.equal(frame.view.bind, view.bind)
  assert.equal(frame.view.value, undefined)
  assert.ok(Object.keys(frame.pictures).length > 0 && Object.keys(frame.pictures).length < 12)
})

test('画布延迟提供通道，丢失首次 ready 后能恢复，收到 init 后停止重试且不自动调用任何操作', async () => {
  const source = await readFile(join(dir, 'canvas/start.js'), 'utf8')
  const status = {}, classic = {}, scheduled = new Map(), actions = []
  let init, patch, tries = 0, calls = 0, next = 1
  const window = {}
  runInNewContext(source, {
    window, document: { getElementById: (id) => id === 'studio' ? status : classic },
    setTimeout(fn, ms) { scheduled.set(++next, { fn, ms }); return next },
    clearTimeout(id) { scheduled.delete(id) },
  })
  function tick() {
    const entry = [...scheduled].find(([, t]) => t.ms === 180)
    assert.ok(entry)
    scheduled.delete(entry[0])
    entry[1].fn()
  }
  tick()
  window.dshCanvas = {
    onInit(fn) { init = fn }, onPatch(fn) { patch = fn }, onTheme() {},
    ready() { if (++tries === 3) init({ data: 'initial' }) },
    async invoke(id) { actions.push(id) },
  }
  tick()
  tick()
  tick()
  patch({ data: 'latest' })
  window.startImageStudio((api, _, data) => {
    assert.equal(api, window.dshCanvas)
    assert.equal(data, 'latest')
    calls++
  })
  assert.equal(calls, 1)
  assert.equal(scheduled.size, 0)
  assert.deepEqual(actions, [])
  classic.onclick()
  assert.deepEqual(actions, ['classic'])
})

test('紧凑页订阅、密钥只提交一次、选图保留草稿、跨面板不能消费确认、重复提交只请求一次', async (t) => {
  const root = await mkdtemp(join(import.meta.dirname, '.ig-test-'))
  const stored = new Map(), calls = [], history = []
  const key = 'sk-canvas-not-a-real-key'
  const credentials = {
    set: async (ref, value) => stored.set(ref, value),
    resolve: async (ref) => ({ value: stored.get(ref) }),
    unset: async (ref) => stored.delete(ref),
  }
  const host = kit && kit.createTestHost({ dir, services: { credentials }, caps: { features: ['canvas', 'attach', 'files'] } })
  const handlers = {}, panels = {}
  const bridge = host?.dshGo ?? {
    panel(id, def) { panels[id] = def },
    canvas(id, def) { panels[id] = def },
    on(id, fn) { handlers[id] = fn },
    refresh() {},
  }
  bridge.readPickedFile = () => Buffer.from(png, 'base64')
  const ctx = { credentials, dshGo: bridge }
  const service = createService(ctx, { root, fetcher: async (url, options) => {
    calls.push({ url, options })
    return Response.json({ data: options.method === 'GET' ? [{ id: 'grok-imagine-image-2.0' }] : [{ b64_json: png }] })
  } })
  const dispose = installStudio(ctx, service)
  const feed = host ? host.subscribe('compact', scope) : {
    history, stop: panels.compact.data(scope, (data) => history.push(data)),
  }
  t.after(async () => {
    feed.stop()
    dispose()
    host?.dispose()
    service.dispose()
    await rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  })
  const frame = () => feed.history.at(-1)
  async function screen(id) {
    for (let i = 0; i < 200 && frame()?.screen !== id; i++) await wait(15)
    assert.equal(frame()?.screen, id)
    assert.ok(!JSON.stringify(feed.history).includes(key))
    return frame()
  }
  const action = (id, index = 0) => {
    const a = walk(frame().view).filter((n) => n.id === id && n.args)[index]
    assert.ok(a, id)
    return a
  }
  const invoke = async (a, extra = {}, panel = 'compact') => {
    const event = { surface: panel === 'compact' ? 'canvas' : 'panel', action: a.id,
      value: { ...a.args, ...extra }, scope, userGesture: true }
    if (!host) return handlers[panel](scope, event)
    const result = await host.invoke(panel, event)
    assert.deepEqual(result.issues, [])
    return result.effects
  }
  const values = (extra) => ({ values: Object.fromEntries(Object.entries({ ...frame().form, ...extra })
    .map(([k, v]) => ['data.form.' + k, v])) })
  await screen('create')
  await invoke(action('connections'))
  await invoke(action('new'))
  await invoke(action('preset', 6))
  const edit = await screen('edit')
  const keyField = walk(edit.view).find((n) => n.bind?.startsWith('data.form.apiKey_'))
  assert.ok(keyField && !keyField.onChange)
  const submit = values({})
  submit.values[keyField.bind] = key
  await invoke(action('readModels'), submit)
  await screen('catalog')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].options.headers.Authorization, 'Bearer ' + key)
  assert.equal(stored.size, 0)
  await invoke(action('toggleModel'))
  await invoke(action('saveModels'))
  const studio = await screen('create')
  assert.equal(stored.size, 1)
  assert.ok(walk(compactView(studio.view, studio.form)).some((n) => n.type === 'referenceRow'))
  const [pick] = await invoke(action('pick'), { draft: { 'data.form.prompt': '保留构图', 'data.form.n': 2 } })
  assert.equal(pick.type, 'pickImage')
  await invoke({ id: 'picked' }, { status: 'selected', files: [{ handle: 'test', name: 'sample.png' }] })
  assert.equal(frame().form.prompt, '保留构图')
  assert.equal(frame().form.n, 2)
  await invoke(action('review'), values({}))
  await screen('review')
  const approved = action('submit')
  await invoke(approved, {}, 'studio')
  assert.equal(calls.length, 1)
  await Promise.all([invoke(approved), invoke(approved)])
  await screen('detail')
  assert.equal(calls.length, 2)
  assert.match(calls[1].url, /images\/edits$/)
  assert.equal(JSON.parse(calls[1].options.body).n, 2)
  assert.equal(JSON.parse(calls[1].options.body).prompt, '保留构图')
  assert.doesNotMatch(JSON.stringify(frame().view), /b64_json/)
  await invoke(action('response'))
  const raw = await screen('response')
  const layout = compactView(raw.view, raw.form)
  assert.equal(layout.scene, 'response')
  const body = layout.children.find((n) => n.type === 'codeBlock').code
  assert.equal(JSON.parse(body).data[0].b64_json, png)
  assert.ok(Buffer.byteLength(JSON.stringify(raw)) <= 32768)
  const [copy] = await invoke(action('copyResponse'))
  assert.equal(copy.copy ?? copy.text, body)
  await invoke(action('responseBack'))
  await screen('detail')
  assert.equal(calls.length, 2)
  assert.doesNotMatch(JSON.stringify(frame()), /b64_json/)
  if (host) {
    assert.deepEqual(feed.errors, [])
    assert.deepEqual(host.violations, [])
    assert.equal((await invoke({ id: 'classic' }))[0].page, 'panel:studio')
  }
})
