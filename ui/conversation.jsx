import React, { useState, useRef } from 'react'
import { ResponseButton } from './Response.jsx'
import { GENERATE, MARK, NODE, labels } from '../lib/catalog.js'
import { Btn, Copy, ErrorLine, Icon, Gallery, srcFor } from './shared.jsx'

export function selectApproval({ pendingInteraction: pending }) {
  if (
    pending?.kind !== 'approval' ||
    pending.toolName !== GENERATE ||
    typeof pending.reason !== 'string' ||
    !pending.reason.startsWith(MARK)
  )
    return null
  const at = pending.reason.indexOf('\n提示词：', MARK.length)
  if (at < 0) return null
  try {
    const info = JSON.parse(pending.reason.slice(MARK.length, at))
    const host = new URL(info.target).host
    return { pending, info, host, prompt: pending.reason.slice(at + 5) }
  } catch {
    return null
  }
}
export function Approval({ matched: { pending, info, host, prompt } }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const guard = useRef(false)
  const { n, size, ratio, area, quality, ...more } = info.parameters
  const extras = Object.entries(more)
  const qualityLabel = {
    low: '低画质',
    medium: '中画质',
    high: '高画质',
    xhigh: '超高画质',
    max: '最高画质',
    auto: '自动画质',
  }[quality]
  async function answer(value) {
    if (guard.current || !pending.answerable) return
    guard.current = true
    setBusy(true)
    try {
      await pending.answer(value)
    } catch (e) {
      guard.current = false
      setBusy(false)
      setError(e.message)
    }
  }
  const disabled = busy || !pending.answerable
  return (
    <div className="ig ig-review-wrap">
      <section className="ig-review" aria-label="图片生成审批">
        <div className="ig-review-scroll">
          <header className="ig-row">
            <span className="ig-mark">
              <Icon name="art" size={22} />
            </span>
            <div className="ig-grow">
              <strong>允许生成图片？</strong>
              <div className="ig-destination" title={info.target}>
                {info.name}
                <span>·</span>
                <bdi>{host}</bdi>
              </div>
            </div>
            <span className="ig-count">
              <Icon name="stack" size={14} />
              {n} 张
            </span>
          </header>
          <div className="ig-tags">
            {[info.model, size?.replace('x', ' × '), ratio, area, qualityLabel ?? quality]
              .filter(Boolean)
              .map((label, i) => (
                <span key={i}>{label}</span>
              ))}
          </div>
          {info.feeNotice && <p className="ig-note">{info.feeNotice}</p>}
          <div className="ig-quote">
            <div className="ig-row">
              <span className="ig-grow">提示词</span>
              <Copy text={prompt} />
            </div>
            <p dir="auto">{prompt}</p>
            {more.negative_prompt && (
              <>
                <small>反向提示词</small>
                <p dir="auto">{more.negative_prompt}</p>
              </>
            )}
          </div>
          {info.refs.length > 0 && (
            <div className="ig-ref-list">
              {info.refs.map((ref, i) => (
                <div className="ig-row" key={i}>
                  {ref.token ? (
                    <img alt={'参考图 ' + (i + 1)} src={srcFor(ref.token, true)} />
                  ) : (
                    <Icon name="link" />
                  )}
                  <span className="ig-grow">{ref.label}</span>
                </div>
              ))}
            </div>
          )}
          <details className="ig-details">
            <summary>
              请求详情
              <Icon name="down" size={14} />
            </summary>
            <dl>
              <dt>接口</dt>
              <dd>{info.target}</dd>
              {extras
                .filter(([k]) => k !== 'negative_prompt')
                .map(([k, v]) => (
                  <React.Fragment key={k}>
                    <dt>{labels[k] ?? k}</dt>
                    <dd>{typeof v === 'boolean' ? (v ? '开启' : '关闭') : v}</dd>
                  </React.Fragment>
                ))}
            </dl>
          </details>
          <ErrorLine error={error} />
        </div>
        <footer className="ig-row">
          <span className="ig-note ig-grow">
            <Icon name="shield" size={15} />
            仅授权本次，可能产生费用
          </span>
          <Btn disabled={disabled} onClick={() => answer('rejected')}>
            拒绝
          </Btn>
          <Btn
            disabled={disabled}
            className="ig-primary"
            icon={busy ? 'spin' : 'check'}
            onClick={() => answer('allowed-once')}
          >
            批准本次生成
          </Btn>
        </footer>
      </section>
    </div>
  )
}

function match(event) {
  const { meta, isError, message } = event.data
  if (!isError && !message?.isError && meta?.kind === NODE && Array.isArray(meta.images))
    return { id: String(event.seq), role: 'start' }
  return null
}
// 使用宿主的事件重放，结果始终显示在工具折叠区以外。
export const resultEvent = {
  kind: NODE,
  target: 'chat',
  match: { 'tool/result': match, 'tool/ptc-dispatch': match },
  start: (_, hit) => hit.event.data.meta,
  update: (ctx) => ctx.state,
  buildViewNode(ctx) {
    if (!ctx.start || !ctx.state) return null
    return {
      key: ctx.key,
      id: ctx.id,
      kind: NODE,
      target: 'chat',
      groupTree: 'turn',
      anchorSeq: ctx.start.event.seq,
      location: ctx.start.location,
      visibility: 'visible',
      data: ctx.state,
    }
  },
}
export function Result({ node }) {
  return (
    <section className="ig ig-result" aria-label="会话生成图片">
      <header className="ig-row ig-summary-actions">
        <Icon />
        <strong>生成结果</strong>
        <span className="ig-note ig-grow">{node.data.model}</span>
        <ResponseButton id={node.data.responseId} />
      </header>
      <Gallery result={node.data} />
    </section>
  )
}
