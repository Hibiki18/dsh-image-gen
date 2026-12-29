// 手机 Canvas 与电脑预览共用紧凑排版，保留宿主面板的动作索引和字段绑定。
const pageNames = {
  create: '文生图', ref: '参考图编辑', review: '参数确认', detail: '生成结果',
  history: '创作历史', connections: '连接管理', add: '添加连接',
}
export const pages = Object.entries(pageNames)
export const actionIs = (row, id) => row?.action?.id === id

export function analyze(view) {
  const [nav, ...body] = view.children
  const area = nav.items.find((item) => item.icon === 'check')?.action.id
  const form = body.find((n) => n.type === 'form')
  const has = (id) => body.some((n) => n.items?.some?.((item) => actionIs(item, id)))
  const isAdding = body.some((n) => n.type === 'text' && n.text?.startsWith('添加 · '))
  const scene = has('responseBack') ? 'response' : area === 'history' ? (has('reuse') ? 'detail' : 'history') : area === 'connections'
    ? isAdding ? 'add' : 'connections' : has('submit') ? 'review' : has('clearRefs') ? 'ref' : 'create'
  const isCreator = form?.submit?.id === 'review'
  const source = isCreator ? body.find((n) => n.type === 'list' && actionIs(n.items[0], 'profiles')) : null
  return { nav, body, scene, form, source, area, isCreator }
}

const value = (item) => typeof item === 'object' ? item.value : item
const label = (item) => typeof item === 'object' ? item.label : item
const modelName = (name) => name.replace(/^grok-imagine-image/i, 'Grok Imagine').replace(/^Grok Imagine-/, 'Grok Imagine ')

export function parameterLabel(fields, values) {
  const selected = fields.map((f) => {
    const chosen = values?.[f.bind?.split('.').pop()] ?? f.value
    const option = f.options?.find((item) => value(item) === chosen)
    return option && chosen !== '_default' ? label(option) : null
  }).filter(Boolean)
  return '参数 · ' + (selected.slice(0, 2).join(' / ') || '默认设置')
}

// 结果页保留原来的动作对象，包括上一张与下一张各自的步进参数。
function compactDetail(body) {
  const imageAt = body.findIndex((n) => n.type === 'image')
  const info = body[imageAt + 1]
  const web = body.find((n) => n.type === 'actions' && actionIs(n.items[0], 'web'))
  const hint = web && body[body.indexOf(web) - 1]
  const merge = imageAt >= 0 && info?.type === 'text' && web?.items.length === 1 &&
    hint?.tone === 'muted' && hint.text.includes('网页版')
  return body.map((n, i) => {
    if (merge) {
      if (i === imageAt) return { ...n, caption: undefined }
      if (n === info) return { type: 'imageInfo', caption: body[imageAt].caption,
        text: info.text, item: web.items[0], hint: hint.text }
      if (n === hint || n === web) return null
    }
    if (n.type === 'actions' && n.items.length > 1)
      return { ...n, bar: actionIs(n.items[0], 'reference') ? 'image-tools' : 'text-tools' }
    return n
  }).filter(Boolean)
}

// 横向导航不改变页面动作，表单字段按常用程度分组。
export function compactView(view, values) {
  const { nav, area, scene, isCreator, source, body, form } = analyze(view)
  const tabs = { type: 'tabNav', items: nav.items, active: area }
  let content = body
  if (isCreator && source) {
    const [account, model] = source.items
    const header = { type: 'list', items: [{
      title: modelName(model.title), subtitle: account.title, icon: 'layers', action: model.action,
    }] }
    const middle = body.slice(body.indexOf(source) + 1, body.indexOf(form))
    const pick = middle.filter((n) => !actionIs(n.items?.[0], 'sequence'))
    const more = middle.filter((n) => !pick.includes(n))
    const prompt = form.children.find((n) => n.bind === 'data.form.prompt')
    const count = form.children.find((n) => n.bind === 'data.form.n')
    const others = form.children.filter((n) => n !== prompt && n !== count)
      .reduce((all, n) => all.concat(n.type === 'collapsible' ? n.children : n), [])
    const refs = pick.find((n) => n.type === 'gallery')
    const refLabel = refs ? '参考图 · ' + refs.items.length + ' 张' : '参考图 · 相册或历史'
    const config = { type: 'collapsible', label: parameterLabel(others, values),
      children: others.map((n) => ({ ...n, compact: true })) }
    const add = { type: 'collapsible', label: refs ? '管理' + refLabel : refLabel,
      expanded: pick.some((n) => n.type === 'callout'),
      children: pick.filter((n) => n !== refs).map((n) => n.type === 'actions'
        ? { ...n, bar: 'text-tools ref-tools' } : n) }
    const quantity = count && { ...count, compact: true }
    // 只在模型同时支持选图和多张输出时合并，保留原来的字段绑定与选图回调。
    const media = pick.length && quantity
      ? { type: 'referenceRow', children: [{ ...add, paired: true }, quantity] }
      : pick.length ? add : quantity
    const controls = [{ ...prompt, minLines: 3 }, refs, media, others.length && config].filter(Boolean)
    content = [...body.slice(0, body.indexOf(source)), header, ...more,
      { ...form, submitLabel: '核对生成参数', children: controls }]
  } else if (scene === 'detail') {
    content = compactDetail(body)
  } else if (area === 'connections' || scene === 'response') {
    content = body.map((n) => n.type === 'actions' && n.items.length === 2
      ? { ...n, bar: 'text-tools' } : n)
  } else if (scene === 'history') {
    const tiles = body.find((n) => n.type === 'gallery')
    if (tiles) content = body.map((n) => n.type === 'list' && tiles.items.length === n.items.length
      ? { type: 'collapsible', label: '全部记录', children: [n] } : n)
  }
  return { ...view, scene, children: [tabs, ...content] }
}
