import { test } from 'node:test'
import assert from 'node:assert/strict'
import { studioView } from '../mobile/view.js'
import { compactView, analyze } from '../ui/go/layout.js'
import { compactField } from '../ui/go/render.js'
import { providers } from '../lib/catalog.js'

function createPanel(kind, refs) {
  const p = providers[kind]
  const state = {
    stamp: 'preview', fields: {}, actions: [], opts: {}, refs, screen: 'create', prompt: '',
    profile: { name: p.label, kind, base: p.base, models: p.models },
    model: p.models[0] || 'venice-test',
  }
  return studioView(state, {}, { features: ['files'] }, {}, (id) => 'asset:' + id)
}

function fields(node) {
  if (node.bind) return [node.bind]
  return (node.children ?? []).flatMap(fields).sort()
}

test('并排预览不改动已发布面板的字段、核对动作和导航事件', () => {
  for (const kind of Object.keys(providers)) {
    const live = createPanel(kind, [])
    const original = structuredClone(live)
    const next = compactView(live)
    assert.deepEqual(live, original)
    assert.deepEqual(next.children[0].items, live.children[0].items)
    const compactForm = next.children.find((n) => n.type === 'form')
    assert.deepEqual(compactForm.submit, analyze(live).form.submit)
    assert.deepEqual(fields(compactForm), fields(live))
    assert.equal(compactForm.children[0].bind, 'data.form.prompt')
    assert.equal(compactForm.children[0].minLines, 3)
    assert.equal(compactForm.children[0].maxLines, 6)
    assert.equal(analyze(live).form.children[0].minLines, undefined)
    const row = compactForm.children.find((n) => n.type === 'referenceRow')
    const count = analyze(live).form.children.find((n) => n.bind === 'data.form.n')
    const picker = live.children.some((n) => n.items?.some((item) => item.action?.id === 'pick'))
    assert.equal(Boolean(row), Boolean(count && picker), kind)
    if (row) {
      assert.equal(row.children[0].type, 'collapsible')
      assert.equal(row.children[1].bind, count.bind)
      assert.deepEqual(row.children[1].onChange, count.onChange)
    }
  }
})

test('参考图预览可见，移除、清空和选图入口保留在管理栏中', () => {
  const live = createPanel('grok', [{ id: 'a', name: '示例.jpg' }])
  assert.equal(analyze(live).scene, 'ref')
  const form = compactView(live).children.find((n) => n.type === 'form')
  const gallery = form.children.find((n) => n.type === 'gallery')
  assert.equal(gallery.items[0].src, 'asset:a')
  const group = form.children.find((n) => n.type === 'referenceRow').children[0]
  assert.equal(group.paired, true)
  assert.match(group.label, /参考图 · 1 张/)
  assert.match(group.children.find((n) => n.type === 'actions').bar, /ref-tools/)
  const actions = group.children.flatMap((n) => n.items ?? []).map((n) => n.action.id)
  for (const name of ['drop', 'clearRefs', 'pick', 'history']) assert.ok(actions.includes(name))
})

test('紧凑版的四档分辨率和画质在截图宽度下一行显示，窄屏大字保留所有选项', () => {
  const view = createPanel('grok', [])
  const draft = compactView(view, { area: '1.5K', quality: 'medium' })
  const form = draft.children.find((n) => n.type === 'form')
  const fold = form.children.find((n) => n.label?.startsWith('参数 · '))
  assert.equal(fold.label, '参数 · 1.5K / 中')
  for (const key of ['area', 'quality']) {
    const node = fold.children.find((n) => n.bind === 'data.form.' + key)
    const original = analyze(view).form.children.find((f) => f.bind === node.bind)
    assert.deepEqual(compactField(node, 254, 1), { type: 'segmented', inline: true })
    assert.deepEqual(node.options, original.options)
    assert.deepEqual(node.onChange, original.onChange)
    assert.equal(original.compact, undefined)
  }
  const area = fold.children.find((n) => n.bind === 'data.form.area')
  assert.equal(compactField(area, 208, 1.4).type, 'select')
})

test('紧凑结果页合并图片说明和网页版入口，保留多图切换及各按钮的原始动作', () => {
  for (const attach of [true, false]) {
    const job = { model: 'demo', connection: '测试', time: 100, opts: { prompt: '日落' },
      images: [{ id: '1', size: '840×640' }, { id: '2' }] }
    const live = studioView({ stamp: 'detail', screen: 'detail', job, index: 0, actions: [] },
      {}, { features: attach ? ['attach'] : [] }, { isRunning: () => false }, (id) => 'sample-' + id)
    const original = structuredClone(live)
    const next = compactView(live)
    const actions = (items) => items.map((i) => i.action.id)
    const bars = next.children.filter((n) => n.bar)
    assert.deepEqual(bars.map((n) => actions(n.items)), [
      ['image', 'image'], attach ? ['reference', 'attach', 'download'] : ['reference', 'download'], ['reuse', 'copy'],
    ])
    const info = next.children.find((n) => n.type === 'imageInfo')
    assert.match(info.text, /840×640/)
    assert.equal(info.item.action.id, 'web')
    const prev = live.children.slice(1).filter((n) => n.type === 'actions').flatMap((n) => n.items)
    assert.deepEqual([...bars.flatMap((n) => n.items), info.item], prev)
    assert.deepEqual(live, original)
  }
})
