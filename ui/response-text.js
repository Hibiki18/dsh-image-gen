// 原文与便于阅读的 JSON 视图分开。原文分页只影响渲染，不影响复制或下载。
export const pageLength = 32768

export function viewOf(text, binary) {
  const links = new Set()
  if (binary || text.length > 16 * 1024 * 1024) return { links: [] }
  let shortened = false
  try {
    const json = JSON.parse(text)
    const pretty = JSON.stringify(
      json,
      (key, value) => {
        if (typeof value === 'string') {
          if (links.size < 16 && /^https?:\/\/\S+$/i.test(value) && value.length <= 16384) links.add(value)
          if (value.length > 4096 && !links.has(value)) {
            shortened = true
            return value.slice(0, 60) + '…（共 ' + value.length.toLocaleString() + ' 字符，切换原文查看）'
          }
        }
        return value
      },
      2
    )
    return { pretty, shortened, links: [...links] }
  } catch {
    if (/^https?:\/\/\S+$/i.test(text.trim()) && text.length <= 16384) links.add(text.trim())
    return { links: [...links] }
  }
}

export function pageOf(text, page) {
  const start = page * pageLength
  const end = start + pageLength
  const low = (pos) => /[\uDC00-\uDFFF]/.test(text.charAt(pos))
  return text.slice(low(start) ? start + 1 : start, low(end) ? end + 1 : end)
}
