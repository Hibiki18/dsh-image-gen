import { Worker } from 'node:worker_threads'
import { join } from 'node:path'
import { mkdir, realpath, writeFile } from 'node:fs/promises'
import { check } from '../lib/common.js'
import { idPattern } from '../lib/catalog.js'

// 只有面板可见的缩略图进入桥接数据。整个插件串行解码，限制队列、缓存和线程寿命。
export function thumbnailQueue() {
  const cache = new Map(), waiting = new Map()
  let closed = false, worker, busy = false
  async function drain() {
    if (busy || closed) return
    busy = true
    try {
      for (const [key, task] of waiting) {
        if (closed) break
        let src = null
        try {
          const { bytes } = await task.read()
          if (closed) break
          src = await new Promise((done) => {
            const w = worker = new Worker(new URL('./thumb-worker.js', import.meta.url), {
              workerData: { bytes, large: task.large }, execArgv: [],
            })
            const timer = setTimeout(() => w.terminate(), 8000)
            w.once('message', done)
            w.once('error', () => done(null))
            w.once('exit', () => { clearTimeout(timer); done(null) })
          })
        } catch {
          // 老主机禁用 WASM、原图已移走或超限时，保留文字详情及原图操作。
        }
        if (closed) break
        waiting.delete(key)
        cache.set(key, src)
        if (cache.size > 96) cache.delete(cache.keys().next().value)
        for (const notify of task.listeners) notify()
      }
    } finally {
      busy = false
    }
  }
  return {
    get(id, large, read, notify) {
      const key = (large ? 'l' : 's') + id
      if (cache.has(key)) return cache.get(key)
      if (!waiting.has(key)) {
        if (closed || waiting.size >= 24) return null
        waiting.set(key, { read, large, listeners: new Set() })
      }
      waiting.get(key).listeners.add(notify)
      void drain()
      return undefined
    },
    dispose() {
      closed = true
      waiting.clear()
      cache.clear()
      void worker?.terminate()
    },
  }
}

export const downloads = '/sdcard/Download'

// 文件选择器只授予临时读取权限。保存原图是另一次明确点按，仅写已授权的公共下载目录。
export async function exportOriginal(id, image, root = downloads) {
  check(idPattern.test(id) && ['png', 'jpg', 'webp', 'gif'].includes(image.ext), '图片编号无效。')
  try {
    const folder = join(await realpath(root), 'DSH-Image-Gen')
    await mkdir(folder, { mode: 0o700 }).catch((e) => { if (e.code !== 'EEXIST') throw e })
    check(await realpath(folder) === folder, '下载目录已变化。')
    await writeFile(join(folder, id + '.' + image.ext), image.bytes, { flag: 'wx', mode: 0o600 })
  } catch (e) {
    check(e.code !== 'EEXIST', '同名文件已存在，请到下载目录查看。')
    check(false, '无法写入下载目录。请检查本机「访问手机文件」权限，或在网页版历史中下载。')
  }
}
