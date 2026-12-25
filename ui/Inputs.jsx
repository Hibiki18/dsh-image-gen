import React, { useRef, useState } from 'react'
import { labels } from '../lib/catalog.js'
import { Btn, Icon, Field, srcFor } from './shared.jsx'

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('读取图片失败。'))
    reader.readAsDataURL(file)
  })
}
export function Prompt({ text, edit, refs, change, max, length, fail, reading, setReading, mask, setMask }) {
  const file = useRef()
  const maskFile = useRef()
  async function importMask(file) {
    if (!file || reading) return
    if (file.type !== 'image/png' || file.size >= 4 * 1024 * 1024) return fail('蒙版必须为小于 4 MiB 的 PNG。')
    fail('')
    setReading(true)
    try {
      setMask(await readFile(file))
    } catch (e) {
      fail(e.message)
    } finally {
      setReading(false)
    }
  }
  const [url, type] = useState('')
  const [show, toggle] = useState(false)
  const [over, drag] = useState(false)
  async function importFiles(list) {
    if (!list?.length || reading) return
    fail('')
    if (refs.length + list.length > max) return fail('该模型最多支持 ' + max + ' 张参考图。')
    const files = Array.from(list)
    if (files.some((f) => !/^image\/(png|jpeg|webp)$/.test(f.type)))
      return fail('请选择 PNG、JPEG 或 WebP 图片。')
    if (files.reduce((n, f) => n + f.size, 0) > 45 * 1024 * 1024) return fail('本次添加的图片不能超过 45 MiB。')
    setReading(true)
    try {
      const values = await Promise.all(files.map(readFile))
      change([...refs, ...values])
    } catch (e) {
      fail(e.message)
    } finally {
      setReading(false)
    }
  }
  function addURL() {
    if (!/^https?:\/\/\S+$/i.test(url.trim())) return fail('请输入公网图片地址。')
    change([...refs, url.trim()])
    type('')
    toggle(false)
    fail('')
  }
  return (
    <div
      className={'ig-prompt' + (over ? ' ig-over' : '')}
      onDragOver={(e) => {
        e.preventDefault()
        drag(true)
      }}
      onDragLeave={() => drag(false)}
      onDrop={(e) => {
        e.preventDefault()
        drag(false)
        importFiles(e.dataTransfer.files)
      }}
    >
      <textarea
        aria-label="提示词"
        value={text}
        placeholder="描述想要的画面、光线与风格…"
        rows={5}
        onChange={(e) => edit(e.target.value)}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault()
            importFiles(e.clipboardData.files)
          }
        }}
      />
      {refs.length > 0 && (
        <div className="ig-thumbs">
          {refs.map((ref, i) => {
            const src = ref.startsWith('data:') ? ref : ref.startsWith('asset:') ? srcFor(ref.slice(6)) : null
            return (
              <div key={i} title={src ? '参考图 ' + (i + 1) : ref}>
                {src ? <img src={src} alt={'参考图 ' + (i + 1)} /> : <Icon name="link" />}
                <Btn
                  icon="close"
                  title={'移除参考图 ' + (i + 1)}
                  onClick={() => change(refs.filter((_, j) => j !== i))}
                />
              </div>
            )
          })}
        </div>
      )}
      {refs.length > 0 && setMask && (
        <div className="ig-row ig-mask">
          <input
            hidden
            type="file"
            accept="image/png"
            ref={maskFile}
            onChange={(e) => {
              importMask(e.target.files[0])
              e.target.value = ''
            }}
          />
          {mask && <img src={mask} alt="编辑蒙版" />}
          <Btn
            className="ig-quiet"
            icon={mask ? 'edit' : 'plus'}
            disabled={reading}
            onClick={() => maskFile.current.click()}
          >
            {mask ? '更换' : '添加'}蒙版
          </Btn>
          <small className="ig-grow">PNG，与首图同尺寸，透明处重绘</small>
          {mask && <Btn icon="close" title="移除蒙版" onClick={() => setMask('')} />}
        </div>
      )}
      {show && refs.length < max && (
        <div className="ig-row ig-url">
          <input
            type="url"
            aria-label="公网图片地址"
            className="ig-grow"
            value={url}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addURL()
              }
            }}
            placeholder="https://…"
          />
          <Btn onClick={addURL}>添加</Btn>
        </div>
      )}
      <div className="ig-row ig-prompt-foot">
        <input
          hidden
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          ref={file}
          onChange={(e) => {
            importFiles(e.target.files)
            e.target.value = ''
          }}
        />
        {max > 0 && (
          <>
            <Btn
              icon={reading ? 'spin' : 'plus'}
              className="ig-quiet"
              disabled={refs.length >= max || reading}
              title="添加参考图，也可粘贴或拖入"
              onClick={() => file.current.click()}
            >
              参考图
            </Btn>
            <Btn
              icon="link"
              className="ig-quiet"
              title="添加图片链接"
              disabled={refs.length >= max}
              onClick={() => toggle(!show)}
            />
          </>
        )}
        <span className="ig-grow" />
        <small className={text.length > length ? 'ig-danger' : ''}>
          {text.length > length * 0.8 ? text.length + ' / ' + length : text.length || ''}
        </small>
        {text && <Btn title="清空提示词" icon="close" className="ig-quiet" onClick={() => edit('')} />}
      </div>
    </div>
  )
}

const translations = {
  auto: '自动',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '超高',
  max: '最高',
  opaque: '不透明',
  transparent: '透明',
  true: '开启',
  false: '关闭',
  standard: '标准',
  fast: '快速',
  url: 'URL',
  b64_json: 'Base64',
  base64: 'Base64',
}
export function Options({ cap, opts, change }) {
  const [custom, setCustom] = useState(false)
  const fields = cap.fields
  const venice = cap.protocol === 'venice'
  function set(key, value) {
    const next = { ...opts }
    if (value === '' || value === undefined) delete next[key]
    else next[key] = value
    if (key === 'size' && value && value !== 'auto') {
      delete next.ratio
      delete next.area
    }
    if (key === 'output_format' && !['jpeg', 'webp'].includes(value)) delete next.output_compression
    if (venice && key === 'background' && value === 'transparent' && next.output_format === 'jpeg')
      next.output_format = 'png'
    if (key === 'sequential') {
      delete next.thinking_mode
      if (!value && next.n > 4) next.n = 4
      if (value && next.size === '4K') delete next.size
    }
    change(next)
  }
  function field(key) {
    const values = fields[key]
    const val = opts[key] ?? ''
    const limit = cap.limits?.[key]
    const preset = cap.defaults?.[key]
    if (key === 'size' && (custom || (val && !values.includes(val))))
      return (
        <Field key={key} label="自定义尺寸">
          <div className="ig-row">
            <input
              className="ig-grow"
              placeholder="宽x高"
              value={val}
              onChange={(e) => set(key, e.target.value.replace(/[×*X]/g, 'x'))}
            />
            <Btn
              icon="close"
              title="返回预设尺寸"
              className="ig-quiet"
              onClick={() => {
                setCustom(false)
                set(key, '')
              }}
            />
          </div>
        </Field>
      )
    if (key === 'output_compression' && !['jpeg', 'webp'].includes(opts.output_format)) return null
    if ((key === 'ratio' || key === 'area') && opts.size && opts.size !== 'auto') return null
    if (values === 'text')
      return (
        <Field wide key={key} label={labels[key]}>
          <textarea
            value={val}
            onChange={(e) => set(key, e.target.value)}
            rows={2}
            maxLength={limit?.max}
            placeholder="不希望出现的内容"
          />
        </Field>
      )
    return (
      <Field key={key} label={venice && key === 'prompt_extend' ? '提示词增强（额外收费）' : labels[key]}>
        {Array.isArray(values) ? (
          <select
            value={String(val)}
            onChange={(e) => {
              const raw = e.target.value
              if (raw === 'custom') {
                setCustom(true)
                set(key, '')
                return
              }
              set(
                key,
                values.find((v) => String(v) === raw)
              )
            }}
          >
            <option value="">
              {preset
                ? '默认 · ' + (translations[preset] ?? preset)
                : key === 'response_format' && cap.defaultResponse
                  ? '自动 · ' + translations[cap.defaultResponse]
                  : '默认'}
            </option>
            {values
              .filter((v) => !(venice && opts.background === 'transparent' && v === 'jpeg'))
              .map((v) => (
                <option value={String(v)} key={String(v)}>
                  {translations[v] ?? String(v).replace('x', ' × ')}
                </option>
              ))}
            {key === 'size' && <option value="custom">自定义…</option>}
          </select>
        ) : (
          <input
            type="number"
            value={val}
            min={limit?.min ?? 0}
            step={values === 'number' ? 'any' : 1}
            max={limit?.max ?? (values === 'integer' ? 2147483647 : 100)}
            placeholder={
              limit?.exclusiveMin
                ? '大于 0，最多 ' + limit.max
                : limit && key !== 'seed'
                  ? limit.min + '–' + limit.max
                  : values === 'integer'
                    ? '随机'
                    : '0–100'
            }
            onChange={(e) => set(key, e.target.value === '' ? '' : Number(e.target.value))}
          />
        )}
      </Field>
    )
  }
  const main = ['size', 'ratio', 'area', 'quality'].filter((k) => fields[k])
  const extra = Object.keys(fields).filter((k) => !main.includes(k))
  return (
    <>
      <div className={'ig-pair ig-main-' + (main.length + 1)}>
        {main.map(field)}
        <Field label="张数">
          <select
            value={opts.n ?? 1}
            disabled={cap.count === 1}
            onChange={(e) => set('n', Number(e.target.value))}
          >
            {Array.from({ length: cap.count }, (_, i) => (
              <option value={i + 1} key={i}>
                {i + 1} 张
              </option>
            ))}
          </select>
        </Field>
      </div>
      {extra.length > 0 && (
        <details className="ig-details">
          <summary>
            <Icon name="sliders" />
            更多参数
            <span className="ig-grow" />
            <Icon name="down" />
          </summary>
          <div className="ig-pair">{extra.map(field)}</div>
        </details>
      )}
    </>
  )
}
