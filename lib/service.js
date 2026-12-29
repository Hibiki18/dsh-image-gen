import { join } from 'node:path'
import { homedir } from 'node:os'
import { profilesAt } from './profiles.js'
import { galleryAt } from './gallery.js'
import { readLocalReference } from './storage.js'
import { prepareResponse } from './responses.js'
import { transport } from './network.js'
import { compose, endpoint, validate } from './adapters.js'
import { webImage, inspect, decode, dataURL, download, extract } from './images.js'
import { check, publicError, UserError, uid, MiB, record } from './common.js'
import { GENERATE, MARK, idPattern, capabilities, labels } from './catalog.js'
import { confirmChat, hasBridge, mediaForChat } from '../mobile/chat.js'

// 部分工具调用端会补齐所有可选字段。只清理占位值，保留模型支持的 false 和 0。
export function normalizeToolInput(raw, kind, model, refs, spec) {
  const input = { ...raw }
  for (const key of ['profile', 'model', 'mask', ...Object.keys(labels)]) {
    if (input[key] === '') delete input[key]
  }
  if (!kind) return input
  const { fields } = capabilities(kind, model, refs, input, spec)
  for (const key of Object.keys(labels)) {
    if (!Object.hasOwn(fields, key) && (input[key] === false || input[key] === 0)) delete input[key]
  }
  if (input.output_compression === 0 && !['jpeg', 'webp'].includes(input.output_format))
    delete input.output_compression
  return input
}

const defaultHome = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
export function createService(
  ctx,
  { root = join(defaultHome, 'image-gen'), fetcher, pollMs, timeout = 600000, loadURL = download } = {}
) {
  const connections = profilesAt(root, ctx.credentials)
  const gallery = galleryAt(root)
  const api = transport(fetcher, pollMs)
  const previews = new Map(),
    running = new Set(),
    stop = new AbortController()
  const linked = (signal, ms) =>
    AbortSignal.any([signal, stop.signal, ms && AbortSignal.timeout(ms)].filter(Boolean))

  async function references(images, exec, signal, kind) {
    const refs = [],
      summaries = [],
      local = []
    let bytes = 0
    for (const value of images) {
      signal.throwIfAborted()
      check(typeof value === 'string', '请提供图片链接、本地图片路径或参考图编号。')
      let img, label
      if (value.startsWith('asset:')) {
        img = await gallery.image(value.slice(6))
        label = '历史图片 ' + value.slice(6, 14)
      } else if (/^attachment:[1-9]\d?$/.test(value) && exec) {
        // 附件按当前会话最近一条用户消息的图片序号读取。
        const messages = exec.agent.session.deriveMessages()
        const latest = messages.findLast((m) => m.role === 'user' && m.source?.kind === 'user')
        const index = Number(value.slice(11))
        const ref = latest?.content.filter((b) => b.type === 'image')[index - 1]?.attachment
        const attachments = exec.agent.ctx?.get?.('attachments') ?? ctx.get?.('attachments')
        check(ref && attachments?.readImage, '最近的用户消息里没有这张附件，请确认图片序号。')
        img = inspect(Buffer.from((await attachments.readImage(ref, signal)).data))
        label = '会话附件 ' + index
      } else if (exec && !/^https?:/i.test(value.trimStart())) {
        // 本机路径只对逐次审批的会话工具开放。预览和提交共用同一次读取的图片内容。
        const reference = await readLocalReference(value, signal)
        img = reference.image
        label = '本地图片 ' + reference.path
      } else if (!exec && value.startsWith('data:')) {
        img = decode(value)
        label = '本地图片'
      } else {
        const { url } = webImage(value)
        refs.push(url.href)
        summaries.push({ label: url.origin + url.pathname + (url.search ? '（含查询参数）' : '') })
        continue
      }
      if (kind === 'venice') {
        check(img.bytes.length < 25 * MiB, 'Venice 单张参考图需小于 25 MiB。')
        if (img.size) {
          const [width, height] = img.size.split('x').map(Number)
          check(width * height >= 16384 && width * height <= 33177600, 'Venice 参考图总像素应在 16384–33177600 之间。')
        }
      } else if (kind === 'grok') check(img.ext !== 'gif', 'Grok Imagine 参考图需使用 PNG、JPEG 或 WebP。')
      bytes += img.bytes.length
      check(bytes <= 45 * MiB, '本地参考图合计最多 45 MiB。')
      refs.push(dataURL(img))
      const token = uid()
      summaries.push({ label: label + ' · ' + Math.ceil(img.bytes.length / 1024) + ' KB', token })
      local.push([token, img])
    }
    return { refs, summaries, local }
  }
  async function prepare(input, exec, signal) {
    check(record(input), '请输入图片生成参数。')
    const { profile, model, images = [] } = input
    check(Array.isArray(images), '参考图应为数组。')
    const plan = await connections.resolve(exec && profile === '' ? undefined : profile, exec && model === '' ? undefined : model)
    const { p } = plan
    const spec = p.specs?.[plan.model]
    if (exec) input = normalizeToolInput(input, p.kind, plan.model, images.length, spec)
    const opts = validate(p.kind, plan.model, input, images.length, spec)
    const media = await references(input.mask ? [...images, input.mask] : images, exec, signal, p.kind)
    if (input.mask) {
      media.mask = media.refs.pop()
      const item = media.summaries.at(-1)
      item.label = '编辑蒙版 · ' + item.label
    }
    // 底图可能来自历史，实际传入顺序也可能与附件顺序不同。
    for (let i = 0; i < images.length; i++) {
      const item = media.summaries[i]
      item.label = '图 ' + (i + 1) + ' · ' + item.label
    }
    const target = p.base + endpoint(p, plan.model, images.length, opts)
    return { ...plan, opts, ...media, target }
  }
  async function approve(plan, exec, signal) {
    const approval = exec.agent?.ctx?.get?.('approval') ?? ctx.get?.('approval')
    const go = hasBridge(ctx)
    check(exec.agent && (go || typeof approval?.request === 'function'), '当前会话无法请求用户批准，未提交。', 403)
    const { prompt, ...parameters } = plan.opts
    const details = {
      name: plan.p.name,
      model: plan.model,
      target: plan.target,
      ...(plan.p.kind === 'venice' && (parameters.prompt_extend || parameters.enable_web_search)
        && { feeNotice: 'Venice 提示词增强或联网搜索可能额外收费。' }),
      parameters,
      refs: plan.summaries,
    }
    const reason = MARK + JSON.stringify(details) + '\n提示词：' + prompt
    signal.throwIfAborted()
    for (const [token, img] of plan.local) previews.set(token, img)
    try {
      const request = {
        agent: exec.agent,
        callId: exec.callId,
        toolName: GENERATE,
        reason,
        signal,
      }
      const outcome = go
        ? await confirmChat(ctx, request, details, prompt)
        : await approval.request(request)
      signal.throwIfAborted()
      check(
        outcome === 'allowed-once',
        outcome === 'rejected' ? '用户拒绝了本次生图。' : '未获得本次批准，未提交生成。',
        403
      )
    } finally {
      for (const [token] of plan.local) previews.delete(token)
    }
  }
  async function current(plan) {
    const { p, key } = await connections.resolve(plan.p.id, plan.model)
    check(p.revision === plan.p.revision && key === plan.key, '连接或密钥已变更，请重新确认。', 409)
  }
  function trackResponses(plan, job, onResponse) {
    plan.capture = async (reply) => {
      try {
        // 会话先取得脱敏正文，即使随后归档或图片处理失败也能向模型回报。
        const response = prepareResponse(reply, plan.key)
        onResponse?.(response)
        await gallery.responses.save(job, response)
        delete job.responseWarning
        await gallery.put(job)
      } catch {
        // 记录响应是辅助功能，不能因此丢弃已经付费生成的图片。
        job.responseWarning = '原始响应未能完整保存，请检查本机存储空间。'
      }
    }
  }
  async function failure(job, error) {
    let message = publicError(error)
    if (job.task) message += ' 任务 ' + job.task.id + ' 已提交，请在历史中查询，勿重新生成。'
    else if (job.pending && !job.responses?.length)
      message += ' 未能确认提交结果，请先核对服务端记录，不要重复提交。'
    if (!job.responses?.length && !job.responseWarning && !job.task && !job.pending) throw error
    delete job.pending
    job.error = message
    const failure = new UserError(message, error instanceof UserError ? error.status : 502)
    try {
      await gallery.put(job)
      if (job.responses?.length) failure.recordId = job.id
    } catch {
      failure.message += ' 历史记录写入失败。'
    }
    throw failure
  }
  async function finish(plan, job, payload, signal) {
    const data =
      payload?.binary?.bytes instanceof Buffer ? [{ binary: payload.binary }] : extract(payload, plan.opts.n)
    const images = []
    for (const item of data) {
      try {
        check(!item.failed, '上游未生成这张图片。', 502)
        const img =
          item.binary ||
          (/^https?:\/\//i.test(item.src)
            ? await loadURL(item.src, signal, plan.p.base, plan.p.kind)
            : decode(item.src))
        images.push(await gallery.save(img, img.size ?? item.size, job.directory))
      } catch (e) {
        images.push({ error: e instanceof UserError ? e.message : '图片下载或保存失败，请检查网络与目录权限。' })
      }
    }
    const saved = images.filter((i) => i.id).length
    check(saved, images[0]?.error || '没有可保存的图片，请先核对服务端记录。', 502)
    job.images = images
    delete job.pending
    delete job.task
    delete job.error
    if (saved < plan.opts.n) job.notice = '本次得到 ' + saved + ' 张，申请 ' + plan.opts.n + ' 张。'
    try {
      await gallery.put(job)
    } catch {
      job.notice = '原图已保存，写入历史失败，请及时下载。'
    }
    return job
  }
  async function generate(input, { exec, revision, signal, onResponse, mobile = false } = {}) {
    const lifetime = linked(signal ?? exec?.signal)
    const plan = await prepare(input, exec, lifetime)
    if (exec) await approve(plan, exec, lifetime)
    else check(revision === plan.p.revision, '连接已更新，请刷新后重新确认。', 409)
    lifetime.throwIfAborted()
    await current(plan)
    const timed = linked(lifetime, timeout)
    const request = await compose(plan, (ref) => (ref.startsWith('data:') ? decode(ref) : loadURL(ref, timed)))
    await current(plan)
    // 每个任务保存自己的目录快照；修改设置不搬移历史图片，也不会将一批图片拆到两个目录。
    const directory = await gallery.init()
    const time = Date.now()
    const job = {
      id: time + '-' + uid(),
      time,
      profile: plan.p.id,
      connection: plan.p.name,
      model: plan.model,
      source: exec ? 'chat' : mobile ? 'mobile' : 'sidebar',
      directory,
      opts: plan.opts,
      refCount: plan.refs.length,
      masked: !!plan.mask,
      images: [],
    }
    // Go 上可能在请求期间被系统终止。先写记录，再发一次 POST；缺少任务号时始终禁止自动重发。
    if (mobile || (exec && hasBridge(ctx))) {
      job.pending = true
      await gallery.put(job)
    }
    running.add(job.id)
    trackResponses(plan, job, onResponse)
    try {
      const data = await api.submit(plan, request, timed, async (task) => {
        job.task = { id: task, revision: plan.p.revision }
        await gallery.put(job)
      })
      return await finish(plan, job, data, timed)
    } catch (e) {
      return await failure(job, timed.reason ?? e)
    } finally {
      running.delete(job.id)
    }
  }
  async function resume(id, signal) {
    check(!running.has(id), '任务正在查询中。', 409)
    running.add(id)
    try {
      const job = await gallery.get(id)
      check(job.task, '该任务已完成。', 409)
      const plan = await connections.resolve(job.profile, job.model)
      check(plan.p.revision === job.task.revision, '服务连接已更改，请到原站查询任务。', 409)
      job.directory = await gallery.init(job.directory)
      trackResponses(plan, job)
      const timed = linked(signal, timeout)
      try {
        const data = await api.poll(plan, job.task.id, timed)
        return await finish({ ...plan, opts: job.opts }, job, data, timed)
      } catch (e) {
        return await failure(job, timed.reason ?? e)
      }
    } finally {
      running.delete(id)
    }
  }
  return {
    connections,
    gallery,
    chatMedia: (job, exec) => mediaForChat(ctx, gallery, job, exec),
    isRunning: (id) => running.has(id),
    generate,
    resume,
    async models(input, signal) {
      return api.models(await connections.forDiscovery(input), linked(signal, 15000))
    },
    preview(token) {
      check(idPattern.test(token) && previews.has(token), '审批预览已过期。', 404)
      return previews.get(token)
    },
    async remove(id) {
      check(!running.has(id), '任务进行中，请稍后操作。', 409)
      running.add(id)
      try {
        await gallery.remove(id)
      } finally {
        running.delete(id)
      }
    },
    dispose() {
      stop.abort()
      previews.clear()
    },
  }
}
