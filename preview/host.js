import { installStudio } from '../mobile/studio.js'
import { providers } from '../lib/catalog.js'
import { veniceSpec } from '../lib/venice.js'
import { landscape, scenes } from './samples.js'

const mockVenice = {
  'z-image-turbo': veniceSpec('image', { constraints: { aspectRatios: ['1:1', '16:9', '9:16'], resolutions: ['1K', '2K'] } }),
  'image-edit': veniceSpec('inpaint', { constraints: { maxInputImages: 4 } }),
}
const names = { grok: 'Z-API-GROK', gpt: 'OpenAI', wan: '阿里云百炼', seedream: '火山方舟' }
const caps = { features: ['files', 'attach'] }
const scope = { sessionId: 'local-design-preview' }
export const walk = (node) => node && typeof node === 'object' ?
  [node, ...Object.values(node).flatMap(walk)] : []

export function createHost(reload) {
  const profiles = ['grok', 'gpt', 'gemini', 'seedream', 'wan', 'venice', 'minimax', 'relay', 'chat'].map((kind) => {
    const p = providers[kind]
    return {
      id: kind, kind, revision: 1, name: names[kind] ?? p.label,
      models: kind === 'venice' ? Object.keys(mockVenice) : p.models,
      base: kind === 'grok' ? 'https://api.demo.cc/v1' : p.base || 'https://relay.example/v1',
      hasKey: true, auth: p.auth ?? 'bearer',
      ...(kind === 'venice' && { specs: mockVenice }),
    }
  })
  const config = { profiles, defaultId: 'grok' }
  const sample = JSON.stringify({ data: [{ url: 'https://img.example/preview.png' }], usage: { images: 1 } }, null, 2)
  const responses = [{ stage: 'submit', type: 'application/json', status: 200, bytes: sample.length }]
  const images = new Map()
  const gallery = scenes.map(([prompt], i) => {
    const p = profiles[i]
    images.set('sample' + i, landscape(i))
    return {
      id: 'history' + i, opts: { prompt, n: 1 }, model: p.models[0], profile: p.id, connection: p.name, responses,
      time: new Date(2026, 11, 29, 14, 46 - i * 17).getTime(), images: [{ id: 'sample' + i, name: 'sample.jpg', size: '840×640' }],
    }
  })
  let registration, handler, current, data
  const bridge = {
    panel(_, p) { registration = p },
    on(_, h) { handler = h },
    refresh() { reload() },
    readPickedFile(id) { return images.get(id) },
    stageAttachment({ name }) { return name },
  }
  let counter = 0
  const service = {
    isRunning: () => false,
    connections: {
      list: async () => structuredClone(config),
      async update({ action, id, name, kind, models, base, auth, specs, edits, path }) {
        const pos = profiles.findIndex((p) => p.id === id)
        if (action === 'default') config.defaultId = id
        if (action === 'remove' && pos >= 0) {
          profiles.splice(pos, 1)
          if (id === config.defaultId) config.defaultId = profiles[0]?.id
        }
        if (action === 'save') {
          const savedId = id || 'draft' + ++counter
          const p = { id: savedId, name, kind, models, base, auth, specs, edits, path,
            hasKey: auth !== 'none', revision: ++counter }
          if (pos < 0) profiles.push(p)
          else profiles[pos] = p
          config.defaultId ??= savedId
          return { savedId }
        }
      },
    },
    models: async ({ draft: { kind } }) => kind === 'venice'
      ? { models: Object.keys(mockVenice), specs: mockVenice } : providers[kind].models,
    gallery: {
      responses: {
        readPage: async (job) => ({ info: { ...responses[0], time: job.time }, index: 0, pages: 1, code: sample }),
      },
      page: async (cursor, size) => {
        const offset = Number(cursor ?? 0)
        return { items: gallery.slice(offset, offset + size), next: gallery.length > offset + size ? String(offset + size) : null }
      },
      get: async (id) => gallery.find((r) => r.id === id),
      image: (id) => images.get(id),
    },
    async generate({ profile, model, images: refs, mask, ...opts }, { signal }) {
      await new Promise((done) => setTimeout(done, 700))
      signal.throwIfAborted()
      const p = profiles.find((p) => p.id === profile)
      const job = {
        id: 'result' + ++counter, opts, model, profile, connection: p.name, time: Date.now(), responses,
        refCount: refs.length, masked: Boolean(mask), notice: '本地模拟结果，展示示例图片。',
        images: Array.from({ length: opts.n }, (_, i) => {
          const id = 'sample' + ((counter + i) % scenes.length)
          return { id, name: id + '.jpg', size: '840×640' }
        }),
      }
      gallery.unshift(job)
      return job
    },
  }

  // 使用实际的视图、字段处理和按钮事件。所有服务在内存中生效，关闭页面即丢弃。
  let screen
  const dispose = installStudio({ dshGo: bridge, credentials: { resolve: async () => undefined } }, service,
    (tree, page) => { screen = page; return tree })
  const stop = registration.data(scope, (snapshot) => { data = snapshot })
  const read = async () => {
    current = await registration.view(scope, caps)
    return { view: current, data, screen }
  }
  const send = (a, value = {}) => handler(scope, { action: a.id, value: { ...a.args, ...value } })
  const find = (id, index = 0) => walk(current).filter((node) => node.id === id && node.args)[index]
  const step = async (id, index = 0, value = {}) => {
    const target = find(id, index)
    if (!target) throw new Error('当前场景没有此操作')
    await send(target, value)
    await read()
  }
  const picked = async (files) => {
    const list = files.map((image) => {
      const handle = 'file' + ++counter
      images.set(handle, image)
      return { handle, name: image.name ?? 'demo.txt', bytes: image.size ?? image.length }
    })
    try {
      return await registration.actions.picked(scope, { action: 'picked',
        value: { status: list.length ? 'selected' : 'cancelled', files: list } })
    } finally {
      list.forEach(({ handle }) => images.delete(handle))
    }
  }
  const select = async (id) => {
    const idx = profiles.findIndex((p) => p.id === id)
    if (idx < 0) return
    await step('create')
    await step('profiles')
    for (let i = 0; i < Math.floor(idx / 8); i++) await step('page', i === 0 ? 0 : 1)
    await step('select', idx % 8)
    await step('model')
  }
  const scene = async (name) => {
    if (name === 'add') {
      await step('connections')
      await step('new')
      return step('preset')
    }
    if (name === 'detail') {
      await step('history')
      return step('detail')
    }
    if (name === 'connections' || name === 'history') return step(name)
    await step('create')
    if (find('clearRefs')) await step('clearRefs')
    if (name === 'ref') {
      if (!find('pick')) await select('grok')
      if (!find('pick')) return
      await step('pick')
      await picked([images.get('sample1')])
      await read()
    }
    const field = walk(current).find((n) => n.bind === 'data.form.prompt')
    if (!field) return
    const prompt = name === 'ref' ? '保留远山和湖岸的轮廓，将清晨改为晚霞。' : name === 'review' ? scenes[0][0] : ''
    await send(field.onChange, { bind: field.bind, value: prompt })
    await read()
    if (name === 'review') {
      if (JSON.stringify(current).includes('这个模型需要参考图') && find('pick')) {
        await step('pick')
        await picked([images.get('sample1')])
        await read()
      }
      const values = Object.fromEntries(Object.entries(data.form).map(([k, v]) => ['data.form.' + k, v]))
      await step('review', 0, { values })
    }
  }
  return { read, send, scene, select, picked, config, sample: (i) => images.get('sample' + i),
    close() { stop(); dispose() } }
}
