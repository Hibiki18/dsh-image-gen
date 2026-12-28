import { join } from 'node:path'
import { veniceSpec } from './venice.js'
import { providers, modelPattern, idPattern } from './catalog.js'
import { check, parseURL, uid, readJSON, writeJSON, serialized, loopback } from './common.js'

export function normalizeBase(raw, kind) {
  check(typeof raw === 'string' && raw.trim() && raw.length < 1500, '请填写接口地址。')
  const u = parseURL(raw.trim())
  check(u.protocol === 'https:' || loopback(u.hostname), '非本机服务请使用 HTTPS，避免明文传输密钥。')
  check(!u.search && !u.hash && !/[?#]/.test(raw), '接口地址不能带查询参数或片段，密钥请单独填写。')
  if (u.pathname === '/')
    u.pathname = ['wan', 'venice'].includes(kind)
      ? '/api/v1'
      : kind === 'seedream'
        ? '/api/v3'
        : kind === 'gemini'
          ? '/v1beta'
          : '/v1'
  if (kind === 'venice') return u.href.replace(/\/+$/, '').replace(/\/image\/(?:generate|edit|multi-edit)$/, '')
  return u.href
    .replace(/\/+$/, '')
    .replace(
      /\/(?:images\/(?:generations|edits)|chat\/completions|image_generation|services\/aigc\/(?:multimodal-generation\/generation|image-generation\/generation|text2image\/image-synthesis))$/,
      ''
    )
}

function normalize(value, discovery = false) {
  const {
    kind,
    auth = providers[kind]?.auth ?? 'bearer',
    models,
    name,
    edits = 'multipart',
    path = '',
  } = value
  check(Object.hasOwn(providers, kind), '请选择接口协议。')
  check(
    typeof name === 'string' &&
      name.trim() &&
      name.length <= 60 &&
      !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name),
    '连接名称需为 1–60 个字符。'
  )
  check(['bearer', 'google', 'key', 'xkey', 'none'].includes(auth), '请选择鉴权方式。')
  check(['multipart', 'json'].includes(edits), '请选择编辑接口格式。')
  if (kind === 'grok') {
    check(auth === 'bearer', 'Grok Imagine 使用 Bearer API Key。')
    check(!path, 'Grok Imagine 根据参考图自动选择接口，请留空固定请求路径。')
  }
  check(
    typeof path === 'string' &&
      (!path || (/^\/[a-zA-Z0-9_./:-]{1,260}$/.test(path) && !path.includes('..') && !path.includes('//'))),
    '自定义路径应以 / 开头且不含域名、查询串或上级目录。'
  )
  check(
    Array.isArray(models) &&
      models.length &&
      models.length <= 100 &&
      models.every((m) => typeof m === 'string' && modelPattern.test(m) && !m.includes('..')),
    '请提供 1–100 个有效模型 ID，不要包含空格或密钥。'
  )
  let specs
  if (kind === 'venice' && !discovery) {
    check(!path, 'Venice 根据参考图数量选择接口，请留空固定路径。')
    specs = Object.fromEntries(
      models.map((model) => {
        const raw = value.specs?.[model]
        const spec = veniceSpec(raw?.type, raw)
        check(spec, '请从 Venice 重新读取并选择可用模型。')
        return [model, spec]
      })
    )
  }
  return {
    ...(specs && { specs }),
    name: name.trim(),
    kind,
    base: normalizeBase(value.base, kind),
    models: [...new Set(models)],
    auth,
    edits,
    path,
  }
}

export function profilesAt(root, credentials) {
  const file = join(root, 'connections.json')
  const read = () => readJSON(file, { profiles: [], defaultId: null })
  const write = serialized()
  const secret = async (p) => {
    if (p.auth === 'none') return ''
    check(idPattern.test(p.keyId), '连接凭据无效。')
    const key = (await credentials.resolve('DSH_IMAGE_GEN_' + p.keyId.toUpperCase()))?.value
    check(key, '未找到密钥，请重新保存连接。', 401)
    return key
  }
  const clear = async (p) => {
    if (p?.keyId) await credentials.unset('DSH_IMAGE_GEN_' + p.keyId.toUpperCase())
  }
  async function list() {
    const state = await read()
    return {
      ...state,
      profiles: state.profiles.map(({ keyId, ...publicFields }) => ({ ...publicFields, hasKey: Boolean(keyId) })),
    }
  }
  async function resolve(id, model) {
    const { profiles, defaultId } = await read()
    const chosen = id ?? defaultId
    const p = profiles.find((p) => p.id === chosen || p.name === chosen)
    check(p, '请先在「图片创作 → 连接」中配置图片服务，或选择已有连接。')
    check(
      model === undefined || p.models.includes(model),
      '请使用该连接已配置的模型，可用 image_gen_models 查看。'
    )
    return { p, model: model ?? p.models[0], key: await secret(p) }
  }
  async function update(body) {
    const state = await read()
    const prev = state.profiles.find((p) => p.id === body.id)
    if (body.id || body.action !== 'save') check(prev, '找不到该连接，请刷新。', 404)
    if (prev) check(body.revision === prev.revision, '连接已变化，请刷新后再操作。', 409)
    if (body.action === 'default') state.defaultId = prev.id
    else if (body.action === 'remove') {
      state.profiles = state.profiles.filter((p) => p.id !== prev.id)
      if (state.defaultId === prev.id) state.defaultId = state.profiles[0]?.id ?? null
    } else {
      check(body.action === 'save', '操作无效。')
      const p = { ...normalize(body), id: prev?.id ?? uid(), revision: uid() }
      check(prev || state.profiles.length < 40, '最多保存 40 个连接。')
      check(
        !state.profiles.some((o) => o !== prev && (o.name === p.name || o.id === p.name || o.name === p.id)),
        '连接名称重复。'
      )
      // 地址或鉴权改变时禁止沿用旧密钥，防止改站点时把凭据发送到另一家服务。
      if (p.auth !== 'none') {
        if (!body.key) {
          check(
            prev?.keyId && prev.base === p.base && prev.auth === p.auth,
            '新增连接、修改地址或鉴权方式时需输入密钥。'
          )
          p.keyId = prev.keyId
        } else {
          check(
            typeof body.key === 'string' && /^[\x21-\x7e]{1,4096}$/.test(body.key),
            '密钥中不能包含空格或换行。'
          )
          p.keyId = uid()
          await credentials.set('DSH_IMAGE_GEN_' + p.keyId.toUpperCase(), body.key)
        }
      }
      if (prev) Object.assign(state, { profiles: state.profiles.map((o) => (o === prev ? p : o)) })
      else state.profiles.push(p)
      state.defaultId ??= p.id
      try {
        await writeJSON(file, state)
      } catch (e) {
        if (p.keyId !== prev?.keyId) await clear(p)
        throw e
      }
      if (prev && p.keyId !== prev.keyId) await clear(prev)
      return { ...(await list()), savedId: p.id }
    }
    await writeJSON(file, state)
    if (body.action === 'remove') await clear(prev)
    return list()
  }
  async function forDiscovery(input) {
    if (!input.draft) return resolve(input.id)
    const { base, kind, auth, key, id, revision } = input.draft
    const p = normalize({ base, kind, auth, name: '临时查询', models: ['placeholder'] }, true)
    if (p.auth === 'none') return { p, key: '' }
    if (key) {
      check(typeof key === 'string' && /^[\x21-\x7e]{1,4096}$/.test(key), '请填写有效的密钥。')
      return { p, key }
    }
    // 只有连接、版本、地址、鉴权完全一致，才允许读取已存凭据查询模型。
    check(typeof id === 'string' && idPattern.test(id), '请先填写 API Key。')
    const saved = await resolve(id)
    check(
      saved.p.base === p.base && saved.p.auth === p.auth && saved.p.revision === revision,
      '地址或鉴权已更改，请重新输入 API Key。'
    )
    return { ...saved, p: { ...saved.p, kind } }
  }
  return { list, resolve, forDiscovery, update: (body) => write(() => update(body)) }
}
