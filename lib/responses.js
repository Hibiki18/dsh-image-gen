import { constants, copyFile, lstat, open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { check, MiB, writeAtomic } from './common.js'
import { unlinkIfExists } from './storage.js'
import { inspect } from './images.js'

export const jobPattern = /^\d{13}-[a-f0-9]{32}$/
const stages = ['submit', 'query']
// 按 3 的倍数分页，二进制转 Base64 时只有末页需要补位。即使每个字符都需 JSON 转义也能放入手机桥的 32 KiB 帧。
const pageBytes = 3072

// 归档与会话共用同一份脱敏正文。临时图片链接保留签名，方便下载失败后取回原图。
function sanitize(bytes, key) {
  let text = bytes.toString('utf8')
  const original = text
  if (key) {
    // 兼容接口偶尔会在错误中回显 API Key。很短的本地占位密钥仅处理独立值，避免损坏整张图的 Base64。
    if (key.length >= 6) {
      for (const value of new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])) {
        text = text.replaceAll(value, '[REDACTED]')
      }
    } else {
      text = text.replaceAll('Bearer ' + key, 'Bearer [REDACTED]').replaceAll(JSON.stringify(key), '"[REDACTED]"')
    }
  }
  text = text.replace(
    /("(?:authorization|(?:x[-_])?(?:goog[-_])?api[-_]?key|access_token|refresh_token|set-cookie|cookie)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi,
    '$1"[REDACTED]"'
  )
  return text === original ? bytes : Buffer.from(text)
}

export function prepareResponse({ stage, status, bytes, type }, key) {
  const mime = type.split(';', 1)[0].trim().toLowerCase()
  // 部分站点把文本报错也标为 image/*，确认文件类型后才能跳过文本脱敏。
  let binary = false
  if (/^image\/(png|jpeg|webp|gif)$/.test(mime)) {
    try {
      binary = inspect(bytes).mime === mime
    } catch {
      /* 非图片按文本处理。 */
    }
  }
  const body = binary ? bytes : sanitize(bytes, key)
  const info = {
    stage,
    status,
    time: Date.now(),
    bytes: body.length,
    type: /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime) ? mime : 'application/octet-stream',
    binary,
    redacted: body !== bytes,
  }
  return { info, body }
}

export function responsesAt(root) {
  function path(id, stage) {
    check(typeof id === 'string' && jobPattern.test(id) && stages.includes(stage), '无效的响应编号。', 404)
    return join(root, 'responses', id + '.' + stage + '.body')
  }

  async function save(job, { info, body }) {
    const { stage } = info
    // 万相仅保留提交和最近一次查询，轮询不会无限增加文件。
    await writeAtomic(path(job.id, stage), body)
    job.responses = [...(job.responses ?? []).filter((r) => r.stage !== stage), info]
  }

  async function locate(job, stage) {
    const info = job.responses?.find((r) => r.stage === stage)
    check(info, '这条记录没有可用的原始响应。', 404)
    const file = path(job.id, stage)
    const stat = await lstat(file).catch(() => null)
    check(stat?.isFile() && stat.size <= 100 * MiB, '响应文件已丢失或不可用。', 404)
    return { info, file, size: stat.size }
  }

  async function read(job, stage) {
    const { info, file } = await locate(job, stage)
    return { info, body: await readFile(file) }
  }

  async function readPage(job, stage, index = 0) {
    const { info, file, size } = await locate(job, stage)
    // 文本末尾不足四个字节时并入前页，避免末页只剩跨页字符的续字节。
    const overlap = info.binary ? 0 : 3
    const pages = Math.max(1, Math.ceil((size - overlap) / pageBytes))
    check(Number.isInteger(index) && index >= 0 && index < pages, '响应页码无效。')
    const offset = index * pageBytes
    const data = Buffer.alloc(Math.min(size - offset, pageBytes + overlap))
    const handle = await open(file, 'r')
    try {
      let used = 0
      while (used < data.length) {
        const { bytesRead } = await handle.read(data, used, data.length - used, offset + used)
        check(bytesRead, '响应已变化，请重新打开。')
        used += bytesRead
      }
    } finally {
      await handle.close()
    }
    // 跨页的 UTF-8 字符由前页读完，后页跳过同一段续字节。
    const boundary = (at) => {
      const end = Math.min(data.length, at + 3)
      while (at < end && (data[at] & 0xc0) === 0x80) at++
      return at
    }
    const code = info.binary ? data.toString('base64') :
      data.toString('utf8', offset ? boundary(0) : 0, index === pages - 1 ? data.length : boundary(pageBytes))
    return { info, index, pages, code }
  }

  async function exportFile(job, stage, folder) {
    const { info, file } = await locate(job, stage)
    const images = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
    const ext = info.binary ? images[info.type] ?? 'bin' : 'txt'
    await copyFile(file, join(folder, job.id + '-' + stage + '.' + ext), constants.COPYFILE_EXCL)
  }

  async function remove(id) {
    for (const stage of stages) await unlinkIfExists(path(id, stage))
  }
  return { save, read, readPage, exportFile, remove }
}
