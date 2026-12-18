import { randomBytes } from 'node:crypto'
import { readFile, mkdir, rename, writeFile, rm } from 'node:fs/promises'
import { dirname } from 'node:path'

export const uid = () => randomBytes(16).toString('hex')
export const MiB = 1024 * 1024
export class UserError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export function check(ok, message, status) {
  if (!ok) throw new UserError(message, status)
}
export function record(obj) {
  return obj && typeof obj === 'object' && !Array.isArray(obj)
}
export function publicError(e) {
  if (e instanceof UserError) return e.message
  if (e?.name === 'TimeoutError') return '等待超时。请求可能已提交，请先核对服务端记录。'
  if (e?.name === 'AbortError') return '已停止等待，已提交的请求仍可能计费。'
  return '处理失败，请检查网络、接口地址和本地存储权限。'
}
export async function readJSON(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return fallback
    throw error
  }
}
export async function writeAtomic(path, data) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const tmp = path + '.' + uid() + '.tmp'
  try {
    await writeFile(tmp, data, { flag: 'wx', mode: 0o600 })
    await rename(tmp, path)
  } finally {
    await rm(tmp, { force: true }).catch(() => {})
  }
}
export function writeJSON(path, value) {
  return writeAtomic(path, JSON.stringify(value))
}
export function serialized() {
  let tail = Promise.resolve()
  return (fn) => {
    const result = tail.then(fn)
    tail = result.catch(() => {})
    return result
  }
}
export function parseURL(s) {
  let url
  try {
    url = new URL(s)
  } catch {}
  check(
    url && !url.username && !url.password && ['http:', 'https:'].includes(url.protocol),
    '请填写有效的 HTTP(S) 地址，不能包含账号密码。'
  )
  return url
}
export const loopback = (host) => ['localhost', '127.0.0.1', '[::1]'].includes(host)
