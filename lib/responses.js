import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { check, MiB, writeAtomic } from './common.js'
import { unlinkIfExists } from './storage.js'
import { inspect } from './images.js'

export const jobPattern = /^\d{13}-[a-f0-9]{32}$/
const stages = ['submit', 'query']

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

  async function read(job, stage) {
    const info = job.responses?.find((r) => r.stage === stage)
    check(info, '这条记录没有可用的原始响应。', 404)
    const file = path(job.id, stage)
    const stat = await lstat(file).catch(() => null)
    check(stat?.isFile() && stat.size <= 100 * MiB, '响应文件已丢失或不可用。', 404)
    return { info, body: await readFile(file) }
  }

  async function remove(id) {
    for (const stage of stages) await unlinkIfExists(path(id, stage))
  }
  return { save, read, remove }
}
