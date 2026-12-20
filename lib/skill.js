import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// DSH 的 bundled 优先级，项目和用户的同名技能仍可覆盖它。
const bundledRank = 600
const path = fileURLToPath(new URL('../skills/imagegen/SKILL.md', import.meta.url))

export function imageSkillProvider() {
  // 只解析随包发布、固定为两个单行字段的头部，不读取用户文件。
  const source = readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
  const header = /^---\nname: (imagegen)\ndescription: ([^\n]+)\n---\n/.exec(source)
  if (!header) throw new Error('图片创作的 SKILL.md 头部格式无效。')
  const summary = {
    name: header[1],
    description: header[2],
    source: 'bundled',
    provider: 'dsh-image-gen',
    invocation: { modelInvocable: true, userInvocable: true },
    path,
  }
  const content = source.slice(header[0].length).trim()
  return {
    name: summary.provider,
    async list() {
      return [{ ...summary, rank: bundledRank, locator: summary.name }]
    },
    async get(candidate) {
      if (candidate.locator === summary.name) return { ...summary, content }
    },
  }
}
