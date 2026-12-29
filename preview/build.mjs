import { build, context } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const dir = import.meta.dirname
const root = resolve(dir, '..')
const page = join(dir, 'index.html')
const watch = process.argv.includes('--watch')
const fromPreview = (path) => readFile(join(dir, path), 'utf8')

// 只在开发预览中替换宿主依赖。保留面板状态机、视图、能力表、校验和连接表单的真实实现。
const sandbox = {
  name: 'preview-only',
  setup(b) {
    const virtual = join(dir, 'local.js')
    b.onResolve({ filter: /^node:(path|fs\/promises|timers\/promises|crypto)$/ }, () => ({ path: virtual }))
    b.onResolve({ filter: /\/(images|media)\.js$/ }, (a) => {
      const file = resolve(a.resolveDir, a.path)
      if (file === join(root, 'lib/images.js') || file === join(root, 'mobile/media.js')) return { path: virtual }
    })
    b.onLoad({ filter: /[\\/]preview[\\/]app\.js$/ }, async ({ path }) => ({
      contents: await readFile(path, 'utf8'),
      watchFiles: ['template.html', 'styles.css', '../ui/go/controls.css', '../icon.svg', '../package.json'].map((file) => resolve(dir, file)),
    }))
    b.onEnd(async ({ errors, outputFiles }) => {
      if (errors.length) return
      const template = await fromPreview('template.html')
      const icon = Buffer.from(await fromPreview('../icon.svg')).toString('base64')
      const css = await fromPreview('../ui/go/controls.css') + '\n' + await fromPreview('styles.css')
      const version = JSON.parse(await fromPreview('../package.json')).version
      const js = outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')
      await writeFile(page, template.replaceAll('@@icon@@', icon).replaceAll('@@version@@', version)
        .replace('@@css@@', () => css).replace('@@js@@', () => js))
      console.log('已生成 ' + pathToFileURL(page) + (watch ? '（刷新浏览器查看）' : ''))
    })
  },
}
const options = {
  entryPoints: [join(dir, 'app.js')], plugins: [sandbox], write: false,
  platform: 'browser', format: 'iife', bundle: true, target: 'chrome110', charset: 'utf8',
  minify: true, legalComments: 'inline', inject: [join(dir, 'binary.js')],
}
if (watch) await (await context(options)).watch()
else await build(options)
