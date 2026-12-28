import { BlockList, isIP } from 'node:net'
import { lookup } from 'node:dns/promises'
import { get as httpGet } from 'node:http'
import { get as httpsGet } from 'node:https'
import { request as proxyRequest } from 'undici'
import { check, loopback, parseURL, MiB } from './common.js'
import { withWindowsProxy } from './windows-proxy.js'

const max = 32 * MiB
export function inspect(bytes) {
  check(bytes.length <= max, '单张图片超过 32 MiB。')
  let ext
  if (
    bytes.length >= 33 &&
    bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
    bytes.toString('ascii', 12, 16) === 'IHDR'
  )
    ext = 'png'
  else if (bytes.length >= 12 && bytes.subarray(0, 3).toString('hex') === 'ffd8ff') ext = 'jpg'
  else if (
    bytes.length >= 20 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  )
    ext = 'webp'
  else if (bytes.length >= 13 && /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) ext = 'gif'
  check(ext, '未识别到 PNG、JPEG、WebP 或 GIF 图片。')
  if (ext === 'png') {
    check(
      bytes.length >= 45 && bytes.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND',
      'PNG 图片未下载完整。'
    )
  }
  if (ext === 'jpg') check(bytes.lastIndexOf(Buffer.from([255, 217])) > 1, 'JPEG 图片未下载完整。')
  if (ext === 'webp') check(bytes.readUInt32LE(4) + 8 <= bytes.length, 'WebP 图片未下载完整。')
  const size = ext === 'png' ? bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20) : undefined
  return { bytes, ext, size, mime: 'image/' + (ext === 'jpg' ? 'jpeg' : ext) }
}

export function decode(value) {
  check(typeof value === 'string' && value.length <= 48 * MiB, '图片编码无效或过长。')
  const raw = value
    .replace(/^data:image\/(?:png|jpg|jpeg|webp|gif);base64,/i, '')
    .replace(/\s/g, '')
    .replaceAll('-', '+')
    .replaceAll('_', '/')
  check(
    raw.length &&
      raw.length % 4 !== 1 &&
      /^[a-zA-Z0-9+/]+={0,2}$/.test(raw) &&
      (!raw.includes('=') || raw.length % 4 === 0),
    '无效的 Base64 图片。'
  )
  const bytes = Buffer.from(raw, 'base64')
  check(bytes.toString('base64').replace(/=+$/, '') === raw.replace(/=+$/, ''), 'Base64 图片不完整。')
  return inspect(bytes)
}

export const dataURL = (image) => 'data:' + image.mime + ';base64,' + image.bytes.toString('base64')
const reserved = { 4: new BlockList(), 6: new BlockList() }
for (const item of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.168.0.0/16',
  '192.88.99.0/24',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/3',
  '::/3',
  '4000::/2',
  '8000::/1',
  '2001::/23',
  '2001:db8::/32',
  '2002::/16',
]) {
  const [ip, bits] = item.split('/')
  reserved[isIP(ip)].addSubnet(ip, Number(bits), isIP(ip) === 6 ? 'ipv6' : 'ipv4')
}
export function publicIP(ip) {
  return Boolean(isIP(ip)) && !reserved[isIP(ip)].check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4')
}
export function webImage(input, base) {
  check(typeof input === 'string' && input.length <= 16384, '图片链接无效。')
  const url = parseURL(input)
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
  const local = base && loopback(url.hostname) && url.origin === new URL(base).origin
  if (!local)
    check(
      !loopback(host) &&
        !host.endsWith('.local') &&
        !host.endsWith('.localhost') &&
        (!isIP(host) || publicIP(host)),
      '请使用公网图片链接。'
    )
  return { url, host, local }
}
export async function bounded(stream, limit) {
  let size = 0
  const chunks = []
  for await (const chunk of stream) {
    size += chunk.length
    check(size <= limit, '接口响应过大，请减少张数或降低分辨率。', 502)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

const miniMaxOrigins = new Set(['https://api.minimax.cn', 'https://api.minimax.io', 'https://api.minimaxi.com'])
const proxyRange = new BlockList()
proxyRange.addSubnet('198.18.0.0', 15)

// 只接受官方生成结果的 HTTPS 媒体域名。代理的虚拟地址不能用于任意站点或用户提供的参考图。
export function miniMaxProxyTarget(url, base, kind) {
  if (kind !== 'minimax' || !base || !miniMaxOrigins.has(new URL(base).origin)) return false
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false
  const host = url.hostname
  return host === 'filecdn.minimax.chat' ||
    ['minimax.cn', 'minimax.io', 'minimaxi.com', 'hailuoai.com', 'hailuoai.video'].some(
      (domain) => host === domain || host.endsWith('.' + domain)
    )
}

export function allowedDownloadAddress(address, local, proxyTarget) {
  if (local) return loopback(address) || address === '::1'
  return publicIP(address) || (proxyTarget && isIP(address) === 4 && proxyRange.check(address))
}

// 代理会自行解析目标地址，因此只把官方 Grok 连接返回的固定 HTTPS 媒体域名交给代理。
export function grokProxyTarget(url, base, kind) {
  return ['grok', 'relay'].includes(kind) && Boolean(base) &&
    ['https://api.grok.com', 'https://api.x.ai'].includes(new URL(base).origin) &&
    url.origin === 'https://imgen.x.ai' && !url.username && !url.password
}

async function readDownload(status, location, body) {
  try {
    if ([301, 302, 303, 307, 308].includes(status) && location) return { location }
    check(status === 200, '图片下载失败（HTTP ' + status + '）。', 502)
    return inspect(await bounded(body, max))
  } finally {
    body.destroy()
  }
}

async function downloadDirect(url, host, local, signal, base, proxyTarget) {
  const ips = await lookup(host, { all: true })
  check(
    ips.length && ips.every(({ address }) => allowedDownloadAddress(address, local, proxyTarget)),
    base
      ? '图片已返回链接，但下载域名解析到受限网络。请先核对计费记录，后续可在「更多参数」中选择 Base64（如支持）。'
      : '参考图下载地址指向受限网络，请直接上传本地图片。'
  )
  signal?.throwIfAborted()
  const response = await new Promise((resolve, reject) => {
    const get = url.protocol === 'https:' ? httpsGet : httpGet
    get(
      url,
      {
        agent: false,
        signal,
        ...(proxyTarget && { rejectUnauthorized: true, servername: host }),
        lookup: (_hostname, opts, cb) => (opts.all ? cb(null, ips) : cb(null, ips[0].address, ips[0].family)),
      },
      resolve
    ).on('error', reject)
  })
  return readDownload(response.statusCode, response.headers.location, response)
}

// 图片下载不附加上游密钥。直连时固定到已校验的地址，所有跳转重新检查下载范围。
export async function download(input, signal, base, kind, hops = 0) {
  check(hops <= 3, '图片链接重定向过多。')
  const { url, host, local } = webImage(input, hops === 0 ? base : undefined)
  const miniMax = miniMaxProxyTarget(url, base, kind)
  const grok = grokProxyTarget(url, base, kind)
  const proxied = grok && await withWindowsProxy(url, signal, async (dispatcher) => {
    if (!dispatcher) return
    const response = await proxyRequest(url, { dispatcher, signal })
    return readDownload(response.statusCode, response.headers.location, response.body)
  })
  const result = proxied || await downloadDirect(url, host, local, signal, base, miniMax)
  if (!result.location) return result
  return download(new URL(result.location, url).href, signal, base, miniMax || grok ? kind : undefined, hops + 1)
}

// 只在各协议约定的结果字段里取图，避免把回显的输入图、日志链接或推理草稿当成结果。
export function extract(payload, limit) {
  check(!payload?.error, '接口返回生成错误。', 502)
  const results = []
  const push = (src, size) => {
    if (typeof src === 'string' && src && results.length < limit) {
      results.push({
        src,
        ...(typeof size === 'string' && /^\d{1,5}[x*]\d{1,5}$/.test(size) && { size: size.replace('*', 'x') }),
      })
    }
  }
  function imageText(value) {
    if (typeof value !== 'string') return
    const text = value.trim()
    if (/^(data:image\/|https?:\/\/|iVBORw0KGgo|\/9j\/|UklGR|R0lGOD)\S+$/i.test(text)) push(text)
    else
      for (const match of text.matchAll(/!\[[^\]\n]*\]\(((?:data:image\/|https?:\/\/)[^\s)]+)\)/gi)) {
        push(match[1])
        if (results.length >= limit) break
      }
  }
  function entry(item) {
    if (typeof item === 'string') return push(item)
    if (!item || item.thought) return
    if (item.type === 'text' || item.type === 'output_text') return imageText(item.text)
    if (item.error) {
      if (results.length < limit) results.push({ failed: true })
      return
    }
    push(
      item.b64_json ||
        item.base64 ||
        item.image_base64 ||
        item.inlineData?.data ||
        item.inline_data?.data ||
        item.image_url?.url ||
        item.image_url ||
        item.image ||
        item.url ||
        (item.type === 'image_generation_call' && item.result),
      item.size
    )
  }
  function all(group) {
    if (!Array.isArray(group)) return entry(group)
    for (const item of group) {
      if (results.length >= limit) break
      entry(item)
    }
  }
  function message(m) {
    if (!m) return
    all(m.images)
    if (Array.isArray(m.content)) all(m.content)
    else imageText(m.content)
  }
  if (Array.isArray(payload)) all(payload)
  else if (typeof payload === 'string') push(payload)
  else if (payload) {
    const data = payload.data
    if (Array.isArray(data) || typeof data === 'string') all(data)
    else if (data) all(data.image_urls ?? data.image_base64 ?? data.images ?? data.data ?? data)
    if (!results.length && Array.isArray(payload.predictions))
      for (const img of payload.predictions) push(img?.bytesBase64Encoded)
    if (!results.length)
      all(
        payload.images ??
          payload.image_urls ??
          payload.image_base64 ??
          payload.output?.results ??
          payload.output?.images ??
          payload.output ??
          payload
      )
    if (!results.length) {
      const choices = payload.output?.choices ?? payload.choices
      if (Array.isArray(choices)) for (const item of choices) message(item?.message)
      if (Array.isArray(payload.candidates)) for (const c of payload.candidates) all(c?.content?.parts)
    }
  }
  check(results.length, '未收到图片。请核对模型、接口协议和内容审核结果，先勿重复提交。', 502)
  return results
}
