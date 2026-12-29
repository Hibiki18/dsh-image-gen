import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { mkdir, realpath, writeFile } from 'node:fs/promises'
import { check, uid } from '../lib/common.js'
import { labels } from '../lib/catalog.js'

// 仅对安装了 Go 桥的主机启用。桌面网页保留原来的结构化审批与预览令牌。
export const hasBridge = (ctx) => typeof ctx.get?.('dshGo')?.panel === 'function'

export function describeRequest({ name, model, target, parameters, refs, feeNotice }, prompt) {
  return [
    name + ' · ' + model,
    target,
    Object.entries(parameters).map(([k, v]) =>
      (labels[k] ?? k) + ' ' + (v === true ? '开' : v === false ? '关' : v)
    ).join(' · '),
    ...refs.map((item) => item.label),
    feeNotice,
    '提示词\n' + prompt,
  ].filter(Boolean).join('\n\n')
}

export async function confirmChat(ctx, request, details, prompt) {
  const { agent, signal } = request
  const detail = describeRequest(details, prompt)
  const questions = agent.ctx?.get?.('userQuestions') ?? ctx.get?.('userQuestions')
  if (typeof questions?.ask === 'function') {
    const approve = '允许本次生成', reject = '拒绝'
    const id = 'image-gen-' + uid()
    try {
      const answer = await questions.ask({
        agent, signal,
        questions: [{
          id, header: '图片创作', question: '是否提交这一次图片请求？服务商可能收费。',
          detail, options: [{ label: approve }, { label: reject }],
          intent: { kind: 'approval', approve, reject },
        }],
      })
      const item = answer?.answers?.[0]
      return answer?.answers?.length === 1 && item?.id === id && !item.custom &&
        Array.isArray(item.selected) && item.selected.length === 1 && item.selected[0] === approve
        ? 'allowed-once' : 'rejected'
    } catch (e) {
      // 只有确认宿主缺少答题通道时才降级。取消、超时或无效答复不能换一种方式再问。
      signal.throwIfAborted()
      if (!['NO_PROVIDER', 'BAD_INTENT'].includes(e?.code)) return 'rejected'
    }
  }
  const approval = agent.ctx?.get?.('approval') ?? ctx.get?.('approval')
  return approval?.request?.({ ...request, reason: '图片生成 · 仅本次（可能收费）\n' + detail })
}

// 媒体卡通过 workspaceFiles 读取原图。只向可写、能往返映射到本机的当前会话目录导出，
// 不把插件私有目录当成工作区，也不接受模型指定输出路径。
async function workspace(ctx, exec) {
  const { agent, signal } = exec
  const { session } = agent
  const get = (name) => agent.ctx?.get?.(name) ?? ctx.get?.(name)
  const policy = get('sandboxPolicy'), wd = get('workingDirectory'), fs = get('fs')
  const allowed = () => {
    signal?.throwIfAborted()
    const p = policy?.resolve({ session })
    check(session?.id && agent.session === session &&
      ['workspace-write', 'danger-full-access'].includes(p?.mode) && isAbsolute(p.workspaceRoot), '工作区不可写。')
    return p
  }
  const before = allowed()
  const world = await wd.ensure(agent, signal)
  const map = async (value) => {
    const target = await fs.resolve(value, { signal })
    const path = fs.processPath(target)
    check(isAbsolute(path) && resolve(path) === await realpath(path), '工作区路径不可用。')
    const back = await fs.resolve(fs.processPathFromHostPath(path), { signal })
    check(back.targetKey === target.targetKey && fs.processPath(back) === path, '工作区路径已变化。')
    return path
  }
  const dir = await map(world)
  const root = await map(before.workspaceRoot)
  const rel = relative(root, dir)
  check(before.mode === 'danger-full-access' || !(isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)),
    '会话目录不在工作区内。')
  const current = allowed()
  check(current.mode === before.mode && current.workspaceRoot === before.workspaceRoot &&
    wd.get(session) === world, '工作区已变化。')
  return join(dir, 'generated')
}

export async function mediaForChat(ctx, gallery, job, exec) {
  if (!hasBridge(ctx)) return
  const items = []
  try {
    const directory = await workspace(ctx, exec)
    await mkdir(directory, { mode: 0o700 }).catch((e) => { if (e.code !== 'EEXIST') throw e })
    for (const item of job.images) {
      if (!item.id) continue
      const image = await gallery.image(item.id)
      if (await workspace(ctx, exec) !== directory || await realpath(directory) !== directory) break
      const path = join(directory, item.id + '.' + image.ext)
      if (job.directory !== directory)
        await writeFile(path, image.bytes, { mode: 0o600, flag: 'wx' })
      items.push({ path, mime: image.mime, bytes: image.bytes.length })
    }
  } catch {
    // 原图已经在创作历史内。权限、空间或工作区变化不能把成功的付费请求变成重试。
  }
  if (!items.length) return { unavailable: true }
  return {
    v: 1, kind: 'image', status: 'done', rid: job.id, items,
    request: { model: job.model, n: job.opts.n, refs: job.refCount },
  }
}

export function present(card, media) {
  if (!media) return card
  if (!media.unavailable) {
    const result = { ...card, 'dsh-go/media': media }
    if (Buffer.byteLength(JSON.stringify(result)) <= 8192) return result
  }
  return {
    ...card,
    'dsh-go/view': { v: 1, type: 'text', text: '图片已保存。请打开「生图 → 历史」查看原图。' },
  }
}
