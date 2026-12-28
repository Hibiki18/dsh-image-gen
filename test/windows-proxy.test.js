import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import { download, grokProxyTarget } from '../lib/images.js'
import { parseWindowsProxy, proxyFor } from '../lib/windows-proxy.js'

const grok = 'https://api.grok.com/v1'
const portal = 'https://imgen.x.ai/generated.png'
const windows = (enabled, server) => [
  '    ProxyEnable    REG_DWORD    ' + enabled,
  '    ProxyServer    REG_SZ    ' + server,
  '    ProxyOverride    REG_SZ    localhost;127.*;192.168.*;<local>;https://*.internal.test:443',
].join('\r\n')

test('Windows 手动代理启用与关闭，支持共用地址和按协议指定地址', () => {
  const target = new URL(grok)
  const config = (server) => parseWindowsProxy(windows('0x1', server))
  assert.equal(parseWindowsProxy(windows('0x0', '127.0.0.1:7897')), undefined)
  assert.equal(parseWindowsProxy(windows('0x1', '')), undefined)
  assert.equal(proxyFor(target, config('127.0.0.1:7897')), 'http://127.0.0.1:7897/')
  assert.equal(proxyFor(target, config('http=first:88; HTTPS=second:89')), 'http://second:89/')
  assert.equal(proxyFor(target, config('http=first:88')), undefined)
  assert.equal(proxyFor(target, config('socks5://first:88')), undefined)
})

test('本机、系统代理例外及非 HTTPS 请求保持直连', () => {
  const config = parseWindowsProxy(windows('0x1', '127.0.0.1:7897'))
  for (const url of [
    'https://localhost:8188', 'https://[::1]:8188', 'https://127.2.3.4',
    'https://192.168.1.5', 'https://comfy-server', 'https://sub.internal.test',
    'http://example.test',
  ]) assert.equal(proxyFor(new URL(url), config), undefined, url)
  assert.equal(proxyFor(new URL('https://sub.internal.test:8443'), config), 'http://127.0.0.1:7897/')
})

test('代理下载只接受 Grok 官方连接的指定 HTTPS 域名', () => {
  assert.equal(grokProxyTarget(new URL(portal), grok, 'grok'), true)
  assert.equal(grokProxyTarget(new URL(portal), grok, 'relay'), true)
  assert.equal(grokProxyTarget(new URL(portal), 'https://api.x.ai/v1', 'relay'), true)
  assert.equal(grokProxyTarget(new URL(portal), 'https://relay.test/v1', 'relay'), false)
  assert.equal(grokProxyTarget(new URL(portal), grok, 'gpt'), false)
  assert.equal(grokProxyTarget(new URL(portal)), false)
  for (const url of [
    'https://imgen.x.ai.other.test/image.png', 'https://imgen.x.ai:444/image.png',
    'http://imgen.x.ai/image.png', 'https://user@imgen.x.ai/image.png', 'https://127.0.0.1/img',
  ]) assert.equal(grokProxyTarget(new URL(url), grok, 'grok'), false, url)
})

test('本机同源图片仍可下载，跳转不会取得本机同源权限', async (t) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
  const server = createServer((req, res) => {
    assert.equal(req.headers.authorization, undefined)
    if (req.url === '/redirect') res.writeHead(302, { Location: '/direct' }).end()
    else res.writeHead(200, { 'Content-Type': 'image/png' }).end(png)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const local = 'http://127.0.0.1:' + server.address().port
  const signal = AbortSignal.timeout(5000)
  const result = await download(local + '/direct', signal, local, 'relay')
  assert.deepEqual(result.bytes, png)
  await assert.rejects(download(local + '/redirect', signal, local, 'relay'), /公网图片/)
})
