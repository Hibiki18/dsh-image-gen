import React, { useEffect, useState, useRef } from 'react'
import { veniceLabel } from '../lib/venice.js'
import { capabilities } from '../lib/catalog.js'
import { Btn, Icon, ErrorLine, Gallery, Copy, api } from './shared.jsx'
import { Connections } from './Connections.jsx'
import { Prompt, Options } from './Inputs.jsx'
import { ResponseButton } from './Response.jsx'

function JobDetails({ job }) {
  if (!job.directory && !job.responses?.length && !job.responseWarning) return null
  return (
    <>
      <div className="ig-row ig-summary-actions">
        {job.directory && job.images.some((item) => item.id) && (
          <div className="ig-location ig-note ig-grow">
            <Icon name="folder" size={14} />
            <span title={job.directory}>{job.directory}</span>
            <Copy text={job.directory} label="复制保存目录" />
          </div>
        )}
        <ResponseButton id={job.responses?.length ? job.id : undefined} />
      </div>
      <ErrorLine error={job.responseWarning} />
    </>
  )
}

function History({ reuse, useImage }) {
  const [list, set] = useState([])
  const [next, cursor] = useState(null)
  const [busy, work] = useState(false)
  const [error, fail] = useState('')
  const [responseId, showResponse] = useState(null)
  const [remove, confirm] = useState('')
  const ctrl = useRef()
  async function act(fn) {
    if (ctrl.current) return
    const ac = (ctrl.current = new AbortController())
    work(true)
    fail('')
    showResponse(null)
    try {
      await fn(ac.signal)
    } catch (e) {
      fail(ac.signal.aborted ? '已停止等待。' : e.message)
      showResponse(e.recordId)
    } finally {
      ctrl.current = null
      work(false)
    }
  }
  function load(after) {
    act(async (signal) => {
      const data = await api('history' + (after ? '?cursor=' + after : ''), undefined, signal)
      set((prev) => (after ? [...prev, ...data.items] : data.items))
      cursor(data.next)
    })
  }
  useEffect(() => {
    load()
    return () => ctrl.current?.abort()
  }, [])
  return (
    <div className="ig-stack">
      <div className="ig-row">
        <strong className="ig-grow">创作历史</strong>
        {busy ? (
          <Btn icon="spin" onClick={() => ctrl.current?.abort()}>
            停止等待
          </Btn>
        ) : (
          <Btn onClick={() => load()}>刷新</Btn>
        )}
      </div>
      <ErrorLine error={error} />
      <ResponseButton id={responseId} />
      {!busy && !list.length && (
        <div className="ig-empty">
          <Icon name="history" size={32} />
          <strong>还没有生成记录</strong>
          <p>侧栏与会话生成的图片都会保存在这里。</p>
        </div>
      )}
      {list.map((job) => (
        <article className="ig-box ig-stack ig-tight" key={job.id}>
          <div className="ig-row">
            <b className="ig-grow">{job.model}</b>
            <Copy text={job.opts.prompt} />
            <Btn icon="trash" title="删除记录" className="ig-quiet" onClick={() => confirm(job.id)} />
          </div>
          <div className="ig-note">
            {job.source === 'chat' ? '会话' : job.source === 'mobile' ? 'DSH Go' : '侧栏'} · {new Date(job.time).toLocaleString()}
          </div>
          <p className="ig-summary">{job.opts.prompt}</p>
          {job.pending && !job.task && <div className="ig-note">等待生成结果，请先核对服务端记录，勿重复提交。</div>}
          <ErrorLine error={job.error} />
          <JobDetails job={job} />
          <Gallery result={job} useImage={useImage} />
          {job.task && (
            <>
              <div className="ig-note">任务 {job.task.id}</div>
              <Btn
                disabled={busy}
                onClick={() =>
                  act(async (signal) => {
                    const updated = await api('resume', { id: job.id }, signal)
                    set((prev) => prev.map((j) => (j.id === job.id ? updated : j)))
                  })
                }
              >
                继续查询任务
              </Btn>
            </>
          )}
          {remove === job.id ? (
            <>
              <p className="ig-note">
                将同时删除这条记录的本地图片和原始响应，会话预览也将失效。已提交的任务不会取消。
              </p>
              <div className="ig-row">
                <Btn onClick={() => confirm('')}>取消</Btn>
                <Btn
                  className="ig-danger"
                  disabled={busy}
                  onClick={() =>
                    act(async (signal) => {
                      await api('remove', { id: job.id }, signal)
                      set((old) => old.filter((item) => item !== job))
                    })
                  }
                >
                  确认删除
                </Btn>
              </div>
            </>
          ) : (
            <Btn icon="edit" onClick={() => reuse(job)}>
              复用提示词和参数
            </Btn>
          )}
        </article>
      ))}
      {next && (
        <Btn disabled={busy} onClick={() => load(next)}>
          加载更多
        </Btn>
      )}
    </div>
  )
}

function Welcome({ connect }) {
  return (
    <div className="ig-empty">
      <span className="ig-mark">
        <Icon size={30} />
      </span>
      <strong>开始图片创作</strong>
      <p>连接图片模型，直接在这里生成，或在会话中让助手为你创作。</p>
      <Btn className="ig-primary" icon="plus" onClick={connect}>
        添加第一个连接
      </Btn>
      <small>
        GPT Image · MiniMax · Seedream · 万相
        <br />
        Gemini · Venice · 自定义中转站
      </small>
    </div>
  )
}

function Studio({ config, update, pickDirectory }) {
  const [tab, go] = useState('create')
  const [id, select] = useState(config.defaultId)
  const [chosen, pick] = useState('')
  const [opts, options] = useState({})
  const [prompt, edit] = useState('')
  const [refs, images] = useState([])
  const [mask, setMask] = useState('')
  const [error, setError] = useState('')
  const [responseId, showResponse] = useState(null)
  function fail(message, id) {
    setError(message)
    showResponse(id)
  }
  const [result, display] = useState(null)
  const [busy, work] = useState(false)
  const [reading, read] = useState(false)
  const [warning, warn] = useState('')
  const ctrl = useRef()
  const scroll = useRef()
  const output = useRef()
  const p = config.profiles.find((o) => o.id === id) ?? config.profiles.find((o) => o.id === config.defaultId)
  const model = p?.models.includes(chosen) ? chosen : p?.models[0]
  const spec = p?.specs?.[model]
  const cap = p && capabilities(p.kind, model, refs.length, opts, spec)
  const locked = busy || reading
  function reset(nextId, nextModel = '') {
    select(nextId)
    pick(nextModel)
    setMask('')
    options({})
    fail('')
    warn('')
    display(null)
  }
  function navigate(tab) {
    go(tab)
    if (scroll.current) scroll.current.scrollTop = 0
  }
  function reuse(job) {
    const target = config.profiles.find((o) => o.id === job.profile && o.models.includes(job.model))
    reset(target?.id ?? p?.id, target ? job.model : '')
    const { prompt, ...other } = job.opts
    edit(prompt)
    images([])
    if (target) options(other)
    warn(
      !target
        ? '原连接或模型不可用，已只填入提示词。'
        : job.masked
          ? '请重新添加参考图和编辑蒙版。'
          : job.refCount
            ? '请重新添加参考图。'
            : ''
    )
    navigate('create')
  }
  function changeRefs(next) {
    const updated = { ...opts }
    if (!next.length || next[0] !== refs[0]) setMask('')
    if (p?.kind === 'grok' && next.length === 1) delete updated.ratio
    if (next.length) {
      delete updated.thinking_mode
      if (p?.kind === 'minimax' && !/image-01/i.test(model)) delete updated.prompt_extend
      if (p?.kind === 'wan' && updated.size === '4K') delete updated.size
    } else delete updated.input_fidelity
    const nextCap = p && capabilities(p.kind, model, next.length, updated, spec)
    if (p && updated.n > nextCap.count) updated.n = 1
    // 部分编辑模型仅在多图合成时允许指定画幅。
    if (spec && !nextCap.fields.ratio) delete updated.ratio
    if (
      p?.kind !== 'venice' &&
      updated.background === 'transparent' &&
      /5[.-]0[-.](pro|flash)/i.test(model) &&
      next.length !== 1
    )
      delete updated.background
    options(updated)
    images(next)
    warn('')
  }
  function useImage(item) {
    if (!p) return navigate('connections')
    navigate('create')
    fail('')
    if (spec && !cap.required) return fail('请先选择 Venice 编辑模型，再添加历史图片。')
    if (refs.length >= cap.maxRefs) return fail('请更换支持更多参考图的模型或移除已有图片。')
    changeRefs([...refs, 'asset:' + item.id])
  }
  async function generate() {
    if (locked || ctrl.current || !prompt.trim()) return
    const ac = (ctrl.current = new AbortController())
    work(true)
    fail('')
    display(null)
    warn('')
    try {
      const input = { profile: p.id, model, prompt, images: refs, ...(mask && { mask }), ...opts }
      if (cap.defaultResponse) input.response_format ??= cap.defaultResponse
      const result = await api(
        'generate',
        { input, revision: p.revision, requestId: crypto.randomUUID() },
        ac.signal
      )
      display(result)
      requestAnimationFrame(() => output.current?.scrollIntoView({ block: 'nearest' }))
    } catch (e) {
      fail(ac.signal.aborted ? '已停止等待，已提交的任务仍可能计费。' : e.message, e.recordId)
    } finally {
      ctrl.current = null
      work(false)
    }
  }
  const over = cap && refs.length > cap.maxRefs
  return (
    <>
      <nav className="ig-tabs">
        {[
          ['create', 'art', '创作'],
          ['history', 'history', '历史'],
          ['connections', 'sliders', '连接'],
        ].map(([k, icon, label]) => (
          <Btn key={k} icon={icon} aria-pressed={tab === k} disabled={locked} onClick={() => navigate(k)}>
            {label}
          </Btn>
        ))}
      </nav>
      <div className="ig-body" ref={scroll}>
        {tab === 'connections' ? (
          <Connections
            config={config}
            pickDirectory={pickDirectory}
            update={(value) => {
              update(value)
              reset(value.defaultId)
            }}
            back={(next) => {
              reset(next)
              navigate('create')
            }}
          />
        ) : tab === 'history' ? (
          <History reuse={reuse} useImage={useImage} />
        ) : !p ? (
          <Welcome connect={() => navigate('connections')} />
        ) : (
          <div className="ig-stack">
            <fieldset className="ig-stack" disabled={busy}>
              <div className="ig-stack ig-tight">
                <div className="ig-row">
                  <select
                    className="ig-grow ig-service"
                    aria-label="选择连接"
                    disabled={reading}
                    value={p.id}
                    onChange={(e) => reset(e.target.value)}
                  >
                    {config.profiles.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <span className="ig-note ig-host" title={p.base}>
                    {new URL(p.base).host}
                  </span>
                </div>
                <select
                  aria-label="选择图片模型"
                  value={model}
                  disabled={reading}
                  onChange={(e) => reset(p.id, e.target.value)}
                >
                  {p.models.map((m) => (
                    <option key={m} value={m}>
                      {veniceLabel(m, p.specs)}
                    </option>
                  ))}
                </select>
              </div>
              {spec && (
                <p className="ig-note">
                  {cap.required
                    ? (refs.length > 1
                        ? '多图编辑 · 第一张为底图'
                        : refs.length
                          ? '单图编辑'
                          : '编辑 · 请添加参考图') +
                      '，最多 ' +
                      cap.maxRefs +
                      ' 张。'
                    : '文生图 · 如需参考图，请选择编辑模型。'}
                  {cap.limits.size &&
                    ' 宽高应为 ' + cap.limits.size.divisor + ' 的倍数，单边最多 1280 像素。'}
                </p>
              )}
              <Prompt
                text={prompt}
                edit={edit}
                refs={refs}
                change={changeRefs}
                max={cap.maxRefs}
                length={cap.length}
                fail={fail}
                reading={reading}
                setReading={read}
                mask={mask}
                setMask={cap.mask ? setMask : null}
              />
              {(warning || over || (!spec && cap.required && !refs.length)) && (
                <p className="ig-note">
                  {over && spec && !cap.required
                    ? '请选择编辑模型或移除参考图。'
                    : over
                      ? '参考图过多，最多可用 ' + cap.maxRefs + ' 张。'
                      : warning || '此模型需要参考图。'}
                </p>
              )}
              <Options key={p.id + model} cap={cap} opts={opts} change={options} />
            </fieldset>
            <ErrorLine error={error} />
            <ResponseButton id={responseId} />
            {busy ? (
              <div className="ig-row ig-working" role="status">
                <Icon name="spin" />
                <span className="ig-grow">正在生成图片…</span>
                <Btn onClick={() => ctrl.current?.abort()}>停止等待</Btn>
              </div>
            ) : (
              <Btn
                className="ig-primary ig-send"
                icon="magic"
                disabled={reading || !prompt.trim() || over || (cap.required && !refs.length)}
                onClick={generate}
              >
                生成 {opts.n ?? 1} 张图片
              </Btn>
            )}
            <p className="ig-note ig-center">
              {busy ? '关闭侧栏后可在历史中查看结果。' : '点击后直接提交至所选服务，可能产生费用。'}
            </p>
            {result && (
              <div
                ref={output}
                onLoadCapture={() => output.current?.scrollIntoView({ block: 'nearest' })}
                className="ig-stack ig-tight"
              >
                <div className="ig-row">
                  <b className="ig-grow">生成结果</b>
                  <Copy text={result.opts.prompt} />
                </div>
                <JobDetails job={result} />
                <Gallery key={result.id} result={result} useImage={useImage} />
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}

export function Panel({ settings = false, pickDirectory }) {
  const [config, set] = useState(null)
  const [error, fail] = useState('')
  function load() {
    fail('')
    api('config')
      .then(set)
      .catch((e) => fail(e.message))
  }
  useEffect(load, [])
  const update = (value) => set((old) => ({ ...old, ...value }))
  return (
    <div className={'ig ig-panel' + (settings ? ' ig-settings' : '')}>
      {!config ? (
        <div className="ig-body">
          {error ? (
            <>
              <ErrorLine error={error} />
              <Btn onClick={load}>重试</Btn>
            </>
          ) : (
            <Icon name="spin" />
          )}
        </div>
      ) : settings ? (
        <div className="ig-body">
          <Connections config={config} update={update} pickDirectory={pickDirectory} />
        </div>
      ) : (
        <Studio config={config} update={update} pickDirectory={pickDirectory} />
      )}
    </div>
  )
}
