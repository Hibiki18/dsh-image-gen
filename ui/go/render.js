import { icon } from './icons.js'

export function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}
export function button(label, symbol, run, cls = '') {
  const b = el('button', cls)
  b.type = 'button'
  if (symbol) b.append(icon(symbol))
  if (label) b.append(el('span', '', label))
  b.onclick = run
  return b
}

export const pressed = (node, selected) => node.setAttribute('aria-pressed', String(selected))
const display = (opt) => typeof opt === 'object' ? opt.label : opt
const rawValue = (opt) => typeof opt === 'object' ? opt.value : opt
export const keyFor = (n) => n.bind === 'data.tabs.area' ? 'navigation' : n.bind.slice('data.form.'.length)
export const keyInput = (node) => node.bind?.startsWith('data.form.apiKey_')
function fit(width, count, maximum, min, gap) {
  return Math.max(1, Math.min(count, maximum, Math.floor((width + gap) / (min + gap))))
}

// 保留至少 48 dp 的触控宽度。标签放不下就移到上一行，整组选项仍太长时使用现有选择器。
export function compactField(node, width, scale) {
  if (!node.compact) return {}
  const estimate = (str) => [...str].reduce((sum, c) => sum + (c.charCodeAt(0) < 128 ? 8 : 13), 0) * scale
  let type = node.type
  let need = type === 'stepper' ? 148 : 120
  if (type === 'segmented') {
    const cell = Math.max(48, ...node.options.map((opt) => estimate(display(opt)) + 10))
    need = cell * node.options.length + 4
    if (need > width - 2) {
      type = 'select'
      need = 120
    }
  }
  const inline = ['stepper', 'select', 'segmented'].includes(type) &&
    Math.max(4 * 13 * scale, estimate(node.label)) + 4 + need <= width - 2
  return { type, inline }
}

export function stretch(field) {
  field.style.height = 'auto'
  field.style.height = Math.min(field.scrollHeight + 2,
    Number(field.dataset.lines) * parseFloat(getComputedStyle(field).lineHeight) + 26) + 'px'
}

export function drawPanel(root, view, ui) {
  const { data, send, form, values, textScale, edit, pick, fold, inspect } = ui
  const resolve = (v) => v?.$ ? v.$.split('.').slice(1).reduce((obj, k) => obj?.[k], data) : v
  const control = (node, width) => {
    const layout = compactField(node, width, textScale)
    if (layout.type && layout.type !== node.type) node = { ...node, type: layout.type }
    const key = keyFor(node)
    const current = node.bind === 'data.tabs.area' ? data.tabs.area : values[key]
    const box = el('div', 'field')
    if (node.compact) box.classList.add('dense-field')
    if (layout.inline) box.classList.add('inline-field')
    box.dataset.key = key
    const title = el('label', 'field-name', node.label + (node.required ? ' *' : ''))
    title.htmlFor = ui.id + '-' + key
    if (node.type !== 'toggle') box.append(title)
    const put = (value) => edit(node, value)
    if (node.type === 'textField' || node.type === 'number') {
      const area = node.multiline
      const input = el(area ? 'textarea' : 'input', 'box')
      input.id = title.htmlFor
      if (area) {
        input.rows = node.minLines ?? 1
        input.dataset.lines = node.maxLines || 4
      }
      if (node.type === 'number') {
        input.type = 'number'
        input.min = node.min
        input.max = node.max
        input.step = 'any'
      }
      input.value = current ?? ''
      input.placeholder = node.placeholder ?? ''
      if (keyInput(node)) {
        if (ui.id === 'compact') {
          input.type = 'password'
          title.textContent = 'API Key'
        }
        if (ui.keyHint && !input.placeholder.includes('留空')) input.placeholder = ui.keyHint
      }
      input.autocomplete = 'off'
      input.setAttribute('spellcheck', 'false')
      input.oninput = () => {
        if (node.maxLength && [...input.value].length > node.maxLength)
          input.value = [...input.value].slice(0, node.maxLength).join('')
        // 手机密钥只保留在当前密码框，提交时再读取。电脑模拟仅同步“已填”状态。
        if (keyInput(node)) {
          if (ui.mockKey) put(ui.mockKey(input.value))
          if (box.querySelector('.counter')) box.querySelector('.counter').textContent = input.value.length + '/' + node.maxLength
          return
        }
        put(node.type === 'number' ? (input.value === '' ? null : Number(input.value)) : input.value)
      }
      box.append(input)
      if (node.maxLength) box.append(el('small', 'counter', [...input.value].length + '/' + node.maxLength))
    } else if (node.type === 'stepper') {
      const steps = el('div', 'stepper box')
      const step = (i) => {
        const b = button('', i < 0 ? 'minus' : 'add', () => put(Number(values[key]) + i))
        b.setAttribute('aria-label', (i < 0 ? '减少' : '增加') + node.label)
        b.disabled = i < 0 ? current <= node.min : current >= node.max
        return b
      }
      steps.append(step(-1), el('output', '', current), step(1))
      box.append(steps)
    } else if (node.type === 'toggle') {
      const toggle = button(node.label, null, () => put(!values[key]), 'toggle')
      toggle.append(el('i'))
      pressed(toggle, current)
      box.append(toggle)
    } else if (node.type === 'select') {
      const select = button(display(node.options.find((opt) => rawValue(opt) === current)) ?? '选择',
        null, () => pick(node, put, root), 'select box')
      select.id = title.htmlFor
      select.append(icon('down'))
      box.append(select)
    } else if (node.type === 'segmented') {
      const group = el('div', 'segments')
      const length = node.compact ? node.options.length : fit(width - 8, node.options.length, 4, 80 * textScale, 4)
      node.options.forEach((opt, i) => {
        if (i % length === 0) group.append(el('div', 'segment-row'))
        const btn = button(display(opt), null, () => put(rawValue(opt)))
        btn.setAttribute('aria-label', node.label + ' · ' + display(opt))
        btn.dataset.value = rawValue(opt)
        pressed(btn, current === rawValue(opt))
        group.lastChild.append(btn)
      })
      box.append(group)
    }
    return box
  }

  function render(node, width = ui.width) {
    const children = (box, w = width) => {
      for (const child of node.children) box.append(render(child, w))
      return box
    }
    const click = (i) => send(i.action, {}, root)
    switch (node.type) {
      case 'stack': return children(el('div', node.scene === 'detail' ? 'stack compact-detail' : 'stack'))
      case 'referenceRow': {
        const row = children(el('div', 'reference-row'))
        const count = row.querySelector('.stepper')
        count.setAttribute('role', 'group')
        count.setAttribute('aria-label', '生成张数')
        return row
      }
      case 'form': {
        const box = children(el('div', 'form'))
        const submit = button(node.submitLabel, null, () => form(node, root), 'primary')
        submit.dataset.submit = node.submit.id
        box.append(submit)
        return box
      }
      case 'text': return el('p', node.tone ?? (node.style ? 'heading' : ''), node.text)
      case 'codeBlock': return el('pre', 'response-body', node.code)
      case 'callout': return el('div', 'callout ' + node.tone, node.text)
      case 'emptyState': {
        const empty = el('div', 'empty')
        empty.append(icon(node.icon), el('b', '', node.title), el('p', 'muted', node.message))
        return empty
      }
      case 'keyValue': {
        const info = el('div', 'facts')
        for (const [k, v] of node.items) info.append(el('span', 'muted', k), el('span', '', v))
        return info
      }
      case 'list': {
        const list = el('div', 'list')
        for (const item of node.items) {
          const row = button('', item.icon, () => click(item), 'item' + (item.subtitle ? ' double' : ''))
          if (item.action) row.dataset.action = item.action.id
          const head = el('div', 'item-label')
          head.append(el('span', '', item.title))
          if (item.subtitle) head.append(el('small', '', item.subtitle))
          row.append(head)
          if (item.trailing) row.append(el('span', 'trailing', item.trailing))
          if (item.action) row.append(icon('right'))
          row.title = [item.title, item.subtitle, item.trailing].filter(Boolean).join(' · ')
          list.append(row)
        }
        return list
      }
      case 'actions': {
        const stack = node.items.length > 2 || width < 2 * 136 * Math.max(1, textScale) + 12
        const container = el('div', node.bar ? 'tools-row ' + node.bar : stack ? 'actions column' : 'actions')
        for (const item of node.items) {
          const space = width / node.items.length
          const tight = node.bar && space < item.label.length * 13 * textScale + (node.bar === 'image-tools' ? 8 : 38)
          const short = { reference: '作参考', attach: '附加', download: '下载', copy: '复制', reuse: '复用' }
          const label = tight ? short[item.action.id] ?? item.label : item.label
          const b = button(label, item.icon, () => click(item), node.bar ? 'tool' : 'action')
          if (node.bar) {
            b.title = item.label
            b.setAttribute('aria-label', item.label)
          }
          b.dataset.action = item.action.id
          container.append(b)
        }
        return container
      }
      case 'imageInfo': {
        const row = el('div', 'image-info')
        const web = button('网页版', node.item.icon, () => click(node.item))
        web.dataset.action = node.item.action.id
        web.title = node.hint
        web.setAttribute('aria-label', node.item.label)
        const caption = [resolve(node.caption), node.text].filter(Boolean).join(' · ')
        row.append(el('span', 'muted', caption), web)
        return row
      }
      case 'tabNav': {
        const tabs = el('div', 'tabs')
        const cols = fit(width, node.items.length, 4, 80 * textScale, 0)
        node.items.forEach((item, i) => {
          if (i % cols === 0) tabs.append(el('div', 'segment-row'))
          const b = button(item.label, null, () => click(item))
          b.dataset.action = item.action.id
          pressed(b, node.active === item.action.id)
          tabs.lastChild.append(b)
        })
        return tabs
      }
      case 'collapsible': {
        const details = el('details', 'fold')
        const summary = el('summary')
        const title = resolve(node.label)
        const id = title.split(' · ')[0]
        if (node.paired) {
          summary.title = node.label
          summary.setAttribute('aria-label', node.label)
          summary.append(icon('image'), el('span', '', '参考图'), icon('down'))
        } else summary.append(el('span', '', title), icon('down'))
        details.open = fold.get(id) ?? !!node.expanded
        details.ontoggle = () => {
          if (!details.isConnected) return
          fold.set(id, details.open)
          if (details.open) details.querySelectorAll('textarea').forEach(stretch)
          ui.measure()
        }
        details.append(summary, children(el('div', 'stack'), width - 24))
        return details
      }
      case 'image': case 'gallery': {
        const single = node.type === 'image'
        const tiles = el('div', single ? 'single' : 'tiles')
        // Flutter 图集的最后一行不拉伸；一张参考图也只占指定栅格中的一格。
        tiles.style.setProperty('--cols', fit(width, 4, node.columns ?? (width >= 320 ? 3 : 2), 72, 8))
        for (const item of node.items ?? [node]) {
          const src = resolve(item.src)
          const b = button('', null, () => item.action ? click(item) : inspect(img.getAttribute('src'), root), 'tile')
          const img = el('img')
          if (item.src?.$) img.dataset.picture = item.src.$.split('.').pop()
          if (src) img.src = src
          img.alt = item.alt || '预览图'
          b.append(img)
          if (item.caption) b.append(el('small', '', resolve(item.caption)))
          tiles.append(b)
        }
        return tiles
      }
      case 'textField': case 'number': case 'select': case 'toggle': case 'stepper': case 'segmented':
        return control(node, width)
      default: return el('div', 'callout warn', '预览器尚未适配此组件 · ' + node.type)
    }
  }
  const content = render(view)
  root.textContent = ''
  root.append(content)
  root.querySelectorAll('textarea').forEach(stretch)
}

export function updateFields(roots, node, value) {
  for (const root of roots) {
    const box = root.querySelector('[data-key="' + keyFor(node) + '"]')
    if (!box) continue
    const input = box.querySelector('input,textarea')
    if (input) {
      if (document.activeElement !== input) input.value = value ?? ''
      if (input.tagName === 'TEXTAREA') stretch(input)
      const counter = box.querySelector('.counter')
      if (counter) counter.textContent = [...input.value].length + '/' + node.maxLength
    }
    const count = box.querySelector('output')
    if (count) {
      count.textContent = value
      count.previousElementSibling.disabled = value <= node.min
      count.nextElementSibling.disabled = value >= node.max
    }
    const toggle = box.querySelector('.toggle')
    if (toggle) pressed(toggle, value)
    const select = box.querySelector('.select span')
    if (select) select.textContent = display(node.options.find((opt) => rawValue(opt) === value))
    for (const b of box.querySelectorAll('.segments button')) pressed(b, b.dataset.value === value)
  }
}
