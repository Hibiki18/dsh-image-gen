import { createHash } from 'node:crypto'
import { check, MiB, UserError, publicError, record } from './common.js'
import { PREFIX } from './catalog.js'
import { bounded } from './images.js'

// DSH 0.3 先校验签名。插件的配置、主动生成和文件接口仅提供给本机登录的所有者页面。
export function localOwner(req, peer) {
  const h = req.headers
  if (
    peer?.principal?.kind !== 'owner' ||
    peer.signal?.aborted ||
    h.authorization !== undefined ||
    typeof h.cookie !== 'string' ||
    typeof h.host !== 'string' ||
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(h.host)
  )
    return false
  try {
    const tls = req.socket?.encrypted === true
    const base = new URL((tls ? 'https://' : 'http://') + h.host)
    if (h['sec-fetch-site'] && !['same-origin', 'none'].includes(h['sec-fetch-site'])) return false
    for (const key of ['origin', 'referer']) {
      if (h[key] === undefined) continue
      const url = new URL(h[key])
      if (url.username || url.password) return false
      if (url.protocol === 'dsh-app:' && url.host === 'app' && h.cookie.includes('dsh-desktop-session=')) continue
      if (url.origin !== base.origin) return false
    }
    const token =
      'dsh-auth-' +
      createHash('sha256')
        .update(tls ? base.origin : base.host)
        .digest('base64url')
    const values = h.cookie
      .split(';')
      .map((entry) => entry.trim())
      .filter((entry) => entry.startsWith(token + '=') || entry.startsWith('dsh-desktop-session='))
    if (values.length !== 1) return false
    const [name, value, extra] = values[0].split('=')
    return (
      extra === undefined && (name === token ? /^v[12]\.[\w-]+\.[\w-]+$/.test(value) : /^[\w-]{43}$/.test(value))
    )
  } catch {
    return false
  }
}
async function read(req, limit) {
  check(/^application\/json(?:$|\s*;)/i.test(req.headers['content-type'] ?? ''), '请使用 JSON。', 415)
  check(!(Number(req.headers['content-length']) > limit), '请求过大。', 413)
  const bytes = await bounded(req, limit)
  let body
  try {
    body = JSON.parse(bytes.toString('utf8'))
  } catch {}
  check(record(body), '请求格式错误。')
  return body
}

export function handlerFor(service) {
  const seen = new Map()
  return async (req, res, peer) => {
    const lifetime = new AbortController()
    const cancel = () => lifetime.abort()
    const signal = lifetime.signal
    res.once('close', cancel)
    function send(value, status = 200, mime = 'application/json; charset=utf-8') {
      if (res.destroyed || res.writableEnded) return
      const body = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value))
      res.writeHead(status, {
        'content-type': mime,
        'content-length': body.length,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'cross-origin-resource-policy': 'same-origin',
      })
      res.end(req.method === 'HEAD' ? undefined : body)
    }
    try {
      check(localOwner(req, peer), '请从本机已登录的 DSH 页面操作。', 403)
      const url = new URL(req.url, 'http://localhost')
      check(url.pathname.startsWith(PREFIX + '/'), '接口不存在。', 404)
      const path = url.pathname.slice(PREFIX.length + 1)
      if (req.method === 'GET' || req.method === 'HEAD') {
        const media = /^(media|preview)\/([a-f0-9]{32})$/.exec(path)
        if (media) {
          const img = media[1] === 'media' ? await service.gallery.image(media[2]) : service.preview(media[2])
          return send(img.bytes, 200, img.mime)
        }
        const raw = /^responses\/(\d{13}-[a-f0-9]{32})(?:\/(submit|query))?$/.exec(path)
        if (raw) {
          const job = await service.gallery.get(raw[1])
          if (!raw[2]) return send({ responses: job.responses ?? [] })
          const { info, body } = await service.gallery.responses.read(job, raw[2])
          // 上游可能返回 HTML 或其他主动内容。永远作为附件交付，查看器仅以文本呈现。
          const ext = info.binary && /^image\/(png|jpeg|webp|gif)$/.test(info.type) ? info.type.slice(6) : 'txt'
          res.setHeader(
            'Content-Disposition',
            'attachment; filename="image-gen-' + job.id + '-' + raw[2] + '.' + ext + '"'
          )
          res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
          return send(body, 200, 'application/octet-stream')
        }
        if (path === 'config')
          return send({ ...(await service.connections.list()), ...(await service.gallery.settings()) })
        if (path === 'storage') return send(await service.gallery.settings())
        if (path === 'history') return send(await service.gallery.page(url.searchParams.get('cursor')))
      } else if (req.method === 'POST') {
        const body = await read(req, path === 'generate' ? 64 * MiB : 96 * 1024)
        switch (path) {
          case 'config':
            return send(await service.connections.update(body))
          case 'storage':
            return send(await service.gallery.setDirectory(body.directory))
          case 'models': {
            const result = await service.models(body, signal)
            return send(Array.isArray(result) ? { models: result } : result)
          }
          case 'resume':
            return send(await service.resume(body.id, signal))
          case 'remove':
            await service.remove(body.id)
            return send({ ok: true })
          case 'generate': {
            const { requestId, input, revision } = body
            check(typeof requestId === 'string' && /^[a-f0-9-]{36}$/.test(requestId), '缺少提交编号。')
            const now = Date.now()
            for (const [id, expires] of seen) if (expires <= now) seen.delete(id)
            check(!seen.has(requestId), '本次请求已提交。', 409)
            seen.set(requestId, now + 15 * 60000)
            return send(await service.generate(input, { revision, signal }))
          }
        }
      }
      throw new UserError('接口不存在。', 404)
    } catch (e) {
      send(
        { error: publicError(e), ...(e instanceof UserError && e.recordId && { recordId: e.recordId }) },
        e instanceof UserError ? e.status : 500
      )
    } finally {
      res.off('close', cancel)
    }
  }
}
