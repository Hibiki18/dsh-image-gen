import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { idPattern } from '../lib/catalog.js'

const root = new URL('api/dsh-image-gen/', document.baseURI)
export const responseURL = (id, stage) => new URL('responses/' + id + '/' + stage, root).href
export const srcFor = (id, preview = false) =>
  idPattern.test(id) ? new URL((preview ? 'preview/' : 'media/') + id, root).href : undefined
export async function api(route, body, signal) {
  const res = await fetch(new URL(route, root), {
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    ...(body !== undefined && {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  const result = await res.json().catch(() => null)
  if (!res.ok || !result) {
    const error = new Error(result?.error ?? '插件服务不可用（HTTP ' + res.status + '）')
    error.recordId = result?.recordId
    throw error
  }
  return result
}
const paths = {
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18',
  code: 'm7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16',
  art: 'M13 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8M3 17l5-5 5 5 3-3 5 5M18 2q.5 4 4 4-3.5.5-4 4-.5-3.5-4-4 3.5 0 4-4Z',
  link: 'M8 12a5 5 0 0 1 5-5h4a5 5 0 0 1 0 10h-2M16 12a5 5 0 0 1-5 5H7a5 5 0 1 1 0-10h2',
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M6 18 18 6',
  history: 'M3 10a9 9 0 1 1 1 7M3 4v6h6M12 7v5l4 2',
  down: 'm6 9 6 6 6-6',
  back: 'm15 5-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  sliders: 'M4 7h8m4 0h4M4 17h3m4 0h9M16 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  trash: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  check: 'm5 12 4 4L19 6',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  magic: 'm3 18 12-12 3 3L6 21zM11 10l3 3M6 3v5M3.5 5.5h5M19 14v6m-3-3h6M19 2v2m-1-1h2',
  edit: 'm15 5 4 4M4 20l4-1L21 6l-3-3L5 16z',
  stack: 'm3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',
  eye: 'M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  shield: 'M12 3 4 6v5q0 7 8 11 8-4 8-11V6zM9 12l2 2 4-5',
  spin: 'M21 12a9 9 0 1 1-9-9',
}
export function Icon({ name = 'art', size = 16, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      className={className + (name === 'spin' ? ' ig-spin' : '')}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
export function Btn({ title, icon, children, className = '', ...props }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className={'ig-btn ' + (!children ? 'ig-square ' : '') + className}
      {...props}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  )
}
export function ErrorLine({ error }) {
  return error ? (
    <div className="ig-error" role="alert">
      {error}
    </div>
  ) : null
}
export function Field({ label, children, wide }) {
  return (
    <label className={'ig-field' + (wide ? ' ig-wide' : '')}>
      <span>{label}</span>
      {children}
    </label>
  )
}
export function Copy({ text, label = '复制提示词' }) {
  const [status, set] = useState('')
  return (
    <Btn
      icon={status === '已复制' ? 'check' : 'copy'}
      title={status || label}
      className="ig-quiet"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          set('已复制')
        } catch {
          set('复制失败')
        }
        setTimeout(() => set(''), 1800)
      }}
    >
      {status}
    </Btn>
  )
}

function Viewer({ items, index, close, useImage }) {
  const dialog = useRef()
  const [i, set] = useState(index)
  const item = items[i]
  const prev = () => set((v) => (v + items.length - 1) % items.length)
  const next = () => set((v) => (v + 1) % items.length)
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  return createPortal(
    <dialog
      className="ig ig-view"
      ref={dialog}
      aria-label="原图预览"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') prev()
        if (e.key === 'ArrowRight') next()
      }}
    >
      <div className="ig-row">
        <strong>原图预览</strong>
        <span className="ig-grow">
          {i + 1} / {items.length}　{item.size}
        </span>
        {useImage && (
          <Btn
            icon="plus"
            onClick={() => {
              useImage(item)
              close()
            }}
          >
            用作参考
          </Btn>
        )}
        <a href={srcFor(item.id)} download={item.name} className="ig-btn">
          <Icon name="download" />
          下载
        </a>
        <Btn icon="close" title="关闭预览" onClick={close} />
      </div>
      <div className="ig-lightbox">
        {items.length > 1 && <Btn title="上一张" icon="back" onClick={prev} />}
        <img key={item.id} src={srcFor(item.id)} alt={'原图 ' + (i + 1)} />
        {items.length > 1 && <Btn title="下一张" icon="next" onClick={next} />}
      </div>
    </dialog>,
    document.body
  )
}
function Picture({ item, i, open, useImage }) {
  const [failed, set] = useState(false)
  const src = srcFor(item.id)
  if (failed) return <ErrorLine error="原图已移动、删除或无法解码。" />
  return (
    <figure className="ig-picture">
      <button type="button" className="ig-img" onClick={open} title="查看原图">
        <img src={src} loading="lazy" onError={() => set(true)} alt={'生成的图片 ' + (i + 1)} />
      </button>
      <figcaption className="ig-row">
        <span className="ig-grow">{item.size ?? item.name?.split('.').pop()?.toUpperCase()}</span>
        {useImage && <Btn className="ig-quiet" icon="plus" title="用作参考图" onClick={() => useImage(item)} />}
        <a
          className="ig-btn ig-square ig-quiet"
          href={src}
          download={item.name}
          title="下载原图"
          aria-label="下载原图"
        >
          <Icon name="download" />
        </a>
      </figcaption>
    </figure>
  )
}
export function Gallery({ result, useImage }) {
  const [index, set] = useState(null)
  const good = result.images.filter((item) => item && idPattern.test(item.id))
  return (
    <>
      <div className={'ig-grid ' + (good.length === 1 ? 'ig-single' : '')}>
        {good.map((item, i) => (
          <Picture key={item.id} item={item} i={i} useImage={useImage} open={() => set(i)} />
        ))}
      </div>
      {result.images.map((img, i) => (
        <ErrorLine key={i} error={img?.error} />
      ))}
      {result.notice && <p className="ig-note">{result.notice}</p>}
      {index !== null && good[index] && (
        <Viewer items={good} index={index} useImage={useImage} close={() => set(null)} />
      )}
    </>
  )
}
