// 原生入口只使用 DSH Go 视图协议。即使 WebView 无法启动，也能进入创作、历史和连接。
export function nativeView(view, screen) {
  const [nav, ...body] = view.children
  const active = nav.items.find((item) => item.icon === 'check')
  const area = active.action.id
  const section = {
    type: 'segmented', label: '功能', bind: 'data.tabs.area',
    options: nav.items.map(({ label, action }) => ({ label, value: action.id })),
    onChange: { id: 'navigate', args: { stamp: active.action.args.stamp } },
  }
  const children = [section]
  if (screen === 'create' && body.some((n) => n.submit?.id === 'review')) {
    const form = body.find((n) => n.submit?.id === 'review')
    const source = body.find((n) => n.items?.[0]?.action?.id === 'profiles')
    const [account, model] = source.items
    const refs = body.slice(body.indexOf(source) + 1, body.indexOf(form))
    const gallery = refs.find((n) => n.type === 'gallery')
    const extra = refs.filter((n) => n !== gallery && n.items?.[0]?.action?.id !== 'sequence')
    const sequence = refs.find((n) => n.items?.[0]?.action?.id === 'sequence')
    const fields = form.children.filter((n) => n.bind !== 'data.form.prompt')
      .flatMap((n) => n.type === 'collapsible' ? n.children : n)
      .map((n) => n.type === 'segmented' ? { ...n, type: 'select' } : n)
    const count = fields.find((n) => n.bind === 'data.form.n')
    children.push(...body.slice(0, body.indexOf(source)),
      { type: 'list', items: [{ title: model.title, subtitle: account.title, icon: model.icon, action: model.action }] },
      { ...form, children: [
        form.children.find((n) => n.bind === 'data.form.prompt'),
        gallery,
        extra.length && {
          type: 'collapsible', label: gallery ? '管理参考图' : '参考图 · 相册或历史',
          expanded: extra.some((n) => n.type === 'callout'), children: extra,
        },
        fields.length && { type: 'collapsible', label: count ? { $: 'data.tabs.parameters' } : '生成参数',
          children: [sequence, ...fields].filter(Boolean) },
      ].filter(Boolean) })
  } else {
    const tiles = screen === 'history' && body.find((n) => n.type === 'gallery')
    for (const node of body) {
      if (tiles && node.type === 'list' && tiles.items.length === node.items.length)
        children.push({ type: 'collapsible', label: '全部记录', children: [node] })
      else if (screen === 'detail' && node.items?.[0]?.action?.id === 'reference')
        children.push({ type: 'collapsible', label: '图片操作 · 下载或编辑', children: [node] })
      else children.push(node)
    }
    // 分段控件不会重复触发已选项。子页面另给同一分区保留明确的返回动作。
    if (screen !== area && !['review', 'running', 'response'].includes(screen))
      children.push({ type: 'actions', items: [{ label: '返回' + active.label, action: active.action }] })
  }
  return { ...view, children }
}
