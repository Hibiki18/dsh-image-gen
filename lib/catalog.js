import { veniceCapabilities } from './venice.js'

// 配置模板只作为初始值。中转站的实际模型名和服务地址由用户决定。
export const providers = {
  gpt: {
    label: 'GPT Image',
    base: 'https://api.openai.com/v1',
    models: [
      'gpt-image-2.6-flare',
      'gpt-image-2.6-sunburst',
      'gpt-image-2.5-flare',
      'gpt-image-2.5-sunburst',
      'gpt-image-2',
      'gpt-image-1.5',
      'gpt-image-1',
      'gpt-image-1-mini',
    ],
  },
  minimax: {
    label: 'MiniMax',
    base: 'https://api.minimax.cn/v1',
    models: ['MiniMax-H3-Image', 'MiniMax-H3-Image-Highspeed', 'image-01', 'image-01-live'],
  },
  seedream: {
    label: 'Seedream',
    base: 'https://ark.cn-beijing.volces.com/api/v3',
    models: [
      'doubao-seedream-5-5-261028',
      'doubao-seedream-5-0-pro-260628',
      'doubao-seedream-5-0-flash-260915',
      'doubao-seedream-5-0-260128',
      'doubao-seedream-4-5-251128',
      'doubao-seedream-4-0-250828',
    ],
  },
  wan: {
    label: '万相 Wan',
    base: 'https://dashscope.aliyuncs.com/api/v1',
    models: [
      'wan2.7-image',
      'wan2.7-image-pro',
      'wan2.6-t2i',
      'wan2.6-image',
      'wan2.5-t2i-preview',
      'wan2.2-t2i-plus',
      'wan2.2-t2i-flash',
      'wanx2.1-t2i-turbo',
      'wanx2.1-t2i-plus',
    ],
  },
  gemini: {
    label: 'Gemini',
    base: 'https://generativelanguage.googleapis.com/v1beta',
    auth: 'google',
    models: ['gemini-3.1-flash-image', 'gemini-3-pro-image', 'gemini-2.5-flash-image'],
  },
  venice: { label: 'Venice', base: 'https://api.venice.ai/api/v1', models: [] },
  grok: {
    label: 'Grok Imagine',
    base: 'https://api.grok.com/v1',
    models: ['grok-imagine-image-2.0', 'grok-imagine-image', 'grok-imagine-image-quality'],
  },
  relay: { label: '中转站 · Images', base: '', models: ['gpt-image-2', 'gpt-image-1.5', 'gpt-image-1'] },
  chat: { label: '中转站 · Chat', base: '', models: ['gemini-3.1-flash-image', 'gemini-3-pro-image'] },
}
export const labels = {
  size: '尺寸',
  ratio: '画幅',
  area: '分辨率',
  quality: '画质',
  background: '背景',
  output_format: '文件格式',
  response_format: '返回方式',
  output_compression: '压缩质量',
  seed: '随机种子',
  steps: '采样步数',
  cfg_scale: '提示词引导强度（CFG）',
  enable_web_search: '联网搜索（可能额外收费）',
  watermark: '水印',
  prompt_extend: '提示词增强',
  negative_prompt: '反向提示词',
  optimize: '提示词优化',
  thinking_mode: '思考模式',
  input_fidelity: '输入保真度',
  complexity: '推理强度',
  async: '异步任务',
  sequential: '连续组图',
  modalities: '请求图文输出',
  moderation: '审核级别',
  n: '张数',
}
const formats = ['png', 'jpeg', 'webp']
const background = ['auto', 'opaque', 'transparent']
const response = ['url', 'b64_json']
const ratios = ['1:1', '3:2', '2:3', '16:9', '9:16', '4:3', '3:4', '21:9']
const squares = ['1024x1024', '1536x1024', '1024x1536']
const gptSizes = ['auto', ...squares]
const wanSizes = ['1280x1280', '1712x960', '960x1712', '1472x1120', '1120x1472']
const levels = ['low', 'medium', 'high']
export const flag = [true, false]
export const modelPattern = /^[a-z0-9][a-z0-9_.:/@+~-]{0,189}$/i

// H3 的 Base64 配额按所有输出图的总面积计算。自动尺寸未指定档位时按官方默认 4K 计算。
export function fitsH3Base64({ size, area = '4K', output_format, n = 1 }) {
  const pixels = size && size !== 'auto'
    ? String(size).split('x').reduce((a, b) => a * b)
    : (parseInt(area, 10) * 1024) ** 2
  return n * pixels <= (output_format === 'png' ? 20000000 : 80000000)
}

// 同一张能力表供侧栏、工具说明和请求校验使用，切换协议时不透传旧表单的选项。
export function capabilities(kind, model, refs = 0, opts = {}, spec) {
  if (kind === 'venice') return veniceCapabilities(spec, refs)
  let count = 10,
    maxRefs = 16,
    required = false,
    length = 32000
  let fields = {}
  let defaultResponse
  if (kind === 'gpt' || kind === 'relay') {
    const extended = /gpt-image-2\.[56]/i.test(model)
    fields = {
      size: gptSizes,
      quality: ['auto', ...levels, ...(extended ? ['xhigh', 'max'] : [])],
      output_format: formats,
      background,
      output_compression: 'compression',
      moderation: ['auto', 'low'],
    }
    if (extended) fields.complexity = levels
    if (refs && !/gpt-image-2/i.test(model)) fields.input_fidelity = ['high', 'low']
    if (kind === 'relay')
      Object.assign(fields, { response_format: response, seed: 'integer', negative_prompt: 'text' })
  } else if (kind === 'minimax') {
    // 优先随生成响应直接取图，不依赖代理对临时下载域名的解析。自定义模型沿用站点默认值。
    if (/^image-01(-live)?$/i.test(model)) defaultResponse = 'base64'
    if (/^MiniMax-H3-Image(-Highspeed)?$/i.test(model)) defaultResponse = fitsH3Base64(opts) ? 'b64_json' : 'url'
    if (/image-01/i.test(model)) {
      maxRefs = /image-01-live/i.test(model) ? 0 : 1
      count = 9
      length = 1500
      fields = {
        ...(maxRefs && { size: squares }),
        ratio: maxRefs ? ratios : ratios.slice(0, -1),
        response_format: ['url', 'base64'],
        seed: 'integer',
        prompt_extend: flag,
        watermark: flag,
      }
    } else {
      length = 7000
      fields = {
        size: ['auto', ...squares],
        ratio: ['auto', ...ratios],
        area: ['1K', '2K', '4K'],
        output_format: formats,
        response_format: response,
        output_compression: 'compression',
        watermark: flag,
      }
      if (!refs) fields.prompt_extend = flag
    }
  } else if (kind === 'seedream') {
    const newer = /5[.-](5|0[-.](pro|flash))/i.test(model)
    const older = /4[.-][05]/i.test(model)
    count = newer ? 1 : 15 - refs
    maxRefs = newer ? 10 : 14
    fields = {
      size: newer
        ? ['2K', '1.5K', '1K']
        : older
          ? ['2K', '4K', ...(/4[.-]0/.test(model) ? ['1K'] : [])]
          : ['2K', '3K'],
      response_format: response,
      watermark: flag,
      optimize: /5[.-]5|flash|4[.-]5/i.test(model) ? ['standard'] : ['standard', 'fast'],
    }
    if (!older) fields.output_format = ['png', 'jpeg']
    if (newer || /^ep-/.test(model))
      fields.background = /5[.-]0[-.](pro|flash)/i.test(model)
        ? refs === 1
          ? ['opaque', 'transparent']
          : ['opaque']
        : background
  } else if (kind === 'wan') {
    const modern = /2[.-]7/.test(model)
    const legacy = /wanx|wan2[.-][125]-/i.test(model)
    count = 4
    length = modern ? 5000 : 2000
    maxRefs = legacy || /t2i/i.test(model) ? 0 : modern ? 9 : 4
    required = /2[.-]6-image/.test(model)
    const sizes = required
      ? ['1K', '2K', ...wanSizes]
      : legacy && !/2[.-]5/.test(model)
        ? ['1024x1024', '1280x1280', '1280x720', '720x1280']
        : wanSizes
    fields = {
      size: modern
        ? ['2K', '1K', ...(!refs && /pro/i.test(model) && !opts.sequential ? ['4K'] : []), ...wanSizes]
        : sizes,
      seed: 'integer',
      watermark: flag,
    }
    if (modern) {
      fields.sequential = flag
      if (opts.sequential) count = 12
      if (!refs && !opts.sequential) fields.thinking_mode = flag
    } else Object.assign(fields, { negative_prompt: 'text', prompt_extend: flag })
    if (!legacy) fields.async = flag
  } else if (kind === 'gemini') {
    count = 1
    maxRefs = 14
    fields = { ratio: [...ratios, '4:5', '5:4'] }
    if (!model.includes('2.5')) fields.area = ['1K', '2K', '4K']
  } else if (kind === 'grok') {
    const image2 = /^grok-imagine-image-2\.0(?:-|$)/i.test(model)
    maxRefs = 5
    fields = {
      area: image2 ? ['1K', '1.5K', '2K'] : ['1K', '2K'],
      response_format: response,
    }
    // 单图编辑沿用原图画幅，多图编辑可用首图画幅或重新指定。
    if (refs !== 1) fields.ratio = ['auto', ...ratios, '1:2', '2:1', '9:19.5', '19.5:9', '9:20', '20:9', '5:2']
    if (image2) fields.quality = ['auto', 'low', 'medium']
  } else if (kind === 'chat') {
    count = 1
    fields = { ratio: ratios, area: ['1K', '2K', '4K'], modalities: flag }
  }
  return { count, maxRefs, required, fields, length, mask: kind === 'gpt' || kind === 'relay', defaultResponse }
}

export const GENERATE = 'image_gen_generate'
export const LIST = 'image_gen_models'
export const NODE = 'dsh-image-gen-result'
export const MARK = '图片生成 · 仅本次\n'
export const idPattern = /^[a-f0-9]{32}$/
export const PREFIX = '/api/dsh-image-gen'
