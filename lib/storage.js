import { lstat, mkdir, open, realpath, unlink, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { check, MiB, readJSON, serialized, uid, UserError, writeJSON } from './common.js'
import { idPattern } from './catalog.js'
import { inspect } from './images.js'

const extensions = ['png', 'webp', 'jpg', 'gif']

function localPath(value, message = '请填写本机文件夹的绝对路径。') {
  check(
    typeof value === 'string' &&
      value.length <= 4096 &&
      isAbsolute(value) &&
      !/[\0\r\n]/.test(value) &&
      !/^[\\/]{2}/.test(value) &&
      (process.platform !== 'win32' || (/^[a-z]:[\\/]/i.test(value) && !/[<>:"|?*]/.test(value.slice(2)))),
    message
  )
  return resolve(value)
}

async function readImageFile(file, signal) {
  const handle = await open(file, 'r')
  try {
    const info = await handle.stat()
    check(info.isFile(), '无法读取图片。', 404)
    check(info.size <= 32 * MiB, '单张图片超过 32 MiB。')
    return inspect(await handle.readFile({ signal }))
  } finally {
    await handle.close()
  }
}

// 会话参考图只接受本机普通文件。解析目录链接后再次检查路径，审批展示实际读取的位置。
export async function readLocalReference(value, signal) {
  const message = '请提供本机图片的绝对路径，例如 D:/图片/参考图.png。'
  const file = localPath(value, message)
  try {
    check((await lstat(file)).isFile(), '请选择本机的普通图片文件。')
    const path = localPath(await realpath(file), message)
    return { path, image: await readImageFile(path, signal) }
  } catch (e) {
    signal.throwIfAborted()
    if (e instanceof UserError) throw e
    throw new UserError('无法读取本地参考图，请检查文件路径和读取权限。')
  }
}

// 手动设置时可新建文件夹。生成前再验证可写性，避免移动硬盘离线时仍提交收费请求。
async function writable(path, create) {
  const dir = localPath(path)
  try {
    if (create) await mkdir(dir, { recursive: true, mode: 0o700 })
    const canonical = localPath(await realpath(dir))
    if (!create && canonical !== dir) throw new Error()
    const probe = join(canonical, '.image-gen-' + uid() + '.tmp')
    const handle = await open(probe, 'wx', 0o600)
    try {
      await handle.close()
    } finally {
      await unlink(probe)
    }
    return canonical
  } catch {
    throw new UserError('图片保存目录不可用。请检查路径和写入权限，或在「连接」中恢复默认目录。')
  }
}

export async function unlinkIfExists(file) {
  try {
    await unlink(file)
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
}

export function storageAt(root) {
  const defaultDirectory = join(root, 'images')
  const settingsFile = join(root, 'storage.json')
  const serialize = serialized()
  const indexFile = (id) => join(root, 'locations', id + '.json')

  async function settings() {
    const saved = await readJSON(settingsFile, {})
    return { directory: saved.directory || defaultDirectory, defaultDirectory }
  }

  function setDirectory(input) {
    return serialize(async () => {
      check(typeof input === 'string', '请填写图片保存目录。')
      const folder = input.trim()
      const directory = await writable(folder || defaultDirectory, true)
      await writeJSON(settingsFile, folder ? { directory } : {})
      return settings()
    })
  }

  async function destination(path) {
    const directory = path ?? (await settings()).directory
    return writable(directory, directory === defaultDirectory)
  }

  // 新目录只存图片，路径索引保存在插件私有目录。旧版本的图片没有索引，始终按原默认目录查找。
  async function save({ bytes, ext }, size, directory) {
    check(extensions.includes(ext), '图片类型无效。')
    const dir = directory ?? (await destination())
    check((await realpath(dir)) === dir, '保存目录已变化，请检查后重试。')
    const id = uid()
    const name = id + '.' + ext
    const file = join(dir, name)
    await writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
    if (dir !== defaultDirectory) {
      try {
        await writeJSON(indexFile(id), { directory: dir, ext })
      } catch (e) {
        await unlinkIfExists(file)
        throw e
      }
    }
    return { id, name, ...(size && { size }) }
  }

  async function locate(id) {
    check(typeof id === 'string' && idPattern.test(id), '无效的图片编号。', 404)
    const index = await readJSON(indexFile(id), null)
    const dir = index ? localPath(index.directory) : defaultDirectory
    if (index) check(extensions.includes(index.ext), '图片索引无效。', 404)
    try {
      check((await realpath(dir)) === dir, '原图片目录已变化。', 404)
      for (const ext of index ? [index.ext] : extensions) {
        const file = join(dir, id + '.' + ext)
        const stat = await lstat(file).catch((e) => {
          if (e.code !== 'ENOENT') throw e
        })
        if (!stat) continue
        check(stat.isFile() && stat.size <= 32 * MiB, '无法读取图片。', 404)
        return file
      }
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
    return null
  }

  async function image(id) {
    const file = await locate(id)
    check(file, '图片已移动、删除或原目录不可用。', 404)
    return readImageFile(file)
  }

  async function removeImage({ id, name }) {
    if (!id) return
    const file = await locate(id)
    if (file) {
      check(basename(file) === name, '图片索引不匹配。')
      await unlinkIfExists(file)
    }
    await unlinkIfExists(indexFile(id))
  }
  return { settings, setDirectory, destination, save, image, removeImage }
}
