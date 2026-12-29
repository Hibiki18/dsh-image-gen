import { compactView, parameterLabel } from './layout.js'
import { drawPanel, updateFields, keyInput, keyFor, stretch, el, button, pressed } from './render.js'
import { icon } from './icons.js'

const api = window.dshCanvas
const root = document.querySelector('#studio')
const retry = document.querySelector('#retry')
const overlay = document.querySelector('.overlay')
const message = document.querySelector('#message')
const fold = new Map()
const size = (value) => new TextEncoder().encode(JSON.stringify(value)).length
const keySelector = '[data-key^="apiKey_"] input'
const fields = (node) => node.bind ? [node] : (node.children ?? []).flatMap(fields)
let frame, values = {}, textScale = 1, timer, inFlight, width
const dirty = new Set()

function notice(text) {
  clearTimeout(timer)
  message.textContent = text
  message.hidden = false
  timer = setTimeout(() => { message.hidden = true }, 3200)
}

function close() {
  overlay.hidden = true
  overlay.replaceChildren()
}

function sheet(title) {
  const box = el('section', 'sheet')
  const top = el('div', 'sheet-heading')
  const cancel = button('', 'close', close)
  cancel.setAttribute('aria-label', '关闭')
  top.append(el('b', '', title), cancel)
  box.append(top)
  overlay.replaceChildren(box)
  overlay.hidden = false
  return box
}

function pick(node, put) {
  const box = sheet(node.label)
  for (const opt of node.options) {
    const value = opt.value ?? opt
    const choice = button(opt.label ?? opt, null, () => { close(); put(value) }, 'option')
    if (values[keyFor(node)] === value) {
      choice.append(icon('check'))
      pressed(choice, true)
    }
    box.append(choice)
  }
}

function inspect(src) {
  if (!src) return notice('缩略图暂不可用，请查看原图。')
  const img = el('img', 'large-image')
  img.src = src
  img.alt = '缩略预览'
  sheet('缩略预览').append(img)
}

// WebView 的按键与选项只改本地草稿。严格由点按发起一次 invoke，不在计时器或输入事件中提交。
function edit(node, value) {
  const key = keyFor(node)
  values[key] = value
  dirty.add(key)
  updateFields([root], node, value)
  if (key === 'auth') syncAuth()
  const label = [...root.querySelectorAll('summary span')].find((e) => e.textContent.startsWith('参数 · '))
  if (label) label.textContent = parameterLabel(fields(frame.view), values)
}

function syncAuth() {
  const secret = root.querySelector(keySelector)
  if (!secret) return
  const none = values.auth === 'none'
  secret.closest('.field').hidden = none
  if (none) secret.value = ''
}

async function invoke(id, payload) {
  if (inFlight) return
  if (size(payload) > 4096) return notice('本次输入超过 4 KiB，请缩短内容。')
  const token = {}
  inFlight = token
  // 超时只给出恢复入口，不自动重放任何动作。
  const watchdog = setTimeout(() => {
    if (token !== inFlight) return
    retry.hidden = false
    inFlight = null
    notice('暂未收到响应，请先查看历史，避免重复提交。')
  }, 15000)
  try {
    await api.invoke(id, payload)
  } catch {
    retry.hidden = false
    notice('操作未能确认，请刷新查看。')
  } finally {
    clearTimeout(watchdog)
    if (token === inFlight) inFlight = null
  }
}

function form(node) {
  const entry = {}
  const secret = root.querySelector(keySelector)
  for (const field of fields(node)) {
    const key = keyFor(field)
    const value = keyInput(field) ? secret?.value ?? '' : values[key] ?? null
    if (field.required && !String(value ?? '').trim()) {
      const input = document.getElementById('compact-' + key)
      const group = input?.closest('details')
      if (group) group.open = true
      input?.focus()
      return notice('请填写' + field.label)
    }
    entry[field.bind] = value
  }
  const payload = { ...node.submit.args, values: entry }
  if (size(payload) > 4096) return notice('表单超过 4 KiB，请缩短内容。')
  if (inFlight) return
  if (secret) secret.value = ''
  return invoke(node.submit.id, payload)
}

function send(action) {
  const payload = { ...action.args }
  // 切换模型、开相册等操作只捎带已编辑的普通字段。密钥没有 onChange，不能进入 dirty。
  if (dirty.size && ['create', 'edit'].includes(frame.screen)) {
    payload.draft = Object.fromEntries([...dirty].map((key) => ['data.form.' + key, values[key]]))
  }
  return invoke(action.id, payload)
}

function paint(reset) {
  if (!frame?.view) return
  width = root.clientWidth
  const old = root.querySelector(keySelector)
  const offset = window.scrollY
  drawPanel(root, compactView(frame.view, values), {
    id: 'compact', width, textScale, data: frame, values, edit, pick, send, form, fold, inspect, measure() {},
  })
  // 切换手填模式或横竖屏时只在同一输入绑定间保留尚未提交的值。
  const secret = root.querySelector(keySelector)
  if (old && old.id === secret?.id) secret.value = old.value
  syncAuth()
  if (reset) window.scrollTo(0, 0)
  else window.scrollTo(0, offset)
}

function receive(data) {
  if (data?.error) {
    retry.hidden = false
    root.replaceChildren(el('p', 'callout warn', data.error))
    frame = null
    return
  }
  if (!data?.view) return
  retry.hidden = true
  const reset = frame?.stamp !== data.stamp
  // 缩略图经订阅陆续抵达，只换图片，不打断用户正在进行的输入。
  if (!reset && JSON.stringify(data.view) === JSON.stringify(frame.view)) {
    frame = data
    for (const img of root.querySelectorAll('[data-picture]')) {
      const src = data.pictures?.[img.dataset.picture]
      if (src && img.src !== src) img.src = src
    }
    const label = root.querySelector('.image-info .muted')
    const info = compactView(frame.view, values).children.find((n) => n.type === 'imageInfo')
    if (label && info) label.textContent = [data.preview, info.text].filter(Boolean).join(' · ')
    return
  }
  if (reset) {
    fold.clear()
    dirty.clear()
    close()
  }
  frame = data
  const draft = { ...data.form }
  for (const k of dirty) if (Object.hasOwn(draft, k)) draft[k] = values[k]
  values = draft
  paint(reset)
}

function theme(t) {
  if (!t) return
  document.body.dataset.theme = t.dark ? 'dark' : 'light'
  // 宿主已经设置 WebView 的 textZoom；比例仅用于计算何时换行。
  const scale = Math.min(3, Math.max(.5, Number(t.textScale) || 1))
  if (textScale !== scale) {
    textScale = scale
    paint(false)
  }
}

overlay.addEventListener('click', (e) => { if (e.target === overlay) close() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() })
document.querySelector('#classic').onclick = () => invoke('classic', {})
retry.onclick = () => invoke('reconnect', {})
window.addEventListener('resize', () => {
  if (width !== root.clientWidth) paint(false)
  else root.querySelectorAll('textarea').forEach(stretch)
})
if (api) {
  api.onTheme(theme)
  api.onInit((p) => { theme(p.theme); receive(p.data) })
  api.onPatch((p) => receive(p.data))
  api.ready()
  setTimeout(() => {
    if (!frame) {
      retry.hidden = false
      root.replaceChildren(el('p', 'muted', '正在等待主机数据，请刷新或打开兼容面板。'))
    }
  }, 4500)
} else root.textContent = '请从 DSH Go 中打开图片创作。'
