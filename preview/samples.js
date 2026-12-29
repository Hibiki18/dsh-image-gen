// 生成几张固定配色的本地样图，便于反复检查图集、详情及长宽比，无需加载网络资源。
export const scenes = [
  ['粉紫暮色里的湖与远山，最后一叶小舟正驶向落日。', '#60559e', '#ec9aaa', '#ffe6ba', '#ffe9bb', '#231e47'],
  ['清晨的海湾，薄雾覆盖杉林，青绿色的山谷渐渐苏醒。', '#468794', '#a6d3bf', '#ffefcb', '#ffffe9', '#0e3140'],
  ['朦胧的月光映在深蓝湖面，岛屿与云层渐次隐入远方。', '#15244c', '#4564a7', '#e0a5cf', '#fff6de', '#0a1336'],
  ['暖金色的落日穿过连绵的丘陵，映出静谧的水面。', '#c15d46', '#ffb861', '#fff3bb', '#fffaac', '#35172e'],
  ['北欧海边，浅蓝天空与海面相接。', '#4879b0', '#a7cdea', '#ffdec6', '#fff5e8', '#163243'],
  ['紫红色晚霞下的港湾，水面平静如镜。', '#583e89', '#be6194', '#ffb598', '#fff2ca', '#231439'],
]

export function landscape(seed) {
  const [, sky, mid, edge, light, ink] = scenes[seed % scenes.length]
  const canvas = document.createElement('canvas')
  canvas.width = 840
  canvas.height = 640
  const c = canvas.getContext('2d')
  let state = 57 + seed * 77
  const rand = () => ((state = state * 16807 % 2147483647) / 2147483647)
  const gradient = (y, h, colors) => {
    const g = c.createLinearGradient(0, y, 0, y + h)
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col))
    c.fillStyle = g
    c.fillRect(0, y, 840, h)
  }
  gradient(0, 446, [sky, mid, edge])
  const x0 = seed % 2 === 0 ? 530 : 325
  const y0 = 205 + seed * 19
  c.fillStyle = light
  for (let i = 0; i < 70; i++) {
    c.globalAlpha = rand() * .7
    c.fillRect(rand() * 840, rand() * 210, 2, 2)
  }
  c.globalAlpha = 1
  c.shadowColor = light
  c.shadowBlur = 60
  c.beginPath()
  c.arc(x0, y0, 71 - (seed % 3) * 9, 0, Math.PI * 2)
  c.fill()
  c.shadowBlur = 0
  for (let i = 0; i < 28; i++) {
    c.globalAlpha = rand() * .2
    c.fillRect(rand() * 920 - 90, 130 + rand() * 174, 15 + rand() * 180, 1 + rand() * 5)
  }
  c.fillStyle = ink
  for (let i = 0; i < 6; i++) {
    const phase = rand() * 9
    let offset = 0
    c.globalAlpha = .16 + .105 * i
    c.beginPath()
    c.moveTo(0, 450)
    for (let x = 0; x <= 840; x += 2) {
      offset = offset * .955 + rand() * 5 - 2.5
      const y = 284 + i * 31 + offset + 30 * Math.sin(x / 147 + phase) +
        13 * Math.sin(x / 42 + phase) - Math.abs(x - x0) * (.13 + .07 * Math.sin(phase))
      c.lineTo(x, y)
    }
    c.lineTo(840, 450)
    c.fill()
  }
  c.globalAlpha = 1
  gradient(441, 199, [mid, sky, ink])
  for (let i = 0; i < 690; i++) {
    c.globalAlpha = rand() * .42
    const x = rand() * 840
    c.fillStyle = Math.abs(x - x0) < rand() * 134 ? light : ink
    c.fillRect(x, 442 + rand() * 196, 6 + rand() * 65, rand() * 3)
  }
  c.globalAlpha = 1
  c.fillStyle = ink
  for (let i = 0; i < 122; i++) {
    const x = rand() * 840
    const d = Math.abs(x - x0) - 170
    if (d < 0) continue
    const h = d * rand() * .55
    const y = 535 - d / 5
    c.fillRect(x - 10, y, 30, 210)
    for (let j = 0; j < 5; j++) {
      const w = h / 18 + h * j / 34
      c.beginPath()
      c.moveTo(x, y - h + h * j * .165)
      c.lineTo(x - w, y - h * .60 + h * j * .165)
      c.lineTo(x + w, y - h * .60 + h * j * .165)
      c.fill()
    }
  }
  c.fillStyle = light
  c.beginPath()
  c.moveTo(x0, 469); c.lineTo(x0, 522); c.lineTo(x0 - 28, 522); c.fill()
  c.fillStyle = ink
  c.fillRect(x0 - 35, 525, 56, 6)
  const src = canvas.toDataURL('image/jpeg', .92)
  return { src, ext: 'jpg', mime: 'image/jpeg', name: '山湖风景 ' + (seed + 1) + '.jpg', size: src.length, bytes: { length: src.length } }
}
