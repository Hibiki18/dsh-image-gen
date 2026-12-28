import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { ProxyAgent } from 'undici'
import { loopback } from './common.js'

const query = promisify(execFile)
const registryKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
let cached
let expires = 0

export function parseWindowsProxy(output) {
  const values = new Map()
  for (const [, key, value] of output.matchAll(/^[ \t]*(ProxyEnable|ProxyServer|ProxyOverride)[ \t]+REG_\w+[ \t]+([^\r\n]*)/gmi)) {
    values.set(key.toLowerCase(), value.trim())
  }
  const server = values.get('proxyserver')
  if (Number(values.get('proxyenable')) === 1 && server)
    return { server, bypass: values.get('proxyoverride') ?? '' }
}

async function readWindowsProxy() {
  try {
    const reg = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe')
    const { stdout } = await query(reg, ['query', registryKey], {
      windowsHide: true,
      timeout: 2000,
      maxBuffer: 64 * 1024,
    })
    return parseWindowsProxy(stdout)
  } catch {
    // 手动代理未配置或无法读取时沿用直连。
  }
}

function bypassed(url, rules) {
  const hostname = url.hostname.replace(/\.$/, '').toLowerCase()
  if (loopback(hostname) || hostname.endsWith('.localhost') || /^127(?:\.\d{1,3}){3}$/.test(hostname)) return true
  return rules.split(';').some((raw) => {
    const rule = raw.trim().toLowerCase()
    if (rule === '<local>') return !hostname.includes('.') && !hostname.includes(':')
    const match = /^(?:(https?):\/\/)?(.+?)(?::(\d+))?$/.exec(rule)
    if (!match) return false
    const [, scheme, pattern, port] = match
    if (scheme && url.protocol !== scheme + ':') return false
    if (port && port !== (url.port || '443')) return false
    const wildcard = pattern.split('*').map((part) => part.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')).join('.*')
    return new RegExp('^' + wildcard + '$').test(hostname)
  })
}

export function proxyFor(url, config) {
  if (url.protocol !== 'https:' || !config || bypassed(url, config.bypass)) return
  let address = config.server
  if (address.includes('=')) {
    const https = address.split(';').find((entry) => /^\s*https\s*=/i.test(entry))
    if (!https) return
    address = https.slice(https.indexOf('=') + 1).trim()
  }
  try {
    const proxy = new URL(address.includes('://') ? address : 'http://' + address)
    if (['http:', 'https:'].includes(proxy.protocol) && proxy.pathname === '/' && !proxy.search && !proxy.hash)
      return proxy.href
  } catch {
    // 无法解析的手动代理配置不影响插件启动。
  }
}

export async function withWindowsProxy(input, signal, run) {
  const url = new URL(input)
  let address
  if (process.platform === 'win32' && url.protocol === 'https:' && !bypassed(url, '')) {
    // 短时间复用读取结果，避免每次轮询启动 reg.exe，同时允许 Clash 的系统代理开关生效。
    if (Date.now() >= expires) {
      expires = Date.now() + 5000
      cached = readWindowsProxy()
    }
    address = proxyFor(url, await cached)
  }
  signal?.throwIfAborted()
  if (!address) return run()
  // 使用逐请求 dispatcher，响应读取完后释放连接，避免改动 DSH 进程的全局代理。
  const dispatcher = new ProxyAgent(address)
  try {
    return await run(dispatcher)
  } finally {
    await dispatcher.destroy().catch(() => {})
  }
}
