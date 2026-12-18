import test from 'node:test'
import assert from 'node:assert/strict'
import { compose, validate } from '../lib/adapters.js'
import { capabilities, providers } from '../lib/catalog.js'
import { normalizeBase } from '../lib/profiles.js'
import { allowedDownloadAddress, decode, extract, miniMaxProxyTarget, publicIP, webImage } from '../lib/images.js'

const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
const ref = 'https://example.com/ref.png'
const prompt = '水墨山水'
async function wire(kind, model, params = {}, refs = [], extra = {}) {
  const opts = validate(kind, model, { prompt, ...params }, refs.length)
  const p = { base: 'https://image.example/v1', kind, ...extra }
  const data = await compose({ p, model, opts, refs }, async () => decode(b64))
  return { ...data, json: typeof data.body === 'string' ? JSON.parse(data.body) : undefined }
}

test('所有预设均能以最少参数生成合法请求，每次默认一张', async () => {
  for (const [kind, p] of Object.entries(providers))
    for (const model of p.models) {
      const { required } = capabilities(kind, model)
      const { json, url } = await wire(kind, model, {}, required ? [ref] : [])
      assert.match(url, /^https:\/\/image\.example\/v1\//)
      assert.ok(JSON.stringify(json).includes(prompt))
      assert.equal(json.n ?? json.parameters?.n ?? 1, 1)
    }
})
test('GPT 文生图不传 response_format，编辑使用真实 multipart 与 JSON', async () => {
  const { json } = await wire('gpt', 'gpt-image-1', {
    quality: 'high',
    size: '1536x1024',
    background: 'transparent',
    output_format: 'webp',
    output_compression: 0,
  })
  assert.equal(json.output_compression, 0)
  assert.equal(json.response_format, undefined)
  const { url, body } = await wire('gpt', 'gpt-image-1', {}, [ref, ref])
  assert.match(url, /\/images\/edits$/)
  assert.equal(body.getAll('image[]').length, 2)
  assert.equal(body.get('image[]').type, 'image/png')
  assert.equal(body.get('n'), '1')
  assert.equal((await wire('relay', 'custom', {}, [ref], { edits: 'json' })).json.images[0].image_url, ref)
  await assert.rejects(wire('gpt', 'gpt-image-1', { response_format: 'url' }), /不支持/)
  await assert.rejects(wire('gpt', 'gpt-image-1', { background: 'transparent', output_format: 'jpeg' }), /透明/)
})
test('MiniMax 新旧接口、布尔值、尺寸与限制', async () => {
  const h3 = 'MiniMax-H3-Image'
  const { json } = await wire(
    'minimax',
    h3,
    { area: '2K', ratio: '3:2', watermark: false, response_format: 'b64_json' },
    [ref]
  )
  assert.equal(json.images[0].image_url, ref)
  assert.equal(json.aspect_ratio, '3:2')
  assert.equal(json.aigc_watermark, false)
  const legacy = await wire('minimax', 'image-01', { seed: 0, prompt_extend: false, response_format: 'base64' }, [
    ref,
  ])
  assert.match(legacy.url, /\/image_generation$/)
  assert.equal(legacy.json.subject_reference[0].image_file, ref)
  assert.equal(legacy.json.prompt_optimizer, false)
  assert.equal(legacy.json.seed, 0)
  await assert.rejects(wire('minimax', h3, { area: '4K', size: '1024x1024' }), /留空/)
  await assert.rejects(
    wire('minimax', h3, { n: 2, area: '4K', output_format: 'png', response_format: 'b64_json' }),
    /超限/
  )
  await assert.rejects(wire('minimax', 'image-01-live', {}, [ref]), /参考图/)
})
test('MiniMax 默认直接返回图片，超出 H3 总像素限制才自动改为链接，显式配置优先', async () => {
  const format = async (params, refs = [], model = 'MiniMax-H3-Image') =>
    (await wire('minimax', model, params, refs)).json.response_format
  assert.equal(await format({}), 'b64_json')
  assert.equal(await format({}, [ref], 'MiniMax-H3-Image-Highspeed'), 'b64_json')
  assert.equal(await format({ n: 4, area: '4K' }), 'b64_json')
  assert.equal(await format({ n: 5, area: '4K' }), 'url')
  assert.equal(await format({ n: 2, output_format: 'png' }), 'url')
  assert.equal(await format({ n: 2, output_format: 'png', size: '1536x1024' }), 'b64_json')
  assert.equal(await format({ response_format: 'url' }), 'url')
  assert.equal(await format({}, [], 'image-01'), 'base64')
  assert.equal(await format({}, [], 'image-01-live'), 'base64')
  assert.equal(await format({}, [], 'relay-custom'), undefined)
})
test('代理虚拟地址仅适用于官方 MiniMax 结果的 HTTPS 媒体域名', () => {
  const target = 'https://filecdn.minimax.chat/public/image.png'
  const base = 'https://api.minimax.cn/v1'
  const allowed = (url, origin = base, kind = 'minimax') => miniMaxProxyTarget(new URL(url), origin, kind)
  assert.equal(allowed(target), true)
  assert.equal(allowed('https://cdn.minimax.io/demo.png', 'https://api.minimax.io/v1'), true)
  assert.equal(allowed(target, 'https://relay.example/v1'), false)
  assert.equal(allowed(target, base, 'relay'), false)
  assert.equal(miniMaxProxyTarget(new URL(target)), false)
  for (const url of ['http://filecdn.minimax.chat/', 'https://filecdn.minimax.chat:444/',
    'https://notminimax.cn', 'https://minimax.cn.bad.test', 'https://198.18.0.161', 'https://localhost']) {
    assert.equal(allowed(url), false, url)
  }
  for (const ip of ['198.18.0.161', '198.19.255.254']) {
    assert.equal(publicIP(ip), false)
    assert.equal(allowedDownloadAddress(ip, false, false), false)
    assert.equal(allowedDownloadAddress(ip, false, true), true)
  }
  for (const ip of ['127.0.0.1', '::1', '::ffff:198.18.0.161', '169.254.169.254', '192.168.1.2', '10.0.0.1']) {
    assert.equal(allowedDownloadAddress(ip, false, true), false, ip)
  }
})
test('Seedream 组图用 max_images，单图及接入点不传多余 n', async () => {
  const { json } = await wire(
    'seedream',
    'doubao-seedream-4-0-250828',
    { n: 3, size: '2K', watermark: false, optimize: 'fast' },
    [ref, ref]
  )
  assert.equal(json.n, undefined)
  assert.deepEqual(json.image, [ref, ref])
  assert.equal(json.sequential_image_generation_options.max_images, 3)
  assert.equal(json.optimize_prompt_options.mode, 'fast')
  const ep = (await wire('seedream', 'ep-abc', {}, [ref])).json
  assert.equal(ep.image, ref)
  assert.equal(ep.sequential_image_generation, undefined)
  await assert.rejects(wire('seedream', 'doubao-seedream-5-5-261028', { n: 2 }), /1–1/)
  await assert.rejects(wire('seedream', 'doubao-seedream-4-0-250828', { n: 15 }, [ref]), /1–14/)
})
test('万相同步、多模态编辑及旧异步协议', async () => {
  const { json } = await wire('wan', 'wan2.6-t2i', {
    negative_prompt: '颜色过艳',
    size: '1280x1280',
    prompt_extend: false,
    seed: 0,
  })
  assert.equal(json.input.messages[0].content[0].text, prompt)
  assert.deepEqual(json.parameters, {
    n: 1,
    negative_prompt: '颜色过艳',
    size: '1280*1280',
    prompt_extend: false,
    seed: 0,
  })
  const edit = await wire('wan', 'wan2.6-image', { async: true }, [ref])
  assert.equal(edit.asyncTask, true)
  assert.match(edit.url, /image-generation\/generation$/)
  assert.equal(edit.json.input.messages[0].content[0].image, ref)
  const prev = await wire('wan', 'wan2.5-t2i-preview', { negative_prompt: '雾' })
  assert.equal(prev.asyncTask, true)
  assert.deepEqual(prev.json.input, { prompt, negative_prompt: '雾' })
  assert.equal(
    (await wire('wan', 'wan2.7-image', { sequential: true, n: 6 })).json.parameters.enable_sequential,
    true
  )
  await assert.rejects(wire('wan', 'wan2.6-image'), /参考图/)
})
test('Gemini 内联图片与 Chat 多模态内容', async () => {
  const gem = await wire('gemini', 'gemini-3.1-flash-image', { area: '2K', ratio: '16:9' }, [ref])
  assert.equal(gem.json.contents[0].parts[1].inlineData.data, b64)
  assert.equal(gem.json.generationConfig.imageConfig.imageSize, '2K')
  const chat = await wire('chat', 'custom', {}, [ref])
  assert.equal(chat.json.messages[0].content[1].image_url.url, ref)
})
test('链接规范化保留版本前缀和自定义路径，不接受 URL 内密钥或明文公网', () => {
  for (const base of [
    'https://relay.example',
    'https://relay.example/v1/',
    'https://relay.example/v1/images/generations',
  ])
    assert.equal(normalizeBase(base, 'relay'), 'https://relay.example/v1')
  assert.equal(normalizeBase('https://x.test/custom/v2/images/edits', 'gpt'), 'https://x.test/custom/v2')
  for (const url of [
    'file:///etc',
    'http://example.com',
    'https://x.test/v1?key=123',
    'https://user:pass@x.test',
  ])
    assert.throws(() => normalizeBase(url, 'relay'))
})
test('多种响应、拒绝 HTML、无效 Base64、忽略推理图', () => {
  const data = 'data:image/png;base64,' + b64
  for (const body of [
    { data: [{ b64_json: b64 }] },
    { data: { image_base64: [b64] } },
    { output: { choices: [{ message: { content: [{ image: data }] } }] } },
    { images: [{ base64: b64 }] },
    { choices: [{ message: { content: '![图](' + data + ')' } }] },
    { choices: [{ message: { images: [{ image_url: { url: data } }] } }] },
    {
      candidates: [
        { content: { parts: [{ thought: true, inlineData: { data: 'xx' } }, { inlineData: { data: b64 } }] } },
      ],
    },
    { output: [{ type: 'image_generation_call', result: b64 }] },
    b64,
  ]) {
    assert.equal(decode(extract(body, 1)[0].src).ext, 'png')
  }
  assert.equal(extract({ output: { results: [{ url: ref }] } }, 1)[0].src, ref)
  for (const invalid of [b64 + '#', '<html>', Buffer.from('<svg></svg>').toString('base64'), 'AAAA'])
    assert.throws(() => decode(invalid))
  assert.throws(() => extract({ error: 'denied' }, 2))
})
test('Chat 图文块和模型特有的 Base64 字段可直接解码', async () => {
  const m = extract(
    {
      choices: [
        {
          message: {
            content: [
              { type: 'text', text: '好的' },
              { type: 'text', text: '![成图](data:image/png;base64,' + b64 + ')' },
            ],
          },
        },
      ],
    },
    1
  )
  assert.equal(decode(m[0].src).size, '1x1')
  assert.equal(extract({ predictions: [{ bytesBase64Encoded: b64 }] }, 1)[0].src, b64)
  assert.deepEqual((await wire('chat', 'new', { modalities: true })).json.modalities, ['image', 'text'])
  assert.throws(() => decode(b64.slice(0, -16)), /完整/)
})
test('型号特有的透明背景、像素和组图限制', async () => {
  await assert.rejects(wire('minimax', 'image-01-live', { size: '1024x1024' }), /不支持/)
  await assert.rejects(wire('wan', 'wan2.5-t2i-preview', { size: '1024x1024' }), /面积/)
  await assert.rejects(wire('wan', 'wan2.7-image-pro', { size: '4K' }, [ref]), /尺寸/)
  await assert.rejects(wire('seedream', 'doubao-seedream-5-0-pro-260628', { background: 'transparent' }), /背景/)
  const { json } = await wire('seedream', 'doubao-seedream-5-5-261028', { background: 'transparent' })
  assert.equal(json.output_format, 'png')
})
test('下载目标检查同时覆盖 IPv4、IPv6 与映射地址', () => {
  for (const ip of [
    '::1',
    '::ffff:127.0.0.1',
    '127.0.0.1',
    '10.1.2.3',
    '100.64.0.1',
    '169.254.169.254',
    '192.168.1.1',
    'fc00::1',
    'fe80::1',
  ])
    assert.equal(publicIP(ip), false, ip)
  for (const ip of ['1.1.1.1', '8.8.8.8', '2606:4700:4700::1111']) assert.equal(publicIP(ip), true)
  assert.throws(() => webImage('http://127.1:22/a'))
  assert.throws(() => webImage('file:///my-file'))
  assert.throws(() => webImage('http://127.0.0.1:4001/a', 'http://127.0.0.1:4000'))
})
