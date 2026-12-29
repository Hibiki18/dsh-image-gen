// 此模块只进入浏览器预览，不接 DSH 配置、网络或凭据存储。
const unsupported = () => { throw new Error('预览中没有主机文件系统或凭据') }
export {
  unsupported as mkdir, unsupported as readFile, unsupported as writeFile, unsupported as rename,
  unsupported as rm, unsupported as dirname, unsupported as join,
}
export const setTimeout = () => Promise.resolve()
export const randomBytes = (n) => ({
  toString: () => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join(''),
})
export const inspect = (file) => ({ ...file, bytes: { length: file.size } })
export const dataURL = (image) => image.src

export function thumbnailQueue() {
  return {
    get(id, large, read) { return read()?.src || null },
    dispose() {},
  }
}

export function exportOriginal(id, image) {
  // 由外层拦截宿主操作，避免在用户的下载目录中生成文件。
  window.dispatchEvent(new CustomEvent('preview-download', { detail: { id, image } }))
}

export function exportResponse() {
  // 离线预览只模拟保存动作。
}
