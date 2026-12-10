/**
 * Multi-provider host smoke test: mock Agnes, OpenAI, Grok, and a custom
 * OpenAI-compatible endpoint. Exercises per-provider keys, request bodies,
 * status, generation, history, files, and /image.
 *
 * Run with DSH_HOME pointed at a temp directory:
 *   DSH_HOME=... node scripts/smoke-host.mjs
 */
import http from 'node:http'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// The suite creates and deletes an isolated image-studio storage folder.
// Never let it point at the real profile: prefer an explicit temp DSH_HOME,
// otherwise create one, and redirect any attempt to use the live ~/.dsh.
const realDshHome = path.resolve(os.homedir(), '.dsh')
const requestedHome = process.env.DSH_HOME ? path.resolve(process.env.DSH_HOME) : ''
const samePath = (a, b) => process.platform === 'win32'
  ? a.toLowerCase() === b.toLowerCase()
  : a === b
const ownsSandbox = !requestedHome || samePath(requestedHome, realDshHome)
const sandboxHome = ownsSandbox
  ? await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-image-studio-smoke-'))
  : requestedHome
process.env.DSH_HOME = sandboxHome
console.log(`smoke: DSH_HOME=${sandboxHome}`)
const { apply, executeImageTool } = await import('../lib/index.js')

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
// Big enough to trigger the parallel range download path (> 1.2MB).
const BIG_PNG = Buffer.concat([PNG, Buffer.alloc(1_500_000, 0x5a)])
const SMALL_ZIP = Buffer.from('UEsDBBQAAAAIAKZce10mpJUHPwAAAEYAAAAQAAAAaW1nXHByb21wdC0xLnBuZ+sM8HPn5ZLiYmBg4PX0cAkC0owgzMEGJOVFj3SCJVwcQypuJf85fyCAn4GllbGhZWWPIlCCwdPVz2WdU0ITAFBLAwQUAAAACACmXHtda9+BaJMAAAB1AQAADQAAAG1hbmlmZXN0Lmpzb26r5uVSAAKlnMSk1BwlKyAryjNA4dmeKc+X7FLSgUpmpoBlqjILdAuK8nMLSooRUiWpucUg2WiIACqoxiYI1leSWZKTirBva/eL9VNhhmJRXpyaXJKZnwfWUFxSmZNajEcxxI1ohj/rnwD00ov1vXg0wvxpiE9NbmI6xOGZuen6EKt0DfUK8tKVsOmpRReM5eWqBQBQSwECFAAUAAAACACmXHtdJqSVBz8AAABGAAAAEAAAAAAAAAAAAAAAAAAAAAAAaW1nXHByb21wdC0xLnBuZ1BLAQIUABQAAAAIAKZce11r34FokwAAAHUBAAANAAAAAAAAAAAAAAAAAG0AAABtYW5pZmVzdC5qc29uUEsFBgAAAAACAAIAeQAAACsBAAAAAA==', 'base64')
let upstreamPort = 0

const requests = []
const upstream = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/gallery/data/pose-zh.json') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify([
      { id: 'pose-1', '姿势名称': '测试站姿', '体系': '全身单人・标准系', '分类': '站姿', '缩略图': 'thumbs/pose-1.png', '原图': 'img/pose-1.png', '检索': 'pose-1 测试站姿' },
      { id: 'bad', '姿势名称': '坏数据', '缩略图': '../secret.png' },
    ]))
    return
  }
  if (req.method === 'GET' && (req.url === '/gallery/thumbs/pose-1.png' || req.url === '/gallery/img/pose-1.png')) {
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG.length })
    res.end(PNG)
    return
  }
  if (req.method === 'GET' && req.url === '/download.png') {
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG.length })
    res.end(PNG)
    return
  }
  if (req.method === 'GET' && req.url === '/big.png') {
    const range = /bytes=(\d+)-(\d+)/.exec(String(req.headers.range || ''))
    if (range) {
      const start = Number(range[1])
      const end = Math.min(Number(range[2]), BIG_PNG.length - 1)
      const chunk = BIG_PNG.subarray(start, end + 1)
      res.writeHead(206, {
        'Content-Type': 'image/png',
        'Content-Length': chunk.length,
        'Content-Range': `bytes ${start}-${end}/${BIG_PNG.length}`,
        'Accept-Ranges': 'bytes',
      })
      res.end(chunk)
      return
    }
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': BIG_PNG.length,
      'Accept-Ranges': 'bytes',
    })
    res.end(BIG_PNG)
    return
  }
  const modelsMatch = /^\/(agnes|openai|grok|custom)\/v1\/models$/.exec(req.url || '')
  if (req.method === 'GET' && modelsMatch) {
    const catalog = {
      agnes: ['agnes-image-2.5-flash', 'agnes-image-2.0-flash', 'agnes-chat-pro'],
      openai: ['gpt-image-1.5', 'gpt-image-1', 'text-embedding-3-small'],
      grok: ['grok-imagine-image-2.0', 'grok-2-image-1212'],
      custom: ['my-image-model', 'my-chat-model'],
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: catalog[modelsMatch[1]].map((id) => ({ id })) }))
    return
  }
  const extraModelsMatch = /^\/(seedream\/api\/v3|nanobanana\/v1)\/models$/.exec(req.url || '')
  if (req.method === 'GET' && extraModelsMatch) {
    const catalog = {
      'seedream/api/v3': ['doubao-seedream-5-5-261028', 'doubao-seedream-5-0-pro-260628', 'doubao-seedream-4-0-250828'],
      'nanobanana/v1': ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview'],
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: catalog[extraModelsMatch[1]].map((id) => ({ id })) }))
    return
  }
  const seedreamMatch = /^\/seedream\/api\/v3\/images\/generations$/.exec(req.url || '')
  if (req.method === 'POST' && req.url === '/prompt-expand/v1/chat/completions') {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks).toString('utf8')
    let body = null
    try { body = JSON.parse(raw) } catch { body = null }
    requests.push({ provider: 'prompt-expansion', auth: req.headers.authorization, body, raw, contentType: req.headers['content-type'], path: req.url })
    if (body && body.model === 'force-expansion-error') {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: '扩展模型临时失败' } }))
      return
    }
    const userText = body && Array.isArray(body.messages) && body.messages[1]
      ? String(body.messages[1].content || '')
      : ''
    const systemText = body && Array.isArray(body.messages) && body.messages[0]
      ? String(body.messages[0].content || '')
      : ''
    const translated = /提示词翻译/.test(systemText)
      ? (/翻译成英文/.test(systemText) ? 'A girl walking by the sea at dusk.' : '海边散步的女孩。')
      : ''
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      choices: [{
        message: {
          content: translated || `画面目标\n${userText}的结构化扩写。\n\n主体\n一位海边散步的女孩。\n\n场景与环境\n傍晚的海岸。\n\n构图与镜头\n中景，低机位。\n\n光线与色彩\n暖色逆光。\n\n风格与质感\n电影写真。\n\n细节与限制\n保持自然肤色。\n\n画面文字\n无\n\n参考图角色\n图 1 提供人物身份。\n\n需要保留\n人物五官和服装。\n\n只修改\n背景替换为海边。`,
        },
      }],
    }))
    return
  }

  if (req.method === 'POST' && seedreamMatch) {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks).toString('utf8')
    let body = null
    try { body = JSON.parse(raw) } catch { body = null }
    requests.push({ provider: 'seedream', auth: req.headers.authorization, body, raw, contentType: req.headers['content-type'], path: req.url })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: [{ b64_json: PNG.toString('base64') }] }))
    return
  }
  const geminiMatch = /^\/nanobanana\/v1beta\/models\/([^/:]+):generateContent$/.exec(req.url || '')
  if (req.method === 'POST' && geminiMatch) {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks).toString('utf8')
    let body = null
    try { body = JSON.parse(raw) } catch { body = null }
    requests.push({
      provider: 'nanobanana',
      auth: req.headers.authorization,
      apiKey: req.headers['x-goog-api-key'],
      body,
      raw,
      contentType: req.headers['content-type'],
      path: req.url,
    })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: BIG_PNG.toString('base64') } }] } }] }))
    return
  }
  const match = /^\/(agnes|openai|grok|custom|nanobanana-openai)\/v1\/images\/(generations|edits)$/.exec(req.url || '')
  if (req.method === 'POST' && match) {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks).toString('utf8')
    const contentType = req.headers['content-type'] || ''
    let body = null
    if (!/multipart\/form-data/i.test(contentType)) {
      try { body = JSON.parse(raw) } catch { body = null }
    }
    if (body && body.prompt === 'force-open') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.write(JSON.stringify({ data: [{ b64_json: PNG.toString('base64') }] }))
      setTimeout(() => res.end(), 3000)
      return
    }
    if (body && body.prompt === 'force-404-param') {
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'Parameter error.Plase check your request parameters.' } }))
      return
    }
    if (body && body.prompt === 'force-safety') {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'rejected by the safety system', safety_violations: ['sexual'] } }))
      return
    }
    if (body && body.prompt === 'force-524') {
      res.writeHead(524, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'proxy read timeout' } }))
      return
    }
    if (body && body.prompt === 'return-url') {
      requests.push({ provider: match[1], auth: req.headers.authorization, body, raw, contentType, path: req.url })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ data: [{ url: `http://127.0.0.1:${upstreamPort}/big.png` }] }))
      return
    }
    if (body && body.prompt === 'reject-b64') {
      requests.push({ provider: match[1], auth: req.headers.authorization, body, raw, contentType, path: req.url })
      if (body.response_format !== undefined) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'Unknown parameter: response_format' } }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ data: [{ b64_json: PNG.toString('base64') }] }))
      return
    }
    const provider = match[1]
    requests.push({ provider, auth: req.headers.authorization, body, raw, contentType, path: req.url })
    const seedMatch = body && typeof body.prompt === 'string'
      ? /(?:^|\s)-seed\s+(\d+)(?=\s|$)/.exec(body.prompt)
      : null
    const multiLayerRequest = body && typeof body.prompt === 'string' && /multi-layer/i.test(body.prompt)
    const responsePayload = multiLayerRequest
      ? { data: [
        { b64_json: PNG.toString('base64') },
        { b64_json: PNG.toString('base64') },
        { b64_json: PNG.toString('base64') },
      ] }
      : { data: [{ b64_json: PNG.toString('base64') }] }
    if (seedMatch) responsePayload.seed = Number(seedMatch[1])
    if (provider === 'grok' && match[2] === 'generations') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(responsePayload))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(responsePayload))
    return
  }
  res.writeHead(404).end('not found')
})
await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve))
const port = upstream.address().port
upstreamPort = port

const commands = []
const tools = []
let route
const ctx = {
  webServer: {
    getOrigin() {
      return origin
    },
    register(candidate) {
      route = candidate
      return () => {}
    },
  },
  tools: {
    register(definition) {
      tools.push(definition)
      return () => {}
    },
  },
  systemPrompt: {
    section() {
      return () => {}
    },
  },
  effect(fn) {
    return fn()
  },
  inject(deps, callback) {
    if (deps.includes('commands')) {
      callback({
        commands: {
          register(definition) {
            commands.push(definition)
            return () => {}
          },
        },
        effect(fn) {
          return fn()
        },
      })
    }
  },
}

const pluginConfig = {}
apply(ctx, pluginConfig)

const server = http.createServer((req, res) => {
  route.handler(req, res).catch((error) => {
    res.writeHead(500).end(String(error))
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
pluginConfig.galleryBaseUrl = `http://127.0.0.1:${port}/gallery`

async function call(pathname, options = {}) {
  const response = await fetch(`${origin}${pathname}`, {
    method: options.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...(options.headers ?? {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    json = null
  }
  return { status: response.status, json, text }
}

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERT: ${message}`)
  console.log(`ok - ${message}`)
}

const storage = path.join(process.env.DSH_HOME, 'image-studio')
await fs.mkdir(storage, { recursive: true })

// Legacy v1 files must still resolve as Agnes.
await fs.writeFile(path.join(storage, 'config.json'), JSON.stringify({
  baseUrl: `http://127.0.0.1:${port}/agnes`,
  model: 'agnes-image-2.5-flash',
}))
await fs.writeFile(path.join(storage, 'credentials.json'), JSON.stringify({ apiKey: 'sk-legacy-1234567890' }))

let result = await call('/image-studio/status')
assert(result.status === 200 && result.json.ok === true, 'status responds')
assert(result.json.value.providers.length === 7, 'seven provider profiles')
const minimaxStatus = result.json.value.providers.find((item) => item.id === 'minimax')
assert(minimaxStatus && minimaxStatus.shortLabel === 'MiniMax', 'MiniMax H3 provider is exposed with short label MiniMax')
assert(result.json.value.providers.find((item) => item.id === 'openai').shortLabel === 'GPT', 'OpenAI provider short label is GPT')
assert(result.json.value.providers.some((item) => item.id === 'seedream' && item.kind === 'seedream' && item.label === '豆包 Seedream' && item.placeholder !== true), 'Seedream provider is exposed')
const seedreamStatus = result.json.value.providers.find((item) => item.id === 'seedream')
assert(seedreamStatus.model === 'doubao-seedream-5-5-261028', 'Seedream defaults to 5.5')
assert(seedreamStatus.maxReferenceImages === 10, 'Seedream 5.5 reference limit is 10')
const nanobananaStatus = result.json.value.providers.find((item) => item.id === 'nanobanana')
assert(nanobananaStatus && nanobananaStatus.kind === 'gemini' && nanobananaStatus.label === 'Gemini Nano Banana' && nanobananaStatus.shortLabel === 'Gemini' && nanobananaStatus.placeholder !== true, 'Nano Banana provider is exposed with short label Gemini')
assert(typeof result.json.value.version === 'string' && /^\d+\.\d+\.\d+$/.test(result.json.value.version), 'status reports the package version')
const agnes = result.json.value.providers.find((item) => item.id === 'agnes')
assert(agnes.configured === true && agnes.masked === 'sk-l…7890', 'legacy Agnes key migrates to the per-provider file')
assert(agnes.baseUrl === `http://127.0.0.1:${port}/agnes`, 'legacy Agnes baseUrl migrates')
assert(result.json.value.theme === 'auto', 'status exposes the default auto theme')
assert(Array.isArray(result.json.value.themeOptions) && result.json.value.themeOptions.length === 5
  && result.json.value.themeOptions.some((item) => item.id === 'mist' && item.label === '雾青'), 'status exposes five theme options')

// Theme selection persists, and unknown ids are rejected without changing it.
result = await call('/image-studio/setup', { method: 'POST', body: { theme: 'neon' } })
assert(result.status === 422, 'unknown theme is rejected')
result = await call('/image-studio/setup', { method: 'POST', body: { theme: 'mist' } })
assert(result.status === 200 && result.json.value.theme === 'mist', 'theme selection saves')
result = await call('/image-studio/status')
assert(result.json.value.theme === 'mist', 'saved theme is returned by status')

// Add keys/config for the other three providers.
for (const setup of [
  {
    providerId: 'openai',
    apiKey: 'sk-openai-1234567890',
    baseUrl: `http://127.0.0.1:${port}/openai`,
    model: 'gpt-image-1.5',
    size: '1024x1024',
    quality: 'high',
  },
  {
    providerId: 'grok',
    apiKey: 'xai-grok-1234567890',
    baseUrl: `http://127.0.0.1:${port}/grok`,
    model: 'grok-imagine-image-2.0',
    size: '1K',
    ratio: '16:9',
    quality: 'medium',
  },
  {
    providerId: 'minimax',
    apiKey: 'sk-minimax-1234567890',
    baseUrl: `http://127.0.0.1:${port}/minimax`,
    model: 'MiniMax-H3-Image',
    size: '2K',
    ratio: '16:9',
  },
  {
    providerId: 'seedream',
    apiKey: 'seedream-test-key',
    baseUrl: `http://127.0.0.1:${port}/seedream`,
    model: 'doubao-seedream-4-0-250828',
    size: '2K',
    ratio: '16:9',
  },
  {
    providerId: 'nanobanana',
    apiKey: 'nanobanana-test-key',
    baseUrl: `http://127.0.0.1:${port}/nanobanana`,
    model: 'gemini-2.5-flash-image',
    size: '2K',
    ratio: '16:9',
    schema: 'gemini',
  },
  {
    providerId: 'openai-compatible',
    apiKey: 'sk-compat-1234567890',
    baseUrl: `http://127.0.0.1:${port}/custom`,
    model: 'my-image-model',
    endpointPath: '/v1/images/generations',
    size: '1024x1024',
  },
]) {
  result = await call('/image-studio/setup', { method: 'POST', body: setup })
  assert(result.status === 200 && result.json.ok === true, `setup ${setup.providerId}`)
}
assert(result.json.value.providers.length === 7, 'setup returns provider roster')
assert(result.json.value.providers.filter((item) => item.configured).length === 7, 'all seven real providers are configured')
result = await call('/image-studio/setup', { method: 'POST', body: { providerId: 'openai-compatible', promptToolsEnabled: true } })
assert(result.status === 200 && result.json.value.providers.find((item) => item.id === 'openai-compatible').promptToolsEnabled === true, 'compatible prompt tools flag saves')
assert(result.json.value.providers.filter((item) => item.placeholder).length === 0, 'no placeholder providers remain')
result = await call('/image-studio/setup', {
  method: 'POST',
  body: {
    promptExpansion: {
      baseUrl: `http://127.0.0.1:${port}/prompt-expand`,
      endpointPath: '/v1/chat/completions',
      model: 'test-chat',
      apiKey: 'sk-smoke-expansion-key',
    },
  },
})
assert(result.status === 200 && result.json.value.promptExpansion.configured === true, 'prompt expansion config saves')
assert(result.json.value.promptExpansion.baseUrl === `http://127.0.0.1:${port}/prompt-expand`, 'prompt expansion base url saves')
assert(result.json.value.promptExpansion.model === 'test-chat' && result.json.value.promptExpansion.masked !== 'sk-smoke-expansion-key', 'prompt expansion model and masked key are exposed safely')
result = await call('/image-studio/prompt-expand', {
  method: 'POST',
  body: {
    prompt: '海边女孩，参考图1换背景',
    target: 'openai-compatible',
    targetModel: 'qwen-image-2.1',
    hasReferenceImages: true,
  },
})
assert(result.status === 200 && /参考图角色/.test(result.json.value.prompt) && /图 1/.test(result.json.value.prompt), 'prompt expansion returns structured non-json text')
const expansionRequest = requests.find((item) => item.provider === 'prompt-expansion')
assert(expansionRequest && expansionRequest.body.model === 'test-chat' && expansionRequest.auth === 'Bearer sk-smoke-expansion-key', 'prompt expansion sends configured chat completion request')
assert(/固定小标题/.test(expansionRequest.body.messages[0].content) && /Qwen Image/.test(expansionRequest.body.messages[0].content) && /不要写成写实皮肤/.test(expansionRequest.body.messages[0].content), 'prompt expansion selects the target model style prompt and guards style consistency')
result = await call('/image-studio/prompt-expand', { method: 'POST', body: { prompt: '   ' } })
assert(result.status === 422 && /请先输入/.test(result.json.error.message), 'prompt expansion rejects empty prompt')
result = await call('/image-studio/prompt-translate', { method: 'POST', body: { prompt: '海边女孩，参考图1换背景' } })
assert(result.status === 200 && result.json.value.direction === 'en' && result.json.value.prompt === 'A girl walking by the sea at dusk.', 'prompt translation auto-detects Chinese and translates to English')
const translationRequest = requests.filter((item) => item.provider === 'prompt-expansion').at(-1)
assert(translationRequest && /提示词翻译/.test(translationRequest.body.messages[0].content) && /翻译成英文/.test(translationRequest.body.messages[0].content), 'prompt translation sends an English translation prompt')
result = await call('/image-studio/prompt-translate', { method: 'POST', body: { prompt: 'a girl walking by the sea' } })
assert(result.status === 200 && result.json.value.direction === 'zh' && result.json.value.prompt === '海边散步的女孩。', 'prompt translation auto-detects English and translates to Chinese')
result = await call('/image-studio/prompt-translate', { method: 'POST', body: { prompt: '   ' } })
assert(result.status === 422 && /请先输入/.test(result.json.error.message), 'prompt translation rejects empty prompt')

// Relay-style Seedream 5.0 Pro aliases must get the 5.x size whitelist too.
result = await call('/image-studio/setup', {
  method: 'POST',
  body: { providerId: 'seedream', model: 'gpt-image-seedream-5-0-pro', size: '2K', ratio: '9:16' },
})
assert(result.status === 200 && result.json.ok === true, 'seedream relay alias setup')
result = await call('/image-studio/status')
const seedreamAlias = result.json.value.providers.find((item) => item.id === 'seedream')
assert(seedreamAlias.sizes.includes('2K') && !seedreamAlias.sizes.includes('4K'), 'seedream 5.x alias excludes 4K')
assert(seedreamAlias.maxReferenceImages === 10, 'seedream 5.x alias caps references at 10')

// Model sniffing uses the saved key and derives /v1/models from the image path.
result = await call('/image-studio/models', { method: 'POST', body: { provider: 'agnes' } })
assert(result.status === 200 && result.json.value.models.some((item) => item.id === 'agnes-image-2.5-flash' && item.imageLike), 'agnes model sniffing returns image models')
result = await call('/image-studio/models', { method: 'POST', body: { provider: 'openai' } })
assert(result.status === 200 && result.json.value.models.some((item) => item.id === 'gpt-image-1.5'), 'openai model sniffing returns gpt-image')
result = await call('/image-studio/models', { method: 'POST', body: { provider: 'grok' } })
assert(result.status === 200 && result.json.value.models.some((item) => item.id === 'grok-imagine-image-2.0'), 'grok model sniffing returns imagine models')
result = await call('/image-studio/models', { method: 'POST', body: { provider: 'openai-compatible' } })
assert(result.status === 200 && result.json.value.models.some((item) => item.id === 'my-image-model'), 'compatible model sniffing works')
result = await call('/image-studio/models', { method: 'POST', body: { provider: 'nope' } })
assert(result.status === 422, 'unknown provider model sniffing is rejected')
result = await call('/image-studio/models', { method: 'POST', body: { provider: 'seedream' } })
assert(result.status === 200 && result.json.value.models.some((item) => item.id === 'doubao-seedream-5-5-261028' && item.imageLike), 'seedream model sniffing returns current image models')
result = await call('/image-studio/models', { method: 'POST', body: { provider: 'nanobanana' } })
assert(result.status === 200 && result.json.value.models.some((item) => item.id === 'gemini-2.5-flash-image' && item.imageLike), 'nanobanana model sniffing returns image models')

// Agnes body + legacy key.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'agnes', prompt: 'a cat', size: '2K', ratio: '16:9' },
})
assert(result.status === 200 && result.json.ok === true, 'agnes generate')
const agnesRequest = requests.findLast((item) => item.provider === 'agnes')
assert(agnesRequest.auth === 'Bearer sk-legacy-1234567890', 'agnes uses only its own key')
assert(JSON.stringify(agnesRequest.body) === JSON.stringify({
  model: 'agnes-image-2.5-flash',
  prompt: 'a cat',
  size: '2K',
  ratio: '16:9',
  return_base64: true,
}), 'agnes body matches canvas contract')

// Async job mode: /generate returns a job id at once and /jobs/<id> carries
// the finished image, so a panel that navigated away still collects it.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'agnes', prompt: 'async cat', size: '2K', ratio: '16:9', async: true },
})
assert(result.status === 200 && result.json.value.status === 'running' && /^job-/.test(result.json.value.id), 'async generate returns a running job')
const jobId = result.json.value.id
result = await call('/image-studio/jobs')
assert(result.status === 200 && result.json.value.active.some((item) => item.id === jobId), 'active job is listed')
let jobState = null
for (let attempt = 0; attempt < 50; attempt += 1) {
  result = await call(`/image-studio/jobs/${encodeURIComponent(jobId)}`)
  assert(result.status === 200, 'job poll succeeds')
  jobState = result.json.value
  if (jobState.status !== 'running') break
  await new Promise((resolve) => setTimeout(resolve, 40))
}
assert(jobState.status === 'done', 'async job finishes')
assert(/^https?:[/][/]/.test(jobState.result.url), 'async job result URL is absolute')
assert(jobState.result.url.startsWith(origin), 'async job result uses the request origin')
const asyncHistory = await call('/image-studio/history')
assert(asyncHistory.json.value.items.some((item) => item.id === jobState.result.id), 'async job is saved to history')
result = await call('/image-studio/jobs/job-does-not-exist')
assert(result.status === 404, 'unknown job is 404')

// OpenAI GPT Image body + key.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'a dog', model: 'gpt-image-1.5', size: '1024x1024', quality: 'high' },
})
assert(result.status === 200 && result.json.ok === true, 'openai generate')
const openaiRequest = requests.findLast((item) => item.provider === 'openai')
assert(openaiRequest.auth === 'Bearer sk-openai-1234567890', 'openai uses its own key')
assert(JSON.stringify(openaiRequest.body) === JSON.stringify({
  model: 'gpt-image-1.5',
  prompt: 'a dog',
  n: 1,
  size: '1024x1024',
  quality: 'high',
  response_format: 'b64_json',
}), 'openai body is standard Images API + inline base64')

// URL replies are downloaded with parallel range requests; relays that reject
// response_format get an automatic retry without it.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'return-url', model: 'gpt-image-1.5', size: '1024x1024' },
})
assert(result.status === 200 && result.json.ok === true, 'url reply downloads the image')
assert(result.json.value.sourceKind === 'url', 'url reply is recorded as url source')
assert(result.json.value.downloadMode === 'range', 'url reply downloads with parallel ranges')
assert(result.json.value.bytes === BIG_PNG.length, 'url reply bytes match the served file')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'reject-b64', model: 'gpt-image-1.5', size: '1024x1024' },
})
assert(result.status === 200 && result.json.ok === true, 'response_format rejection falls back to url/base64 default')
const b64Attempts = requests.filter((item) => item.body && item.body.prompt === 'reject-b64')
assert(b64Attempts.length === 2, 'response_format rejection retried exactly once')
assert(b64Attempts[1].body.response_format === undefined, 'retry drops response_format')
assert(result.json.value.b64Retry === true, 'telemetry records b64Retry when fallback happened')

// Grok body + URL download.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'grok', prompt: 'a fox', model: 'grok-imagine-image-2.0', size: '1K', ratio: '16:9', quality: 'medium' },
})
assert(result.status === 200 && result.json.ok === true, 'grok generate (b64 result decodes)')
const grokRequest = requests.findLast((item) => item.provider === 'grok')
assert(grokRequest.auth === 'Bearer xai-grok-1234567890', 'grok uses its own key')
assert(JSON.stringify(grokRequest.body) === JSON.stringify({
  model: 'grok-imagine-image-2.0',
  prompt: 'a fox',
  n: 1,
  response_format: 'b64_json',
  aspect_ratio: '16:9',
  resolution: '1k',
  quality: 'medium',
}), 'grok body uses aspect_ratio + resolution')

// Seedream 4.0 body: explicit pixel size + inline reference data URLs.
const seedreamReference = `data:image/png;base64,${PNG.toString('base64')}`
result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'seedream',
    prompt: 'a mountain',
    model: 'doubao-seedream-4-0-250828',
    size: '2K',
    ratio: '16:9',
    referenceImages: [seedreamReference],
  },
})
assert(result.status === 200 && result.json.ok === true, 'seedream generate')
const seedreamRequest = requests.findLast((item) => item.provider === 'seedream')
assert(seedreamRequest.auth === 'Bearer seedream-test-key', 'seedream uses its own key')
assert(JSON.stringify(seedreamRequest.body) === JSON.stringify({
  model: 'doubao-seedream-4-0-250828',
  prompt: 'a mountain',
  response_format: 'b64_json',
  watermark: false,
  size: '2848x1600',
  image: [seedreamReference],
}), 'seedream body uses explicit size and image array')

// Seedream 5.5 body: 1.5K tier maps to its own official pixel size.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'seedream',
    prompt: 'a city at dusk',
    model: 'doubao-seedream-5-5-261028',
    size: '1.5K',
    ratio: '16:9',
  },
})
assert(result.status === 200 && result.json.ok === true, 'seedream 5.5 generate')
const seedream55Request = requests.findLast((item) => item.provider === 'seedream')
assert(JSON.stringify(seedream55Request.body) === JSON.stringify({
  model: 'doubao-seedream-5-5-261028',
  prompt: 'a city at dusk',
  response_format: 'b64_json',
  watermark: false,
  size: '2048x1152',
}), 'seedream 5.5 body uses 1.5K pixel mapping')

// Relay-style model IDs should use the 5.x pixel map, not the 4.0 map.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'seedream',
    prompt: 'a relay model',
    model: 'gpt-image-seedream-5-0-pro',
    size: '2K',
    ratio: '9:16',
  },
})
assert(result.status === 200 && result.json.ok === true, 'seedream relay alias generate')
const seedreamAliasRequest = requests.findLast((item) => item.provider === 'seedream')
assert(seedreamAliasRequest.body.size === '1584x2816', 'seedream 5.x alias uses 5.x pixel map')

// Gemini native generateContent body: inlineData parts + imageConfig.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'nanobanana',
    prompt: 'a flower',
    model: 'gemini-2.5-flash-image',
    size: '2K',
    ratio: '16:9',
    referenceImages: [seedreamReference],
  },
})
assert(result.status === 200 && result.json.ok === true, 'nanobanana native generate')
const nanobananaRequest = requests.findLast((item) => item.provider === 'nanobanana')
assert(typeof nanobananaRequest.apiKey === 'string' && nanobananaRequest.apiKey.length > 0, 'nanobanana native uses x-goog-api-key')
assert(JSON.stringify(nanobananaRequest.body) === JSON.stringify({
  contents: [{
    role: 'user',
    parts: [
      { text: 'a flower' },
      { inlineData: { mimeType: 'image/png', data: PNG.toString('base64') } },
    ],
  }],
  generationConfig: {
    responseModalities: ['TEXT', 'IMAGE'],
    imageConfig: { aspectRatio: '16:9', imageSize: '2K' },
  },
}), 'nanobanana native body uses generateContent parts and imageConfig')

// Nano Banana can also be exposed by relays through OpenAI Images protocol.
result = await call('/image-studio/setup', {
  method: 'POST',
  body: {
    providerId: 'nanobanana',
    apiKey: 'nanobanana-test-key',
    baseUrl: `http://127.0.0.1:${port}/nanobanana-openai`,
    schema: 'openai',
    endpointPath: '/v1/images/generations',
    model: 'gemini-2.5-flash-image',
    size: '1K',
    ratio: '1:1',
  },
})
assert(result.status === 200 && result.json.ok === true, 'nanobanana openai schema saves')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'nanobanana',
    prompt: 'a car',
    model: 'gemini-2.5-flash-image',
    size: '1K',
    ratio: '1:1',
  },
})
assert(result.status === 200 && result.json.ok === true, 'nanobanana openai generate')
const nanobananaOpenAiRequest = requests.findLast((item) => item.provider === 'nanobanana-openai')
assert(nanobananaOpenAiRequest.body.model === 'gemini-2.5-flash-image', 'nanobanana openai uses model')
assert(nanobananaOpenAiRequest.body.prompt === 'a car', 'nanobanana openai uses prompt')
assert(nanobananaOpenAiRequest.body.n === 1, 'nanobanana openai uses images n=1')
assert(nanobananaOpenAiRequest.body.size === '1024x1024', 'nanobanana openai maps 1K 1:1 size')
assert(nanobananaOpenAiRequest.body.image_size === '1K', 'nanobanana openai sends the Gemini image_size tier')
assert(nanobananaOpenAiRequest.body.aspect_ratio === '1:1', 'nanobanana openai sends the Gemini aspect_ratio')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'nanobanana',
    prompt: 'a 2k cover',
    model: 'gemini-nano-banana-3-image',
    size: '2K',
    ratio: '16:9',
  },
})
assert(result.status === 200 && result.json.ok === true, 'nanobanana 3 openai generate')
const nanobanana3Request = requests.findLast((item) => item.provider === 'nanobanana-openai')
assert(nanobanana3Request.body.size === '2048x1152', 'nanobanana 3 maps 2K 16:9 pixel size')
assert(nanobanana3Request.body.image_size === '2K', 'nanobanana 3 sends 2K image_size')
assert(nanobanana3Request.body.aspect_ratio === '16:9', 'nanobanana 3 sends 16:9 aspect_ratio')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'nanobanana',
    prompt: 'layer merge keeps the stored pixel size',
    model: 'gemini-nano-banana-3-image',
    size: '2048x1152',
    ratio: '16:9',
  },
})
assert(result.status === 200 && result.json.ok === true, 'layer pixel size generate succeeds')
const layerPixelSizeRequest = requests.findLast((item) => item.provider === 'nanobanana-openai')
assert(layerPixelSizeRequest.body.size === '2048x1152', 'layer pixel size keeps 2048x1152')
assert(layerPixelSizeRequest.body.image_size === '2K', 'layer pixel size recovers the 2K tier')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'nanobanana',
    prompt: 'multi-layer decomposition',
    model: 'gemini-nano-banana-3-image',
    size: '2K',
    ratio: '16:9',
  },
})
assert(result.status === 200 && result.json.ok === true, 'nanobanana 3 multi-layer generate')
assert(Array.isArray(result.json.value.layers) && result.json.value.layers.length === 3, 'multi-layer result keeps every data item')
assert(result.json.value.layerCount === 3 && result.json.value.layerGroup === true, 'multi-layer result exposes layer metadata')
assert(result.json.value.layers[0].url !== result.json.value.layers[1].url, 'multi-layer files have distinct urls')
const multiLayerItem = result.json.value
const multiLayerHistory = await call('/image-studio/history')
const multiLayerHistoryItem = multiLayerHistory.json.value.items.find((item) => item.id === multiLayerItem.id)
assert(multiLayerHistoryItem && multiLayerHistoryItem.layerCount === 3, 'multi-layer history keeps every layer')

// Editing one layer must replace only that layer and keep the multi-layer group.
const originalLayerOneId = multiLayerItem.layers[1].id
result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'nanobanana',
    prompt: 'replace selected layer',
    model: 'gemini-nano-banana-3-image',
    size: '2K',
    ratio: '16:9',
    referenceImages: [seedreamReference],
    outputFormat: 'png',
    layerMode: 'single',
    layerGroupId: multiLayerItem.id,
    layerIndex: 1,
  },
})
assert(result.status === 200 && result.json.ok === true, 'single-layer edit generates one replacement PNG')
const replacedLayerItem = result.json.value
assert(replacedLayerItem.layerCount === 3 && replacedLayerItem.layerGroup === true, 'single-layer edit keeps the layer group')
assert(replacedLayerItem.layers[1].id !== originalLayerOneId, 'single-layer edit replaces the selected layer file')
assert(replacedLayerItem.layers[0].id === multiLayerItem.layers[0].id, 'single-layer edit keeps the background layer')
const replacedHistory = await call('/image-studio/history')
const replacedHistoryItem = replacedHistory.json.value.items.find((item) => item.id === replacedLayerItem.id)
assert(replacedHistoryItem && replacedHistoryItem.layerCount === 3, 'single-layer edit persists updated group')
result = await call(`/image-studio/history/${encodeURIComponent(replacedLayerItem.layers[1].id)}`, { method: 'DELETE' })
assert(result.status === 200 && result.json.value.groupId === multiLayerItem.id, 'deleting one layer targets its layer group')
const afterLayerDelete = await call('/image-studio/history')
const afterLayerDeleteItem = afterLayerDelete.json.value.items.find((item) => item.id === multiLayerItem.id || (item.layers || []).some((layer) => layer.id === multiLayerItem.id))
assert(afterLayerDeleteItem && afterLayerDeleteItem.layerCount === 2, 'deleting one layer keeps the remaining layer group')
result = await call(`/image-studio/history/${encodeURIComponent(afterLayerDeleteItem.id)}`, { method: 'DELETE' })
assert(result.status === 200, 'multi-layer cleanup')

// Custom OpenAI-compatible body + key.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai-compatible', prompt: 'a bird', model: 'my-image-model', size: '1024x1024' },
})
assert(result.status === 200 && result.json.ok === true, 'openai-compatible generate')
const customRequest = requests.findLast((item) => item.provider === 'custom')
assert(customRequest.auth === 'Bearer sk-compat-1234567890', 'custom provider uses its own key')
assert(JSON.stringify(customRequest.body) === JSON.stringify({
  model: 'my-image-model',
  prompt: 'a bird',
  n: 1,
  size: '1024x1024',
  response_format: 'b64_json',
}), 'custom body asks for inline base64, no auto quality')

// Seed returned by a local gateway is kept on the result/history record.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai-compatible', prompt: 'a seeded bird -seed 123456', model: 'my-image-model', size: '1024x1024' },
})
assert(result.status === 200 && result.json.ok === true && result.json.value.seed === 123456, 'compatible generation preserves returned seed')
const seededHistory = await call('/image-studio/history')
assert(seededHistory.status === 200 && seededHistory.json.value.items.some((item) => item.seed === 123456), 'history keeps returned seed')

// /image is a model-facing tool; request parsing and same-conversation editing.
const toolDef = tools.find((item) => item.name === 'image_studio_generate')
assert(toolDef !== undefined, 'image_studio_generate tool registered')
assert(toolDef.parameters.properties.request !== undefined, 'tool accepts the exact /image request')
assert(typeof toolDef.output.render === 'function', 'tool renders its markdown result')

const shortGpt = await executeImageTool({}, { request: '/image gpt 2k 16:9 a rabbit' })
assert(shortGpt.markdown.includes('OpenAI'), 'tool shorthand gpt reports the provider')
const shortGptRequest = requests.findLast((item) => item.provider === 'openai')
assert(shortGptRequest.body.prompt === 'a rabbit', 'tool shorthand keeps the prompt')
assert(shortGptRequest.body.size === '1536x1024', 'tool gpt 2k 16:9 maps to a 2K-ish landscape GPT size')

const shortGrok = await executeImageTool({}, { request: '/image grok 2k 9:16 a fox' })
assert(shortGrok.markdown.includes('Grok Image'), 'tool shorthand grok reports the provider')
const shortGrokRequest = requests.findLast((item) => item.provider === 'grok')
assert(shortGrokRequest.body.resolution === '2k', 'tool grok 2k keeps the native 2K tier')
assert(shortGrokRequest.body.aspect_ratio === '9:16', 'tool grok 9:16 keeps the ratio')

const shortAgnes = await executeImageTool({}, { request: '/image agnes 1k 1:1 a cat' })
assert(shortAgnes.markdown.includes('Agnes'), 'tool shorthand agnes succeeds')
const shortAgnesRequest = requests.findLast((item) => item.provider === 'agnes')
assert(shortAgnesRequest.body.size === '1K' && shortAgnesRequest.body.ratio === '1:1', 'tool agnes shorthand keeps tier + ratio')

const shortDefault = await executeImageTool({}, { request: '/image 2k 16:9 a default cat' })
assert(shortDefault.markdown.includes('已生成图片'), 'tool shorthand without provider uses the default')

const explicitGrok = await executeImageTool({}, { request: '/image --provider grok --size 2K --ratio 1:1 --quality low a whale' })
assert(explicitGrok.markdown.includes('Grok Image'), 'tool succeeds with --provider')
assert(requests.findLast((item) => item.provider === 'grok').body.prompt === 'a whale', 'tool parses the prompt')
assert(requests.findLast((item) => item.provider === 'grok').body.resolution === '2k', 'tool parses --size')
assert(requests.findLast((item) => item.provider === 'grok').body.aspect_ratio === '1:1', 'tool parses --ratio')

// Same-conversation tool calls: first is text-to-image, next auto-edits, fresh resets.
const toolSession = { id: 'smoke-tool-session' }
const firstConversation = await executeImageTool({}, { request: '/image agnes 1k 1:1 a cat' }, { agent: { session: toolSession } })
assert(firstConversation.referenceCount === 0, 'first tool call is text-to-image')
const secondConversation = await executeImageTool({}, { request: '/image make it blue' }, { agent: { session: toolSession } })
assert(secondConversation.referenceCount === 1 && secondConversation.markdown.includes('基于 1 张参考图'), 'follow-up tool call auto-edits the last image')
const secondConversationRequest = requests.findLast((item) => item.provider === 'agnes')
assert(secondConversationRequest.body.extra_body && secondConversationRequest.body.extra_body.image.length === 1, 'follow-up tool sends the previous image as reference')
const freshConversation = await executeImageTool({}, { request: '/image --new agnes 1k 1:1 a dog' }, { agent: { session: toolSession } })
assert(freshConversation.referenceCount === 0, '--new resets to text-to-image')
const freshConversationRequest = requests.findLast((item) => item.provider === 'agnes')
assert(!freshConversationRequest.body.extra_body, '--new does not send a reference')

// Image-to-image: Agnes JSON extra_body / OpenAI multipart / Grok JSON edits.
result = await call('/image-studio/setup', {
  method: 'POST',
  body: { providerId: 'openai', apiKey: 'sk-openai-1234567890' },
})
assert(result.status === 200, 'openai key restored for img2img tests')
const reference = `data:image/png;base64,${PNG.toString('base64')}`

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'agnes', prompt: 'paint it blue', size: '2K', ratio: '1:1', referenceImages: [reference] },
})
assert(result.status === 200 && result.json.ok === true, 'agnes img2img succeeds')
const agnesEdit = requests.findLast((item) => item.provider === 'agnes' && item.path.includes('/generations'))
assert(Array.isArray(agnesEdit.body.extra_body.image) && agnesEdit.body.extra_body.image[0] === reference, 'agnes sends extra_body.image')
assert(result.json.value.referenceCount === 1, 'agnes record counts the reference')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'edit this apple', model: 'gpt-image-1.5', size: '1024x1024', quality: 'high', referenceImages: [reference] },
})
assert(result.status === 200 && result.json.ok === true, 'openai img2img succeeds')
const openaiEdit = requests.findLast((item) => item.provider === 'openai')
assert(openaiEdit.path.endsWith('/v1/images/edits'), 'openai uses images/edits')
assert(/multipart\/form-data/i.test(openaiEdit.contentType), 'openai sends multipart/form-data')
assert(openaiEdit.raw.includes('name="prompt"') && openaiEdit.raw.includes('edit this apple'), 'openai multipart carries the prompt')
assert(openaiEdit.raw.includes('name="image"') && openaiEdit.raw.includes('filename="reference-1.png"'), 'openai multipart carries the reference file')

// Native mask: the transparent PNG must be a separate `mask` multipart field.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'repaint the masked area', model: 'gpt-image-1.5', size: '1024x1024', referenceImages: [reference], referenceMasks: [{ index: 0, dataUrl: reference }] },
})
assert(result.status === 200 && result.json.ok === true, 'openai mask edit succeeds')
const openaiMaskEdit = requests.findLast((item) => item.provider === 'openai')
assert(openaiMaskEdit.path.endsWith('/v1/images/edits'), 'openai mask uses images/edits')
assert((openaiMaskEdit.raw.match(/name="image"/g) || []).length === 1, 'openai mask keeps one image field')
assert((openaiMaskEdit.raw.match(/name="mask"/g) || []).length === 1, 'openai mask sends one mask field')
assert(openaiMaskEdit.raw.includes('filename="mask-1.png"'), 'openai mask names the mask file')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'grok', prompt: 'make it night', size: '2K', ratio: '16:9', quality: 'low', referenceImages: [reference] },
})
assert(result.status === 200 && result.json.ok === true, 'grok img2img succeeds')
const grokEdit = requests.findLast((item) => item.provider === 'grok')
assert(grokEdit.path.endsWith('/v1/images/edits'), 'grok uses images/edits')
assert(Array.isArray(grokEdit.body.images) && grokEdit.body.images[0] === reference, 'grok sends images[]')
assert(grokEdit.body.aspect_ratio === '16:9' && grokEdit.body.resolution === '2k', 'grok edit keeps ratio/resolution')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai-compatible', prompt: 'custom edit', model: 'my-image-model', size: '1024x1024', referenceImages: [reference] },
})
assert(result.status === 200 && result.json.ok === true, 'custom img2img succeeds')
const customEdit = requests.findLast((item) => item.provider === 'custom')
assert(customEdit.path.endsWith('/v1/images/edits'), 'custom uses images/edits')
assert(/multipart\/form-data/i.test(customEdit.contentType), 'custom sends multipart/form-data')

// Multiple reference images: up to five, provider-specific carriers.
const twoReferences = [reference, reference]
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'agnes', prompt: 'combine both references', size: '2K', ratio: '1:1', referenceImages: twoReferences },
})
assert(result.status === 200 && result.json.value.referenceCount === 2, 'agnes accepts two references')
const agnesMulti = requests.findLast((item) => item.provider === 'agnes' && item.path.includes('/generations'))
assert(agnesMulti.body.extra_body.image.length === 2, 'agnes sends both reference images')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'combine both references', model: 'gpt-image-1.5', size: '1024x1024', referenceImages: twoReferences },
})
assert(result.status === 200 && result.json.value.referenceCount === 2, 'openai accepts two references')
const openaiMulti = requests.findLast((item) => item.provider === 'openai')
assert((openaiMulti.raw.match(/name="image"/g) || []).length === 2, 'openai multipart repeats the image field')
assert(openaiMulti.raw.includes('filename="reference-2.png"'), 'openai multipart names the second reference')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'grok', prompt: 'combine both references', size: '2K', ratio: '16:9', referenceImages: twoReferences },
})
assert(result.status === 200 && result.json.value.referenceCount === 2, 'grok accepts two references')
const grokMulti = requests.findLast((item) => item.provider === 'grok')
assert(grokMulti.body.images.length === 2, 'grok sends both images[] entries')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'x', model: 'gpt-image-1.5', referenceImages: twoReferences, referenceMasks: [{ index: 1, dataUrl: reference }] },
})
assert(result.status === 422 && /第一张参考图/.test(result.json.error.message), 'mask on a non-first reference is rejected')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'agnes', prompt: 'x', referenceImages: Array.from({ length: 6 }, () => reference) },
})
assert(result.status === 422 && /最多 5 张/.test(result.json.error.message), 'more than five references is rejected')


result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'x', model: 'dall-e-3', referenceImages: [reference] },
})
assert(result.status === 422 && /DALL·E 3/.test(result.json.error.message), 'DALL-E 3 reference is rejected clearly')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'agnes', prompt: 'x', referenceImages: ['not-an-image'] },
})
assert(result.status === 422 && /参考图/.test(result.json.error.message), 'invalid reference is rejected clearly')

result = await call('/image-studio/history')
assert(result.json.value.items.some((item) => item.referenceCount >= 1), 'history records reference count')

// Prompt library: source metadata is static, unknown sources are rejected.
let promptCheck = await call('/image-studio/storyboard/prompts')
assert(promptCheck.status === 200 && promptCheck.json.value.groups.length === 3 && promptCheck.json.value.items.length === 15, 'storyboard prompt catalog exposes selected prompts')
assert(promptCheck.json.value.items.some((item) => item.id === 'multiCameraGrid' && item.group === 'storyboard' && item.prompt.includes('3x3')), 'storyboard prompt data is complete')
assert(promptCheck.json.value.items.every((item) => typeof item.prompt === 'string' && item.prompt.length > 10 && !item.prompt.includes('{{')), 'storyboard prompts have no unresolved placeholders')

promptCheck = await call('/image-studio/prompts/sources')
assert(promptCheck.status === 200 && promptCheck.json.value.length >= 3, 'prompt sources are listed')
assert(promptCheck.json.value.some((item) => item.id === 'upma' && /UPMA/.test(item.label)), 'UPMA prompt source is listed')
assert(promptCheck.json.value.some((item) => item.id === 'navxd' && item.filters.styles.length > 1), 'prompt source exposes its filters')
assert(promptCheck.json.value.some((item) => item.id === 'comfyui' && item.author === '黑鹤'), 'ComfyUI prompt source is credited')
assert(promptCheck.json.value.some((item) => item.id === 'handraw' && item.label === '手绘风格库'), 'handraw prompt source is always listed')
assert(promptCheck.json.value.some((item) => item.id === 'motuart' && item.label === '墨图 AI' && item.filters.categories.length === 15), 'Motuart prompt source is listed')
promptCheck = await call('/image-studio/prompts/catalog?source=unknown')
assert(promptCheck.status === 422, 'unknown prompt source is rejected')
promptCheck = await call('/image-studio/prompts/catalog?source=handraw&page=1')
assert(promptCheck.status === 200 && promptCheck.json.value.total === 0 && promptCheck.json.value.empty === true, 'handraw prompt page shows an empty import state before pack import')

promptCheck = await call('/image-studio/prompts/catalog?source=comfyui&page=1')
assert(promptCheck.status === 200 && promptCheck.json.value.total === 3946 && promptCheck.json.value.items.length === 24 && promptCheck.json.value.filters.sections.length === 3 && promptCheck.json.value.filters.sections[1][1] === '风格' && promptCheck.json.value.filters.sections[2][1] === '情绪卡', 'ComfyUI style catalog exposes all styles')
assert(promptCheck.json.value.filters.categories.length === 22, 'ComfyUI categories preserve the original 21 optional-styles categories')
assert(promptCheck.json.value.items[0].prompt.includes('Style:') && promptCheck.json.value.items[0].image.startsWith('comfyui://thumbs/'), 'ComfyUI style records keep prompts and thumbnails')
promptCheck = await call('/image-studio/prompts/catalog?source=comfyui&section=base&page=1')
assert(promptCheck.status === 200 && promptCheck.json.value.total === 397 && promptCheck.json.value.filters.sections.length === 3 && promptCheck.json.value.filters.categories.length === 11, 'ComfyUI base section has its own category tags')
promptCheck = await call('/image-studio/prompts/catalog?source=comfyui&section=moodboard&page=1')
assert(promptCheck.status === 200 && promptCheck.json.value.total === 3549 && promptCheck.json.value.filters.categories.length === 15, 'ComfyUI moodboard section has its own category tags')
const comfyImage = await fetch(`${origin}/image-studio/prompts/image?source=comfyui&url=${encodeURIComponent(promptCheck.json.value.items[0].image)}`)
assert(comfyImage.status === 200 && comfyImage.headers.get('content-type') === 'image/webp', 'ComfyUI prompt image proxy serves webp')
promptCheck = await call('/image-studio/prompts/catalog?source=motuart&page=1')
assert(promptCheck.status === 200 && promptCheck.json.value.total === 1104 && promptCheck.json.value.items.length === 24 && promptCheck.json.value.filters.categories.length === 15, 'Motuart prompt catalog exposes all prompts')
assert(promptCheck.json.value.items[0].image.startsWith('https://api.motuart.com/api/v1/static/prompts/'), 'Motuart prompt records keep remote images')
promptCheck = await call('/image-studio/prompts/catalog?source=motuart&category=avatar&page=1')
assert(promptCheck.status === 200 && promptCheck.json.value.total === 96, 'Motuart category filter narrows the catalog')

// Reference gallery: host proxies the index and images, path-restricted.
let galleryCheck = await call('/image-studio/gallery/catalog?library=pose')
assert(galleryCheck.status === 200 && galleryCheck.json.value.items.length === 1, 'gallery catalog normalizes records')
const galleryItem = galleryCheck.json.value.items[0]
assert(galleryItem.title === '测试站姿' && galleryItem.thumb === 'thumbs/pose-1.png', 'gallery keeps the chinese title and thumb path')
const galleryImage = await fetch(`${origin}/image-studio/gallery/image?path=${encodeURIComponent(galleryItem.thumb)}`)
assert(galleryImage.status === 200 && galleryImage.headers.get('content-type') === 'image/png', 'gallery image proxy serves bytes')
assert(galleryImage.headers.get('x-image-studio-cache') === 'miss', 'first gallery thumb fetch populates disk cache')
const galleryImageCached = await fetch(`${origin}/image-studio/gallery/image?path=${encodeURIComponent(galleryItem.thumb)}`)
assert(galleryImageCached.status === 200 && galleryImageCached.headers.get('x-image-studio-cache') === 'hit', 'second gallery thumb fetch hits disk cache')
const galleryEtag = galleryImageCached.headers.get('etag')
assert(Boolean(galleryEtag), 'cached blob exposes an ETag')
const galleryNotModified = await fetch(`${origin}/image-studio/gallery/image?path=${encodeURIComponent(galleryItem.thumb)}`, {
  headers: { 'If-None-Match': galleryEtag },
})
assert(galleryNotModified.status === 304, 'If-None-Match returns 304 from disk cache')
galleryCheck = await call('/image-studio/gallery/reference', { method: 'POST', body: { path: 'thumbs/pose-1.png' } })
assert(galleryCheck.status === 200 && /^data:image\/png;base64,/.test(galleryCheck.json.value.dataUrl), 'gallery reference import returns a data url')
assert(galleryCheck.json.value.cacheHit === true, 'gallery reference reuses cached thumb blob')
galleryCheck = await call('/image-studio/gallery/reference', { method: 'POST', body: { path: 'img/pose-1.png', fallbackPath: 'thumbs/pose-1.png' } })
assert(galleryCheck.status === 200 && galleryCheck.json.value.path === 'img/pose-1.png', 'gallery reference prefers the full image')
const cacheStatus = await call('/image-studio/cache/status')
assert(cacheStatus.status === 200 && cacheStatus.json.value.thumbCount >= 1 && cacheStatus.json.value.fullCount >= 1, 'cache status reports tiered thumb + full counts')
assert(cacheStatus.json.value.metaFiles >= 1, 'cache status reports persisted metadata')
const cacheCleared = await call('/image-studio/cache/clear', { method: 'POST', body: { scope: 'images' } })
assert(cacheCleared.status === 200 && cacheCleared.json.value.blobBytes === 0, 'clearing image cache empties blob ledger')
galleryCheck = await call('/image-studio/gallery/catalog?library=nope')
assert(galleryCheck.status === 422, 'unknown gallery library is rejected')
const galleryTraversal = await fetch(`${origin}/image-studio/gallery/image?path=${encodeURIComponent('../secret.png')}`)
assert(galleryTraversal.status === 404, 'gallery image refuses traversal')

// Offline resource packs: manifest import, prompt/gallery catalogs, local image serving.
const offlineRoot = path.join(process.env.DSH_HOME, 'offline-fixture')
await fs.mkdir(path.join(offlineRoot, 'img'), { recursive: true })
await fs.writeFile(path.join(offlineRoot, 'img', 'prompt-1.png'), PNG)
await fs.writeFile(path.join(offlineRoot, 'img', 'pose-1.png'), PNG)
await fs.writeFile(path.join(offlineRoot, 'prompts.json'), JSON.stringify({
  id: 'demo-prompts',
  label: '演示提示词包',
  home: 'https://example.com/prompts',
  items: [
    { id: 'p1', section: 'styles', title: '测试提示词', prompt: '一只戴帽子的测试猫', image: 'img/prompt-1.png', category: '测试分类', styles: ['扁平插画'], scenes: ['室内'] },
    { id: 'p2', section: 'layouts', title: '测试版式', prompt: '一张规则网格版式', image: 'img/prompt-1.png', category: '版式分类', styles: ['网格'] },
    { id: 'bad', title: '坏数据', prompt: '不能读取', image: '../secret.png' },
  ],
}))
await fs.writeFile(path.join(offlineRoot, 'gallery.json'), JSON.stringify({
  id: 'demo-gallery',
  label: '演示参考图包',
  items: [
    { id: 'g1', title: '测试姿势', thumb: 'img/pose-1.png', full: 'img/pose-1.png', category: '站姿', group: '测试系' },
  ],
}))
promptCheck = await call('/image-studio/offline/import', {
  method: 'POST',
  body: { kind: 'prompts', manifestPath: path.join(offlineRoot, 'prompts.json') },
})
assert(promptCheck.status === 200 && promptCheck.json.value.pack.itemCount === 2, 'offline prompt pack imports and skips unsafe assets')
promptCheck = await call('/image-studio/offline/import', {
  method: 'POST',
  body: {
    kind: 'gallery',
    baseDir: offlineRoot,
    manifest: { id: 'demo-gallery', label: '演示参考图包', items: [{ id: 'g1', title: '测试姿势', thumb: 'img/pose-1.png', full: 'img/pose-1.png', category: '站姿', group: '测试系' }] },
  },
})
assert(promptCheck.status === 200 && promptCheck.json.value.pack.itemCount === 1, 'offline gallery pack imports from direct manifest')
promptCheck = await call('/image-studio/offline/packs')
assert(promptCheck.status === 200 && promptCheck.json.value.prompts.length === 1 && promptCheck.json.value.gallery.length === 1, 'offline packs are listed by kind')
promptCheck = await call('/image-studio/prompts/sources')
assert(promptCheck.json.value.some((item) => item.id === 'offline:demo-prompts' && item.offline === true && item.itemCount === 2 && item.filters.sections.some(([value]) => value === 'styles')), 'offline prompt source is exposed with sections')
promptCheck = await call('/image-studio/prompts/catalog?source=offline%3Ademo-prompts&section=styles')
assert(promptCheck.status === 200 && promptCheck.json.value.items[0].prompt === '一只戴帽子的测试猫', 'offline prompt catalog returns normalized items')
assert(promptCheck.json.value.items[0].section === 'styles', 'offline prompt keeps section')
assert(!promptCheck.json.value.filters.categories.some(([value]) => value === '版式分类'), 'prompt filter options are scoped to the selected section')
const layoutCatalog = await call('/image-studio/prompts/catalog?source=offline%3Ademo-prompts&section=layouts')
assert(layoutCatalog.status === 200 && layoutCatalog.json.value.total === 1 && layoutCatalog.json.value.items[0].id === 'p2', 'layout section returns only layout items')
assert(layoutCatalog.json.value.filters.categories.some(([value]) => value === '版式分类'), 'layout section exposes layout categories')
assert(/^offline:\/\/demo-prompts\//.test(promptCheck.json.value.items[0].image), 'offline prompt keeps a confined image reference')
const offlinePromptImage = await fetch(`${origin}/image-studio/prompts/image?source=${encodeURIComponent('offline:demo-prompts')}&url=${encodeURIComponent(promptCheck.json.value.items[0].image)}`)
assert(offlinePromptImage.status === 200 && offlinePromptImage.headers.get('content-type') === 'image/png', 'offline prompt image is served from disk')

// A `comfyui` pack must populate the existing ComfyUI page, not create a second source.
await fs.writeFile(path.join(offlineRoot, 'comfyui.json'), JSON.stringify({
  id: 'comfyui',
  label: 'ComfyUI 测试包',
  items: [{ id: 'c1', section: '风格', title: '测试风格', prompt: '测试风格提示词', image: 'img/prompt-1.png', category: '测试分类' }],
}))
promptCheck = await call('/image-studio/offline/import', {
  method: 'POST',
  body: { kind: 'prompts', manifestPath: path.join(offlineRoot, 'comfyui.json') },
})
assert(promptCheck.status === 200 && promptCheck.json.value.pack.itemCount === 1, 'ComfyUI pack imports into the shared ComfyUI page')
promptCheck = await call('/image-studio/prompts/sources')
assert(!promptCheck.json.value.some((item) => item.id === 'offline:comfyui'), 'ComfyUI pack does not create a second prompt source')
promptCheck = await call('/image-studio/prompts/catalog?source=comfyui&page=1')
assert(promptCheck.status === 200 && promptCheck.json.value.total === 1 && promptCheck.json.value.items[0].prompt === '测试风格提示词', 'ComfyUI catalog reads the imported pack')
const comfyOfflineImage = await fetch(`${origin}/image-studio/prompts/image?source=comfyui&url=${encodeURIComponent(promptCheck.json.value.items[0].image)}`)
assert(comfyOfflineImage.status === 200 && comfyOfflineImage.headers.get('content-type') === 'image/png', 'ComfyUI pack image is served from disk')
promptCheck = await call('/image-studio/offline/remove', { method: 'POST', body: { kind: 'prompts', id: 'comfyui' } })
assert(promptCheck.status === 200 && promptCheck.json.value.removed === true, 'ComfyUI pack removes after test')
promptCheck = await call('/image-studio/gallery/libraries')
assert(promptCheck.status === 200 && promptCheck.json.value.some((item) => item.id === 'offline:demo-gallery' && item.itemCount === 1), 'offline gallery library is exposed')
promptCheck = await call('/image-studio/gallery/catalog?library=offline%3Ademo-gallery')
assert(promptCheck.status === 200 && promptCheck.json.value.items[0].title === '测试姿势', 'offline gallery catalog returns items')
const offlineGalleryImage = await fetch(`${origin}/image-studio/gallery/image?path=${encodeURIComponent('offline://demo-gallery/img/pose-1.png')}`)
assert(offlineGalleryImage.status === 200 && offlineGalleryImage.headers.get('content-type') === 'image/png', 'offline gallery image is served from disk')
const offlineFile = await fetch(`${origin}/image-studio/offline/file?kind=gallery&pack=demo-gallery&path=${encodeURIComponent('img/pose-1.png')}`)
assert(offlineFile.status === 200 && offlineFile.headers.get('content-type') === 'image/png', 'offline file route serves pack assets')
promptCheck = await call('/image-studio/gallery/reference', { method: 'POST', body: { path: 'offline://demo-gallery/img/pose-1.png' } })
assert(promptCheck.status === 200 && /^data:image\/png;base64,/.test(promptCheck.json.value.dataUrl), 'offline gallery image can be added as a reference')
promptCheck = await call('/image-studio/offline/remove', { method: 'POST', body: { kind: 'prompts', id: 'demo-prompts' } })
assert(promptCheck.status === 200 && promptCheck.json.value.removed === true, 'offline prompt pack removes')
promptCheck = await call('/image-studio/offline/remove', { method: 'POST', body: { kind: 'gallery', id: 'demo-gallery' } })
assert(promptCheck.status === 200 && promptCheck.json.value.removed === true, 'offline gallery pack removes')
await fs.writeFile(path.join(offlineRoot, 'demo-prompts.zip'), SMALL_ZIP)
promptCheck = await call('/image-studio/offline/import', {
  method: 'POST',
  body: { kind: 'prompts', manifestPath: path.join(offlineRoot, 'demo-prompts.zip') },
})
assert(promptCheck.status === 200 && promptCheck.json.value.pack.itemCount === 1, 'offline prompt pack imports from zip')
promptCheck = await call('/image-studio/prompts/catalog?source=offline%3Azip-prompts&section=styles')
assert(promptCheck.status === 200 && promptCheck.json.value.total === 1 && promptCheck.json.value.items[0].section === 'styles', 'zip pack section filter works')
promptCheck = await call('/image-studio/offline/pull', { method: 'POST', body: { kind: 'prompts', url: 'http://example.com/demo.zip' } })
assert(promptCheck.status === 422, 'offline pull rejects non-https urls')
promptCheck = await call('/image-studio/offline/remove', { method: 'POST', body: { kind: 'prompts', id: 'zip-prompts' } })
assert(promptCheck.status === 200 && promptCheck.json.value.removed === true, 'zip prompt pack removes')

// File route + delete from history/disk.
const historyItem = result.json.value.items[0]
assert(/^https?:[/][/]/.test(historyItem.url), 'history image URL is absolute')
assert(historyItem.url.startsWith(origin), 'history image URL uses the request origin')
const historyUrl = new URL(historyItem.url, origin)
const historyDownloadUrl = new URL(historyUrl)
historyDownloadUrl.searchParams.set('download', '1')
const historyFile = await fetch(historyUrl)
assert(historyFile.status === 200 && historyFile.headers.get('content-type') === 'image/png', 'file route serves PNG')
assert(historyFile.headers.get('access-control-allow-origin') === '*', 'file route allows cross-origin image fetch')
const historyDownload = await fetch(historyDownloadUrl)
assert(historyDownload.status === 200 && /attachment/.test(historyDownload.headers.get('content-disposition') || ''), 'download route sends an attachment')
result = await call(`/image-studio/history/${encodeURIComponent(historyItem.id)}`, { method: 'DELETE' })
assert(result.status === 200 && result.json.value.deleted === true, 'delete removes the history item')
const deletedFile = await fetch(historyUrl)
assert(deletedFile.status === 404, 'delete removes the image file')
result = await call('/image-studio/history')
assert(!result.json.value.items.some((item) => item.id === historyItem.id), 'deleted item is gone from history')

// Batch delete keeps history.json and the files on disk in sync.
result = await call('/image-studio/history')
const batchItems = result.json.value.items.slice(0, 2)
assert(batchItems.length === 2, 'history has enough items for batch delete')
const batchIds = batchItems.map((item) => item.id)
result = await call('/image-studio/history/delete', { method: 'POST', body: { ids: batchIds } })
assert(result.status === 200 && result.json.value.deleted === 2, 'batch delete removes multiple history items')
result = await call('/image-studio/history')
assert(batchIds.every((id) => !result.json.value.items.some((item) => item.id === id)), 'batch deleted items are gone from history')
for (const id of batchIds) {
  const fileResponse = await fetch(new URL(`/image-studio/files/${encodeURIComponent(id)}`, origin))
  assert(fileResponse.status === 404, 'batch delete removes each image file')
}

// History is intentionally unbounded: generate enough records to cross the old 80-item cap.
for (let i = 0; i < 82; i += 1) {
  const generated = await call('/image-studio/generate', {
    method: 'POST',
    body: { provider: 'openai', prompt: `history retention ${i}`, model: 'gpt-image-1.5', size: '1K' },
  })
  assert(generated.status === 200, `history retention generation ${i} succeeds`)
}
result = await call('/image-studio/history')
assert(result.json.value.items.length > 80, 'history retains more than the old 80-item limit')

// Selected models persist and drive the panel list; a custom GPT model exposes 4K + ratio.
result = await call('/image-studio/setup', {
  method: 'POST',
  body: {
    providerId: 'openai',
    model: 'gpt-image-2.5-sunburst',
    models: ['gpt-image-2.5-sunburst', 'gpt-image-1.5'],
    size: '4K',
    ratio: '1:1',
  },
})
assert(result.status === 200, 'setup saves selected models')
const customized = result.json.value.providers.find((item) => item.id === 'openai')
assert(JSON.stringify(customized.models) === JSON.stringify(['gpt-image-2.6-sunburst', 'gpt-image-2.5-sunburst', 'gpt-image-1.5']), 'selected models plus the newest default are exposed')
assert(customized.size === '4K', 'custom GPT model exposes the 4K tier')
assert(customized.supportsRatio === true, 'custom GPT model supports ratio')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', model: 'gpt-image-2.5-sunburst', prompt: 'a 4k cover', size: '4K', ratio: '16:9' },
})
assert(result.status === 200, 'custom GPT 4K generation succeeds')
assert(requests.findLast((item) => item.provider === 'openai').body.size === '3840x2160', '4K + 16:9 maps to 3840x2160')

assert(result.json.value.size === '3840x2160', 'result records the computed pixel size')
// A compatible endpoint follows the schema chosen for it.
result = await call('/image-studio/setup', {
  method: 'POST',
  body: { providerId: 'openai-compatible', schema: 'minimax', model: 'MiniMax-H3-Image' },
})
assert(result.status === 200, 'compatible schema saves')
let compat = result.json.value.providers.find((item) => item.id === 'openai-compatible')
assert(compat.kind === 'minimax' && compat.maxReferenceImages === 16, 'compatible minimax exposes minimax capabilities')
assert(compat.supportsQuality === false && compat.sizes.includes('4K'), 'compatible minimax sizes and quality follow the schema')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai-compatible', prompt: 'schema payload', model: 'MiniMax-H3-Image', size: '2K', ratio: '16:9' },
})
assert(result.status === 200, 'compatible minimax generation succeeds')
const compatBody = requests.findLast((item) => item.provider === 'custom').body
assert(compatBody.area === '2K' && compatBody.aspect_ratio === '16:9' && compatBody.size === 'auto', 'compatible minimax uses the minimax payload')

// Qwen Image 2.1 has its own white-on-black mask and outpaint payload.
result = await call('/image-studio/setup', {
  method: 'POST',
  body: { providerId: 'openai-compatible', schema: 'qwen', model: 'qwen-image-2.1', size: '2K', ratio: '16:9' },
})
assert(result.status === 200, 'compatible qwen schema saves')
compat = result.json.value.providers.find((item) => item.id === 'openai-compatible')
assert(compat.kind === 'qwen' && compat.maxReferenceImages === 5, 'compatible qwen exposes qwen capabilities')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai-compatible', prompt: '把蒙版区域改成蓝色', model: 'qwen-image-2.1', size: '2K', ratio: '16:9', referenceImages: [reference], referenceMasks: [{ index: 0, dataUrl: reference, whiteDataUrl: reference }] },
})
assert(result.status === 200, 'compatible qwen mask edit succeeds')
const qwenEdit = requests.findLast((item) => item.provider === 'custom')
assert(qwenEdit.path.endsWith('/v1/images/edits'), 'qwen mask uses images/edits')
assert(qwenEdit.raw.includes('name="images"') && qwenEdit.raw.includes('name="mask"'), 'qwen sends images + mask fields')
assert(qwenEdit.raw.includes('局部重绘'), 'qwen mask adds local repaint prompt keyword')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai-compatible', prompt: '向外扩图', model: 'qwen-image-2.1-turbo', size: '2K', ratio: '16:9', referenceImages: [reference], referenceMasks: [{ index: 0, dataUrl: reference, outpaint: { left: 128, right: 128, top: 128, bottom: 128 } }] },
})
assert(result.status === 200, 'compatible qwen outpaint succeeds')
const qwenOutpaint = requests.findLast((item) => item.provider === 'custom')
assert(!qwenOutpaint.raw.includes('name="operation"'), 'qwen outpaint relies on prompt auto-detection')
assert(qwenOutpaint.raw.includes('name="expand_left"') && qwenOutpaint.raw.includes('128'), 'qwen outpaint sends expansion pixels')

// Krea2 edit models share the gateway's prompt-driven mask branch.
result = await call('/image-studio/setup', {
  method: 'POST',
  body: { providerId: 'openai-compatible', schema: 'minimax', model: 'krea2-edit', size: '2K', ratio: '16:9' },
})
assert(result.status === 200, 'compatible krea2 setup succeeds')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai-compatible', prompt: '把衣服换成红色', model: 'krea2-edit', size: '2K', ratio: '16:9', referenceImages: [reference], referenceMasks: [{ index: 0, dataUrl: reference, whiteDataUrl: reference }] },
})
assert(result.status === 200, 'compatible krea2 mask edit succeeds')
const kreaEdit = requests.findLast((item) => item.provider === 'custom')
assert(kreaEdit.path.endsWith('/v1/images/edits') && kreaEdit.raw.includes('name="images"') && kreaEdit.raw.includes('name="mask"'), 'krea2 sends images + mask fields')
assert(kreaEdit.raw.includes('局部重绘'), 'krea2 mask adds local repaint prompt keyword')

result = await call('/image-studio/setup', {
  method: 'POST',
  body: { providerId: 'openai-compatible', schema: 'openai', model: 'gpt-image-2.6-sunburst', size: '1K', ratio: '16:9', quality: 'high' },
})
compat = result.json.value.providers.find((item) => item.id === 'openai-compatible')
assert(compat.kind === 'openai' && compat.size === '1K', 'compatible schema switches back to openai')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai-compatible', prompt: 'schema openai', model: 'gpt-image-2.6-sunburst', size: '1K', ratio: '16:9', quality: 'high' },
})
const openaiCompatBody = requests.findLast((item) => item.provider === 'custom').body
assert(openaiCompatBody.size === '1280x720' && openaiCompatBody.output_format === 'png', 'compatible openai uses the gpt-image payload')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', model: 'gpt-image-2.5-sunburst', prompt: 'a wide cover', size: '1K', ratio: '16:9' },
})
assert(result.status === 200, 'custom GPT 1K generation succeeds')
assert(requests.findLast((item) => item.provider === 'openai').body.size === '1280x720', '1K + 16:9 maps to 1280x720 (min pixel budget)')
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', model: 'gpt-image-2.5-sunburst', prompt: 'a 2k cover', size: '2K', ratio: '16:9', quality: 'xhigh' },
})
assert(result.status === 200, 'custom GPT 2K generation succeeds')
const twoK = requests.findLast((item) => item.provider === 'openai').body
assert(twoK.size === '2048x1152', '2K + 16:9 maps to 2048x1152')
assert(twoK.quality === 'xhigh', 'gpt-image-2.5 accepts xhigh quality')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'openai', model: 'gpt-image-2.6-sunburst', prompt: 'a 2.6 poster',
    size: '2K', ratio: '16:9', quality: 'high', complexity: 'medium', outputFormat: 'webp',
  },
})
assert(result.status === 200, 'gpt-image-2.6 generation succeeds')
const v26 = requests.findLast((item) => item.provider === 'openai').body
assert(v26.model === 'gpt-image-2.6-sunburst', 'gpt-image-2.6 model id is forwarded')
assert(v26.output_format === 'webp', 'gpt-image-2.6 sends output_format')
assert(v26.complexity === 'medium', 'gpt-image-2.6 sends complexity')
assert(v26.response_format === undefined, 'gpt-image-2.6 skips response_format to avoid 400/422 double-upload retries')
assert(v26.size === '2048x1152', 'gpt-image-2.6 keeps the 2K + 16:9 pixel size')
assert(result.json.value.outputFormat === 'webp', 'result records the output format')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'openai', model: 'gpt-image-2.6-sunburst', prompt: 'a lantern swaying',
    size: '1K', ratio: '1:1', outputFormat: 'gif', frameCount: 12, frameDurationMs: 120,
  },
})
assert(result.status === 200, 'gpt-image-2.6 GIF generation succeeds')
const gifBody = requests.findLast((item) => item.provider === 'openai').body
assert(gifBody.output_format === 'gif', 'GIF output_format is sent')
assert(gifBody.size === '512x512', 'GIF uses the per-frame 512x512 budget')
assert(gifBody.frame_count === 12 && gifBody.frame_duration_ms === 120, 'GIF frame settings are sent')
assert(gifBody.model === 'gpt-image-2.6-sunburst', 'GIF keeps the 2.6 model')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: {
    provider: 'openai', model: 'gpt-image-2.6-flare', prompt: 'a still frame',
    size: '1K', ratio: '1:1', outputFormat: 'png',
  },
})
assert(result.status === 200, 'gpt-image-2.6 flare generation succeeds')
assert(requests.findLast((item) => item.provider === 'openai').body.model === 'gpt-image-2.6-flare', 'flare model id is forwarded')


// Path traversal refusal.
result = await call('/image-studio/files/../credentials.json')
assert(result.status === 404, 'path traversal is refused')

// Upstream gateway timeout is explicit about not auto-retrying.
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'force-524', model: 'gpt-image-1.5' },
})
assert(result.status === 504, 'HTTP 524 maps to timeout')
assert(/不要自动重试/.test(result.json.error.message), 'HTTP 524 tells the model not to auto-retry')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'force-404-param', model: 'gpt-image-1.5' },
})
assert(result.status === 502, 'upstream 404 parameter error is not a route error')
assert(/中转/.test(result.json.error.message), 'upstream 404 parameter error explains relay channel')

result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'force-safety', model: 'gpt-image-1.5' },
})
assert(result.status === 422, 'safety rejection is a bad request')
assert(/内容审核/.test(result.json.error.message), 'safety rejection names content moderation')

// A complete JSON body followed by a held-open socket must not block the response.
const openStartedAt = Date.now()
result = await call('/image-studio/generate', {
  method: 'POST',
  body: { provider: 'openai', prompt: 'force-open', model: 'gpt-image-1.5' },
})
assert(result.status === 200, 'held-open socket still returns the image')
assert(Date.now() - openStartedAt < 2000, 'early JSON reader returns without waiting for EOF')

// Unknown provider is a clear error.
result = await call('/image-studio/generate', { method: 'POST', body: { provider: 'nope', prompt: 'x' } })
assert(result.status === 422 && result.json.error.code === 'bad-request', 'unknown provider is rejected')

// Client bundle loads cleanly into __ModuleLoader__ and registers bubble annotation + cache controls.
let loadedFactory = null
globalThis.window = {
  __ModuleLoader__: {
    load(spec) {
      loadedFactory = spec
    },
  },
}
await import('../lib/client.js')
assert(loadedFactory && loadedFactory.id === 'dsh-image-studio-workbench' && typeof loadedFactory.factory === 'function', 'client bundle registers with __ModuleLoader__')
const clientSource = await fs.readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
const hostSource = await fs.readFile(new URL('../lib/index.js', import.meta.url), 'utf8')
assert(clientSource.includes('is-btn-annotate') && clientSource.includes('标注编辑'), 'client registers top-right annotation edit button')
assert(clientSource.includes('renderAnnotatedReference') && clientSource.includes('is-annotate-layer'), 'client includes numbered bubble canvas burner and overlay')
assert(clientSource.includes('is-annotate-title') && clientSource.includes('is-annotate-foot-hint') && clientSource.includes('is-annotate-head-actions'), 'client styles the annotation editor header, hint and actions')
assert(clientSource.includes('function closeIcon') && !clientSource.includes("'×'"), 'client close buttons use centered svg icons')
assert(clientSource.includes('function plusIcon') && !clientSource.includes("'+'") && clientSource.includes('is-reference-plus'), 'client add buttons use centered svg plus icons')
assert(clientSource.includes('function dashedCirclePlusIcon') && clientSource.includes('dashedCirclePlusIcon(30)') && clientSource.includes('aspect-ratio: 1 / 1'), 'client renders the empty reference plus as a true svg dashed circle')
assert(clientSource.includes('function emptyCanvasIcon') && clientSource.includes('准备开始创作') && clientSource.includes('is-empty-tags') && clientSource.includes('.is-canvas:not(.is-loading-canvas) .is-dot-canvas { opacity: .46; }'), 'client renders the polished result empty state')
assert(clientSource.includes('display: grid; place-items: center; line-height: 0; transform-origin: 50% 50%;'), 'client centers the filled reference add button plus icon')
assert(clientSource.includes("source: 'annotation'") && clientSource.includes("item.source !== 'annotation'"), 'client replaces previous annotation reference instead of accumulating')
assert(clientSource.includes('data-studio-theme') && clientSource.includes('is-theme-grid'), 'client applies the selected studio theme and renders the picker')
assert(clientSource.includes('backdrop-filter') && clientSource.includes('is-logo-glow'), 'client renders the frosted glass logo with glow')
assert(clientSource.includes('.is-head-actions .is-btn { height: 30px;') && clientSource.includes('is-reference-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px;') && clientSource.includes('is-prompt-head-actions { display: flex; align-items: center; gap: 8px;'), 'client aligns header action button heights and gaps')
assert(clientSource.includes('生成 ${') && clientSource.includes('取回 ${') && !clientSource.includes('参考图 ${result.referenceCount}'), 'client shows generation and retrieval timing without reference count')
assert(clientSource.includes('is-providers.is-setup-providers') && !clientSource.includes('is-provider.active .is-provider-dot.ok'), 'client keeps provider status dots uniform')
assert(!clientSource.includes('is-theme-hint'), 'client keeps theme cards compact without hint copy')
assert(clientSource.includes('is-offline-modal') && clientSource.includes('导入资源') && clientSource.includes('从 GitHub 拉取') && clientSource.includes('导入资源包'), 'client renders the resource import dialog with GitHub and package modes')
assert(clientSource.includes('COMFYUI_PACK_URL') && clientSource.includes('ComfyUI 提示词库') && clientSource.includes('GitHub 拉取仅用于提示词资源') && clientSource.includes('is-offline-quick'), 'client exposes ComfyUI pack download shortcut for GitHub import')
assert(clientSource.includes('function droppedImageUrls') && clientSource.includes('async function referenceFileFromUrl') && clientSource.includes("dataTransfer.setData('text/uri-list'"), 'client accepts native image drags into the reference stage')
assert(clientSource.includes('@keyframes is-silk-a') && clientSource.includes('@keyframes is-silk-b') && !clientSource.includes('conic-gradient') && !clientSource.includes('is-scan'), 'client uses a quiet silk-like loading flow instead of sweep effects')
assert(clientSource.includes('opacity: .82') && clientSource.includes('peak: 0.34 + Math.random() * 0.08') && clientSource.includes('const breath = 0.72 + 0.28'), 'client keeps the loading dot matrix visible and breathing')
assert(clientSource.includes('is-setup-provider-select') && clientSource.includes('Gemini 原生走 generateContent（imageConfig）') && clientSource.includes('OpenAI 兼容走 /v1/images/generations（model + prompt）'), 'client renders provider dropdown and nanobanana schema guidance')
assert(clientSource.includes('grid-template-columns: minmax(320px, 420px) minmax(0, 1fr)') && clientSource.includes('is-head-right') && clientSource.includes('is-version-row') && clientSource.includes('is-update-inline') && clientSource.includes('flex-wrap: nowrap'), 'client keeps update near version and provider toolbar aligned with result column')
assert(clientSource.includes('.is-head-right .is-providers { height: 38px;') && clientSource.includes('.is-head-right .is-head-actions .is-btn { height: 38px;'), 'client matches setup button height to provider bar')
assert(clientSource.includes('.is-head-right { display: flex; align-items: center; justify-content: space-between;'), 'client keeps config button pinned to the right edge')
assert(clientSource.includes('configuredProviders.length > 0') && clientSource.includes('configuredProviders.map') && clientSource.includes('is-provider-empty') && clientSource.includes('需要先配置一个 API Key 才可以使用'), 'client only shows configured providers and warns when none')
assert(clientSource.includes("window.matchMedia('(prefers-color-scheme: dark)')") && clientSource.includes("addEventListener('change'") && clientSource.includes('data-studio-night') && clientSource.includes('#0e1311') && clientSource.includes('#3f7564'), 'client auto-detects system dark preference and renders the night palette')
assert(clientSource.includes('is-prompt-composer') && clientSource.includes('fillComposedPrompt') && clientSource.includes('selectComposerItem') && clientSource.includes('组合提示词') && clientSource.includes('pageSize=500'), 'client renders the handraw prompt composition bar')
assert(clientSource.includes("promptSource === 'handraw'") && clientSource.includes('手绘风格库资源包未导入'), 'client always shows the handraw page and import empty state')
assert(clientSource.includes("FORM_KEY_PREFIX = 'image-studio:form:'") && clientSource.includes('readFormPreference(provider.id)') && clientSource.includes('writeFormPreference(active.id'), 'client persists model size ratio quality per provider')
assert(clientSource.includes('const totalPages = Math.max(1, Number(first && first.totalPages) || 1)') && clientSource.includes('Array.from({ length: totalPages - 1 }'), 'client loads all composer option pages')
assert(clientSource.includes("}, '组合')") && clientSource.includes('is-prompt-composer-chip') && clientSource.includes('is-prompt-composer-chip-x'), 'client offers card-level compose buttons and compact chips')
assert(clientSource.includes('const sectionItems = isComfyui ? [] : (promptComposer[sectionKey] || []).filter((item) => item.section === sectionKey)') && clientSource.includes('const styleMap = new Map()') && clientSource.includes("rows.push(['分类', 'category', categoryOptions])") && !clientSource.includes("rows.push(['分组', 'group', promptFilters.groups])"), 'client scopes prompt filters by the selected section')
assert(clientSource.includes("item.prompt.includes('{prompt}')") && clientSource.includes('已按当前主体填入风格提示词'), 'client adapts ComfyUI style templates to the current subject')
assert(clientSource.includes('is-storyboard-modal') && clientSource.includes('openStoryboard') && clientSource.includes('fillStoryboardPrompt') && clientSource.includes('漫剧生图'), 'client renders the storyboard prompt dialog and add-to-prompt action')
assert(clientSource.includes('grid-template-columns: repeat(5, minmax(0, 1fr))'), 'storyboard dialog uses five cards per row')
assert(clientSource.includes('is-prompt-grid is-comfyui-grid') && clientSource.includes('repeat(6, minmax(0, 1fr))'), 'client uses a six-column compact grid for ComfyUI prompts')
assert(clientSource.includes("if (sectionKey === 'base' || sectionKey === 'moodboard')") && clientSource.includes("rows.push(['分类', 'category', promptFilters.categories])"), 'client shows section-scoped category tags for ComfyUI')
assert(clientSource.includes('is-card-heart') && clientSource.includes('PromptFavoriteButton') && !clientSource.includes('if (!id || !page) return null'), 'client shows favorite hearts on every prompt card')
assert(clientSource.includes('is-prompt-tools-toggle') && clientSource.includes('is-prompt-tools-dialog') && clientSource.includes('buildPromptToolsSuffix') && clientSource.includes('enabledLoras.map((lora) =>') && clientSource.includes('${lora.name}:${Number(lora.value).toFixed(2)}') && clientSource.includes("parts.push('-prompt')") && clientSource.includes("parts.push('-delete')"), 'client renders prompt tools, delete option and LoRA controls')
assert(clientSource.includes('const updatePromptTools') && clientSource.includes('const applyPromptTools') && clientSource.includes('确认加入') && clientSource.includes('onClick: applyPromptTools'), 'client applies prompt tools only after explicit confirmation')
assert(clientSource.includes("active.id === 'openai-compatible' && active.promptToolsEnabled === true") && clientSource.includes('is-command-toggle'), 'client gates prompt tools to enabled compatible providers')
assert(clientSource.includes('.is-prompt-tools-dialog') && clientSource.includes('max-height: min(80vh, 560px)') && clientSource.includes('.is-lora-list { display: flex; flex: 1 1 auto;') && clientSource.includes('.is-prompt-tools-actions { display: flex; flex: none;') && clientSource.includes('promptToolsDialog'), 'prompt tools dialog escapes the page clipping and keeps header and actions fixed')
assert(clientSource.includes('const refreshForm = React.useCallback') && clientSource.includes('refreshForm()') && !clientSource.includes("}, '刷新')"), 'client automatically clears prompt references and seed after a successful generation')
assert(clientSource.includes('openOutputDirectory') && clientSource.includes('批量选择') && clientSource.includes('deleteSelectedHistory') && clientSource.includes('is-thumb-select'), 'client offers output folder opening and multi-select history deletion')
assert(clientSource.includes('renderMaskReference') && clientSource.includes('is-mask-modal') && clientSource.includes('maskDataUrl') && clientSource.includes('body.referenceMasks'), 'client renders local repaint masks and sends transparent mask data')
assert(clientSource.includes('is-prompt-expand-btn') && clientSource.includes('is-prompt-icon-btn') && clientSource.includes('penIcon') && clientSource.includes('const expandPrompt = React.useCallback') && clientSource.includes("api('/prompt-expand'") && clientSource.includes('提示词扩写'), 'client renders prompt expansion icon button and calls the host endpoint')
assert(clientSource.includes('is-prompt-translate-btn') && clientSource.includes('translateIcon') && clientSource.includes('const translatePrompt = React.useCallback') && clientSource.includes("api('/prompt-translate'"), 'client renders prompt translation icon button and calls the host endpoint')
assert(clientSource.includes('is-expansion-block') && clientSource.includes('setupExpansion') && clientSource.includes('promptExpansion.apiKey') && clientSource.includes('扩写模型'), 'client renders independent prompt expansion settings')
assert(hostSource.includes('function buildPromptExpansionSystemPrompt') && hostSource.includes('function expandPrompt') && hostSource.includes('function translatePrompt') && hostSource.includes("ENDPOINTS.promptExpand") && hostSource.includes("ENDPOINTS.promptTranslate") && hostSource.includes('参考图角色'), 'host builds structured prompt expansion and translation requests and masks the expansion key')
assert(clientSource.includes('isKrea2MaskModel') && clientSource.includes('isMaskGatewayModel'), 'client recognizes Qwen and Krea2 mask models')
assert(clientSource.includes('openReferenceMenu') && clientSource.includes('蒙版编辑') && clientSource.includes('annotateSource') && clientSource.includes('maskSource'), 'client offers annotation and mask editing from reference image context menu')
assert(clientSource.includes('function mergeSeedSuffix') && clientSource.includes('--?seed') && clientSource.includes('[:：=]') && clientSource.includes("setSeed(event.target.value.replace(/\\D/g, ''))") && clientSource.includes("'复制种子'") && clientSource.includes('seedSupported'), 'client offers a seed field, suffix merge and copy-seed action')
assert(clientSource.includes('References are sent at their native pixel size') && !clientSource.includes('const max = 1536') && clientSource.includes('const max = 8192'), 'client preserves native reference dimensions instead of capping at 1536px')
assert(clientSource.includes('function resultLayers') && clientSource.includes('const openLayerEditor =') && clientSource.includes('is-layer-editor') && clientSource.includes('导出合成图') && clientSource.includes('图层编辑'), 'client renders multi-layer stacks and the layer editor')
assert(clientSource.includes('layerEditNotes') && clientSource.includes("layerEditMode === 'merge'") && clientSource.includes("layerMode: 'single'") && clientSource.includes("outputFormat: 'png'") && hostSource.includes('function replaceHistoryLayer') && hostSource.includes("body.layerMode === 'single'"), 'layer editor supports single-layer replacement and per-layer merge notes')
assert(clientSource.includes('--is-layer-aspect') && clientSource.includes('aspect-ratio: var(--is-layer-aspect, 16 / 9)'), 'layer result preview follows the generated canvas aspect ratio')
assert(clientSource.includes('.is-layer-stage img { width: 100%; height: 100%;'), 'layer editor preview keeps every layer at the same display size')
assert(clientSource.includes('display: flex; flex-wrap: wrap; align-content: center; justify-content: center;') && clientSource.includes('gap: 10px; overflow: auto; padding: 12px;'), 'expanded layers use compact uniform frame spacing')
assert(clientSource.includes('position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);') && clientSource.includes('width: calc(100% - 24px); height: auto; max-height: calc(100% - 24px);'), 'collapsed and expanded layer frames match the single-image canvas box')
assert(clientSource.includes('function isLayerBackground(layer)') && (clientSource.match(/zIndex: resultLayers\(result\)\.length - layerIndex/g) || []).length >= 2 && !clientSource.includes('zIndex: isLayerBackground(layer) ? 0'), 'layer stack paints in visible layer-number order')
assert(!clientSource.includes("layerActiveIndex === 0 ? '不透明背景层'") && clientSource.includes('isLayerBackground(current) ? \'不透明背景层\''), 'layer edit prompt identifies background by image role, not array index')
assert(clientSource.includes('filter: drop-shadow(0 8px 20px rgba(0,0,0,.16))') && !clientSource.includes('0 14px 44px rgba(0,0,0,.24)'), 'collapsed layer stack uses one subtle hover shadow')
assert(hostSource.includes('LAYER_MERGE_TIMEOUT_MS = 900_000') && hostSource.includes("body.layerMode === 'merge'") && hostSource.includes('Math.max(configuredTimeoutMs, LAYER_MERGE_TIMEOUT_MS)'), 'multi-layer merge gets a longer host timeout')
assert(hostSource.includes('focusOutputDirWindow') && hostSource.includes('AttachThreadInput') && hostSource.includes('BringWindowToTop') && hostSource.includes('SetForegroundWindow'), 'host foregrounds the existing output folder window')

console.log('\nALL MULTI-PROVIDER SMOKE TESTS PASSED')
server.close()
upstream.close()
await fs.rm(storage, { recursive: true, force: true })
if (ownsSandbox) await fs.rm(sandboxHome, { recursive: true, force: true })
