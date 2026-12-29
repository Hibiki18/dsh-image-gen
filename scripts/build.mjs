import { build } from 'esbuild'

// Canvas 由 DSH Go 注入通信脚本，页面只加载包内资源，不打入模拟服务和桌面预览外壳。
await build({
  entryPoints: ['ui/go/app.js', 'ui/go/app.css'],
  outdir: 'canvas',
  bundle: true,
  charset: 'utf8',
  platform: 'browser',
  format: 'iife',
  target: 'chrome100',
  legalComments: 'none',
})

// 由 DSH 注入同一份 React，打包产物不依赖本地开发环境。
await build({
  entryPoints: ['ui/plugin.jsx'],
  outfile: 'client.js',
  charset: 'utf8',
  bundle: true,
  format: 'cjs',
  target: 'chrome120',
  external: ['react', 'react-dom'],
  loader: { '.css': 'text' },
  legalComments: 'none',
  banner: {
    js: 'window.__ModuleLoader__.load({ id: "dsh-image-gen", factory(require) { const module = { exports: {} };',
  },
  footer: { js: 'return module.exports.default; } });' },
})
