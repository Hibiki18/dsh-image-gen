import z from '@deepseek-ai/schemastery'
import { createHash } from 'node:crypto'
import { check, serialized } from '../lib/common.js'
import { normalizeBase } from '../lib/profiles.js'
import { providers } from '../lib/catalog.js'

// 原生面板的 textField 不支持密码。由 DSH 的凭据编辑器单独写入，普通配置始终只含引用。
export const INBOX = 'DSH_IMAGE_GEN_MOBILE_IMPORT'
export const fingerprint = (value) => value && createHash('sha256').update(value).digest('hex')
export const Config = z.object({
  mobile: z.object({
    credentialRef: z.const(INBOX).default(INBOX).role('credential-ref'),
    apiKey: z.transform(z.any(), (v) => {
      if (v !== '') throw new Error('请使用凭据编辑器保存图片密钥。')
      return ''
    }, true).default('').role('secret').description('下一条连接的 API Key（绑定成功后清空）'),
  }).volatile().description('DSH Go · 添加或更换密钥后，回到「生图 → 连接」确认绑定。'),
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
    replace: !profile?.hasKey,
  }
}

export function readConnection(draft, form) {
  const { kind } = draft
  const base = normalizeBase(form.base, kind)
  const auth = kind === 'grok' ? 'bearer' : form.auth
  const models = [...new Set(String(form.models ?? '').split(/[\s,，]+/).filter(Boolean))]
  check(typeof form.name === 'string' && form.name.trim(), '请填写连接名称。')
  check(models.length || kind === 'venice', '请填写模型 ID。')
  const replace = draft.replace || form.replace === true
  if (auth !== 'none' && !replace)
    check(draft.base === base && draft.auth === auth, '更改地址或鉴权后，请开启更换密钥。')
  return {
    ...draft, name: form.name.trim(), base, auth, models, replace,
    path: form.path ?? '', edits: form.edits ?? 'multipart',
  }
}

export function makeBinder(service, credentials) {
  // 多个面板可能同时保存。每次只消费一个明确确认过的凭据，禁止第二个面板复用。
  const write = serialized()
  return (draft, signal, { fileKey, expected } = {}) => write(async () => {
    const { replace, ...p } = draft
    const needsKey = replace && p.auth !== 'none'
    const key = needsKey ? fileKey ?? (await credentials.resolve(INBOX))?.value : undefined
    if (needsKey) {
      check(key, '尚无待绑定密钥。请先在插件设置中填写，或选择只含密钥的文本文件。')
      check(fileKey || fingerprint(key) === expected, '待用密钥已变化，请刷新并重新核对。')
    }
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
    if (key && !fileKey) {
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
