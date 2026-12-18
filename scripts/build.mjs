import { build } from 'esbuild'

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
