// Node 22+ and a Chromium-based browser (CHROME_BIN) are required. No dependencies,
// external network, existing DSH profile, or personal browser session are used.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import * as fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-public-prompts-'))
process.env.DSH_HOME = path.join(tmp, 'host')
const chromePath = process.env.CHROME_BIN || (process.platform === 'win32'
  ? path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe')
  : 'chromium')
const profile = path.join(tmp, 'browser')
const source = (await fs.readFile(new URL('../lib/client.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const slice = (a, b) => {
  const i = source.indexOf(a)
  const j = source.indexOf(b, i)
  assert(i >= 0 && j > i)
  return source.slice(i, j)
}
const harness = `
const API = '/image-studio';
const state = { items: [], error: '', request: 0 };
const React = { useCallback: (fn) => fn };
const mounted = { current: true };
const promptPageCacheRef = { current: {} };
const promptRequestRef = { current: 0 };
const setActivePublicPromptPage = () => {};
const setPromptSource = (value) => state.source = value;
const setPromptItems = (value) => state.items = value;
const setPromptPage = (value) => state.page = value;
const setPromptTotalPages = (value) => state.totalPages = value;
const setPromptFilters = () => {};
const setPromptError = (value) => state.error = value;
const setPromptLoading = (value) => state.loading = value;
const setPromptRefreshing = (value) => state.refreshing = value;
const refreshCacheStatus = () => {};
const showToast = (value) => state.toast = value;
${slice('    // Only the public prompt modal', '    /* ---------------------------------------------------------------- */\n    /* Styles')}
${slice('      const loadPrompts = React.useCallback', '      const loadPromptComposerOptions')}
window.test = { state, loadPrompts, canonicalPublicImage, loadPublicImage, publicCatalogKey,
  proxy: (image, tier = '') => API + '/prompts/image?source=navxd&url=' + encodeURIComponent(image) + tier };
`

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4oOYDAANsAWN+eDZhAAAAAElFTkSuQmCC', 'base64')
const navxd = 'https://navxd.com/wp-content/uploads/'
const targets = []
let upstreamMode = 'online'
let failHost = false
let partialDetails = false
const hostRequests = { catalogs: 0, images: 0, refreshes: 0 }
let denyPage1 = false
let revision = 1
const originalFetch = globalThis.fetch
// Fixture response is emitted through the actual plugin HTTP routes and parsers.
globalThis.fetch = (input, options) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  if (url.hostname === 'motuart.com') {
    const [root, slug, id] = url.pathname.split('/').filter(Boolean)
    assert.equal(root, 'prompts')
    if (id && partialDetails) throw new Error('fixture detail offline')
    const body = id ? `<h1>Example ${id}</h1><h2>完整提示词</h2><pre>Motuart full ${id}</pre>`
      : Array.from({ length: 120 }, (_, i) => `<a href="/prompts/${slug}/${i + 1}"><img src="https://api.motuart.com/api/v1/static/prompts/x.png"><h2>Example ${i + 1}</h2></a>`).join('')
    return Promise.resolve(new Response(body, { headers: { 'cache-control': 'public, max-age=900' } }))
  }
  if (url.hostname !== 'navxd.com') throw new Error('unexpected external fixture request')
  targets.push(url.href)
  if (upstreamMode === 'offline') throw new Error('fixture upstream offline')
  if (url.pathname.startsWith('/wp-content/uploads/')) {
    return Promise.resolve(new Response(png, { headers: {
      'content-type': 'image/png', 'cache-control': url.pathname.endsWith('volatile.png') ? 'public, no-store' : 'public, max-age=60',
    } }))
  }
  assert.equal(url.pathname, '/prompt-template-library')
  const pg = Number(url.searchParams.get('pg'))
  const volatile = pg === 3 || (pg === 1 && denyPage1)
  const image = pg === 3 ? 'volatile.png' : `p${pg}.png`
  const body = `<a href="?pg=4">4</a><article class="plg-card"><a class="plg-imglink" href="https://navxd.com/prompt/p${pg}"><img src="${navxd}${image}"></a><div class="plg-vtitle">Page ${pg} r${revision}</div><p class="plg-vdesc">Example</p><input data-prompt="Full prompt P${pg} R${revision}"></article>`
    + (pg === 2 ? `<article class="plg-card"><img src="${navxd}signed.png?token=fixture-demo"><input data-prompt="Example with non-cacheable URL"></article>` : '')
  return Promise.resolve(new Response(body, { headers: { 'cache-control': volatile ? 'no-store, max-age=0' : 'public, max-age=900' } }))
}
const { apply } = await import('../lib/index.js')
let route, origin
const register = () => () => {}
apply({
  webServer: { getOrigin: () => origin, register(candidate) { route = candidate; return register() } },
  tools: { register }, systemPrompt: { section: register }, effect: (fn) => fn(), inject() {},
})
const server = http.createServer((req, res) => {
  if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>public-prompt-cache fixture</title><script src="/test.js"></script>'); return }
  if (req.url === '/test.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }).end(harness); return }
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/image-studio/prompts/catalog') {
    hostRequests.catalogs++
    if (url.searchParams.has('refresh')) hostRequests.refreshes++
  }
  if (url.pathname === '/image-studio/prompts/image') hostRequests.images++
  if (failHost) { res.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end('{"ok":false,"error":{"code":"fixture-offline","message":"fixture offline"}}'); return }
  route.handler(req, res).catch((error) => res.writeHead(500).end(String(error)))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
origin = `http://127.0.0.1:${server.address().port}`

let browser, socket
const devToolsFile = path.join(profile, 'DevToolsActivePort')
async function retry(fn) {
  let error
  for (let i = 0; i < 100; i++) {
    try { const result = await fn(); if (result) return result } catch (caught) { error = caught }
    await delay(100)
  }
  throw error || new Error('Timed out waiting for isolated browser')
}
async function startBrowser() {
  await fs.rm(devToolsFile, { force: true })
  browser = spawn(chromePath, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--remote-debugging-port=0', `--user-data-dir=${profile}`, origin], { stdio: 'ignore' })
  let spawnError
  browser.on('error', (error) => { spawnError = error })
  const port = await retry(async () => {
    if (spawnError) throw spawnError
    return (await fs.readFile(devToolsFile, 'utf8')).split(/\r?\n/)[0]
  })
  const targets = await retry(async () => {
    const list = await (await originalFetch(`http://127.0.0.1:${port}/json/list`)).json()
    return list.find((target) => target.url === `${origin}/`)
  })
  socket = new WebSocket(targets.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  await retry(() => evaluate('Boolean(window.test)'))
}
let commandId = 0
function command(method, params = {}) {
  const id = ++commandId
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error(`Timed out: ${method}`)) }, 15_000)
    function onMessage(event) {
      const result = JSON.parse(event.data)
      if (result.id !== id) return
      clearTimeout(timer)
      socket.removeEventListener('message', onMessage)
      if (result.error) reject(new Error(result.error.message))
      else resolve(result.result)
    }
    socket.addEventListener('message', onMessage)
    socket.send(JSON.stringify({ id, method, params }))
  })
}
async function evaluate(expression) {
  const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
  return result.result.value
}
async function stopBrowser() {
  if (!browser) return
  const child = browser
  const exited = new Promise((resolve) => { if (child.exitCode !== null) resolve(); else child.once('exit', resolve).once('error', resolve) })
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ id: ++commandId, method: 'Browser.close' }))
    socket.close()
  } else child.kill()
  let timer
  await Promise.race([exited, new Promise((resolve) => { timer = setTimeout(() => { child.kill(); resolve() }, 5000) })])
  clearTimeout(timer)
  browser = null
  socket = null
}

const page = (n, refresh = false, source = 'navxd') => evaluate(`(async () => {
  await test.loadPrompts(${JSON.stringify(source)}, ${n}, {}, '', ${refresh});
  return structuredClone(test.state);
})()`)
const getImage = (name, tier = '') => evaluate(`(async () => {
  const url = test.proxy(${JSON.stringify(navxd + name)}, ${JSON.stringify(tier)});
  const blob = await test.loadPublicImage(url, test.canonicalPublicImage(url));
  // Decode actual browser preview pixels, not only the proxy response headers.
  const image = await createImageBitmap(blob);
  const result = { width: image.width, size: blob.size };
  image.close();
  return result;
})()`)
const request = (pathname) => originalFetch(`${origin}/image-studio${pathname}`)

try {
  await startBrowser()
  assert.equal((await page(1)).items[0].prompt, 'Full prompt P1 R1')
  assert.equal((await page(2)).page, 2)
  assert.deepEqual(await getImage('p2.png', '&tier=thumb'), { width: 1, size: png.length })
  assert.deepEqual(await getImage('p2.png', '&tier=full'), { width: 1, size: png.length })
  assert.equal(targets.filter((url) => url === `${navxd}p2.png`).length, 1)
  assert.equal((await page(3)).items[0].title, 'Page 3 r1')
  await getImage('volatile.png')
  const volatile = await request(`/prompts/image?source=navxd&url=${encodeURIComponent(navxd + 'volatile.png')}`)
  assert.equal(volatile.headers.get('cache-control'), 'no-store')
  assert.equal(volatile.headers.get('x-image-studio-public-persistence'), 'deny')
  await volatile.arrayBuffer()
  assert.equal(targets.filter((url) => url === `${navxd}volatile.png`).length, 2)
  const privateKey = await evaluate(`test.publicCatalogKey(new URLSearchParams('source=offline:private&page=1'))`)
  const queryKey = await evaluate(`test.publicCatalogKey(new URLSearchParams('source=navxd&page=2&q=fixture-secret'))`)
  assert.equal(privateKey, '')
  assert.equal(queryKey, '')
  assert.equal(await evaluate(`test.canonicalPublicImage(test.proxy(${JSON.stringify(navxd + 'signed.png?token=fixture-demo')}))`), '')
  assert.equal(await evaluate(`test.canonicalPublicImage(test.proxy('https://someone@navxd.com/wp-content/uploads/u.png'))`), '')
  const search = await request('/prompts/catalog?source=navxd&page=2&q=fixture-secret')
  assert.equal(search.headers.get('x-image-studio-public-persistence'), 'deny')
  assert.equal(search.headers.get('cache-control'), 'no-store')
  await search.json()
  const files = await fs.readdir(path.join(tmp, 'host', 'image-studio', 'cache', 'meta', 'navxd', 'pages'))
  assert.equal(files.length, 2, 'the no-store page must not reach the host disk')
  const data = await Promise.all(files.map((name) => fs.readFile(path.join(tmp, 'host', 'image-studio', 'cache', 'meta', 'navxd', 'pages', name), 'utf8')))
  assert(!data.join('').includes('fixture-demo'))
  await stopBrowser()

  // A second Chromium process sees the same profile but the actual plugin route is inaccessible.
  failHost = true
  upstreamMode = 'offline'
  const requestsBefore = targets.length
  const beforeRestart = { ...hostRequests }
  await startBrowser()
  assert.equal((await page(1)).items[0].prompt, 'Full prompt P1 R1')
  const second = await page(2)
  assert.equal(second.page, 2)
  assert.equal(second.totalPages, 4)
  assert.equal(second.items[0].prompt, 'Full prompt P2 R1')
  assert.equal(second.items[1].image, '')
  assert.equal(second.error, '')
  assert.equal(second.loading, false)
  assert.deepEqual(await getImage('p2.png'), { width: 1, size: png.length })
  assert.deepEqual(hostRequests, beforeRestart, 'two fresh pages and saved image must not hit the host after browser restart')
  console.log('PASS: Chromium restart/offline → two visited pages: 0 host catalog requests; decoded preview: 0 host image requests')
  assert.equal((await page(2, true)).toast, '刷新失败，继续显示已保存的公开提示词')
  assert.equal(hostRequests.catalogs - beforeRestart.catalogs, 1)
  assert.equal(hostRequests.refreshes - beforeRestart.refreshes, 1)
  console.log('PASS: explicit refresh bypasses fresh local entry → 1 host catalog request; failure preserves full prompt')
  assert.equal((await page(3)).error, 'fixture offline')
  await assert.rejects(getImage('volatile.png'), /无法读取公开预览图/)
  assert.equal(targets.length, requestsBefore)

  failHost = false
  upstreamMode = 'online'
  revision = 2
  const midRefresh = await evaluate(`(async () => {
    const oldFetch = fetch;
    let unblock, entered;
    const blocked = new Promise((resolve) => { unblock = resolve });
    const enteredRequest = new Promise((resolve) => { entered = resolve });
    window.fetch = async (...args) => { entered(); await blocked; return oldFetch(...args) };
    try {
      const loading = test.loadPrompts('navxd', 2, {}, '', true);
      await enteredRequest;
      const during = structuredClone(test.state);
      unblock();
      await loading;
      return { during, after: structuredClone(test.state) };
    } finally { window.fetch = oldFetch; }
  })()`)
  assert.equal(midRefresh.during.items[0].prompt, 'Full prompt P2 R1')
  assert.equal(midRefresh.during.loading, false)
  assert.equal(midRefresh.during.refreshing, true)
  assert.equal(midRefresh.after.items[0].prompt, 'Full prompt P2 R2')
  assert.equal(midRefresh.after.refreshing, false)
  assert.equal((await page(1, false, 'motuart')).items[0].prompt, 'Motuart full 1')
  partialDetails = true
  const partial = await page(1, true, 'motuart')
  assert.equal(partial.items[0].prompt, 'Motuart full 1')
  assert.equal(partial.toast, '部分详情暂不可用，继续显示已保存的公开提示词')
  console.log('PASS: refresh shows existing cases while in flight; actual Motuart parser partial response retains complete disk detail')
  denyPage1 = true
  assert.equal((await page(1, true)).items[0].prompt, 'Full prompt P1 R2')
  failHost = true
  assert.equal((await page(1, true)).error, 'fixture offline', 'upstream no-store replaces old browser eligibility')
  console.log('PASS: explicit no-store response evicts older browser page; subsequent offline request cannot restore it')
  await stopBrowser()
  await startBrowser()
  assert.equal((await page(2)).items[0].prompt, 'Full prompt P2 R2', 'explicit refresh persisted newer detail')
  assert.equal((await page(1, false, 'motuart')).items[0].prompt, 'Motuart full 1', 'partial response did not overwrite the snapshot')
  const beforeStale = { ...hostRequests }
  const stale = await evaluate(`(async () => {
    const cache = await caches.open('dsh-image-studio:public-prompts:v1:pages');
    const key = test.publicCatalogKey(new URLSearchParams('source=navxd&page=2'));
    const stored = await cache.match(key);
    const value = await stored.json();
    value.checkedAt = Date.now() - 7 * 3600000;
    await cache.put(key, new Response(JSON.stringify(value), { headers: stored.headers }));
    const oldFetch = fetch;
    let unblock, entered;
    const blocked = new Promise((resolve) => { unblock = resolve });
    const enteredRequest = new Promise((resolve) => { entered = resolve });
    window.fetch = async (...args) => { entered(); await blocked; return oldFetch(...args) };
    try {
      const loading = test.loadPrompts('navxd', 2, {}, '', false);
      await enteredRequest;
      const during = structuredClone(test.state);
      unblock();
      await loading;
      return { during, after: structuredClone(test.state), retainedStamp: (await (await cache.match(key)).json()).checkedAt, expectedStamp: value.checkedAt };
    } finally { window.fetch = oldFetch; }
  })()`)
  assert.equal(stale.during.items[0].prompt, 'Full prompt P2 R2')
  assert.equal(stale.during.loading, false)
  assert.equal(stale.after.error, '')
  assert.equal(stale.retainedStamp, stale.expectedStamp)
  assert.equal(hostRequests.catalogs - beforeStale.catalogs, 1)
  assert.equal(hostRequests.refreshes - beforeStale.refreshes, 0)
  console.log('PASS: seven-hour-old page paints without blocking → 1 background host request; offline response does not renew freshness')
  const buckets = await evaluate('caches.keys()')
  assert.deepEqual(buckets.sort(), ['dsh-image-studio:public-prompts:v1:images', 'dsh-image-studio:public-prompts:v1:pages'])
  console.log('PASS: actual public host routes and Chromium Cache Storage; restart/offline pages, full text and decoded preview; refresh; private, signed and no-store exclusions')
} finally {
  globalThis.fetch = originalFetch
  await stopBrowser()
  await new Promise((resolve) => server.close(resolve))
  await fs.rm(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}
