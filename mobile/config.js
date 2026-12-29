import z from '@deepseek-ai/schemastery'
import { check, serialized } from '../lib/common.js'
import { normalizeBase } from '../lib/profiles.js'
import { providers } from '../lib/catalog.js'

// 兼容旧版已经写入的待用凭据。新连接不依赖宿主是否提供插件设置入口。
export const INBOX = 'DSH_IMAGE_GEN_MOBILE_IMPORT'
export const Config = z.object({
  mobile: z.object({
    credentialRef: z.const(INBOX).default(INBOX).role('credential-ref'),
    apiKey: z.transform(z.any(), (v) => {
      if (v !== '') throw new Error('请在「图片创作 → 连接」中填写 API Key。')
      return ''
    }, true).default('').role('secret').description('下一条连接的 API Key（绑定成功后清空）'),
  }).volatile().description('DSH Go · 可选的待用密钥，也可以直接在「生图 → 连接」输入。'),
})

export function connectionDraft(kind, profile) {
  check(Object.hasOwn(providers, kind), '不支持的图片协议。')
  const preset = providers[kind]
  return {
    kind, name: profile?.name ?? preset.label,
    base: profile?.base ?? preset.base,
    models: profile?.models ?? preset.models.slice(0, 1),
    auth: profile?.auth ?? preset.auth ?? 'bearer',
    path: profile?.path ?? '', edits: profile?.edits ?? 'multipart',
    ...(profile && { id: profile.id, revision: profile.revision, specs: profile.specs }),
    hasKey: !!profile?.hasKey,
  }
}

export function readConnection(draft, form, manual) {
  const { kind } = draft
  const base = normalizeBase(form.base, kind)
  const auth = kind === 'grok' ? 'bearer' : form.auth
  const models = manual ? [...new Set(String(form.models ?? '').split(/[\s,，]+/).filter(Boolean))] :
    draft.id ? draft.models : []
  check(typeof form.name === 'string' && form.name.trim(), '请填写连接名称。')
  check(!manual || models.length || kind === 'venice', '请填写模型 ID。')
  return {
    ...draft, name: form.name.trim(), base, auth, models,
    specs: base === draft.base ? draft.specs : undefined,
    path: form.path ?? '', edits: form.edits ?? 'multipart',
  }
}

// 取模型和落盘都复查同一份地址与鉴权快照。只有用户本次主动输入的新 Key 可以用于新站点。
export function connectionKey(original, p, pending) {
  if (p.auth === 'none') return
  if (pending) {
    check(pending.base === p.base && pending.auth === p.auth, '地址或鉴权已更改，请重新填写 API Key。')
    return pending.key
  }
  check(original.hasKey, '请填写 API Key。')
  check(original.base === p.base && original.auth === p.auth, '地址或鉴权已更改，请重新填写 API Key。')
}

export function makeBinder(service, credentials) {
  // 多个面板可能同时保存。每次只消费一个明确确认过的凭据，禁止第二个面板复用。
  const write = serialized()
  return (original, draft, signal, pending) => write(async () => {
    const p = { ...draft }
    const key = connectionKey(original, p, pending)
    if (key && pending?.inbox)
      check((await credentials.resolve(INBOX))?.value === key, '待用密钥已变化，请重新选择。')
    if (p.kind === 'venice' && (!p.models.length || !p.models.every((m) => Object.hasOwn(p.specs ?? {}, m)))) {
      const catalog = await service.models({ draft: { kind: 'venice', base: p.base, auth: 'none' } }, signal)
      p.specs = catalog.specs
      if (!p.models.length) {
        p.models = ['image', 'inpaint'].map((type) =>
          catalog.models.find((m) => p.specs[m].type === type)
        ).filter(Boolean)
      }
    }
    signal.throwIfAborted()
    const result = await service.connections.update({ ...p, action: 'save', key })
    let warning
    if (key && pending?.inbox) {
      // 在新连接及其独立密钥都已落盘后才清理，避免误清用户刚输入的下一把密钥。
      try {
        if ((await credentials.resolve(INBOX))?.value === key) await credentials.unset(INBOX)
      } catch {
        warning = '连接已保存。请在插件设置中手动清空待绑定的密钥。'
      }
    }
    return { id: result.savedId, warning }
  })
}
