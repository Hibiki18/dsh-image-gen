import React, { useEffect, useState } from 'react'
import { veniceLabel } from '../lib/venice.js'
import { providers } from '../lib/catalog.js'
import { Btn, Field, Icon, ErrorLine, api, Copy } from './shared.jsx'

function blank(kind = 'gpt') {
  const p = providers[kind]
  return {
    kind,
    name: p.label,
    base: p.base,
    auth: p.auth ?? 'bearer',
    edits: 'multipart',
    path: '',
    models: p.base ? p.models.slice(0, 1) : [],
  }
}
function Form({ current, save, cancel }) {
  const [draft, set] = useState(current ?? blank())
  const [manual, edit] = useState('')
  const [fetched, replace] = useState([])
  const [error, fail] = useState('')
  const [busy, work] = useState(false)
  const [reveal, show] = useState(false)
  const [filter, search] = useState('')
  const patch = (fields) => set((prev) => ({ ...prev, ...fields }))
  const provider = providers[draft.kind]
  const same = current?.base === draft.base && current?.auth === draft.auth
  const venice = draft.kind === 'venice'
  const discover = (source, publicOnly = false) =>
    act(async () => {
      const { id, revision, base, kind, auth, key } = source
      // 初次选择 Venice 时只请求官方公开目录，绝不自动发送已保存的凭据。
      const request = publicOnly
        ? { kind, base, auth: 'none' }
        : { id, revision, base, kind, auth, key: key?.trim() }
      const { models, specs } = await api('models', { draft: request })
      if (kind === 'venice') {
        const defaults = ['image', 'inpaint']
          .map((type) => models.find((m) => specs[m].type === type))
          .filter(Boolean)
        patch({ specs, models: source.models.length ? source.models : defaults })
      }
      replace(models)
      search('')
    })
  const choices = [...new Set([...fetched, ...provider.models])].filter(
    (m) => !draft.models.includes(m) && m.toLowerCase().includes(filter.toLowerCase())
  )
  function changeKind(kind) {
    const next = blank(kind)
    set({ ...next, id: current?.id, revision: current?.revision })
    replace([])
    edit('')
    fail('')
    show(false)
    if (kind === 'venice') discover(next, true)
  }
  const add = (ids) => patch({ models: [...new Set([...draft.models, ...ids])] })
  const pending = manual.split(/[\s,，]+/).filter(Boolean)
  async function act(fn) {
    if (busy) return
    fail('')
    work(true)
    try {
      await fn()
    } catch (e) {
      fail(e.message)
    } finally {
      work(false)
    }
  }
  return (
    <form
      className="ig-stack"
      onSubmit={(e) => {
        e.preventDefault()
        const models = [...new Set([...draft.models, ...pending])]
        act(() =>
          save({
            ...draft,
            key: draft.key?.trim(),
            models,
            ...(venice && { specs: Object.fromEntries(models.map((m) => [m, draft.specs?.[m]])) }),
            action: 'save',
          })
        )
      }}
    >
      <header className="ig-row">
        <Btn className="ig-quiet" title="返回连接" icon="back" onClick={cancel} disabled={busy} />
        <strong>{current ? '编辑连接' : '添加连接'}</strong>
      </header>
      <fieldset className="ig-stack" disabled={busy}>
        <div className="ig-pair">
          <Field label="接口协议">
            <select value={draft.kind} onChange={(e) => changeKind(e.target.value)}>
              {Object.entries(providers).map(([k, p]) => (
                <option value={k} key={k}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="连接名称">
            <input
              required
              maxLength={60}
              value={draft.name}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </Field>
        </div>
        <Field label="接口地址 · Base URL">
          <input
            type="url"
            required
            value={draft.base}
            placeholder="https://example.com/v1"
            onChange={(e) => {
              patch({ base: e.target.value, ...(venice && { specs: undefined }) })
              replace([])
            }}
          />
        </Field>
        <p className="ig-note">
          {venice
            ? '自动读取文生图和编辑模型，各预选首个可用模型。可搜索添加，保存后按所选模型显示参数。'
            : draft.kind === 'grok'
              ? '使用 xAI API Key，支持文生图和最多五张参考图编辑。'
              : draft.kind === 'wan'
                ? '支持百炼地域或工作空间专属地址，保留 /api/v1。'
                : draft.kind === 'minimax'
                  ? '国际站可填 https://api.minimax.io/v1。'
                  : draft.kind === 'relay'
                    ? '适用于 /images/generations 及 /images/edits。'
                    : draft.kind === 'chat'
                      ? '适用于 /chat/completions 返回的图片或 Markdown 图片。'
                      : '中转站也可使用此协议，按服务商要求填写版本路径。'}
        </p>
        {draft.auth !== 'none' && (
          <Field label="API Key">
            <div className="ig-row">
              <input
                type={reveal ? 'text' : 'password'}
                autoComplete="off"
                className="ig-grow"
                spellCheck={false}
                required={!(same && current.hasKey)}
                value={draft.key ?? ''}
                onChange={(e) => patch({ key: e.target.value })}
                placeholder={same && current.hasKey ? '已保存，留空保持不变' : '由 DSH 凭据服务保存'}
              />
              <Btn
                title={reveal ? '隐藏密钥' : '显示密钥'}
                icon="eye"
                aria-pressed={reveal}
                onClick={() => show((v) => !v)}
              />
            </div>
          </Field>
        )}
        <div className="ig-stack ig-tight">
          <div className="ig-row">
            <b className="ig-grow">可用模型</b>
            <span className="ig-note">首个为默认</span>
          </div>
          {draft.models.map((model, i) => (
            <div key={model} className="ig-row ig-model-tag">
              <span className="ig-grow">
                {venice && !draft.specs?.[model] ? '待核对 · ' + model : veniceLabel(model, draft.specs)}
              </span>
              {i > 0 && (
                <Btn
                  className="ig-quiet"
                  onClick={() => patch({ models: [model, ...draft.models.filter((m) => m !== model)] })}
                >
                  置顶
                </Btn>
              )}
              <Btn
                className="ig-quiet"
                title={'移除 ' + model}
                icon="close"
                onClick={() => patch({ models: draft.models.filter((m) => m !== model) })}
              />
            </div>
          ))}
          {!venice && (
            <div className="ig-row">
              <input
                className="ig-grow"
                aria-label="自定义模型 ID"
                placeholder="输入模型 ID，多个用逗号分隔"
                value={manual}
                onChange={(e) => edit(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    add(pending)
                    edit('')
                  }
                }}
              />
              <Btn
                title="添加模型"
                disabled={!pending.length}
                icon="plus"
                onClick={() => {
                  add(pending)
                  edit('')
                }}
              />
            </div>
          )}
          {venice && draft.models.some((m) => !draft.specs?.[m]) && (
            <p className="ig-note">请重新读取模型目录，移除已下线或不在目录中的模型。</p>
          )}
          {fetched.length > 8 && (
            <input value={filter} placeholder="搜索站点模型" onChange={(e) => search(e.target.value)} />
          )}
          <select aria-label="添加预设模型" value="" onChange={(e) => add([e.target.value])}>
            <option value="" disabled>
              {venice ? '添加 Venice 图片模型' : fetched.length ? '从站点和预设中添加' : '从预设中添加模型'}
            </option>
            {choices.map((m) => (
              <option key={m} value={m}>
                {veniceLabel(m, draft.specs)}
              </option>
            ))}
          </select>
          <Btn
            className="ig-quiet"
            disabled={
              !draft.base ||
              (draft.auth !== 'none' && !draft.key && !same && !(venice && draft.base === provider.base))
            }
            onClick={() => discover(draft, venice && draft.base === provider.base && !draft.key && !same)}
          >
            {venice && busy ? '正在处理…' : '从站点读取模型'}
            {fetched.length ? '（' + fetched.length + '）' : ''}
          </Btn>
        </div>
        <details className="ig-details" hidden={draft.kind === 'grok'}>
          <summary>
            高级连接选项
            <Icon name="down" />
          </summary>
          <div className="ig-stack">
            <Field label="鉴权">
              <select value={draft.auth} onChange={(e) => patch({ auth: e.target.value, key: '' })}>
                <option value="bearer">Authorization · Bearer</option>
                <option value="google">x-goog-api-key</option>
                <option value="key">api-key</option>
                <option value="xkey">x-api-key</option>
                <option value="none">无需密钥</option>
              </select>
            </Field>
            {['gpt', 'relay'].includes(draft.kind) && (
              <Field label="编辑接口">
                <select value={draft.edits} onChange={(e) => patch({ edits: e.target.value })}>
                  <option value="multipart">表单上传（multipart）</option>
                  <option value="json">JSON（images 数组）</option>
                </select>
              </Field>
            )}
            {!venice && (
              <>
                <Field label="固定请求路径（可选）">
                  <input
                    value={draft.path}
                    placeholder="/images/generations"
                    onChange={(e) => patch({ path: e.target.value })}
                  />
                </Field>
                <p className="ig-note">留空按协议自动选择。填写后固定拼接在接口地址之后，生成和编辑共用。</p>
              </>
            )}
          </div>
        </details>
        <ErrorLine error={error} />
        <div className="ig-row">
          <Btn className="ig-grow" onClick={cancel}>
            取消
          </Btn>
          <Btn type="submit" icon={busy ? 'spin' : 'check'} className="ig-primary ig-grow">
            保存连接
          </Btn>
        </div>
      </fieldset>
    </form>
  )
}
function Storage({ config, pickDirectory }) {
  const [active, setActive] = useState(config)
  const [draft, setDraft] = useState(config.directory ?? '')
  const [busy, work] = useState(false)
  const [error, fail] = useState('')
  const [saved, done] = useState(false)
  function sync(data) {
    setActive(data)
    setDraft(data.directory)
  }
  useEffect(() => {
    const ctrl = new AbortController()
    work(true)
    api('storage', undefined, ctrl.signal)
      .then(sync)
      .catch(() => {
        if (!ctrl.signal.aborted) fail('无法读取保存位置。如果刚更新插件，请完全退出并重启 DSH。')
      })
      .finally(() => {
        if (!ctrl.signal.aborted) work(false)
      })
    return () => ctrl.abort()
  }, [])
  function edit(value) {
    setDraft(value)
    fail('')
    done(false)
  }
  async function pick() {
    work(true)
    try {
      const path = await pickDirectory()
      if (typeof path === 'string' && path) edit(path)
    } catch {
      fail('无法打开目录选择器，请直接输入本机文件夹的绝对路径。')
    } finally {
      work(false)
    }
  }
  async function save() {
    work(true)
    fail('')
    try {
      sync(await api('storage', { directory: draft === active.defaultDirectory ? '' : draft.trim() }))
      done(true)
    } catch (e) {
      fail(e.message)
    } finally {
      work(false)
    }
  }
  const changed = draft.trim() !== active.directory
  const disabled = busy || !active.defaultDirectory
  return (
    <section className="ig-box ig-stack ig-tight ig-storage" aria-label="图片保存位置">
      <div className="ig-row">
        <b className="ig-grow">图片保存位置</b>
        <Copy text={active.directory} label="复制当前目录" />
      </div>
      <div className="ig-row">
        <input
          className="ig-grow"
          aria-label="图片保存目录"
          placeholder="输入本机绝对路径"
          spellCheck={false}
          value={draft}
          disabled={disabled}
          onChange={(e) => edit(e.target.value)}
        />
        <Btn disabled={disabled} icon="folder" onClick={pick}>
          选择文件夹
        </Btn>
      </div>
      <p className="ig-note">侧栏和会话共用此目录。保存时可新建文件夹，已有图片保留在原位置。</p>
      {changed && <p className="ig-note">当前目录　{active.directory}</p>}
      <ErrorLine error={error} />
      <div className="ig-row ig-storage-buttons">
        <Btn
          className="ig-quiet"
          disabled={disabled || draft === active.defaultDirectory}
          onClick={() => edit(active.defaultDirectory)}
        >
          恢复默认
        </Btn>
        <span className="ig-note ig-grow" role="status">
          {saved && '已保存'}
        </span>
        <Btn className="ig-primary" disabled={disabled || !changed || !draft.trim()} onClick={save}>
          保存目录
        </Btn>
      </div>
    </section>
  )
}
export function Connections({ config, update, back, pickDirectory }) {
  const [current, set] = useState(config.profiles.length ? false : null)
  const [removing, remove] = useState(null)
  const [error, fail] = useState('')
  const [busy, work] = useState(false)
  async function change(body) {
    const result = await api('config', body)
    update(result)
    set(false)
    remove(null)
    fail('')
    if (body.action === 'save' && back) back(result.savedId)
  }
  function action(p, action) {
    work(true)
    change({ id: p.id, revision: p.revision, action })
      .catch((e) => fail(e.message))
      .finally(() => work(false))
  }
  if (current !== false)
    return (
      <div className="ig-stack">
        <Form current={current} save={change} cancel={() => set(false)} />
        {!config.profiles.length && <Storage config={config} pickDirectory={pickDirectory} />}
      </div>
    )
  return (
    <div className="ig-stack">
      <div className="ig-row">
        <strong className="ig-grow">服务连接</strong>
        <Btn icon="plus" onClick={() => set(null)}>
          添加连接
        </Btn>
      </div>
      <p className="ig-note">会话生图默认使用标记的连接及其首个模型，每次都要单独批准。</p>
      {config.profiles.map((p) => (
        <div className="ig-box ig-stack ig-tight" key={p.id}>
          <div className="ig-row">
            <strong className="ig-grow">{p.name}</strong>
            {p.id === config.defaultId ? (
              <span className="ig-count">默认</span>
            ) : (
              <Btn className="ig-quiet" disabled={busy} onClick={() => action(p, 'default')}>
                设为默认
              </Btn>
            )}
            <Btn icon="edit" title="编辑连接" className="ig-quiet" onClick={() => set(p)} />
            <Btn icon="trash" title="删除连接" className="ig-quiet" onClick={() => remove(p.id)} />
          </div>
          <div className="ig-note">{p.base}</div>
          <div className="ig-models">{p.models.join(' · ')}</div>
          {removing === p.id && (
            <div className="ig-row">
              <span className="ig-grow">删除连接及密钥？</span>
              <Btn onClick={() => remove(null)}>取消</Btn>
              <Btn disabled={busy} className="ig-danger" onClick={() => action(p, 'remove')}>
                确认删除
              </Btn>
            </div>
          )}
        </div>
      ))}
      <ErrorLine error={error} />
      <Storage config={config} pickDirectory={pickDirectory} />
    </div>
  )
}
