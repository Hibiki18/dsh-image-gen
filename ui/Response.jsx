import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Btn, ErrorLine, Icon, api, responseURL } from './shared.jsx'
import { pageLength, pageOf, viewOf } from './response-text.js'
const sizeOf = (bytes) =>
  bytes < 1024
    ? bytes + ' B'
    : bytes < 1048576
      ? (bytes / 1024).toFixed(1) + ' KB'
      : (bytes / 1048576).toFixed(2) + ' MB'

async function readBody(url, binary, signal) {
  const res = await fetch(url, { signal, credentials: 'same-origin', cache: 'no-store' })
  if (!res.ok) throw new Error('响应文件不可用，可能已从历史删除。')
  if (!binary) return res.text()
  const blob = await res.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1))
    reader.onerror = () => reject(new Error('读取二进制响应失败。'))
    reader.readAsDataURL(blob)
  })
}

function Body({ id, info }) {
  const url = responseURL(id, info.stage)
  const [data, setData] = useState(null)
  const [raw, original] = useState(false)
  const [page, turn] = useState(0)
  const [error, fail] = useState('')
  const [status, report] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    readBody(url, info.binary, ctrl.signal)
      .then((text) => {
        if (!ctrl.signal.aborted) setData({ text, ...viewOf(text, info.binary) })
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) fail(e.message)
      })
    return () => ctrl.abort()
  }, [url, info.binary])
  const text = raw ? data?.text : (data?.pretty ?? data?.text)
  const pages = Math.max(1, Math.ceil((text?.length ?? 0) / pageLength))
  async function copy(value, what) {
    try {
      await navigator.clipboard.writeText(value)
      report(what + '已复制')
    } catch {
      report('复制失败，请下载原文。')
    }
  }
  return (
    <>
      <div className="ig-row ig-raw-meta">
        <b className={info.status >= 400 ? 'ig-danger' : 'ig-count'}>HTTP {info.status}</b>
        <span>{info.type}</span>
        <span>{sizeOf(info.bytes)}</span>
        <span>{new Date(info.time).toLocaleString()}</span>
      </div>
      <p className="ig-note">
        {info.redacted && '已遮盖响应中的凭据。'}响应可能含临时签名链接或图片数据，请谨慎分享。
      </p>
      {data && (
        <div className="ig-row ig-raw-actions">
          {data.pretty !== undefined && (
            <div className="ig-row ig-format">
              <Btn
                aria-pressed={!raw}
                onClick={() => {
                  original(false)
                  turn(0)
                }}
              >
                格式化
              </Btn>
              <Btn
                aria-pressed={raw}
                onClick={() => {
                  original(true)
                  turn(0)
                }}
              >
                原文
              </Btn>
            </div>
          )}
          <span className="ig-note ig-grow">
            {info.binary ? '二进制图片 · Base64 预览' : !raw && data.shortened ? '长字段已折叠' : ''}
          </span>
          {!!data.links.length && (
            <Btn icon="link" onClick={() => copy(data.links.join('\n'), '链接')}>
              {data.links.length > 1 ? '复制链接（' + data.links.length + '）' : '复制链接'}
            </Btn>
          )}
        </div>
      )}
      {error ? (
        <ErrorLine error={error} />
      ) : !data ? (
        <div className="ig-row" role="status">
          <Icon name="spin" />
          正在读取响应…
        </div>
      ) : (
        <pre key={String(raw) + page} className="ig-raw-text" tabIndex={0}>
          {text ? pageOf(text, page) : '（响应正文为空）'}
        </pre>
      )}
      {pages > 1 && (
        <div className="ig-row ig-pages">
          <Btn title="上一页" icon="back" disabled={!page} onClick={() => turn(page - 1)} />
          <span>
            第 {page + 1} / {pages} 页
          </span>
          <Btn title="下一页" icon="next" disabled={page + 1 >= pages} onClick={() => turn(page + 1)} />
        </div>
      )}
      <footer className="ig-row ig-raw-actions">
        <span className="ig-note ig-grow" role="status">
          {status}
        </span>
        <Btn icon="copy" disabled={!data} onClick={() => copy(data.text, info.binary ? 'Base64' : '原文')}>
          {info.binary ? '复制 Base64' : '复制原文'}
        </Btn>
        <a className="ig-btn ig-primary" href={url} download>
          <Icon name="download" />
          下载原文
        </a>
      </footer>
    </>
  )
}

function Dialog({ id, close }) {
  const ref = useRef()
  const [stages, load] = useState([])
  const [selected, select] = useState('')
  const [error, fail] = useState('')
  useEffect(() => {
    const modal = ref.current
    modal.showModal()
    const ctrl = new AbortController()
    api('responses/' + id, undefined, ctrl.signal)
      .then(({ responses }) => {
        if (ctrl.signal.aborted) return
        if (!responses?.length) return fail('这条记录没有保存原始响应。')
        load(responses)
        select(responses.at(-1).stage)
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) fail(e.message)
      })
    return () => {
      ctrl.abort()
      modal.close()
    }
  }, [id])
  const info = stages.find((s) => s.stage === selected)
  return createPortal(
    <dialog ref={ref} aria-label="原始响应" className="ig ig-response" onCancel={close}>
      <header className="ig-row">
        <Icon name="code" size={19} />
        <strong className="ig-grow">原始响应</strong>
        <Btn icon="close" title="关闭原始响应" className="ig-quiet" onClick={close} />
      </header>
      {stages.length > 1 && (
        <div className="ig-row ig-format">
          {stages.map((s) => (
            <Btn key={s.stage} aria-pressed={s.stage === selected} onClick={() => select(s.stage)}>
              {s.stage === 'submit' ? '提交响应' : '最近查询'}
            </Btn>
          ))}
        </div>
      )}
      {error ? (
        <ErrorLine error={error} />
      ) : info ? (
        <Body key={selected} id={id} info={info} />
      ) : (
        <Icon name="spin" />
      )}
    </dialog>,
    document.body
  )
}

export function ResponseButton({ id }) {
  const [open, show] = useState(false)
  if (typeof id !== 'string' || !/^\d{13}-[a-f0-9]{32}$/.test(id)) return null
  return (
    <>
      <Btn icon="code" className="ig-quiet" onClick={() => show(true)}>
        原始响应
      </Btn>
      {open && <Dialog id={id} close={() => show(false)} />}
    </>
  )
}
