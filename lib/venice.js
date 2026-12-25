// 站点目录与本地连接都只保留受支持的能力，避免把上游描述、价格等任意字段带入会话。
export function veniceSpec(type, spec) {
  if (!['image', 'inpaint'].includes(type) || !spec || spec.offline) return
  const c = spec.constraints
  if (!c || typeof c !== 'object') return
  const list = (items, pattern) =>
    Array.isArray(items)
      ? [...new Set(items.filter((v) => typeof v === 'string' && pattern.test(v)))].slice(0, 48)
      : []
  const positive = (n, max, fallback) => (Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback)
  const constraints = {
    promptCharacterLimit: positive(c.promptCharacterLimit, 32768, 1500),
    aspectRatios: list(c.aspectRatios, /^(?:auto|\d{1,3}(?:\.\d{1,2})?:\d{1,3}(?:\.\d{1,2})?)$/),
    resolutions: list(c.resolutions, /^\d{1,2}(?:\.\d)?K$/),
    qualities: list(c.qualities, /^(low|medium|high)$/),
    supportsTransparentBackground: c.supportsTransparentBackground === true,
  }
  if (type === 'inpaint') {
    // 未公布上限时，多图接口默认三张，明确不支持合图时仅限一张。
    constraints.maxInputImages = c.combineImages === false ? 1 : positive(c.maxInputImages, 16, 3)
    constraints.singleImageAspectRatio = c.singleImageAspectRatio !== false
  } else {
    constraints.widthHeightDivisor = positive(c.widthHeightDivisor, 1280, 1)
    constraints.steps = { max: positive(c.steps?.max, 1000, 0) }
  }
  for (const [key, choices] of [
    ['defaultResolution', 'resolutions'],
    ['defaultAspectRatio', 'aspectRatios'],
    ['defaultQuality', 'qualities'],
  ])
    if (constraints[choices].includes(c[key])) constraints[key] = c[key]
  return {
    type,
    constraints,
    supportsWebSearch: spec.supportsWebSearch === true,
    supportsOptimizePromptThinking: spec.supportsOptimizePromptThinking === true,
  }
}

export function veniceLabel(model, specs) {
  const spec = specs?.[model]
  if (!spec) return model
  const limit = spec.constraints.maxInputImages
  return (limit ? (limit === 1 ? '单图编辑' : '编辑 ≤' + limit + ' 张') : '文生图') + ' · ' + model
}

export function veniceCapabilities(spec, refs) {
  const edit = spec?.type === 'inpaint'
  const c = spec?.constraints ?? {}
  const fields = {}
  const defaults = {}
  const limits = {}
  if (c.aspectRatios?.length && (!edit || refs > 1 || c.singleImageAspectRatio)) {
    fields.ratio = c.aspectRatios
    if (c.defaultAspectRatio) defaults.ratio = c.defaultAspectRatio
  }
  if (c.resolutions?.length) {
    fields.area = c.resolutions
    if (c.defaultResolution) defaults.area = c.defaultResolution
  }
  if (c.qualities?.length) {
    fields.quality = c.qualities
    if (c.defaultQuality) defaults.quality = c.defaultQuality
  }
  if (!edit) {
    if (!fields.ratio && !fields.area && c.widthHeightDivisor) {
      limits.size = { divisor: c.widthHeightDivisor, max: 1280 }
      fields.size = ['1024x1024', '1280x768', '768x1280'].filter((s) =>
        s.split('x').every((v) => Number(v) % c.widthHeightDivisor === 0)
      )
    }
    if (c.steps?.max) {
      fields.steps = 'integer'
      limits.steps = { min: 1, max: c.steps.max }
      fields.cfg_scale = 'number'
      limits.cfg_scale = { min: 0, exclusiveMin: true, max: 20 }
    }
    fields.seed = 'integer'
    limits.seed = { min: -999999999, max: 999999999 }
    fields.negative_prompt = 'text'
    limits.negative_prompt = { max: Math.min(c.promptCharacterLimit ?? 1500, 7500) }
    if (spec?.supportsWebSearch) fields.enable_web_search = [true, false]
  }
  fields.output_format = ['png', 'jpeg', 'webp']
  if (c.supportsTransparentBackground) fields.background = ['opaque', 'transparent']
  fields.prompt_extend = [true, false]
  if (spec?.supportsOptimizePromptThinking) fields.thinking_mode = [true, false]
  return {
    protocol: 'venice',
    count: edit ? 1 : 4,
    required: edit,
    maxRefs: edit ? c.maxInputImages : 0,
    length: c.promptCharacterLimit ?? 1500,
    mask: false,
    fields,
    defaults,
    limits,
  }
}

// 文生图返回 JSON 图片数组，编辑返回图片本身。两种编辑接口的模型字段名也不同。
export function veniceBody(model, refs, opts) {
  const {
    prompt,
    n,
    size,
    ratio,
    area,
    quality,
    output_format,
    background,
    prompt_extend,
    thinking_mode,
    seed,
    steps,
    cfg_scale,
    negative_prompt,
    enable_web_search,
  } = opts
  const common = {
    prompt,
    aspect_ratio: ratio,
    resolution: area,
    quality,
    transparent_background: background === undefined ? undefined : background === 'transparent',
    enhance_prompt: prompt_extend,
    disable_prompt_optimization_thinking: thinking_mode === undefined ? undefined : !thinking_mode,
  }
  if (refs.length) {
    // 两个 JSON 编辑端点都接受纯 Base64 和 URL。仅去掉本地图片的 Data URL 前缀。
    const images = refs.map((ref) => ref.replace(/^data:image\/[\w.+-]+;base64,/i, ''))
    const inputs = refs.length === 1 ? { model, image: images[0] } : { modelId: model, images }
    return { ...inputs, ...common, output_format }
  }
  const [width, height] = size ? size.split('x').map(Number) : []
  return {
    model,
    ...common,
    width,
    height,
    variants: n,
    return_binary: false,
    format: output_format,
    seed,
    steps,
    cfg_scale,
    negative_prompt,
    enable_web_search,
  }
}
