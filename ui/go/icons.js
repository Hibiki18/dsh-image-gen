const paths = {
  palette: 'M12 21a9 9 0 1 1 9-9c0 3-2 4-4.5 4H15a2 2 0 0 0-1.6 3.2c.8 1.1.3 1.8-1.4 1.8ZM7 11h.5M10 7.5h.5M14.5 7.5h.5M17 11h.5',
  image: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 16l5-5 5 5 3-3 5 5M16 8a1 1 0 1 0 0 .01',
  gallery: 'M7 5a2 2 0 0 1 2-2h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1ZM7 14l4-4 3 3 2-2 5 5M16 7h.2M3 7v12a2 2 0 0 0 2 2h12',
  edit: 'M15 4l5 5M3 21l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16ZM14 21h7',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5M12 7v5l3 2',
  link: 'M9 15l6-6M7 11l-2 2a4.3 4.3 0 0 0 6 6l2-2M11 7l2-2a4.3 4.3 0 0 1 6 6l-2 2',
  plugin: 'M9 5a3 3 0 0 1 6 0v1h5v5a3 3 0 1 0 0 6v4H5v-5H4a3 3 0 1 1 0-6h1V6h4Z',
  phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM10 18.5h4',
  layers: 'M12 2 2 7l10 5 10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  back: 'M20 12H4m7-7-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  down: 'm6 9 6 6 6-6',
  minus: 'M5 12h14',add: 'M5 12h14M12 5v14',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  shrink: 'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5',
  check: 'm3.5 12.5 5.3 5.1L20.5 6',
  close: 'm6 6 12 12M6 18 18 6',
  bluetooth: 'M6 6l12 12-6 4V2l6 4L6 18',
  compare: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM12 4v16',
  reset: 'M3 5v5h5M3 10a9 9 0 1 1 2.3 8',
  moon: 'M20.8 14A9 9 0 1 1 10 3.2 8 8 0 0 0 20.8 14Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  shield: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8.5 11.8l2.4 2.4 4.6-5',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-9v.5',
  copy: 'M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  file: 'M6 2h8l5 5v15H5V2ZM13 2v6h6M9 12h6M9 16h6',
  sliders: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M11 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM17 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM11 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  checklist: 'M9 4H5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-4M9 3h6v4H9ZM8 14l3 3 5-6',
  star: 'M12 2l3 6.4 7 .9-5 5 1.2 7L12 18l-6.2 3.3 1.2-7-5-5 7-.9Z',
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20Z',
  spark:'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6',
}
const alternate = { 'generate-image': 'image', clear:'close', delete:'close', refresh:'reset', save:'check', settings:'sliders', list:'right' }
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[name] ?? paths[alternate[name]] ?? paths.image)
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.append(path)
  return svg
}
export function icons(container) {
  for (const item of container.querySelectorAll('[data-icon]')) item.prepend(icon(item.dataset.icon))
}
