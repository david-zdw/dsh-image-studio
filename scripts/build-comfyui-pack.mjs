import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { COMFYUI_PROMPTS } from '../lib/comfyui-prompts.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(here, '..')
const outDir = path.resolve(process.argv[2] || 'D:/deepseek/comfyui-pack-v2')
const fullStylesDir = process.argv[3] ? path.resolve(process.argv[3]) : ''
const assetsDir = path.join(pluginRoot, 'lib', 'comfyui')
const imageOut = path.join(outDir, 'images')
const entryByPrompt = new Map(COMFYUI_PROMPTS.map((entry) => [entry.prompt.trim(), entry]))

await fs.rm(outDir, { recursive: true, force: true })
await fs.mkdir(imageOut, { recursive: true })

function resolveSample(stylesDir, thumbnail) {
  const thumb = String(thumbnail || '').trim()
  if (!thumb || /^https?:\/\//i.test(thumb) || thumb.startsWith('data:')) return null
  const rel = thumb.replace(/\\/g, '/').replace(/^\.\//, '')
  const candidate = rel.startsWith('samples/')
    ? path.join(stylesDir, rel)
    : path.join(stylesDir, 'samples', rel)
  return candidate
}

const items = []
if (fullStylesDir !== '') {
  // Full pack: preserve the original sample image files from the optional styles ZIP.
  const files = (await fs.readdir(fullStylesDir))
    .filter((name) => name.toLowerCase().endsWith('.json'))
    .sort()
  let skipped = 0
  for (const file of files) {
    const rows = JSON.parse(await fs.readFile(path.join(fullStylesDir, file), 'utf8'))
    for (const raw of rows) {
      // Match by exact prompt text, not by file-row order: Node and Python
      // sort filenames differently, so serial indexing shifts every image.
      const entry = entryByPrompt.get(String(raw && raw.prompt ? raw.prompt : '').trim())
      if (!entry) {
        skipped += 1
        continue
      }
      const source = resolveSample(fullStylesDir, raw.thumbnail)
      const stat = source ? await fs.stat(source).catch(() => null) : null
      const fallback = path.join(assetsDir, 'thumbs', `${entry.id}.webp`)
      const isFallback = !stat || !stat.isFile()
      if (isFallback && !(await fs.stat(fallback).catch(() => null))?.isFile()) continue
      const imageSource = isFallback ? fallback : source
      const ext = path.extname(imageSource).toLowerCase() || '.webp'
      const filename = `${entry.id}${ext}`
      await fs.copyFile(imageSource, path.join(imageOut, filename))
      items.push({
        id: entry.id,
        title: entry.title,
        description: entry.description,
        prompt: entry.prompt,
        negativePrompt: entry.negativePrompt || '',
        section: entry.group === 'moodboard' ? '情绪卡' : '风格',
        category: entry.category,
        styleSet: entry.styleSet || '',
        styles: [entry.category],
        scenes: [],
        image: `images/${filename}`,
      })
    }
  }
} else {
  // Compact pack: reuse the bundled 180px thumbnails.
  for (const entry of COMFYUI_PROMPTS) {
    const match = /^comfyui:\/\/(thumbs|emotions)\/([^/]+\.webp)$/i.exec(entry.image || '')
    if (!match) continue
    const [, folder, filename] = match
    const source = path.join(assetsDir, folder, filename)
    const stat = await fs.stat(source).catch(() => null)
    if (!stat || !stat.isFile()) continue
    await fs.copyFile(source, path.join(imageOut, filename))
    items.push({
      id: entry.id,
      title: entry.title,
      description: entry.description,
      prompt: entry.prompt,
      negativePrompt: entry.negativePrompt || '',
      section: entry.group === 'moodboard' ? '情绪卡' : '风格',
      category: entry.category,
      styleSet: entry.styleSet || '',
      styles: [entry.category],
      scenes: [],
      image: `images/${filename}`,
    })
  }
}

const manifest = {
  id: 'comfyui',
  label: 'ComfyUI 提示词库',
  description: fullStylesDir !== ''
    ? 'ComfyUI 风格迁移提示词与情绪卡（397 风格 + 3549 情绪卡），含原始示例图，原作者：黑鹤。'
    : 'ComfyUI 风格迁移提示词与情绪卡（397 风格 + 3549 情绪卡），含压缩缩略图，原作者：黑鹤。',
  home: 'https://github.com/david-zdw/dsh-image-studio/releases/tag/comfyui-pack-v2',
  author: '黑鹤',
  authorUrl: 'https://pan.quark.cn/s/8e9f47e61174',
  items,
}
await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(JSON.stringify({ output: outDir, items: items.length, skipped: typeof skipped === 'number' ? skipped : 0, full: fullStylesDir !== '' }, null, 2))
