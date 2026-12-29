import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { galleryAt } from '../lib/gallery.js'
import { decode } from '../lib/images.js'
import { uid } from '../lib/common.js'
import { prepareResponse } from '../lib/responses.js'
import { viewOf, pageOf, pageLength } from '../ui/response-text.js'

const tiny = decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
)
async function folder(t) {
  const root = await mkdtemp(join(import.meta.dirname, '.ig-test-'))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 4 }))
  return root
}

test('响应按页读取，边界多字节字符不产生空白末页，二进制按整组三字节编码，导出仍保留原字节', async (t) => {
  const root = await folder(t)
  const { responses } = galleryAt(root)
  const job = { id: Date.now() + '-' + uid() }
  const save = (bytes, type) => responses.save(job, prepareResponse({ bytes, type, status: 200, stage: 'submit' }))
  for (const value of ['', 'x'.repeat(3071) + '🌈', 'x'.repeat(3070) + '月']) {
    await save(Buffer.from(value), 'text/plain')
    const { code, pages } = await responses.readPage(job, 'submit')
    assert.equal(pages, 1)
    assert.equal(code, value)
  }
  const original = await readFile(join(import.meta.dirname, '../docs/narrow.png'))
  await save(original, 'image/png')
  const first = await responses.readPage(job, 'submit')
  assert.ok(first.pages > 1 && first.info.binary)
  let encoded = first.code
  for (let i = 1; i < first.pages; i++) encoded += (await responses.readPage(job, 'submit', i)).code
  assert.equal(encoded, original.toString('base64'))
  await responses.exportFile(job, 'submit', root)
  assert.deepEqual(await readFile(join(root, job.id + '-submit.png')), original)
  await assert.rejects(responses.readPage(job, 'query'), /没有可用/)
  await assert.rejects(responses.readPage(job, 'submit', first.pages), /页码无效/)
  await assert.rejects(responses.readPage({ ...job, id: '../x' }, 'submit'), /编号/)
})

test('自选文件夹能新建、持久化和恢复默认，旧图片与不同目录下的同名文件互不影响', async (t) => {
  const root = await folder(t)
  const gallery = galleryAt(root)
  const { directory: initial, defaultDirectory } = await gallery.settings()
  assert.equal(initial, join(root, 'images'))
  assert.equal(defaultDirectory, initial)
  // 模拟旧版遗留文件和历史，当时还没有目录索引。
  await mkdir(initial)
  const id = uid()
  await writeFile(join(initial, id + '.png'), tiny.bytes)
  const old = { id: Date.now() + '-' + uid(), images: [{ id, name: id + '.png' }] }
  await gallery.put(old)
  const first = join(root, '我的图 片', '保存')
  const second = join(root, '新目录')
  const configured = await gallery.setDirectory(first)
  assert.equal(configured.directory, await realpath(first))
  assert.deepEqual(await readdir(first), [])
  assert.deepEqual((await gallery.image(id)).bytes, tiny.bytes)
  const entry = await gallery.save(tiny)
  await gallery.setDirectory(second)
  await writeFile(join(second, entry.name), '别的文件')
  const rebooted = galleryAt(root)
  assert.equal((await rebooted.settings()).directory, await realpath(second))
  assert.deepEqual((await rebooted.image(entry.id)).bytes, tiny.bytes)
  assert.deepEqual((await rebooted.image(id)).bytes, tiny.bytes)
  const job = { id: Date.now() + '-' + uid(), images: [entry] }
  await rebooted.put(job)
  assert.equal((await rebooted.setDirectory('')).directory, initial)
  const latest = await rebooted.save(tiny)
  assert.deepEqual(await readFile(join(initial, latest.name)), tiny.bytes)
  await rebooted.remove(job.id)
  assert.equal(await readFile(join(second, entry.name), 'utf8'), '别的文件')
  assert.deepEqual(await readdir(first), [])
  await assert.rejects(rebooted.image(entry.id), /移动/)
  await rebooted.remove(old.id)
  assert.deepEqual(await readdir(initial), [latest.name])
})

test('非法目录和不可写目标不覆盖原配置，目录丢失时不静默写到默认位置', async (t) => {
  const root = await folder(t)
  const gallery = galleryAt(root)
  const good = join(root, 'output')
  await gallery.setDirectory(good)
  const file = join(root, 'ordinary.txt')
  await writeFile(file, '保持不变')
  for (const input of [
    null,
    {},
    'relative',
    '../moving',
    file,
    join(root, 'abc\0png'),
    '\\\\server\\share\\images',
  ]) {
    await assert.rejects(gallery.setDirectory(input))
  }
  assert.equal((await gallery.settings()).directory, await realpath(good))
  assert.equal(await readFile(file, 'utf8'), '保持不变')
  await rename(good, join(root, 'moved'))
  await assert.rejects(gallery.init(), /保存目录不可用/)
  await assert.rejects(gallery.image('../../storage.json'))
})

test('响应预览只折叠长字段，原文分页完整，签名链接可单独复制', () => {
  const link = 'https://cdn.example/out.png?signature=secret&ttl=500'
  const raw = JSON.stringify({ data: [{ b64_json: 'a'.repeat(70000), url: link }, { image: link }] })
  const view = viewOf(raw, false)
  assert.equal(view.shortened, true)
  assert.ok(view.pretty.includes('切换原文'))
  assert.ok(!view.pretty.includes('a'.repeat(512)))
  assert.deepEqual(view.links, [link])
  assert.deepEqual(viewOf('not-json', false), { links: [] })
  assert.deepEqual(viewOf(raw, true), { links: [] })
  for (const text of [raw, 'x'.repeat(pageLength - 1) + '🌄🌿夜色', 'x'.repeat(pageLength) + '🌄🌿夜色']) {
    const pages = Array.from({ length: Math.ceil(text.length / pageLength) }, (_, n) => pageOf(text, n))
    assert.equal(pages.join(''), text)
    assert.ok(pages.every((piece) => !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(piece)))
  }
})
