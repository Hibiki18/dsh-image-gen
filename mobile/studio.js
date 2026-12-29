import { check, MiB, publicError, uid, serialized } from '../lib/common.js'
import { setTimeout as delay } from 'node:timers/promises'
import { dataURL, inspect } from '../lib/images.js'
import { connectionDraft, connectionKey, INBOX, makeBinder, readConnection } from './config.js'
import { normalizeBase } from '../lib/profiles.js'
import { capability, generation, values } from './fields.js'
import { exportOriginal, exportResponse, thumbnailQueue } from './media.js'
import { short, studioView } from './view.js'
import { canvasFrame, registerCanvas } from './canvas.js'
import { nativeView } from './native.js'

const panel = 'studio'
const emptyPixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAEElEQVR4AQEFAPr/AP////8J+wP9o9FJCgAAAABJRU5ErkJggg=='
const refresh = () => ({ type: 'refresh', id: panel })
const toast = (value) => ({ type: 'toast', text: short(value, 40) })
const total = (s) => [...s.refs, s.mask].reduce((sum, item) => sum + (item?.image?.bytes.length ?? 0), 0)
const inputImage = (ref) => ref.image ? dataURL(ref.image) : 'asset:' + ref.id
const currentImage = (s) => s.job.images.filter((i) => i.id)[s.index]
const caption = (src) => src ? '缩略预览' : src === null ? '无法生成预览，请查看原图' : '正在加载预览…'

function resetOptions(s) {
  s.opts = { n: 1 }
}

function select(s, profile, model = profile?.models[0]) {
  if (s.profile?.revision !== profile?.revision || s.model !== model) resetOptions(s)
  s.profile = profile
  s.model = model
}

function clearKey(s) {
  clearTimeout(s.keyTimer)
  s.pendingKey = null
  s.keyField = 'apiKey_' + uid()
}

function rememberKey(s, target, value, inbox = false) {
  clearKey(s)
  // 选择更换后，即便新 Key 失效，也不能悄悄改回原凭据发请求。退出编辑后原连接不受影响。
  s.draft.hasKey = false
  const key = value.trim()
  check(/^[\x21-\x7e]{1,4096}$/.test(key), 'API Key 只能包含一行非空字符，请检查空格和换行。')
  s.pendingKey = { key, base: normalizeBase(target.base, target.kind), auth: target.auth, inbox }
  // 临时凭据只服务于这一次选模型流程。过期后禁止回退到其他密钥。
  s.keyTimer = setTimeout(() => {
    clearKey(s)
    if (s.screen === 'edit' || s.screen === 'catalog') {
      s.warning = '临时 API Key 已过期，请重新输入。'
      goTo(s, 'edit')
      s.invalidate()
    }
  }, 5 * 60000)
  s.keyTimer.unref?.()
}

function goTo(s, screen) {
  if (s.screen !== screen) s.filter = ''
  s.stamp = uid()
  s.screen = screen
  s.page = 0
  s.actions = []
  s.fields = {}
  s.pictures = {}
  s.canvasView = null
  s.response = null
  s.failedId = null
  s.pick = null
  if (!['edit', 'catalog', 'running'].includes(screen)) clearKey(s)
  if (screen !== 'review') s.plan = null
  if (screen !== 'catalog') {
    s.catalog = null
    s.candidate = null
  }
}

function publish(s) {
  const data = { form: { ...s.fields }, pictures: { ...s.pictures }, preview: s.preview || '' }
  if (!s.scope.compact) data.tabs = {
    area: s.area ?? 'create', parameters: '生成参数 · ' + (s.fields.n ?? 1) + ' 张',
  }
  if (s.scope.compact && !s.canvasView) return
  const frame = s.scope.compact ? canvasFrame(s.canvasView, s.screen, s.stamp, data) : data
  for (const emit of s.listeners) emit(frame)
  s.emitted = performance.now()
}

function initial(scope) {
  const s = {
    scope, listeners: new Set(), queue: serialized(), refs: [], opts: { n: 1 }, prompt: '',
    cursors: [], index: 0,
  }
  goTo(s, 'create')
  return s
}

function keepDraft(s, key, value) {
  if (s.screen === 'create') {
    if (key === 'prompt') s.prompt = value
    else s.opts[key] = value
  } else if (s.screen === 'edit') {
    // “保留原密钥”的站点比对必须使用已保存的地址，不使用输入框的中间值。
    s.editing[key] = value
  }
  s.fields[key] = value
}

function picked(s, bridge, event, states) {
  const request = s.pick
  s.pick = null
  if (!request || request.stamp !== s.stamp) return toast('选择已失效，请重新选图。')
  const { status, files } = event.value ?? {}
  if (status === 'cancelled') return []
  if (request.key) {
    check(s.screen === 'edit' && status === 'selected' && files?.length === 1 &&
      /\.txt$/i.test(files[0].name) && files[0].bytes <= 4100, '请选择只含密钥的 .txt 文件。')
    const value = Buffer.from(bridge.readPickedFile(files[0].handle)).toString('utf8').trim()
    rememberKey(s, { ...s.draft, ...s.editing }, value)
    goTo(s, 'edit')
    return refresh()
  }
  check(s.screen === 'create', '请重新选择图片。')
  check(status === 'selected' && Array.isArray(files) && files.length && files.length <= request.max,
    '选图失败。每次最多 4 张，单张 8 MiB，合计 16 MiB。')
  // 一次性句柄只能在回调中读取。校验完整批后才加入草稿，不保留手机路径和句柄。
  const incoming = files.map((file) => {
    const bytes = Buffer.from(bridge.readPickedFile(file.handle))
    check(bytes.length <= 8 * MiB, '单张参考图超过 8 MiB。')
    const image = inspect(bytes)
    if (request.mask) check(image.ext === 'png', '蒙版必须为 PNG 格式。')
    if (s.profile.kind === 'grok') check(image.ext !== 'gif', 'Grok 不支持 GIF 参考图。')
    return { id: uid(), name: short(file.name, 100), image }
  })
  const extra = incoming.reduce((n, r) => n + r.image.bytes.length, 0)
  check(extra <= 16 * MiB && total(s) + extra <= 24 * MiB, '本次选择超过 16 MiB 或草稿超过 24 MiB。')
  check([...states.values()].reduce((n, entry) => n + total(entry), extra) <= 48 * MiB,
    '参考图缓存已满，请先清空其他会话的参考图。')
  if (request.mask) s.mask = incoming[0]
  else s.refs.push(...incoming)
  goTo(s, 'create')
  return refresh()
}

export function installStudio(ctx, service, layout = nativeView) {
  const bridge = ctx.dshGo
  const states = new Map()
  const thumbs = thumbnailQueue()
  const bind = makeBinder(service, ctx.credentials)
  const stop = new AbortController()
  const { signal } = stop
  const stateFor = (scope) => {
    // 同一会话可同时打开兼容面板与紧凑页。两者的表单和一次性确认标识不可串用。
    const key = JSON.stringify([scope.backend ?? 'dsh', scope.sessionId ?? '', !!scope.compact])
    let s = states.get(key)
    if (!s) {
      s = initial(scope)
      s.invalidate = () => {
        if (!scope.compact) bridge.refresh(panel, scope)
        else if (s.listeners.size) void renderCanvas(scope)
      }
      states.set(key, s)
    }
    s.seen = Date.now()
    return s
  }
  const purge = () => {
    for (const [key, s] of states) {
      if (!s.running && !s.listeners.size && (Date.now() - s.seen > 15 * 60000 || states.size > 24)) {
        clearKey(s)
        states.delete(key)
      }
    }
  }
  const sweep = setInterval(purge, 60000)
  sweep.unref?.()

  async function view(scope, caps) {
    const s = stateFor(scope)
    return s.queue(async () => {
      try {
        const config = await service.connections.list()
        if (['create', 'models'].includes(s.screen)) {
          const current = config.profiles.find((p) => p.id === (s.profile?.id ?? config.defaultId))
          select(s, current, current?.models.includes(s.model) ? s.model : current?.models[0])
          if (!current) goTo(s, 'create')
        }
        if (s.screen === 'history') s.history = await service.gallery.page(s.cursors.at(-1), 6)
        if (s.screen === 'detail') s.job = await service.gallery.get(s.detailId)
        const oldForm = JSON.stringify(s.fields)
        s.fields = {}
        s.actions = []
        s.pictures = {}
        s.preview = ''
        const stamp = s.stamp
        const pic = (id, large = false, ref) => {
          const key = 'p' + id
          const read = () => ref?.image ?? service.gallery.image(id)
          const update = () => {
            if (s.stamp !== stamp || signal.aborted || !Object.hasOwn(s.pictures, key)) return
            const loaded = thumbs.get(id, large, read, update)
            if (large) s.preview = caption(loaded)
            s.pictures[key] = loaded || emptyPixel
            publish(s)
          }
          const src = thumbs.get(id, large, read, update)
          if (large) s.preview = caption(src)
          s.pictures[key] = src || emptyPixel
          return { $: 'data.pictures.' + key }
        }
        const result = studioView(s, config, caps, service, pic)
        const oldArea = s.area
        if (scope.compact) s.canvasView = result
        else s.area = result.children[0].items.find((item) => item.icon === 'check').action.id
        // 桥接动态数据按 4 Hz 合并。已有订阅时紧接着返回新表单，会在首屏读到上个页面的值。
        // 仅在表单切换时等待这次合并窗口，普通刷新、输入和首个订阅不增加整轮延时。
        const settle = !scope.compact && s.listeners.size && (oldArea !== s.area ||
          (Object.keys(s.fields).length && oldForm !== JSON.stringify(s.fields)))
        const wait = Math.max(2, 260 - (performance.now() - (s.emitted ?? 0)))
        publish(s)
        if (settle) await delay(wait)
        return scope.compact ? result : layout(result, s.screen)
      } catch (e) {
        goTo(s, 'create')
        s.warning = publicError(e)
        const fallback = studioView(s, { profiles: [] }, caps, service, () => emptyPixel)
        if (scope.compact) s.canvasView = fallback
        else s.area = 'create'
        publish(s)
        return scope.compact ? fallback : layout(fallback, s.screen)
      }
    })
  }

  // 不让面板的三秒动作或六十秒延后效果承担生成请求。宿主继续处理，完成时只刷新原作用域。
  function start(s, label, work, done, back) {
    check(!s.running, '当前任务尚未结束，请稍候。')
    s.running = label
    goTo(s, 'running')
    const stamp = s.stamp
    const finish = (fn) => s.queue(() => {
      if (signal.aborted) return
      s.running = null
      if (s.stamp === stamp) fn()
      else if (!s.warning) s.warning = '后台任务已结束，请查看相关记录。'
      s.invalidate()
    })
    Promise.resolve().then(work).then(
      (result) => finish(() => done(result)),
      (e) => finish(() => {
        goTo(s, back)
        s.warning = publicError(e)
        if (back === 'create') s.failedId = e?.recordId
      }),
    ).catch(() => {})
    return refresh()
  }

  function showJob(s, job) {
    s.detailId = job.id
    s.index = 0
    goTo(s, 'detail')
  }

  async function openEditor(s, draft) {
    clearKey(s)
    s.draft = draft
    s.editing = {}
    s.manual = false
    s.hasInbox = false
    try {
      s.hasInbox = !!(await ctx.credentials.describe?.(INBOX))?.configured
    } catch {
      // 某些主机没有插件凭据设置，直接输入不依赖该能力。
    }
    goTo(s, 'edit')
    return refresh()
  }

  function saveConnection(s, draft) {
    const original = s.draft, source = s.pendingKey
    return start(s, '正在保存连接', () => bind(original, draft, signal, source), (result) => {
      s.profile = { id: result.id }
      s.warning = result.warning
      goTo(s, 'create')
    }, 'edit')
  }

  function submitConnection(s, raw) {
    // 私密字段不注册 onChange，也不进入通用表单状态。轮换绑定，使返回编辑时旧输入失效。
    const bind = 'data.form.' + s.keyField
    const { [bind]: entered = '', ...ordinary } = raw ?? {}
    s.keyField = 'apiKey_' + uid()
    check(typeof entered === 'string', '请检查 API Key。')
    if (entered.trim()) {
      clearKey(s)
      s.draft.hasKey = false
    }
    const form = values(s, ordinary)
    s.editing = { ...s.editing, ...form }
    const p = readConnection(s.draft, form, s.manual)
    if (p.auth === 'none') clearKey(s)
    else if (entered.trim()) rememberKey(s, p, entered)
    const key = connectionKey(s.draft, p, s.pendingKey)
    if (s.manual) return saveConnection(s, p)
    const pending = s.pendingKey
    return start(s, '正在读取模型列表', async () => {
      if (pending?.inbox)
        check((await ctx.credentials.resolve(INBOX))?.value === key, '待用密钥已变化，请重新选择。')
      // 目录请求只使用当前表单的快照，不把密钥或未保存的连接写进配置文件。
      return service.models({ draft: { ...p, key } }, signal)
    }, (result) => {
      const catalog = Array.isArray(result) ? { models: result } : result
      s.candidate = p
      s.catalog = catalog
      s.selected = p.models.filter((id) => catalog.models.includes(id))
      goTo(s, 'catalog')
    }, 'edit')
  }

  async function run(s, event) {
    const { action, value } = event
    if (action === 'picked') return picked(s, bridge, event, states)
    if (!s.scope.compact && action === 'navigate') {
      if (value?.stamp !== s.stamp || value.bind !== 'data.tabs.area' ||
        !['create', 'history', 'connections'].includes(value.value)) return refresh()
      if (value.value === 'history') s.cursors = []
      s.warning = ''
      goTo(s, value.value)
      return refresh()
    }
    const target = s.actions[value?.index]
    if (!target || target.id !== action || value?.stamp !== s.stamp) return refresh()
    const args = target.args
    if (s.scope.compact && value.draft && ['edit', 'create'].includes(s.screen)) {
      // Canvas 输入时不调用桥接。打开选择器或切页前，只同步当前页面已声明的非密钥字段。
      for (const [name, v] of Object.entries(values(s, value.draft))) keepDraft(s, name, v)
    }
    if (action === 'change') {
      const changed = values(s, { [value.bind]: value.value })
      const [[key, v]] = Object.entries(changed)
      keepDraft(s, key, v)
      if (s.screen === 'edit' && key === 'auth') {
        if (v === 'none') clearKey(s)
        return refresh()
      }
      return { patch: { form: changed, ...(key === 'n' && { tabs: { parameters: '生成参数 · ' + v + ' 张' } }) } }
    }
    s.warning = ''
    const to = (screen) => { goTo(s, screen); return refresh() }
    const profile = async (id) => {
      const p = (await service.connections.list()).profiles.find((p) => p.id === id)
      check(p, '找不到连接，请刷新。')
      return p
    }
    switch (action) {
      case 'refresh': return refresh()
      case 'web': return { type: 'open', page: action }
      case 'new': case 'profiles': case 'connections': case 'create': case 'models': return to(action)
      case 'history': s.cursors = []; return to('history')
      case 'next': s.cursors.push(s.history.next); return to('history')
      case 'prev': s.cursors.pop(); return to('history')
      case 'page': {
        const result = to(s.screen)
        s.page = args.index
        return result
      }
      case 'select': select(s, await profile(args.id)); return to('models')
      case 'model': select(s, s.profile, args.model); return to('create')
      case 'filter': {
        s.filter = short(values(s, value.values).keyword ?? '', 100).trim()
        return to(s.screen)
      }
      case 'sequence': s.opts.sequential = !s.opts.sequential; return to('create')
      case 'pick': case 'pickMask': {
        const mask = action === 'pickMask'
        const max = mask ? 1 : Math.min(4, Math.min(8, capability(s).maxRefs) - s.refs.length)
        check(max > 0, '已达到参考图上限。')
        s.pick = { stamp: s.stamp, max, mask }
        return { type: 'pickImage', action: 'picked', maxFiles: max }
      }
      case 'clearRefs': s.refs = []; s.mask = null; return to('create')
      case 'drop':
        if (s.refs[0]?.id === args.id) s.mask = null
        s.refs = s.refs.filter((r) => r.id !== args.id)
        if (s.mask?.id === args.id || !s.refs.length) s.mask = null
        return to('create')
      case 'review': {
        const form = values(s, value.values)
        for (const [k, v] of Object.entries(form)) keepDraft(s, k, v)
        s.plan = generation(s, form)
        check(!s.running, '当前任务尚未结束，请稍候。')
        return to('review')
      }
      case 'submit': {
        // 只有当前核对页上的按钮能消费这次快照。先使快照失效，再开始异步访问上游。
        const input = { ...s.plan, images: s.refs.map(inputImage), ...(s.mask && { mask: inputImage(s.mask) }) }
        const revision = s.profile.revision
        return start(s, '正在生成 · ' + input.n + ' 张',
          () => service.generate(input, { revision, mobile: true, signal }), (job) => showJob(s, job), 'create')
      }
      case 'detail': showJob(s, { id: args.id }); return refresh()
      case 'response': {
        // 只接受当前页面由引擎登记的记录和阶段，正文不经客户端参数回传。
        const job = await service.gallery.get(args.id)
        const stage = args.stage ?? job.responses?.at(-1)?.stage
        const info = job.responses?.find((r) => r.stage === stage)
        check(info, '这条记录没有可用的原始响应。')
        const index = args.time === info.time ? args.index : 0
        let page
        try {
          page = await service.gallery.responses.readPage(job, stage, index)
        } catch (e) {
          page = { info, error: publicError(e) }
        }
        if (s.screen === 'create') s.index = 0
        s.detailId = job.id
        s.job = job
        goTo(s, 'response')
        s.response = page
        return refresh()
      }
      case 'responseBack': return to('detail')
      case 'copyResponse': return { copy: s.response.code }
      case 'downloadResponse': {
        const { stage, time } = s.response.info
        const job = await service.gallery.get(s.detailId)
        check(job.responses?.some((r) => r.stage === stage && r.time === time), '响应已变化，请重新打开。')
        await exportResponse(service.gallery.responses, job, stage)
        return toast('完整响应已保存到 Download/DSH-Image-Gen')
      }
      case 'image': {
        const n = s.job.images.filter((i) => i.id).length
        s.index = (s.index + args.step + n) % n
        return to('detail')
      }
      case 'resume': {
        const id = s.job.id
        return start(s, '正在查询已提交的任务', () => service.resume(id, signal), (job) => showJob(s, job), 'detail')
      }
      case 'reference': {
        const { id, name } = currentImage(s)
        check(!s.refs.some((r) => r.id === id), '这张图已经在参考图中。')
        check(s.refs.length < 8, '手机面板最多添加 8 张参考图。')
        s.refs.push({ id, name })
        return to('create')
      }
      case 'reuse': {
        const p = await profile(s.job.profile)
        check(p.models.includes(s.job.model), '原模型已从连接移除。')
        select(s, p, s.job.model)
        const { prompt, ...opts } = s.job.opts
        s.prompt = prompt
        s.opts = opts
        s.refs = []
        s.mask = null
        if (s.job.refCount || s.job.masked) s.warning = '已复用参数，请重新选择参考图和蒙版。'
        return to('create')
      }
      case 'copy':
        check([...s.job.opts.prompt].length <= 8000, '提示词太长，请在网页版复制。')
        return { copy: s.job.opts.prompt }
      case 'attach': case 'download': {
        const { id, name } = currentImage(s)
        const image = await service.gallery.image(id)
        if (action === 'download') {
          await exportOriginal(id, image)
          return toast('原图已保存到 Download/DSH-Image-Gen')
        }
        check(image.bytes.length <= 8 * MiB, '原图超过 8 MiB，请直接下载。')
        const src = bridge.stageAttachment({ name, body: image.bytes, mediaType: image.mime })
        return { type: 'attach', src, name, mediaType: image.mime }
      }
      case 'preset': return openEditor(s, connectionDraft(args.kind))
      case 'manage': {
        const p = await profile(args.id)
        s.draft = connectionDraft(p.kind, p)
        return to('manage')
      }
      case 'edit': return openEditor(s, s.draft)
      case 'toggleManual':
        s.manual = !s.manual
        return to('edit')
      case 'useInbox': {
        const key = (await ctx.credentials.resolve(INBOX))?.value
        check(key, '没有待用密钥，请直接填写 API Key。')
        rememberKey(s, { ...s.draft, ...s.editing }, key, true)
        return to('edit')
      }
      case 'pickKey':
        s.pick = { key: true, stamp: s.stamp }
        return { type: 'pickFile', action: 'picked', maxFiles: 1 }
      case 'readModels': case 'saveConnection': return submitConnection(s, value.values)
      case 'default': case 'remove': {
        const { id, revision } = s.draft
        await service.connections.update({ action, id, revision })
        if (action === 'remove' && s.profile?.id === id) select(s, undefined)
        return [to('connections'), toast(action === 'remove' ? '连接已删除' : '已设为默认连接')]
      }
      case 'askRemove': return to('remove')
      case 'discover': {
        const p = s.draft
        return start(s, '正在读取模型目录', async () => {
          const current = await profile(p.id)
          check(current.revision === p.revision, '连接已更新，请重新打开。')
          return service.models({ draft: p }, signal)
        }, (result) => {
          s.catalog = Array.isArray(result) ? { models: [...new Set([...p.models, ...result])] } : result
          s.selected = p.models.filter((m) => s.catalog.models.includes(m))
          goTo(s, 'catalog')
        }, 'manage')
      }
      case 'toggleModel': {
        const m = args.model
        if (s.selected.includes(m)) s.selected = s.selected.filter((v) => v !== m)
        else {
          check(s.selected.length < 100, '最多保存 100 个模型。')
          s.selected.push(m)
        }
        return refresh()
      }
      case 'saveModels':
        check(s.selected.length, '请至少选择一个模型。')
        if (s.candidate) {
          const draft = { ...s.candidate, models: s.selected, specs: s.catalog.specs }
          s.editing.models = s.selected.join('\n')
          return saveConnection(s, draft)
        }
        await service.connections.update({ ...s.draft, action: 'save', models: s.selected, specs: s.catalog.specs })
        return to('connections')
      case 'discardModels': return to(s.candidate ? 'edit' : 'manage')
    }
  }

  const handle = (scope, event) => {
    const s = stateFor(scope)
    return s.queue(async () => {
      try {
        if (signal.aborted || event.signal?.aborted) return []
        return await run(s, event)
      } catch (e) {
        s.warning = publicError(e)
        return [refresh(), toast(s.warning)]
      }
    })
  }
  function subscribe(scope, emit) {
    const s = stateFor(scope)
    s.listeners.add(emit)
    publish(s)
    return () => s.listeners.delete(emit)
  }
  async function renderCanvas(scope) {
    if (signal.aborted) return
    try {
      await view(scope, { features: ['files', 'attach'] })
    } catch {
      if (signal.aborted) return
      for (const emit of stateFor(scope).listeners) emit({ error: '无法加载图片创作，请重试或改用原生面板。' })
    }
  }
  bridge.panel(panel, { view, data: subscribe, actions: { picked: handle } })
  bridge.on(panel, handle)
  registerCanvas(bridge, { subscribe, handle, render: renderCanvas })
  return () => {
    stop.abort()
    clearInterval(sweep)
    for (const s of states.values()) clearKey(s)
    states.clear()
    thumbs.dispose()
  }
}
