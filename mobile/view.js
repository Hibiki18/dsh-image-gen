import { labels, providers } from '../lib/catalog.js'
import { endpoint } from '../lib/adapters.js'
import { veniceLabel } from '../lib/venice.js'
import { capability, change, field, inputs, option } from './fields.js'

export const short = (s, n = 150) => {
  const chars = [...String(s ?? '')]
  return chars.length > n ? chars.slice(0, n - 1).join('') + '…' : chars.join('')
}
const text = (value, muted = false) => ({ type: 'text', text: short(value, 2000), ...(muted && { tone: 'muted' }) })
const heading = (value) => ({ ...text(value), style: { size: 'subtitle', weight: 'semibold' } })
const note = (value, tone = 'info') => ({ type: 'callout', tone, text: short(value, 1200) })
const info = (items) => ({ type: 'keyValue', items })
const list = (items) => ({ type: 'list', items })
const button = (s, label, icon, action, args) => ({
  label, icon, action: change(s, action, args),
})
const actions = (...items) => ({ type: 'actions', items: items.filter(Boolean) })
const form = (s, children, submit, submitLabel) => ({
  type: 'form', children: children.filter(Boolean), submit: change(s, submit), submitLabel,
})
const empty = (title, message, icon) => ({ type: 'emptyState', title, message, icon })
const pageSize = 8
const date = (time) => new Date(time).toLocaleString('zh-CN', { hour12: false })
const modelTitle = (model, specs) => short(veniceLabel(model, specs), 180)

function paged(s, rows) {
  const last = Math.max(0, Math.ceil(rows.length / pageSize) - 1)
  const offset = Math.min(last, s.page) * pageSize
  return [
    !!rows.length && list(rows.slice(offset, offset + pageSize)),
    last > 0 && actions(
      offset > 0 && button(s, '上一页', 'history', 'page', { index: offset / pageSize - 1 }),
      offset < pageSize * last && button(s, '下一页', 'list', 'page', { index: offset / pageSize + 1 }),
    ),
  ]
}

function profileList(s, config) {
  const manage = s.screen === 'connections'
  const rows = config.profiles.map((p) => ({
    title: p.name, subtitle: short(providers[p.kind].label + ' · ' + p.models[0]),
    icon: p.id === config.defaultId ? 'star' : 'link',
    trailing: p.id === config.defaultId ? '默认' : p.models.length + ' 个模型',
    action: change(s, manage ? 'manage' : 'select', { id: p.id }),
  }))
  return [
    heading(manage ? '服务连接' : '选择连接'),
    manage && actions(button(s, '添加连接', 'add', 'new')),
    !rows.length && empty('连接图片服务', '选择服务商，配置地址、模型和密钥。', 'link'),
    ...paged(s, rows),
    manage && text('已有网页版连接可直接使用。如果原生设置没有密钥输入框，可在网页版「设置 → 图片创作 → 连接」添加。', true),
    manage && actions(button(s, '插件设置', 'settings', 'plugins'), button(s, '网页版配置', 'globe', 'web')),
  ]
}

function edit(s) {
  const p = { ...s.draft, ...s.editing }
  const preset = providers[p.kind]
  const venice = p.kind === 'venice'
  const native = venice || p.kind === 'grok'
  return [
    heading((p.id ? '编辑 · ' : '添加 · ') + preset.label),
    text('下一步可绑定插件设置中填写的密钥，也可从文本文件导入。请勿将密钥粘贴到下方表单。', true),
    form(s, [
      field(s, 'name', '连接名称', 'textField', p.name, { required: true, maxLength: 60 }),
      field(s, 'base', 'API 前缀', 'textField', p.base, { required: true, maxLength: 600, placeholder: 'https://example.com/v1' }),
      field(s, 'models', '模型 ID（每行一个，首个为默认）', 'textField', Array.isArray(p.models) ? p.models.join('\n') : p.models,
        { multiline: true, maxLines: 4, maxLength: 1500, required: !venice,
          placeholder: venice ? '留空自动读取文生图和编辑模型' : '请填写完整模型 ID' }),
      !venice && text('保存后可从站点读取更多模型。', true),
      p.id && !s.draft.replace && field(s, 'replace', '更换密钥', 'toggle', !!p.replace),
      p.kind !== 'grok' && { type: 'collapsible', label: '鉴权与请求格式', children: [
        field(s, 'auth', '鉴权方式', 'select', p.auth, { options: [
          option('bearer', 'Bearer'), option('google', 'x-goog-api-key'), option('key', 'api-key'),
          option('xkey', 'x-api-key'), option('none', '无需密钥'),
        ] }),
        !native && field(s, 'path', '固定请求路径（选填）', 'textField', p.path, { maxLength: 260 }),
        p.kind === 'relay' && field(s, 'edits', '编辑格式', 'segmented', p.edits, { options: ['multipart', 'json'] }),
      ].filter(Boolean) },
    ], 'checkConnection', '核对连接'),
  ]
}

function settings(s, caps) {
  const p = s.draft
  const binding = s.screen === 'bind'
  const needsKey = binding && p.auth !== 'none' && p.replace
  return [
    heading(binding ? '确认保存连接' : p.name),
    text(p.base + (p.path || '')),
    info([
      ['协议', providers[p.kind].label], ['鉴权', p.auth], ['模型', String(p.models.length) + ' 个'],
      ...(p.models.length ? [['首选', p.models[0]]] : []),
    ]),
    binding && !needsKey && note(p.auth === 'none' ? '此连接不使用密钥。' : '保留该连接已保存的密钥。'),
    needsKey && note(s.fileKey ? '已读取密钥。请在两分钟内核对域名并保存，原文件不会被删除。' :
      s.expected ? '已找到待用密钥。请核对域名，确认后会将其绑定到上面的地址。' :
        '请在插件设置里为图片创作写入 API Key，返回后点「刷新密钥」。也可用网页版直接添加连接。', 'warn'),
    needsKey && actions(button(s, '插件设置', 'settings', 'plugins'), button(s, '刷新密钥', 'refresh', 'reloadKey'),
      button(s, '网页版配置', 'globe', 'web')),
    needsKey && caps.features?.includes('files') && !s.fileKey && {
      type: 'collapsible', label: '从文件导入密钥', children: [
        text('仅在信任当前引擎时使用。只选一份仅含 API Key 的 .txt，文件将交给当前主机，内容不会发给会话模型。', true),
        actions(button(s, '选择密钥文件', 'file', 'pickKey')),
      ],
    },
    binding && !p.models.length && text('将匿名读取 Venice 公开目录，选取首个生成和编辑模型。', true),
    binding ? actions(button(s, '返回修改', 'edit', 'edit'), button(s, '确认保存', 'save', 'save')) :
      actions(button(s, '编辑', 'edit', 'edit'), button(s, '读取模型', 'refresh', 'discover'),
        button(s, '设为默认', 'star', 'default')),
    !binding && actions(button(s, '使用此连接', 'palette', 'select', { id: p.id }),
      button(s, '删除连接', 'delete', 'askRemove')),
    !binding && text('读取模型将访问上方站点。不会提交生成请求。', true),
  ]
}

function models(s) {
  const catalog = s.screen === 'catalog'
  const p = catalog ? s.draft : s.profile
  const choices = catalog ? s.catalog : p
  const models = choices.models.filter((m) => !s.filter || m.toLowerCase().includes(s.filter.toLowerCase()))
  const rows = models.map((m) => ({
    title: modelTitle(m, choices.specs),
    icon: (catalog ? s.selected.includes(m) : s.model === m) ? 'check' : 'image',
    action: change(s, catalog ? 'toggleModel' : 'model', { model: m }),
  }))
  return [
    heading(p.name + ' · ' + (catalog ? '选择要保存的模型' : '选择模型')),
    catalog && actions(button(s, '保存选择 (' + s.selected.length + ')', 'save', 'saveModels'),
      button(s, '取消', 'clear', 'discardModels')),
    !catalog && actions(button(s, '切换连接', 'link', 'profiles')),
    choices.models.length > pageSize && form(s, [
      field(s, 'keyword', '筛选模型 · ' + models.length + '/' + choices.models.length,
        'textField', s.filter ?? '', { maxLength: 100, placeholder: '输入模型名，留空显示全部' }),
    ], 'filter', '查找模型'),
    !rows.length && note('没有匹配模型，请更换关键词。'),
    ...paged(s, rows),
  ]
}

function preview(s, picked, pic) {
  return !!picked.length && { type: 'gallery', columns: 3, items: picked.map((r, i) => ({
    src: pic(r.id, false, r), alt: r.name, caption: r === s.mask ? '蒙版' : '图 ' + (i + 1),
  })) }
}

function references(s, caps, cap, pic) {
  const available = caps.features?.includes('files')
  const picked = [...s.refs, ...(s.mask ? [s.mask] : [])]
  if (!cap.maxRefs && !picked.length) return []
  const more = s.refs.length < Math.min(cap.maxRefs, 8)
  return [
    cap.required && !s.refs.length && note('这个模型需要参考图。请从相册或历史添加。'),
    preview(s, picked, pic),
    !!picked.length && list(picked.map((r, i) => ({
      title: (r === s.mask ? '蒙版' : '图 ' + (i + 1)) + ' · ' + short(r.name, 48), trailing: '移除',
      icon: 'clear', action: change(s, 'drop', { id: r.id }),
    }))),
    !available && text('当前连接不支持系统选图。可以复用历史图片或在会话中发附件。', true),
    actions(available && more && button(s, '相册选图', 'image', 'pick'),
      available && cap.mask && s.refs.length && !s.mask && button(s, 'PNG 蒙版', 'add', 'pickMask'),
      more && button(s, '历史选图', 'gallery', 'history'),
      picked.length && button(s, '清空', 'clear', 'clearRefs')),
  ]
}

function create(s, caps, pic) {
  if (!s.profile) return [
    empty('还没有图片连接', '先添加服务商和模型，即可在手机上生成或编辑图片。', 'palette'),
    actions(button(s, '添加连接', 'add', 'new'), button(s, '网页版配置', 'globe', 'web')),
  ]
  const cap = capability(s)
  return [
    list([
      { title: s.profile.name, subtitle: short(s.profile.base), icon: 'link', trailing: '切换连接', action: change(s, 'profiles') },
      { title: modelTitle(s.model, s.profile.specs), icon: 'generate-image', trailing: '切换模型', action: change(s, 'models') },
    ]),
    ...references(s, caps, cap, pic),
    cap.fields.sequential && actions(button(s, s.opts.sequential ? '关闭连续组图' : '开启连续组图', 'gallery', 'sequence')),
    form(s, [
      field(s, 'prompt', '提示词', 'textField', s.prompt, {
        placeholder: s.refs.length ? '哪些部分保留？哪些需要调整？' : '描述画面、构图、光线与风格…',
        required: true, multiline: true, maxLines: 6, maxLength: Math.min(650, cap.length),
      }),
      ...inputs(s, cap),
    ], 'review', '核对生成参数'),
    text('确认后才会提交给图片服务商。长提示词可通过会话发送。', true),
  ]
}

function review(s, pic) {
  const { profile: p, model, refs, mask, plan } = s
  const { prompt, n, profile, model: chosen, negative_prompt, ...opts } = plan
  const describe = (v) => v === true ? '开启' : v === false ? '关闭' : String(v)
  return [
    heading('本次生成 · ' + n + ' 张'),
    text(p.name + ' · ' + model),
    text(p.base + endpoint(p, model, refs.length, plan), true),
    text(prompt),
    negative_prompt && text('反向提示词 · ' + negative_prompt, true),
    preview(s, [...refs, ...(mask ? [mask] : [])], pic),
    info([
      ['参考图', refs.length + ' 张' + (mask ? ' + 蒙版' : '')],
      ...Object.entries(opts).map(([k, v]) => [labels[k], short(describe(v), 200)]),
    ]),
    note('服务商可能收费。确认只提交一次，断线后请先查历史。' +
      (p.kind === 'venice' && (opts.prompt_extend || opts.enable_web_search) ? '提示词增强或联网搜索可能另收费。' : ''), 'warn'),
    actions(button(s, '返回修改', 'edit', 'create'), button(s, '确认生成', 'generate-image', 'submit')),
  ]
}

function status(job, service) {
  if (service.isRunning(job.id)) return '处理中'
  if (job.task) return '可续查'
  if (job.error) return '失败'
  if (job.pending) return '待核对'
  return job.images.filter((i) => i.id).length + ' 张'
}

function history(s, service, pic) {
  const { items, next } = s.history
  const tiles = items.flatMap((job) => {
    const image = job.images.find((i) => i.id)
    return image ? [{
      src: pic(image.id), alt: short(job.opts.prompt), caption: short(job.model, 15),
      action: change(s, 'detail', { id: job.id }),
    }] : []
  })
  return [
    actions(button(s, '刷新历史', 'refresh', 'history'), s.cursors.length && button(s, '上一页', 'history', 'prev'),
      next && button(s, '下一页', 'list', 'next')),
    !items.length && empty('还没有作品', '生成记录会显示在这里。', 'gallery'),
    !!tiles.length && { type: 'gallery', items: tiles, columns: 3 },
    !!items.length && list(items.map((job) => ({
      title: short(job.opts.prompt, 70), subtitle: short(date(job.time) + ' · ' + job.model),
      trailing: status(job, service), action: change(s, 'detail', { id: job.id }),
    }))),
  ]
}

function detail(s, caps, service, pic) {
  const job = s.job
  const busy = service.isRunning(job.id)
  const images = job.images.filter((i) => i.id)
  const image = images[s.index]
  return [
    heading(short(job.model, 120)),
    text(job.connection + ' · ' + date(job.time) + ' · ' + status(job, service), true),
    image && { type: 'image', src: pic(image.id, true), alt: '作品预览', caption: { $: 'data.preview' } },
    image && text('第 ' + (s.index + 1) + ' / ' + images.length + ' 张' + (image.size ? ' · ' + image.size : ''), true),
    images.length > 1 && actions(
      button(s, '上一张', 'image', 'image', { step: -1 }), button(s, '下一张', 'image', 'image', { step: 1 })),
    image && actions(button(s, '用作参考图', 'add', 'reference'),
      caps.features?.includes('attach') && button(s, '附到输入框', 'file', 'attach'),
      button(s, '下载原图', 'download', 'download')),
    ...job.images.filter((i) => i.error).slice(0, 2).map((i) => note(i.error, 'warn')),
    job.notice && note(job.notice),
    job.error && note(job.error, 'bad'),
    !busy && job.pending && !job.task && note('上次等待意外中断，服务商可能已扣费。请先核对服务端记录，插件不会自动重发。', 'warn'),
    !busy && job.task && actions(button(s, '继续查询（不重新生成）', 'refresh', 'resume')),
    text(job.opts.prompt),
    actions(button(s, '复用参数', 'edit', 'reuse'), button(s, '复制提示词', 'copy', 'copy')),
    ...((job.responses ?? []).length ? [info(job.responses.map((r) => [r.stage === 'query' ? '查询' : '提交', 'HTTP ' + r.status]))] : []),
    text('缩略图仅供预览。下载目录不可用时，可在网页版历史中下载原图及查看完整响应。', true),
    actions(button(s, '打开网页版', 'globe', 'web')),
  ]
}

export function studioView(s, config, caps, service, pic) {
  const area = ['history', 'detail'].includes(s.screen) ? 'history' :
    ['connections', 'new', 'manage', 'edit', 'bind', 'remove', 'catalog'].includes(s.screen) ? 'connections' : 'create'
  const nav = actions(...[['create', '创作', 'palette'], ['history', '历史', 'gallery'], ['connections', '连接', 'link']]
    .map(([id, label, icon]) => button(s, label, id === area ? 'check' : icon, id)))
  let body
  switch (s.screen) {
    case 'create': body = create(s, caps, pic); break
    case 'review': body = review(s, pic); break
    case 'profiles': case 'connections': body = profileList(s, config); break
    case 'new':
      body = [heading('选择图片协议'), list(Object.entries(providers).map(([kind, p]) => ({
        title: p.label, subtitle: p.base || '自定义 API 前缀', icon: 'add', action: change(s, 'preset', { kind }),
      })))]; break
    case 'edit': body = edit(s); break
    case 'manage': case 'bind': body = settings(s, caps); break
    case 'models': case 'catalog': body = models(s); break
    case 'history': body = history(s, service, pic); break
    case 'detail': body = detail(s, caps, service, pic); break
    case 'remove': body = [
      note('删除连接「' + s.draft.name + '」及其密钥？历史原图会保留。', 'warn'),
      actions(button(s, '取消', 'clear', 'connections'), button(s, '确认删除', 'delete', 'remove')),
    ]; break
    case 'running': body = [heading(s.running), text('可离开面板，保持本机引擎运行。'),
      actions(button(s, '刷新状态', 'refresh', 'refresh'))]; break
  }
  return {
    v: 2, type: 'stack', accent: 'app', style: { gap: 'M' },
    children: [nav, s.running && s.screen !== 'running' && note(s.running),
      s.warning && note(s.warning, 'warn'), ...body].filter(Boolean),
  }
}
