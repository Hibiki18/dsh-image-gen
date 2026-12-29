// Canvas 只拿视图和当前表单的公开值。服务、密钥、选图句柄和原图都留在引擎端。
const maxBytes = 32 * 1024
const size = (o) => Buffer.byteLength(JSON.stringify(o))

export function canvasFrame(view, screen, stamp, data) {
  // Canvas 的编辑留在本地，点按时一次提交。绑定字段的值已在 form 中，无须重复传输。
  const tree = JSON.parse(JSON.stringify(view, (_, node) => {
    if (!node?.bind) return node
    const { value, onChange, ...field } = node
    return field
  }))
  const frame = { view: tree, stamp, screen, form: data.form, preview: data.preview, pictures: {} }
  let bytes = size(frame)
  if (bytes > maxBytes) return { error: '该页数据过大，请改用原生面板。' }
  // 大批量参考图可能放不下所有缩略图，优先保留字段、按钮和原图操作。
  for (const [id, src] of Object.entries(data.pictures)) {
    const cost = size({ [id]: src })
    if (bytes + cost > maxBytes) continue
    frame.pictures[id] = src
    bytes += cost
  }
  return frame
}

export function registerCanvas(bridge, { subscribe, handle, render }) {
  if (typeof bridge.canvas !== 'function') return
  const scoped = (scope) => ({ ...scope, compact: true })
  bridge.canvas('compact', {
    data(scope, emit) {
      const target = scoped(scope)
      const stop = subscribe(target, emit)
      void render(target)
      return stop
    },
  })
  // 0.5 的文件选择回调只在 panel 或同 id 的 on() 上查找，因此普通点按和回调共用此注册。
  bridge.on('compact', async (scope, event) => {
    const target = scoped(scope)
    if (event.action === 'classic') return { open: 'panel:studio' }
    if (event.action === 'reconnect') {
      await render(target)
      return []
    }
    const result = await handle(target, event)
    const effects = [result].flat().filter(Boolean)
    // refresh/patch 效果针对普通面板，Canvas 由订阅流送达新画面。
    if (effects.some((e) => e.type === 'refresh' || e.patch)) await render(target)
    return effects.filter((e) => e.type !== 'refresh' && !e.patch)
  })
}
