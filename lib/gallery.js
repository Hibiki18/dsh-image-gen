import { mkdir, readdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { readJSON, writeJSON, check } from './common.js'
import { storageAt } from './storage.js'
import { jobPattern, responsesAt } from './responses.js'

export function galleryAt(root) {
  const history = join(root, 'history')
  const storage = storageAt(root)
  const responses = responsesAt(root)

  async function init(directory) {
    await mkdir(history, { recursive: true, mode: 0o700 })
    return storage.destination(directory)
  }

  const fileFor = (id) => {
    check(typeof id === 'string' && jobPattern.test(id), '无效的记录编号。', 404)
    return join(history, id + '.json')
  }
  async function get(id) {
    const record = await readJSON(fileFor(id), null)
    check(record && record.id === id, '找不到这条记录。', 404)
    return record
  }
  async function page(cursor, limit = 24) {
    const list = await readdir(history).catch((e) => {
      if (e.code === 'ENOENT') return []
      throw e
    })
    const ids = list
      .filter((f) => f.endsWith('.json') && jobPattern.test(f.slice(0, -5)))
      .map((f) => f.slice(0, -5))
      .filter((id) => !cursor || id < cursor)
      .sort()
      .reverse()
    const slice = ids.slice(0, limit)
    const items = await Promise.all(slice.map((id) => get(id).catch(() => null)))
    return { items: items.filter(Boolean), next: ids.length > limit ? slice.at(-1) : null }
  }
  async function remove(id) {
    const record = await get(id)
    for (const item of record.images ?? []) await storage.removeImage(item)
    await responses.remove(id)
    await unlink(fileFor(id))
  }
  return {
    init,
    ...storage,
    page,
    get,
    remove,
    responses,
    put: (record) => writeJSON(fileFor(record.id), record),
  }
}
