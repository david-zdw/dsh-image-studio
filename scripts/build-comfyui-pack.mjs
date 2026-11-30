import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { COMFYUI_PROMPTS } from '../lib/comfyui-prompts.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(here, '..')
const outDir = path.resolve(process.argv[2] || 'D:/deepseek/comfyui-pack-v1')
const assetsDir = path.join(pluginRoot, 'lib', 'comfyui')
const imageOut = path.join(outDir, 'images')

await fs.rm(outDir, { recursive: true, force: true })
await fs.mkdir(imageOut, { recursive: true })

const items = []
for (const entry of COMFYUI_PROMPTS) {
  const template = entry.image || ''
  const match = /^comfyui:\/\/(thumbs|emotions)\/([^/]+\.webp)$/i.exec(template)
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
    styles: [entry.category],
    scenes: [],
    image: `images/${filename}`,
  })
}

const manifest = {
  id: 'comfyui',
  label: 'ComfyUI 提示词库',
  description: 'ComfyUI 风格迁移提示词与情绪卡（397 风格 + 3549 情绪卡），原作者：黑鹤。',
  home: 'https://github.com/david-zdw/dsh-image-studio/releases/tag/comfyui-pack-v1',
  author: '黑鹤',
  authorUrl: 'https://pan.quark.cn/s/8e9f47e61174',
  items,
}
await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(JSON.stringify({ output: outDir, items: items.length }, null, 2))
