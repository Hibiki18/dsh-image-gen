import { isUtf8 } from 'node:buffer'
import { join } from 'node:path'
import { extract } from './images.js'

const omitted = '<base64，已省略>'
const encodedField = /base64|(?:^|_)b64(?:_?json)?$/i
// 优先匹配完整网址，避免误删签名。其他字段兼容内嵌图片、折行编码和未知协议的长编码串。
const embeddedPatterns = [
  /https?:\/\/[^\s"'<>]+/,
  /(?:data:[\w.+/-]*(?:;[\w.+-]+=[\w.+-]+)*;base64,|iVBORw0KGgo|\/9j\/|UklGR|R0lGOD)[\w+/-]*={0,2}/,
  /[\w+/-]{128,}={0,2}/,
  /(?:[\w+/-]{32,}\r?\n){2,}[\w+/-]*={0,2}/,
]
const embedded = new RegExp(embeddedPatterns.map((pattern) => pattern.source).join('|'), 'gi')

function replaceImages(text, paths, encoded = false) {
  const value = text.trim()
  if (paths.has(value)) return paths.get(value).shift() ?? omitted
  if (/^https?:\/\/\S+$/i.test(value)) return text
  if (encoded || /^(?:iVBOR|\/9j\/|UklGR|R0lGOD|data:[^,]*;base64,)[\w+/=\r\n-]*$/i.test(value)) return omitted
  return text.replace(embedded, (part) => {
    if (/^https?:/i.test(part)) return part
    return paths.get(part)?.shift() ?? omitted
  })
}

// 仅对已确认合法的 JSON 替换字符串值，保留原始空白、转义和大整数请求编号。
function replaceJsonImages(text, paths) {
  const parents = []
  let key = ''
  return text.replace(/"[^"\\]*(?:\\.[^"\\]*)*"(\s*:)?|[{}\[\]]/g, (token, colon) => {
    if (colon) {
      key = JSON.parse(token.slice(0, -colon.length))
    } else if (token === '{' || token === '[') {
      parents.push(key)
      if (token === '{') key = ''
    } else if (token === '}' || token === ']') {
      key = parents.pop()
    } else {
      const value = JSON.parse(token)
      const inline = key === 'data' && /^inline_?data$/i.test(parents.at(-1))
      const replacement = replaceImages(value, paths, inline || encodedField.test(key))
      if (replacement !== value) return JSON.stringify(replacement)
    }
    return token
  })
}

function modelBody({ info, body }, job) {
  const file = (image) => (image?.id ? join(job.directory, image.name) : omitted)
  if (info.binary || !isUtf8(body)) return file(job?.images[0])
  const text = body.toString('utf8')
  let payload
  let json = true
  try {
    payload = JSON.parse(text.trim())
  } catch {
    json = false
    payload = text.trim()
  }

  // 复用实际取图顺序（含失败项和张数上限），相同编码多次出现时依次匹配各自的保存结果。
  const paths = new Map()
  if (job) {
    const items = extract(payload, job.images.length)
    for (const [index, { src }] of items.entries()) {
      if (!src || /^https?:\/\//i.test(src)) continue
      const key = src.trim()
      if (!paths.has(key)) paths.set(key, [])
      paths.get(key).push(file(job.images[index]))
    }
  }
  return json ? replaceJsonImages(text, paths) : replaceImages(text, paths)
}

export function modelResponses(replies, job) {
  // 异步任务只从最终查询结果取图，提交阶段即使含回显图片也不能占用成图路径。
  const finalStage = replies.has('query') ? 'query' : 'submit'
  return Array.from(replies.values(), (reply) => {
    const { stage, status, type, redacted } = reply.info
    let body
    try {
      body = modelBody(reply, stage === finalStage ? job : undefined)
    } catch {
      // 异常结构也不能将大段编码回退到模型上下文，已保存的成图仍可使用。
      body = omitted
    }
    return { stage, status, type, redacted, body }
  })
}
