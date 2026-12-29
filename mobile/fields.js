import { capabilities, labels } from '../lib/catalog.js'
import { validate } from '../lib/adapters.js'
import { check, record } from '../lib/common.js'

const words = {
  auto: '自动', low: '低', medium: '中', high: '高', xhigh: '极高', max: '最高',
  standard: '标准', fast: '快速', opaque: '不透明', transparent: '透明',
  url: '链接', b64_json: 'Base64', base64: 'Base64', true: '开启', false: '关闭',
}
export const option = (value, label = words[value] ?? String(value)) => ({ label, value: String(value) })
export const defaults = '_default'
export const choices = (values) => [option(defaults, '默认'), ...values.slice(0, 23).map((v) => option(v))]
export function change(s, id, args = {}) {
  // 行和按钮的目标存在主机端。客户端只回传一次视图内的序号，不能夹带别的图片、连接或操作。
  const index = s.actions.push({ id, args }) - 1
  return { id, args: { stamp: s.stamp, index } }
}
export const field = (s, key, label, type, value, attrs = {}) => {
  const bind = 'data.form.' + key
  s.fields[key] = value
  return { type, label, bind, value, onChange: change(s, 'change'), ...attrs }
}

// 表单在客户端会缓存未提交的编辑。只读取当前视图真正声明过的绑定，不接受额外的地址、路径或密钥。
export function values(s, v) {
  check(record(v), '请刷新表单。')
  const entries = Object.entries(v)
  check(entries.every(([k, x]) => k.startsWith('data.form.') && Object.hasOwn(s.fields, k.slice(10)) &&
    (x === null || ['string', 'number', 'boolean'].includes(typeof x))), '表单字段已变化，请重新确认。')
  return Object.fromEntries(entries.map(([k, x]) => [k.slice(10), x]))
}

export function capability(s) {
  const { profile: p, model, refs, opts } = s
  return capabilities(p.kind, model, refs.length, opts, p.specs?.[model])
}

export function inputs(s, cap) {
  const main = [], extra = []
  const count = Math.min(cap.count, 4)
  if (count > 1)
    main.push(field(s, 'n', '张数', 'stepper', Math.min(s.opts.n ?? 1, count), { min: 1, max: count }))
  for (const [key, spec] of Object.entries(cap.fields)) {
    if (key === 'sequential') continue
    const limit = cap.limits?.[key] ?? {}
    const stored = s.opts[key]
    const label = key === 'prompt_extend' && s.profile.kind === 'venice' ? '提示词增强（可能收费）' : labels[key]
    if (Array.isArray(spec)) {
      const options = choices(spec)
      const choice = options.some((x) => x.value === String(stored)) ? String(stored) : defaults
      const important = ['size', 'area', 'quality', 'ratio'].includes(key)
      const fields = important ? main : extra
      fields.push(field(s, key, label, important && options.length <= 5 ? 'segmented' : 'select', choice, { options }))
      if (key === 'size') {
        extra.push(field(s, 'customSize', '自定义宽高（优先）', 'textField',
          s.opts.customSize ?? (stored && !spec.includes(stored) ? stored : ''),
          { maxLength: 12, placeholder: '例如 1024x1536' }))
      }
    } else if (spec === 'text') {
      extra.push(field(s, key, label, 'textField', stored ?? '',
        { maxLength: Math.min(limit.max ?? 500, 220), multiline: true, maxLines: 3 }))
    } else {
      extra.push(field(s, key, label, 'number', stored ?? null, {
        min: limit.min ?? 0,
        max: limit.max ?? (spec === 'integer' ? 2147483647 : 100),
      }))
    }
  }
  return [...main, ...(extra.length ? [{ type: 'collapsible', label: '高级参数', children: extra }] : [])]
}

export function generation(s, form) {
  const { profile: p, model, refs, mask } = s
  const cap = capability(s)
  const raw = { prompt: form.prompt, n: form.n ?? 1 }
  check(Number.isInteger(raw.n) && raw.n <= 4, '手机面板每次最多生成 4 张。')
  for (const [key, field] of Object.entries(cap.fields)) {
    const v = key === 'sequential' ? s.opts.sequential : form[key]
    if (v === undefined || v === null || v === '' || v === defaults) continue
    if (Array.isArray(field) && field.includes(true)) {
      check(['true', 'false', true, false].includes(v), '请选择有效的开关项。')
      raw[key] = v === true || v === 'true'
    } else raw[key] = v
  }
  if (form.customSize) raw.size = String(form.customSize).trim()
  if (mask) raw.mask = 'mask'
  const options = validate(p.kind, model, raw, refs.length, p.specs?.[model])
  return { ...options, profile: p.id, model }
}
