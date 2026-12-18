// Regression test for DSH Desktop's authenticated dsh-app:// protocol.
// Run with: node scripts/test-desktop-asset-urls.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
const start = source.indexOf("    const API = '/image-studio'")
const end = source.indexOf('    const HANDRAW_PACK_URL', start)
assert(start >= 0 && end > start, 'asset URL helpers must sit between API and HANDRAW_PACK_URL')

function loadHelpers(windowObject, documentObject) {
  const snippet = source.slice(start, end)
  const factory = new Function('window', 'document', `${snippet}\nreturn { adaptAssetUrl, adaptApiAssetUrls }`)
  return factory(windowObject, documentObject)
}

const desktop = loadHelpers(
  { location: { protocol: 'dsh-app:' } },
  { baseURI: 'dsh-app://app/index.html' },
)

const image = '/image-studio/files/img-mxt27xhk-124f9e7f6b.png'
assert.equal(
  desktop.adaptAssetUrl(`http://127.0.0.1:6551${image}`),
  image,
  'desktop absolute plugin asset URLs become same-origin paths',
)
assert.equal(
  desktop.adaptAssetUrl(`https://dsh.example.test${image}?download=1#v`),
  `${image}?download=1#v`,
  'path, query and hash are preserved',
)
assert.equal(desktop.adaptAssetUrl(image), image, 'already-relative URLs are unchanged')
assert.equal(
  desktop.adaptAssetUrl('https://github.com/david-zdw/dsh-image-studio/releases/download/v/update.zip'),
  'https://github.com/david-zdw/dsh-image-studio/releases/download/v/update.zip',
  'external URLs are untouched',
)
assert.equal(
  desktop.adaptAssetUrl('http://127.0.0.1:6551/image-studio/update/apply'),
  'http://127.0.0.1:6551/image-studio/update/apply',
  'only /files/ assets are rewritten',
)
assert.equal(
  desktop.adaptAssetUrl('http://127.0.0.1:6551/image-studio/files/../history'),
  'http://127.0.0.1:6551/image-studio/files/../history',
  'path traversal is not normalized into a plugin asset URL',
)
assert.equal(
  desktop.adaptAssetUrl('https://example.test/image-studio/files/../../other'),
  'https://example.test/image-studio/files/../../other',
  'normalized non-asset paths are not rewritten',
)

const history = [
  {
    id: 'img-a.png',
    prompt: `keep http://127.0.0.1:6551${image} in prompt text`,
    filePath: 'C:/Users/David/.dsh/image-studio/outputs/img-a.png',
    url: `http://127.0.0.1:6551${image}`,
    layers: [
      { id: 'layer-1.png', url: 'http://127.0.0.1:6551/image-studio/files/layer-1.png' },
    ],
  },
]
desktop.adaptApiAssetUrls(history)
assert.equal(history[0].url, image)
assert.equal(history[0].layers[0].url, '/image-studio/files/layer-1.png')
assert.equal(history[0].prompt, `keep http://127.0.0.1:6551${image} in prompt text`)
assert.equal(history[0].filePath, 'C:/Users/David/.dsh/image-studio/outputs/img-a.png')

const job = {
  id: 'job-1',
  status: 'done',
  result: {
    id: 'img-b.png',
    url: 'http://127.0.0.1:6551/image-studio/files/img-b.png',
    layers: [{ id: 'img-b.png', url: 'http://127.0.0.1:6551/image-studio/files/img-b.png' }],
  },
  update: { url: 'https://github.com/david-zdw/dsh-image-studio/releases/tag/v1' },
}
desktop.adaptApiAssetUrls(job)
assert.equal(job.result.url, '/image-studio/files/img-b.png')
assert.equal(job.result.layers[0].url, '/image-studio/files/img-b.png')
assert.equal(job.update.url, 'https://github.com/david-zdw/dsh-image-studio/releases/tag/v1')

const httpPage = loadHelpers(
  { location: { protocol: 'http:', origin: 'http://127.0.0.1:6355' } },
  { baseURI: 'http://127.0.0.1:6355/' },
)
assert.equal(
  httpPage.adaptAssetUrl(`http://127.0.0.1:6551${image}`),
  `http://127.0.0.1:6551${image}`,
  'HTTP(S) pages keep the server-provided absolute URL for multi-port and proxy compatibility',
)
const httpHistory = [{ url: `http://127.0.0.1:6551${image}` }]
httpPage.adaptApiAssetUrls(httpHistory)
assert.equal(httpHistory[0].url, `http://127.0.0.1:6551${image}`)

console.log('desktop asset URL helpers: ok')
