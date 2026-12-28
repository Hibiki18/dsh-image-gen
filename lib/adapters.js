import { veniceBody } from './venice.js'
import { capabilities, fitsH3Base64, labels } from './catalog.js'
import { check, record, MiB } from './common.js'

const defined = (fields) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
function checkSize(value, kind, model, o, refs) {
  if (['auto', '1K', '1.5K', '2K', '3K', '4K'].includes(value)) {
    check(capabilities(kind, model, refs, o).fields.size?.includes(value), '该模型不支持这个尺寸档位。')
    return
  }
  check(
    typeof value === 'string' && /^[1-9]\d{1,4}x[1-9]\d{1,4}$/.test(value),
    '请用 宽x高 填写尺寸，如 1536x1024。'
  )
  const [w, h] = value.split('x').map(Number),
    pixels = w * h,
    aspect = Math.max(w / h, h / w)
  check(pixels <= 67108864, '尺寸过大。')
  if (kind === 'minimax') {
    check(!o.ratio && !o.area, '指定宽高时请留空画幅和分辨率。')
    if (/image-01/i.test(model))
      check(
        [w, h].every((x) => x >= 512 && x <= 2048 && x % 8 === 0),
        '宽高应为 512–2048 内 8 的倍数。'
      )
    else
      check(
        pixels >= 655360 && pixels <= 20000000 && aspect <= 3,
        'H3 面积需在 655360–20000000 像素之间，长边最多为短边的 3 倍。'
      )
  }
  if (kind === 'wan' && /2[.-]7/.test(model)) {
    const edge = !refs && !o.sequential && /pro/i.test(model) ? 4096 : 2048
    check(
      pixels >= 768 ** 2 && pixels <= edge ** 2 && aspect <= 8,
      '万相 2.7 要求总像素在 768²–' + edge + '² 之间，宽高比在 1:8 和 8:1 之间。'
    )
  }
  if (kind === 'wan' && /wanx|wan2[.-]2-/.test(model))
    check(
      [w, h].every((x) => x >= 512 && x <= 1440),
      '万相 2.2 及更早版本宽高需在 512–1440 之间。'
    )
  if (kind === 'wan' && /2[.-][56]-t2i/.test(model)) {
    check(
      pixels >= 1280 ** 2 && pixels <= 1440 ** 2 && aspect <= 4,
      '万相文生图面积需为 1280²–1440² 像素，最长边不超过最短边 4 倍。'
    )
  }
}
export function validate(kind, model, raw, refs, spec) {
  check(record(raw) && typeof raw.prompt === 'string' && raw.prompt.trim(), '请填写提示词。')
  const { prompt, n = 1, profile, images, mask, model: chosen, ...o } = raw
  if (kind === 'venice') check(spec, '请先在连接中读取 Venice 模型能力。')
  const cap = capabilities(kind, model, refs, { ...o, n }, spec)
  if (mask !== undefined)
    check(cap.mask && refs > 0 && typeof mask === 'string' && mask.length, '蒙版需搭配 GPT 或兼容接口的参考图。')
  check(prompt.length <= 2 * cap.length && [...prompt].length <= cap.length, '提示词最多 ' + cap.length + ' 字。')
  check(refs <= cap.maxRefs, '当前模型最多支持 ' + cap.maxRefs + ' 张参考图。')
  check(!cap.required || refs, '当前为编辑模型，请提供参考图或改选文生图模型。')
  check(Number.isInteger(n) && n > 0 && n <= cap.count, '该模型在当前模式下支持 1–' + cap.count + ' 张。')
  for (const [k, v] of Object.entries(o)) {
    check(Object.hasOwn(cap.fields, k), '该模型不支持参数 ' + k.slice(0, 60))
    const field = cap.fields[k]
    const limit = cap.limits?.[k]
    if (k === 'size') {
      checkSize(v, kind, model, o, refs)
      if (limit)
        check(
          v.split('x').every((s) => Number(s) <= limit.max && Number(s) % limit.divisor === 0),
          '宽高需为 ' + limit.divisor + ' 的倍数，单边最多 ' + limit.max + ' 像素。'
        )
    } else if (field === 'integer' || field === 'compression' || field === 'number') {
      const min = limit?.min ?? 0
      const max = limit?.max ?? (field === 'integer' ? 2147483647 : 100)
      const decimal = field === 'number'
      const valid = decimal ? Number.isFinite(v) : Number.isInteger(v)
      const inRange = valid && (limit?.exclusiveMin ? v > min : v >= min) && v <= max
      check(
        inRange,
        limit?.exclusiveMin
          ? labels[k] + ' 需大于 ' + min + ' 且不超过 ' + max + '。'
          : labels[k] + ' 需为 ' + min + '–' + max + (decimal ? ' 的数值。' : ' 的整数。')
      )
    } else if (field === 'text') {
      const max = limit?.max ?? 500
      check(typeof v === 'string' && v.length <= max, '反向提示词最多 ' + max + ' 字。')
    } else check(field.includes(v), labels[k] + ' 可选值为 ' + field.join(' / '))
  }
  check(o.background !== 'transparent' || o.output_format !== 'jpeg', '透明背景请使用 PNG 或 WebP。')
  check(
    o.output_compression === undefined || ['jpeg', 'webp'].includes(o.output_format),
    '压缩质量只用于 JPEG / WebP。'
  )
  if (cap.defaultResponse && o.response_format === undefined) o.response_format = cap.defaultResponse
  if (kind === 'minimax' && !/image-01/i.test(model)) {
    if (o.prompt_extend === false && (!o.size || o.size === 'auto'))
      check(o.ratio && o.ratio !== 'auto', '关闭提示词增强时，请指定画幅或像素尺寸。')
    if (o.response_format === 'b64_json') {
      check(
        fitsH3Base64({ ...o, n }),
        'H3 的 Base64 返回总面积超限，请改用 URL 或降低张数、尺寸。'
      )
    }
  }
  if (['venice', 'seedream'].includes(kind) && o.background === 'transparent' && !o.output_format)
    o.output_format = 'png'
  return { prompt, n, ...o }
}

export function endpoint(p, model, refs, opts) {
  if (p.kind === 'venice') return refs > 1 ? '/image/multi-edit' : refs ? '/image/edit' : '/image/generate'
  if (p.kind === 'grok') return refs ? '/images/edits' : '/images/generations'
  if (p.path) return p.path
  if (p.kind === 'minimax' && /image-01/i.test(model)) return '/image_generation'
  if (p.kind === 'chat') return '/chat/completions'
  if (p.kind === 'gemini') return '/models/' + encodeURIComponent(model) + ':generateContent'
  if (p.kind === 'wan') {
    if (/wanx|wan2[.-][125]-/i.test(model)) return '/services/aigc/text2image/image-synthesis'
    return '/services/aigc/' + (opts.async ? 'image-generation' : 'multimodal-generation') + '/generation'
  }
  return refs && p.kind !== 'seedream' ? '/images/edits' : '/images/generations'
}

// 所有网络读取（包括将公网参考图转换成文件）均在同意后进行。
export async function compose(plan, load) {
  const { p, model, refs, opts, mask } = plan
  const {
    prompt,
    n,
    size,
    ratio,
    area,
    output_format,
    output_compression,
    response_format,
    watermark,
    seed,
    prompt_extend,
    negative_prompt,
    thinking_mode,
    optimize,
    background,
    sequential,
  } = opts
  const path = endpoint(p, model, refs.length, opts)
  const url = p.base + path
  const json = (body, asyncTask = false) => {
    const data = JSON.stringify(body)
    check(Buffer.byteLength(data) <= 64 * MiB, '生成请求超出 64 MiB，请减少参考图。')
    return { url, body: data, asyncTask }
  }
  if (p.kind === 'venice') return json(veniceBody(model, refs, opts))
  if (p.kind === 'grok') {
    const inputs = refs.map((url) => ({ type: 'image_url', url }))
    return json({
      model,
      prompt,
      n,
      aspect_ratio: ratio,
      resolution: area?.toLowerCase(),
      quality: opts.quality,
      response_format,
      image: inputs.length === 1 ? inputs[0] : undefined,
      images: inputs.length > 1 ? inputs : undefined,
    })
  }
  if (p.kind === 'minimax') {
    if (/image-01/i.test(model)) {
      const [width, height] = size ? size.split('x').map(Number) : []
      return json({
        model,
        prompt,
        n,
        width,
        height,
        aspect_ratio: ratio,
        response_format,
        seed,
        prompt_optimizer: prompt_extend,
        aigc_watermark: watermark,
        subject_reference: refs.length ? [{ type: 'character', image_file: refs[0] }] : undefined,
      })
    }
    return json({
      model,
      prompt,
      n,
      size,
      area,
      aspect_ratio: ratio,
      response_format,
      output_format,
      output_compression,
      disable_prompt_enhanced: prompt_extend === undefined ? undefined : !prompt_extend,
      aigc_watermark: watermark,
      images: refs.length ? refs.map((image_url) => ({ image_url })) : undefined,
    })
  }
  if (p.kind === 'seedream') {
    return json({
      model,
      prompt,
      size,
      watermark,
      output_format,
      response_format,
      background,
      image: refs.length > 1 ? refs : refs[0],
      optimize_prompt_options: optimize ? { mode: optimize } : undefined,
      ...(n > 1 && {
        sequential_image_generation: 'auto',
        sequential_image_generation_options: { max_images: n },
      }),
    })
  }
  if (p.kind === 'wan') {
    const legacy = /wanx|wan2[.-][125]-/i.test(model)
    const input = legacy
      ? { prompt, negative_prompt }
      : { messages: [{ role: 'user', content: [...refs.map((image) => ({ image })), { text: prompt }] }] }
    const parameters = {
      n,
      size: size?.replace('x', '*'),
      seed,
      watermark,
      prompt_extend,
      thinking_mode,
      ...(!legacy && { negative_prompt }),
      ...(/2[.-]6-image/.test(model) && { enable_interleave: false }),
      ...(sequential !== undefined && { enable_sequential: sequential }),
    }
    return json({ model, input, parameters }, legacy || opts.async === true)
  }
  if (p.kind === 'gemini') {
    const parts = [{ text: prompt }]
    for (const ref of refs) {
      const { bytes, mime } = await load(ref)
      parts.push({ inlineData: { mimeType: mime, data: bytes.toString('base64') } })
    }
    return json({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        ...((ratio || area) && { imageConfig: { aspectRatio: ratio, imageSize: area } }),
      },
    })
  }
  if (p.kind === 'chat') {
    const content = refs.length
      ? [{ type: 'text', text: prompt }, ...refs.map((url) => ({ type: 'image_url', image_url: { url } }))]
      : prompt
    return json({
      model,
      messages: [{ role: 'user', content }],
      stream: false,
      ...(opts.modalities && { modalities: ['image', 'text'] }),
      ...((ratio || area) && { image_config: { aspect_ratio: ratio, image_size: area } }),
    })
  }
  if (!refs.length) return json({ model, ...opts })
  const maskImage = mask ? await load(mask) : undefined
  if (maskImage)
    check(maskImage.ext === 'png' && maskImage.bytes.length < 4 * MiB, '蒙版必须为小于 4 MiB 的 PNG。')
  if (p.edits === 'json')
    return json({
      model,
      ...opts,
      images: refs.map((image_url) => ({ image_url })),
      ...(mask && { mask: { image_url: mask } }),
    })
  // 不手填 multipart 的 Content-Type，让运行时附上真实边界。
  const body = new FormData()
  for (const [key, value] of Object.entries(defined({ model, ...opts }))) body.append(key, String(value))
  let total = 0
  for (const [i, ref] of refs.entries()) {
    const { bytes, mime, ext } = await load(ref)
    if (i === 0 && maskImage && ext === 'png')
      check(maskImage.bytes.subarray(16, 24).equals(bytes.subarray(16, 24)), '蒙版与首张参考图的像素尺寸不一致。')
    total += bytes.length
    check(total <= 48 * MiB, '参考图合计超过 48 MiB。')
    body.append(
      refs.length === 1 ? 'image' : 'image[]',
      new Blob([bytes], { type: mime }),
      'ref-' + (i + 1) + '.' + ext
    )
  }
  if (maskImage) body.append('mask', new Blob([maskImage.bytes], { type: 'image/png' }), 'mask.png')
  return { url, body }
}
