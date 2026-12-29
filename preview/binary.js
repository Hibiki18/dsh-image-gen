// 仅供选图回调使用。预览选择器以浏览器的本地图片对象作为一次性句柄。
export const Buffer = { from: (file) => typeof file === 'string' ? file : { ...file, length: file.size } }
