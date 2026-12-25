import { setTimeout as wait } from 'node:timers/promises'
import { check, MiB, UserError } from './common.js'
import { bounded, inspect } from './images.js'
import { veniceSpec } from './venice.js'
import { modelPattern } from './catalog.js'

function headers(p, key) {
  if (p.auth === 'none') return {}
  if (p.auth === 'google') return { 'x-goog-api-key': key }
  if (p.auth === 'key') return { 'api-key': key }
  if (p.auth === 'xkey') return { 'x-api-key': key }
  return { Authorization: 'Bearer ' + key }
}
function failure(payload, status, key) {
  const detail =
    payload?.error?.message ??
    payload?.base_resp?.status_msg ??
    payload?.output?.message ??
    payload?.message ??
    payload?.error
  // 历史和侧栏使用简短错误摘要，会话工具另附脱敏后的接口原文。
  const message =
    typeof detail === 'string'
      ? detail
          .replaceAll(key || '\0', '…')
          .replace(/(?:https?:\/\/|data:|Bearer\s+|sk-)\S+/gi, '…')
          .replace(/[\w+/=-]{48,}/g, '…')
          .slice(0, 240)
      : ''
  throw new UserError(
    '图片接口' +
      (status >= 400 ? '（HTTP ' + status + '）' : '返回错误') +
      ' ' +
      (message || '请核对密钥、模型和请求参数。'),
    502
  )
}

export function transport(fetcher = fetch, pollMs = 3000) {
  async function call(plan, url, signal, request, limit = 96 * MiB) {
    const { p, key } = plan
    signal.throwIfAborted()
    const h = headers(p, key)
    if (request?.asyncTask) h['X-DashScope-Async'] = 'enable'
    if (typeof request?.body === 'string') h['Content-Type'] = 'application/json'
    const response = await fetcher(url, {
      method: request ? 'POST' : 'GET',
      body: request?.body,
      signal,
      headers: h,
      redirect: 'error',
    })
    const buffer = await bounded(response.body ?? [], response.ok || plan.capture ? limit : 256 * 1024)
    const type = response.headers.get('content-type') ?? ''
    // 解析和下载之前就记录响应，授权错误、非 JSON 响应和失败的 CDN 链接都能在本机查看。
    await plan.capture?.({ stage: request ? 'submit' : 'query', status: response.status, bytes: buffer, type })
    if (response.ok && type.startsWith('image/')) return { binary: inspect(buffer) }
    let payload
    const text = buffer.toString('utf8').trim()
    try {
      payload = JSON.parse(text)
    } catch {
      if (response.ok && /^(data:image\/|iVBOR|\/9j\/|UklGR|R0lGOD)/i.test(text)) return text
      if (!response.ok) failure(null, response.status, key)
      throw new UserError('未收到 JSON 或图片，请检查接口地址是否指向 API。', 502)
    }
    if (
      !response.ok ||
      payload?.error ||
      Number(payload?.base_resp?.status_code) ||
      (payload?.code &&
        ![200, '200', '0', 'OK', 'Success'].includes(payload.code) &&
        !payload.data &&
        !payload.output)
    ) {
      failure(payload, response.status, key)
    }
    return payload
  }
  async function models(plan, signal) {
    if (plan.p.kind === 'venice') {
      // 两个目录都读取成功才替换快照，防止刷新时因单个接口失败丢失整类模型。
      const groups = await Promise.all(
        ['image', 'inpaint'].map(async (type) => {
          const data = await call(plan, plan.p.base + '/models?type=' + type, signal, undefined, 6 * MiB)
          check(Array.isArray(data?.data), 'Venice 模型目录格式不正确。', 502)
          const entries = []
          for (const item of data.data) {
            const id = item?.id
            if (item?.type !== type || typeof id !== 'string' || !modelPattern.test(id) || id.includes('..'))
              continue
            const spec = veniceSpec(type, item.model_spec)
            if (spec) entries.push([id, spec])
          }
          return entries
        })
      )
      const specs = Object.fromEntries(groups.flat())
      const models = Object.keys(specs)
      check(models.length, 'Venice 未返回可用的图片模型。', 502)
      return { models, specs }
    }
    const data = await call(plan, plan.p.base + '/models', signal, undefined, 6 * MiB)
    const records = data?.data ?? data?.models ?? data
    check(Array.isArray(records), '该站未返回模型列表，可直接填写模型 ID。', 502)
    const ids = records
      .map((item) => (typeof item === 'string' ? item : (item?.id ?? item?.name?.replace(/^models\//, ''))))
      .filter((id) => typeof id === 'string' && modelPattern.test(id))
    check(ids.length, '该站未返回可选模型，可直接填写模型 ID。', 502)
    return [...new Set(ids)].slice(0, 2000)
  }
  async function poll(plan, id, signal) {
    check(/^[\w-]{1,160}$/.test(id), '任务编号无效。')
    const url = plan.p.base + '/tasks/' + id
    for (;;) {
      const data = await call(plan, url, signal)
      const state = data?.output?.task_status
      if (state === 'SUCCEEDED') return data
      if (['FAILED', 'CANCELED', 'CANCELLED', 'UNKNOWN', 'EXPIRED'].includes(state)) failure(data, 200, plan.key)
      check(['PENDING', 'RUNNING', 'QUEUED', 'SUSPENDED'].includes(state), '任务状态无法识别，请稍后查询。', 502)
      await wait(pollMs, undefined, { signal })
    }
  }
  async function submit(plan, request, signal, remember) {
    // 生成只发送一次。异步返回后持久化任务号，等待中断也只能 GET 续查。
    const data = await call(plan, request.url, signal, request)
    const id = data?.output?.task_id
    if (plan.p.kind !== 'wan' || !id || data.output.task_status === 'SUCCEEDED') return data
    check(typeof id === 'string' && /^[\w-]{1,160}$/.test(id), '上游任务编号无效。', 502)
    await remember(id)
    await wait(pollMs, undefined, { signal })
    return poll(plan, id, signal)
  }
  return { models, submit, poll }
}
