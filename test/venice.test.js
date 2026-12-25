import test from 'node:test'
import assert from 'node:assert/strict'
import { transport } from '../lib/network.js'
import { normalizeBase } from '../lib/profiles.js'
import { compose, validate } from '../lib/adapters.js'
import { capabilities } from '../lib/catalog.js'
import { veniceSpec } from '../lib/venice.js'

const base = 'https://api.venice.ai/api/v1'
const p = { base, kind: 'venice', auth: 'bearer' }
const tiers = {
  aspectRatios: ['1:1', '16:9'],
  resolutions: ['1K', '2K'],
  qualities: ['high', 'medium'],
  supportsTransparentBackground: true,
  defaultQuality: 'high',
  promptCharacterLimit: 10000,
}
const image = veniceSpec('image', {
  constraints: tiers,
  supportsWebSearch: true,
  supportsOptimizePromptThinking: true,
})
const edit = veniceSpec('inpaint', {
  constraints: { ...tiers, singleImageAspectRatio: false, maxInputImages: 5 },
})
const pixel = veniceSpec('image', { constraints: { steps: { max: 30 }, widthHeightDivisor: 16 } })
const prompt = '夜晚'
const refs = ['https://example.com/base.png', 'data:image/png;base64,AAAA']
const valid = (spec, options, n = 0) => validate('venice', 'test', { prompt, ...options }, n, spec)
async function wire(spec, options, inputs = []) {
  const opts = valid(spec, options, inputs.length)
  const { url, body } = await compose({ p, model: 'test', refs: inputs, opts })
  return { url, body: JSON.parse(body) }
}

test('Venice 读取两个图片目录，过滤下线、其他类型、非法 ID 和非能力字段', async () => {
  assert.equal(normalizeBase('https://api.venice.ai', 'venice'), base)
  assert.equal(normalizeBase(base + '/image/multi-edit/', 'venice'), base)
  const calls = []
  const api = transport(async (url, init) => {
    calls.push(url)
    assert.equal(init.headers.Authorization, 'Bearer dummy')
    assert.equal(init.method, 'GET')
    const type = new URL(url).searchParams.get('type')
    const model_spec = { constraints: tiers, description: 'ignore' }
    return Response.json({
      data: [
        { id: type, type, model_spec },
        { id: 'text-model', type: 'text', model_spec },
        { id: 'offline', type, model_spec: { ...model_spec, offline: true } },
        { id: 'bad key', type, model_spec },
      ],
    })
  })
  const { models, specs } = await api.models({ p, key: 'dummy' }, AbortSignal.timeout(2000))
  assert.deepEqual(calls, [base + '/models?type=image', base + '/models?type=inpaint'])
  assert.deepEqual(models, ['image', 'inpaint'])
  assert.equal(specs.image.description, undefined)
  assert.equal(specs.inpaint.constraints.maxInputImages, 3)
  assert.equal(specs.image.constraints.defaultQuality, 'high')
})

test('Venice 文生图映射原生字段，保留 false、负种子和多张参数，过滤非支持能力', async () => {
  const { url, body } = await wire(image, {
    n: 4,
    area: '2K',
    quality: 'high',
    ratio: '1:1',
    background: 'transparent',
    seed: -123,
    enable_web_search: false,
    prompt_extend: false,
    thinking_mode: true,
  })
  assert.equal(url, base + '/image/generate')
  assert.deepEqual(body, {
    model: 'test',
    prompt,
    resolution: '2K',
    quality: 'high',
    aspect_ratio: '1:1',
    format: 'png',
    transparent_background: true,
    variants: 4,
    return_binary: false,
    seed: -123,
    enable_web_search: false,
    enhance_prompt: false,
    disable_prompt_optimization_thinking: false,
  })
  for (const invalid of [
    { size: '1024x1024' },
    { steps: 3 },
    { quality: 'low' },
    { area: '4K' },
    { n: 5 },
    { seed: 1000000000 },
    { background: 'transparent', output_format: 'jpeg' },
    { prompt: 'a'.repeat(10001) },
  ])
    assert.throws(() => valid(image, invalid))
  assert.throws(() => valid(image, {}, 1), /参考图/)
})

test('Venice 像素模型执行步数、CFG、宽高上限与整除校验', async () => {
  const { body } = await wire(pixel, { size: '1280x768', steps: 30, cfg_scale: 7.5, seed: 0 })
  assert.deepEqual(body, {
    model: 'test',
    prompt,
    width: 1280,
    height: 768,
    steps: 30,
    cfg_scale: 7.5,
    seed: 0,
    variants: 1,
    return_binary: false,
  })
  for (const invalid of [
    { size: '1281x768' },
    { size: '1240x768' },
    { size: '1536x1024' },
    { steps: 31 },
    { steps: 1.5 },
    { cfg_scale: 0 },
    { cfg_scale: 21 },
    { enable_web_search: true },
    { background: 'transparent' },
    { ratio: '1:1' },
  ])
    assert.throws(() => valid(pixel, invalid))
})

test('Venice 单图与多图区分模型名字段和画幅，按顺序保留 URL 与本地图片', async () => {
  const single = await wire(edit, { output_format: 'webp', area: '2K' }, refs.slice(0, 1))
  assert.equal(single.url, base + '/image/edit')
  assert.deepEqual(single.body, {
    model: 'test',
    image: refs[0],
    prompt,
    output_format: 'webp',
    resolution: '2K',
  })
  const multi = await wire(edit, { ratio: '16:9', quality: 'medium' }, refs)
  assert.equal(multi.url, base + '/image/multi-edit')
  assert.deepEqual(multi.body, {
    modelId: 'test',
    images: [refs[0], 'AAAA'],
    prompt,
    aspect_ratio: '16:9',
    quality: 'medium',
  })
  assert.throws(() => valid(edit, {}, 0), /参考图/)
  assert.throws(() => valid(edit, {}, 6), /最多支持 5/)
  for (const invalid of [
    { n: 2 },
    { ratio: '16:9' },
    { mask: 'file' },
    { seed: 1 },
    { negative_prompt: 'other' },
  ])
    assert.throws(() => valid(edit, invalid, 1))
  const one = veniceSpec('inpaint', { constraints: { combineImages: false, maxInputImages: 5 } })
  assert.equal(capabilities('venice', 'test', 1, {}, one).maxRefs, 1)
  assert.throws(() => valid(one, {}, 2))
})
