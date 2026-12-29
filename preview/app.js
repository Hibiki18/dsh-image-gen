import { createHost, walk } from './host.js'
import { nativeView } from '../mobile/native.js'
import { compactView, pages, analyze, parameterLabel } from '../ui/go/layout.js'
import { drawPanel, updateFields, el, pressed, button, keyFor, keyInput, stretch } from '../ui/go/render.js'
import { icon, icons } from '../ui/go/icons.js'

const $ = (q, parent = document) => parent.querySelector(q)
const all = (q, parent = document) => [...parent.querySelectorAll(q)]
const stage = $('#stage'), devices = $('#devices'), controls = $('#controls')
const frames = all('.device').map((frame) => {
  frame.append($('#device-template').content.cloneNode(true))
  if (frame.dataset.kind === 'compact') {
    const link = button('改用原生面板', null, () => $('#modes [data-mode=current]').click(), 'classic-link')
    $('.scroll', frame).replaceChildren($('.content', frame), link)
  }
  return { frame, root: $('.content', frame), scroll: $('.scroll', frame), fold: new Map(),
    phone: $('.phone', frame), id: frame.dataset.kind }
})
icons(document)
all('.dropdown').forEach((box) => box.append(icon('down')))
const symbols = ['spark', 'image', 'checklist', 'gallery', 'history', 'link', 'add']
for (const [i, [name, title]] of pages.entries()) {
  const b = button(title, symbols[i], () => {
    controls.classList.remove('open')
    operate(() => host.scene(name))
  })
  b.dataset.scene = name
  $('#scenes').append(b)
}

let host, snapshot, values = {}, currentStamp, timer, focusBefore, ratio, activeModal
let width = 366, height = 800, textScale = 1, mode = 'both', theme = 'dark', zoom = 0
const toast = (message) => {
  clearTimeout(timer)
  const note = $('#notice')
  note.textContent = message
  note.hidden = false
  timer = setTimeout(() => { note.hidden = true }, 3000)
}
const showError = (error) => {
  console.error(error)
  toast(error.message || '当前操作未能模拟，请重置后再试。')
}
async function operate(action) {
  const source = host
  try {
    await action()
    if (host === source) await refresh()
  } catch (error) { showError(error) }
}

function close() {
  if (!activeModal) return
  activeModal.hidden = true
  activeModal.replaceChildren()
  activeModal = null
  focusBefore?.focus({ preventScroll: true })
}
function sheet(root, title) {
  close()
  focusBefore = document.activeElement
  const overlay = $('.overlay', root.closest('.display'))
  activeModal = overlay
  overlay.hidden = false
  const content = el('section', 'sheet')
  const heading = el('div', 'sheet-heading')
  const cancel = button('', 'close', close)
  cancel.title = '关闭'
  heading.append(el('b', '', title), cancel)
  content.append(heading)
  overlay.replaceChildren(content)
  overlay.onclick = (event) => { if (event.target === overlay) close() }
  cancel.focus({ preventScroll: true })
  return content
}
function pick(node, put, root) {
  const content = sheet(root, node.label)
  for (const opt of node.options) {
    const val = opt.value ?? opt
    const b = button(opt.label ?? opt, null, () => { close(); put(val) }, 'option')
    if (values[keyFor(node)] === val) {
      b.append(icon('check'))
      pressed(b, true)
    }
    content.append(b)
  }
}
function inspect(src, root, title = '图片预览') {
  const box = sheet(root, title)
  const img = el('img', 'large-image')
  img.src = src
  img.alt = title
  box.append(img)
}
function album(effect, root, mask) {
  const box = sheet(root, mask ? '选择 PNG 蒙版' : '选择参考图')
  const tiles = el('div', 'sample-grid')
  const attach = (files) => { close(); operate(() => host.picked(files)) }
  for (let i = 0; i < 6; i++) {
    const img = host.sample(i)
    const b = button('', null, () => attach([img]))
    const image = el('img')
    image.src = img.src
    image.alt = img.name
    b.append(image)
    tiles.append(b)
  }
  const file = el('input')
  file.type = 'file'
  file.multiple = effect.maxFiles > 1
  file.accept = mask ? 'image/png' : 'image/png,image/jpeg,image/webp,image/gif'
  file.hidden = true
  file.onchange = async () => {
    const files = Array.from(file.files)
    if (!files.length) return
    if (mask && files.some((f) => f.type !== 'image/png')) return toast('请选择 PNG 蒙版')
    if (files.length > effect.maxFiles || files.some((f) => f.size > 8 * 1024 ** 2) ||
      files.reduce((sum, f) => sum + f.size, 0) > 16 * 1024 ** 2) return toast('超过图片数量或大小限制')
    if (files.some((f) => !/^image\/(png|jpeg|webp|gif)$/.test(f.type))) return toast('请选择 PNG、JPEG、WebP 或 GIF 图片')
    const pictures = await Promise.all(files.map(async (f) => ({
      src: URL.createObjectURL(f), name: f.name, mime: f.type,
      size: f.size, ext: f.type.split('/')[1].replace('jpeg', 'jpg'),
    })))
    for (const p of pictures) localImages.add(p.src)
    attach(pictures)
  }
  if (!mask) box.append(el('p', 'muted', '点选一张样图，或从电脑选图。'), tiles)
  box.append(file, button('从电脑选择', 'image', () => file.click(), 'action'))
}
const localImages = new Set()
let lastRoot
window.addEventListener('preview-download', (event) => {
  inspect(event.detail.image.src, lastRoot, '模拟下载 · 原图预览')
})

function edit(node, value) {
  if (node.bind === 'data.tabs.area') return send(node.onChange, { bind: node.bind, value }, frames[0].root)
  values[keyFor(node)] = value
  updateFields(frames.map((frame) => frame.root), node, value)
  if (keyFor(node) === 'n') {
    const summary = all('summary span', frames[0].root).find((e) => e.textContent.startsWith('生成参数 · '))
    if (summary) summary.textContent = '生成参数 · ' + value + ' 张'
    snapshot.data.tabs.parameters = '生成参数 · ' + value + ' 张'
  }
  if (keyInput(node)) return
  host.send(node.onChange, { bind: node.bind, value }).then((effect) => {
    if (effect?.type === 'refresh') return refresh()
  }).catch(showError)
  // 修改折叠参数时，同步更新折叠栏的摘要。
  const label = all('summary span', frames[1].root).find((e) => e.textContent.startsWith('参数 · '))
  if (label) label.textContent = parameterLabel(walk(snapshot.view).filter((n) => n.bind && n.options), values)
  measure()
}
function form(node, root) {
  const fields = walk(node).filter((n) => n.bind)
  const missing = fields.find((n) => n.required && !String(values[keyFor(n)] ?? '').trim())
  if (missing) {
    const input = $('[data-key="' + keyFor(missing) + '"] input,[data-key="' + keyFor(missing) + '"] textarea', root)
    input?.focus()
    return toast('请填写' + missing.label)
  }
  const entry = Object.fromEntries(fields.map((field) => [field.bind, values[keyFor(field)] ?? (keyInput(field) ? '' : null)]))
  if (new TextEncoder().encode(JSON.stringify({ values: entry, ...node.submit.args })).length > 4096)
    return toast('表单超过 4 KiB，请缩短内容。')
  send(node.submit, { values: entry }, root)
}
async function send(action, payload, root) {
  lastRoot = root
  try {
    const result = await host.send(action, payload)
    let shouldRefresh = false
    for (const e of [result].flat()) {
      if (e?.type === 'refresh') shouldRefresh = true
      if (e?.type === 'toast') toast(['download', 'downloadResponse'].includes(action.id) ? '模拟下载，不写入文件。' : e.text)
      if (e?.type === 'pickImage') album(e, root, action.id === 'pickMask')
      if (e?.type === 'pickFile') {
        const box = sheet(root, '模拟导入')
        box.append(el('p', 'muted', '预览只会使用虚拟凭据，不会读取密钥文件。'),
          button('使用模拟凭据', 'check', () => { close(); operate(() => host.picked(['demo'])) }, 'action'))
      }
      if (e?.type === 'open') toast('离线预览不跳转到宿主。')
      if (e?.type === 'attach') toast('已模拟添加到会话输入框。')
      if (e?.copy) {
        const label = action.id === 'copyResponse' ? '响应' : '提示词'
        try { await navigator.clipboard.writeText(e.copy); toast(label + '已复制') }
        catch { const box = sheet(root, '复制' + label); box.append(el('p', '', e.copy)) }
      }
    }
    if (shouldRefresh) await refresh()
  } catch (error) { showError(error) }
}

function measure() {
  for (const f of frames) {
    if (!f.frame.offsetWidth) continue
    const cta = $('[data-submit="review"]', f.root)
    const area = f.scroll
    const total = Math.round(area.scrollHeight)
    const lowerInset = $('.systemkeys', f.frame).offsetHeight
    const delta = cta ? Math.max(0, Math.round((cta.getBoundingClientRect().bottom -
      area.getBoundingClientRect().top) / ratio + area.scrollTop) - area.clientHeight + lowerInset) : 0
    const status = $('.measurement', f.frame)
    const badge = el('span', cta && delta === 0 ? 'good' : '')
    badge.append(icon(cta && delta === 0 ? 'check' : cta ? 'down' : 'phone'),
      document.createTextNode(cta ? delta ? '再滚动 ' + delta + ' dp 可核对' : '首屏可核对' :
        total > area.clientHeight ? '可滚动 ' + (total - area.clientHeight) + ' dp' : '首屏完整显示'))
    status.replaceChildren(badge)
  }
}

function fit() {
  const count = mode === 'both' ? 2 : 1
  const space = stage.clientWidth
  const gap = Math.max(22, Math.min(space * .085, 110))
  const natural = Math.min((stage.clientHeight - 116) / (height + 14),
    (space - (space > 740 ? 64 : 26) - gap * (count - 1)) / count / (width + 14))
  ratio = zoom || Math.min(1.4, Math.max(.57, natural))
  devices.style.setProperty('--gap', gap + 'px')
  for (const f of frames) {
    f.frame.hidden = mode !== 'both' && mode !== f.id
    const bounds = $('.bounds', f.frame)
    bounds.style.width = (width + 14) * ratio + 'px'
    bounds.style.height = (height + 14) * ratio + 'px'
    f.phone.style.width = width + 14 + 'px'
    f.phone.style.height = height + 14 + 'px'
    f.phone.style.transform = 'scale(' + ratio + ')'
    f.phone.style.setProperty('--fs', textScale)
    f.phone.style.setProperty('--preview-height', Math.round((height - 100) * .42) + 'px')
    f.phone.dataset.theme = theme
    if (!f.frame.hidden) all('textarea', f.root).forEach(stretch)
  }
  $('#zoom-text').textContent = (zoom ? '' : '适应 · ') + Math.round(100 * ratio) + '%'
  $('#minus').disabled = ratio <= .5
  $('#plus').disabled = ratio >= 1.6
  measure()
}
function render() {
  if (!snapshot) return
  const view = snapshot.view
  const { scene, nav, source } = analyze(view)
  const stamp = nav.items[0].action.args.stamp
  const changed = stamp !== currentStamp
  currentStamp = stamp
  all('[data-scene]').forEach((b) => pressed(b, b.dataset.scene === scene))
  const p = $('#provider')
  const selected = host.config.profiles.find((profile) => profile.name === source?.items[0].title)
  const old = p.value
  p.replaceChildren(...host.config.profiles.map((profile) => new Option(profile.name, profile.id)))
  p.value = selected?.id ?? (host.config.profiles.some((v) => v.id === old) ? old : host.config.defaultId)
  p.disabled = !p.length
  for (const f of frames) {
    const oldScroll = f.scroll.scrollTop
    if (changed) f.fold.clear()
    drawPanel(f.root, f.id === 'compact' ? compactView(view, values) : nativeView(view, snapshot.screen), {
      id: f.id, width: width - (f.id === 'compact' ? 32 : 88), textScale, values, data: snapshot.data, fold: f.fold,
      keyHint: '输入 demo 试用，请勿填真实 Key', mockKey: (v) => v.trim() ? 'demo' : '',
      send, edit, form, pick, inspect, measure,
    })
    f.scroll.scrollTop = changed ? 0 : oldScroll
    $('.go-back', f.frame).onclick = () => {
      if (scene === 'response') return send(walk(view).find((n) => n.id === 'responseBack'), {}, f.root)
      if (scene === 'create' && source) {
        f.scroll.scrollTop = 0
        return toast('已在创作首页。预览不会退出浏览器。')
      }
      send(nav.items[scene === 'detail' ? 1 : 0].action, {}, f.root)
    }
  }
  fit()
}
async function refresh() {
  const owner = host
  const next = await owner.read()
  if (owner !== host) return
  snapshot = next
  const secret = walk(snapshot.view).find(keyInput)
  const filled = secret && values[keyFor(secret)]
  values = { ...snapshot.data.form }
  if (filled) values[keyFor(secret)] = 'demo'
  render()
}
function applySettings() {
  for (const b of all('[data-mode]')) pressed(b, b.dataset.mode === mode)
  for (const b of all('#themes button')) pressed(b, b.dataset.theme === theme)
  $('#font-label').textContent = Math.round(textScale * 100) + '%'
  $('#font').style.setProperty('--progress', ((textScale * 100 - 85) / .55) + '%')
  document.body.dataset.mode = mode
  close()
  fit()
}
function reset() {
  host?.close()
  for (const url of localImages) URL.revokeObjectURL(url)
  localImages.clear()
  host = createHost(() => refresh().catch(showError))
  mode = window.innerWidth < 640 ? 'compact' : 'both'
  width = 366; height = 800; textScale = 1; theme = 'dark'; zoom = 0
  $('#device').selectedIndex = 0
  $('#font').value = 100
  $('#provider').replaceChildren()
  $('#notice').hidden = true
  stage.scrollTo(0, 0)
  applySettings()
  refresh().catch(showError)
}
for (const b of all('[data-mode]')) b.onclick = () => {
  mode = b.dataset.mode; zoom = 0; stage.scrollTo(0, 0); applySettings()
}
for (const b of all('#themes button')) b.onclick = () => { theme = b.dataset.theme; applySettings() }
$('#provider').onchange = (e) => operate(() => host.select(e.target.value))
$('#device').onchange = (event) => {
  ;[width, height] = event.target.value.split('x').map(Number)
  zoom = 0
  applySettings(); render()
}
$('#font').oninput = (event) => { textScale = Number(event.target.value) / 100; applySettings(); render() }
$('#reset').onclick = reset
$('#full').onclick = async () => {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
    else await document.exitFullscreen()
  } catch { toast('可按 F11 进入全屏。') }
}
document.onfullscreenchange = () => {
  $('#full').replaceChildren(icon(document.fullscreenElement ? 'shrink' : 'expand'))
  $('#full').title = document.fullscreenElement ? '退出全屏' : '全屏预览'
}
$('#explain').onclick = () => $('#help').showModal()
$('#open-settings').onclick = () => controls.classList.toggle('open')
$('#fit').onclick = () => { zoom = zoom ? 0 : 1; fit() }
for (const [id, n] of [['#minus', -1], ['#plus', 1]]) {
  $(id).onclick = () => { zoom = Math.max(.5, Math.min(1.6, (Math.round(ratio * 10) + n) / 10)); fit() }
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { close(); controls.classList.remove('open') }
})
stage.addEventListener('pointerdown', () => controls.classList.remove('open'))
new ResizeObserver(fit).observe(stage)
reset()
