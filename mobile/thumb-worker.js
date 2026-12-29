import { parentPort, workerData } from 'node:worker_threads'
import { imageSize } from 'image-size'

// 缩略图只用于面板。解码放在短生命周期的独立线程中，不占用主机事件循环或改变原件。
async function thumbnail({ bytes, large }) {
  const { width, height, type } = imageSize(bytes)
  if (!['png', 'jpg', 'webp', 'gif'].includes(type) || !width || !height ||
    Math.max(width, height) > 8192 || width * height > 16777216) return null
  const { PhotonImage, resize, SamplingFilter } = await import('@cf-wasm/photon/node')
  const source = PhotonImage.new_from_byteslice(bytes)
  try {
    for (const edge of large ? [416, 300, 192, 128] : [108, 76, 48]) {
      const ratio = Math.min(1, edge / Math.max(width, height))
      const scaled = resize(source, Math.max(1, Math.round(width * ratio)),
        Math.max(1, Math.round(height * ratio)), SamplingFilter.Triangle)
      try {
        const data = scaled.get_bytes_jpeg(large ? 78 : 62)
        if (data.length <= (large ? 12400 : 2200))
          return 'data:image/jpeg;base64,' + Buffer.from(data).toString('base64')
      } finally {
        scaled.free()
      }
    }
  } finally {
    source.free()
  }
  return null
}

parentPort.postMessage(await thumbnail(workerData).catch(() => null))
