/**
 * dsh-image-studio — browser half.
 *
 * Surfaces:
 *   sidebar.panellist        「生图工作台」 (same level as Plugins / Context Insights)
 *   main / key=image-studio  full panel: provider tabs, prompt, result, history
 *   conversation.chat.commandview / key=image   /image result card
 *
 * Provider metadata, key presence, and defaults come from /image-studio/status;
 * keys never come back to the browser after saving.
 */

window.__ModuleLoader__.load({
  id: 'dsh-image-studio-workbench',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports

    const React = require('react')
    const h = React.createElement
    const NS = 'image-studio'
    const API = '/image-studio'

    // DSH Desktop serves the renderer from the authenticated dsh-app://app
    // protocol. Absolute http://127.0.0.1:<port>/image-studio/files/... URLs
    // bypass that protocol bridge and reach the loopback web server without
    // the desktop session cookie, so they come back as 401. Keep the server's
    // absolute URLs for ordinary HTTP(S) pages (including multi-port previews
    // and reverse proxies), but on the desktop app page turn plugin asset URLs
    // into same-origin paths that travel through the protocol bridge.
    function isDesktopAppPage() {
      if (typeof window !== 'undefined' && window.location && window.location.protocol === 'dsh-app:') return true
      if (typeof document !== 'undefined' && typeof document.baseURI === 'string') {
        try {
          return new URL(document.baseURI).protocol === 'dsh-app:'
        } catch {
          return false
        }
      }
      return false
    }

    function adaptAssetUrl(value) {
      if (typeof value !== 'string' || value === '' || !isDesktopAppPage()) return value
      let parsed
      try {
        parsed = new URL(value, document.baseURI)
      } catch {
        return value
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return value
      if (!parsed.pathname.startsWith(API + '/files/')) return value
      return parsed.pathname + parsed.search + parsed.hash
    }

    function adaptApiAssetUrls(value, seen) {
      if (value === null || typeof value !== 'object') return value
      const visited = seen || new WeakSet()
      if (visited.has(value)) return value
      visited.add(value)
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item !== null && typeof item === 'object') adaptApiAssetUrls(item, visited)
        }
        return value
      }
      for (const key of Object.keys(value)) {
        const current = value[key]
        if (key === 'url' && typeof current === 'string') value[key] = adaptAssetUrl(current)
        else if (current !== null && typeof current === 'object') adaptApiAssetUrls(current, visited)
      }
      return value
    }

    const HANDRAW_PACK_URL = 'https://github.com/david-zdw/dsh-image-studio/releases/download/handraw-pack-v1/handraw-pack-v1.zip'
    const COMFYUI_PACK_URL = 'https://github.com/david-zdw/dsh-image-studio/releases/download/comfyui-pack-v2/comfyui-pack-v2.zip'
    const JOB_KEY = 'image-studio:activeJob'
    const FORM_KEY_PREFIX = 'image-studio:form:'
    function readFormPreference(providerId) {
      try {
        const raw = JSON.parse(window.localStorage.getItem(FORM_KEY_PREFIX + String(providerId)) || '{}')
        return raw && typeof raw === 'object' ? raw : {}
      } catch {
        return {}
      }
    }
    function writeFormPreference(providerId, value) {
      try {
        window.localStorage.setItem(FORM_KEY_PREFIX + String(providerId), JSON.stringify(value))
      } catch {
        // private mode: keep the in-memory selection
      }
    }
    const STYLE_ID = 'dsh-image-studio-styles'
    const FALLBACK_PROVIDERS = ['agnes', 'openai', 'grok', 'minimax', 'openai-compatible']
    const DEFAULT_MAX_REFERENCES = 5
    const STUDIO_THEMES = [
      { id: 'auto', label: '跟随外观', hint: '沿用 DSH 当前深浅色', swatches: ['#f2f3f5', '#d9dce3', '#8b93a1'] },
      { id: 'mist', label: '雾青', hint: '冷调青灰，清透安静', swatches: ['#f2f6f4', '#d8e3de', '#5c8a7b'] },
      { id: 'cream', label: '米杏', hint: '暖调米白，柔和纸感', swatches: ['#faf7f1', '#e6dac9', '#a97c54'] },
      { id: 'haze', label: '黛蓝', hint: '雾蓝灰，克制沉稳', swatches: ['#f3f6fa', '#d6dfe9', '#5f7fa5'] },
      { id: 'lilac', label: '藕荷', hint: '灰紫调，清淡雅致', swatches: ['#f8f5f8', '#e3d7e5', '#8a6f99'] },
    ]
    function maxReferencesFor(provider) {
      const limit = Number(provider && provider.maxReferenceImages)
      return Number.isFinite(limit) && limit > 0 ? Math.min(16, Math.floor(limit)) : DEFAULT_MAX_REFERENCES
    }
    function isQwenImage21Model(model) {
      return /^qwen-image-2\.1(?:-turbo)?$/i.test(String(model || '').trim())
    }
    function isKrea2MaskModel(model) {
      return /^krea2-(?:edit|edit-2ref|style-i2i)$/i.test(String(model || '').trim())
    }
    function isMaskGatewayModel(model) {
      return isQwenImage21Model(model) || isKrea2MaskModel(model)
    }
    const CAMERA_PROFILES = [
      { id: 'arri_alexa_mini_lf', label: '阿莱 Mini LF', short: 'ARRI Alexa Mini LF', prompt: 'shot on ARRI Alexa Mini LF with ARRI Wide Gamut color science, ALEV III large-format sensor, gorgeous skin-tone rendering, buttery highlight rolloff, industry-standard feature-film look' },
      { id: 'canon_c500_mk2', label: '佳能 C500 Mk II', short: 'Canon C500 Mk II', prompt: 'shot on Canon C500 Mark II with Canon Cinema Gamut, full-frame cinema sensor, warm natural skin tones, premium broadcast and feature-film character' },
      { id: 'sony_venice_2', label: '索尼 Venice 2', short: 'Sony Venice 2', prompt: 'shot on Sony Venice 2 with Sony S-Gamut3.Cine / S-Log3, dual native ISO full-frame cinema sensor, clean shadows, highly refined modern color science' },
      { id: 'red_komodo_6k', label: 'RED 科莫多 6K', short: 'RED Komodo 6K', prompt: 'shot on RED Komodo 6K with RED IPP2 color pipeline, Super35 global-shutter sensor, crisp modern digital detail, clean shadows, crisp action-movie look' },
      { id: 'panavision_dxl2', label: '潘那维申 DXL2', short: 'Panavision DXL2', prompt: 'shot on Panavision DXL2 with Panavision DXL color science, large-format Monstro 8K VV sensor, signature organic highlight rolloff, rich filmic texture, premium modern cinema look' },
      { id: 'blackmagic_ursa_12k', label: '黑魔法 URSA 12K', short: 'Blackmagic URSA 12K', prompt: 'shot on Blackmagic URSA Cine 12K with Blackmagic Generation 5 color science, Super35 12K sensor, rich filmic tones, indie-cinema aesthetic' },
    ]
    const LENS_PROFILES = [
      { id: 'arri_signature_prime', label: '阿莱大师定焦', short: 'ARRI Signature Prime', prompt: 'ARRI Signature Prime lens, large-format coverage, creamy organic bokeh, gentle contrast, smooth highlight rolloff, soft flattering flares' },
      { id: 'cooke_s7i', label: '库克 S7/i', short: 'Cooke S7/i', prompt: 'Cooke S7/i lens, legendary Cooke Look, warm color bias, gentle contrast, soft rounded bokeh, classic flattering skin rendering' },
      { id: 'zeiss_supreme_prime', label: '蔡司至尊定焦', short: 'Zeiss Supreme Prime', prompt: 'Zeiss Supreme Prime lens, neutral modern color, high micro-contrast, sharp yet refined detail, clean bokeh' },
      { id: 'canon_sumire_prime', label: '佳能 Sumire 定焦', short: 'Canon Sumire Prime', prompt: 'Canon Sumire Prime lens, soft organic character, warm gentle color rendering, dreamy rounded bokeh, cinematic softness for portraits' },
      { id: 'anamorphic_cooke', label: 'Cooke 变形宽银幕', short: 'Cooke Anamorphic', prompt: 'Cooke anamorphic lens, oval bokeh, horizontal blue streaks for flares, wide cinematic framing, 2.39:1 anamorphic cinematic feel' },
      { id: 'macro_100mm', label: '100mm 微距', short: 'Macro 100mm', prompt: 'macro 100mm prime lens, extremely shallow depth of field, razor-thin focus plane, smooth creamy bokeh, detail-rich close-up rendering' },
    ]
    const CAMERA_FOCALS = [14, 18, 24, 35, 40, 50, 65, 85, 100, 135, 200]
    const CAMERA_APERTURES = [1.2, 1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16]
    const CAMERA_DEFAULTS = { camera: 'arri_alexa_mini_lf', lens: 'arri_signature_prime', focal: 50, aperture: 4 }

    function cameraFocalPrompt(mm) {
      if (mm <= 16) return `${mm}mm ultra-wide-angle perspective, strong spatial depth, pronounced edge distortion, immersive wide coverage`
      if (mm <= 24) return `${mm}mm wide-angle perspective, exaggerated depth, strong foreground/background separation, environment-forward framing`
      if (mm <= 35) return `${mm}mm slight-wide cinematic perspective, natural environmental context, balanced depth, classic story-telling framing`
      if (mm <= 50) return `${mm}mm standard/normal perspective, close to natural human eye perspective, neutral spatial compression, flattering portrait framing`
      if (mm <= 85) return `${mm}mm short-telephoto portrait perspective, mild background compression, flattering facial rendering, subject isolation`
      if (mm <= 135) return `${mm}mm telephoto perspective, moderate compression, strong subject isolation from background, cinematic close-up`
      return `${mm}mm long-telephoto perspective, strong background compression, highly isolated subject on compressed flat background, powerful dramatic framing`
    }

    function cameraAperturePrompt(f) {
      if (f <= 1.4) return `shot wide open at f/${f}, extremely shallow depth of field, strong creamy bokeh, razor-thin focus plane, dreamy background separation`
      if (f <= 2) return `shot at f/${f}, very shallow depth of field, smooth cinematic bokeh, clear subject-from-background separation`
      if (f <= 2.8) return `shot at f/${f}, shallow depth of field, soft bokeh, natural subject isolation`
      if (f <= 4) return `shot at f/${f}, moderate depth of field, gentle falloff, clean background blur without over-smoothing`
      if (f <= 5.6) return `shot at f/${f}, balanced depth of field, background retains context while subject remains clearly in focus`
      if (f <= 8) return `shot at f/${f}, wide depth of field, environment and subject both sharp, documentary / landscape style`
      return `shot at f/${f}, very wide depth of field, extensive sharpness from foreground to background, wide-open environmental feel`
    }

    function buildCameraPrompt(input) {
      const camera = CAMERA_PROFILES.find((item) => item.id === input.camera) || CAMERA_PROFILES[0]
      const lens = LENS_PROFILES.find((item) => item.id === input.lens) || LENS_PROFILES[0]
      return [
        'the following parameters describe the virtual camera, lens, and exposure used to render this image — they are camera direction, NOT objects to add inside the frame; do not add any physical camera, lens, tripod, viewfinder, or photography equipment into the image',
        camera.prompt,
        lens.prompt,
        cameraFocalPrompt(input.focal),
        cameraAperturePrompt(input.aperture),
        'keep the subjects, scene, and action unchanged — apply these as optical and sensor characteristics only',
        `[camera body: ${camera.short} · lens: ${lens.short} · focal: ${input.focal}mm · aperture: f/${input.aperture}]`,
      ].join(', ')
    }

    const OPENAI_STANDARD_MODELS = new Set([
      'gpt-image-1.5', 'gpt-image-1', 'gpt-image-1-mini', 'chatgpt-image-latest', 'dall-e-3',
    ])
    const GPT_IMAGE_25_QUALITIES = ['auto', 'low', 'medium', 'high', 'xhigh', 'max']
    const GPT_IMAGE_COMPLEXITIES = ['auto', 'low', 'medium', 'high']
    const GPT_IMAGE_OUTPUT_FORMATS = ['png', 'jpeg', 'webp', 'gif']
    const GPT_IMAGE_GIF_SIZES = {
      '1:1': '512x512', '4:3': '592x448', '3:4': '448x592',
      '16:9': '896x512', '9:16': '512x896', '3:2': '768x512', '2:3': '512x768', '21:9': '1024x448',
    }
    const GIF_FRAME_OPTIONS = [2, 4, 6, 8, 9, 10, 12, 16]
    const GIF_MS_OPTIONS = [50, 80, 100, 120, 150, 200, 300, 500]
    function isGptImage26(model) {
      return /^gpt-image-2\.6/i.test(String(model || ''))
    }
    const OPENAI_TIER_PIXELS = {
      '1K': {
        '1:1': '1024x1024', '4:3': '1024x768', '3:4': '768x1024',
        '16:9': '1280x720', '9:16': '720x1280', '3:2': '1024x688', '2:3': '688x1024', '21:9': '1344x576',
      },
      '2K': {
        '1:1': '2048x2048', '4:3': '2048x1536', '3:4': '1536x2048',
        '16:9': '2048x1152', '9:16': '1152x2048', '3:2': '2048x1360', '2:3': '1360x2048', '21:9': '2560x1088',
      },
      '3K': {
        '1:1': '2880x2880', '4:3': '3072x2304', '3:4': '2304x3072',
        '16:9': '3072x1728', '9:16': '1728x3072', '3:2': '3072x2048', '2:3': '2048x3072', '21:9': '3584x1536',
      },
      '4K': {
        '1:1': '2880x2880', '4:3': '3264x2448', '3:4': '2448x3264',
        '16:9': '3840x2160', '9:16': '2160x3840', '3:2': '3456x2304', '2:3': '2304x3456', '21:9': '3840x1648',
      },
    }

    /* ---------------------------------------------------------------- */
    /* Utilities                                                         */
    /* ---------------------------------------------------------------- */

    function formatTime(value) {
      try {
        return new Date(value).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
      } catch {
        return ''
      }
    }

    function resultLayers(item) {
      if (!item) return []
      if (Array.isArray(item.layers) && item.layers.length > 0) {
        return item.layers.filter((layer) => layer && layer.url)
      }
      return item.url ? [{ id: item.id, url: item.url, mime: item.mime, bytes: item.bytes }] : []
    }

    function isLayerBackground(layer) {
      if (!layer) return false
      if (typeof layer.background === 'boolean') return layer.background
      const mime = String(layer.mime || '').toLowerCase()
      if (mime === 'image/jpeg' || mime === 'image/jpg') return true
      return /\.(jpe?g)(?:\?|$)/i.test(String(layer.id || layer.url || ''))
    }

    function layerLabel(layer, layerIndex) {
      return `图层 ${layerIndex + 1}${isLayerBackground(layer) ? '（背景）' : ''}`
    }

    function sizesFor(provider, model) {
      if (!provider) return []
      const mapped = provider.sizeByModel && provider.sizeByModel[model]
      return Array.isArray(mapped) && mapped.length > 0 ? mapped : (provider.sizes || [])
    }

    function qualitiesFor(provider, model) {
      if (!provider || !provider.supportsQuality) return []
      if (provider.id === 'openai' && /^gpt-image-2\.5/i.test(String(model || ''))) return GPT_IMAGE_25_QUALITIES
      const mapped = provider.qualityByModel && provider.qualityByModel[model]
      return Array.isArray(mapped) && mapped.length > 0 ? mapped : (provider.qualities || [])
    }

    function modelsFor(provider) {
      if (!provider) return []
      const models = Array.isArray(provider.models) ? [...provider.models] : []
      if (provider.model && !models.includes(provider.model)) models.unshift(provider.model)
      return models
    }

    function providerById(status, id) {
      if (!status || !Array.isArray(status.providers)) return undefined
      return status.providers.find((item) => item.id === id)
    }

    function icon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('rect', { key: 'a', x: 3.8, y: 6, width: 16.4, height: 12.5, rx: 2.6 }),
        h('circle', { key: 'b', cx: 14.9, cy: 10.2, r: 1.25 }),
        h('path', { key: 'c', d: 'm5.2 16 3.9-3.9a2 2 0 0 1 2.8 0l2.9 2.9' }),
        h('path', { key: 'd', d: 'M19 3.5v2.6M17.7 4.8h2.6' }),
      ])
    }

    function downloadIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('path', { key: 'a', d: 'M12 4v10' }),
        h('path', { key: 'b', d: 'm8 10 4 4 4-4' }),
        h('path', { key: 'c', d: 'M5 19h14' }),
      ])
    }

    function expandIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('path', { key: 'a', d: 'M9 4H4v5' }),
        h('path', { key: 'b', d: 'M15 4h5v5' }),
        h('path', { key: 'c', d: 'M15 20h5v-5' }),
        h('path', { key: 'd', d: 'M9 20H4v-5' }),
      ])
    }

    function closeIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('path', { key: 'a', d: 'M6.5 6.5l11 11' }),
        h('path', { key: 'b', d: 'M17.5 6.5l-11 11' }),
      ])
    }

    function plusIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('path', { key: 'v', d: 'M12 5v14' }),
        h('path', { key: 'h', d: 'M5 12h14' }),
      ])
    }

    function dashedCirclePlusIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.1, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('circle', { key: 'ring', cx: 12, cy: 12, r: 10.7, strokeDasharray: '1.8 2.7', opacity: 0.9 }),
        h('path', { key: 'v', d: 'M12 7.4v9.2' }),
        h('path', { key: 'h', d: 'M7.4 12h9.2' }),
      ])
    }

    function annotatePinIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('path', { key: 'pin', d: 'M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10Z' }),
        h('circle', { key: 'dot', cx: 12, cy: 11, r: 2.2 }),
      ])
    }

    function maskIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('path', { key: 'brush', d: 'M14.5 5.5 18.5 9.5 9 19H5v-4Z' }),
        h('path', { key: 'tip', d: 'M12.5 7.5 16.5 11.5' }),
        h('path', { key: 'star', d: 'M19 15.5v4M17 17.5h4' }),
      ])
    }

    const ANNOTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="36" viewBox="0 0 32 36">'
      + '<path d="M16 34C16 34 6 24.4 6 15a10 10 0 1 1 20 0c0 9.4-10 19-10 19Z" fill="#ff3b30" stroke="#ffffff" stroke-width="2.2" stroke-linejoin="round"/>'
      + '<path d="M16 10.5v9M11.5 15h9" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>'
      + '</svg>',
    )}") 16 34, crosshair`

    function formatBytesCompact(bytes) {
      const value = Number(bytes) || 0
      if (value < 1024) return `${value} B`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`
      return `${(value / (1024 * 1024)).toFixed(1)} MB`
    }

    function githubIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'currentColor', 'aria-hidden': 'true',
      }, h('path', {
        d: 'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z',
      }))
    }

    function penIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('path', { key: 'body', d: 'M4.5 19.5 5.8 14.8 15.7 4.9a2.1 2.1 0 0 1 3 0l.4.4a2.1 2.1 0 0 1 0 3L9.2 18.2Z' }),
        h('path', { key: 'tip', d: 'm13.6 7 3.4 3.4' }),
        h('path', { key: 'base', d: 'M4.5 19.5 9.2 18.2' }),
      ])
    }

    function translateIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('rect', { key: 'zh', x: 3.2, y: 3.2, width: 8.2, height: 10.4, rx: 1.8 }),
        h('path', { key: 'zh-v', d: 'M7.3 5.8v5.2' }),
        h('path', { key: 'zh-h1', d: 'M5.4 7.7h3.8' }),
        h('path', { key: 'zh-h2', d: 'M5.4 9.8h3.8' }),
        h('rect', { key: 'en', x: 12.6, y: 10.4, width: 8.2, height: 10.4, rx: 1.8 }),
        h('path', { key: 'en-a', d: 'm14.8 18 2-4.7L18.8 18' }),
        h('path', { key: 'en-bar', d: 'M15.6 16.3h2.5' }),
      ])
    }

    function spark(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('path', { key: '1', d: 'M12 3v4M12 17v4M3 12h4M17 12h4' }),
        h('path', { key: '2', d: 'm5.6 5.6 2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8' }),
      ])
    }

    function emptyCanvasIcon(size) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, [
        h('rect', { key: 'frame', x: 3.2, y: 4.5, width: 17.6, height: 15, rx: 3 }),
        h('circle', { key: 'sun', cx: 8.6, cy: 9.6, r: 1.5 }),
        h('path', { key: 'hill', d: 'm5.6 16.4 4.1-4.1 3 3 2.5-2.5 3.2 3.6' }),
      ])
    }

    /** Full-canvas dot field; every dot breathes on its own random phase. */
    function DotField(props) {
      const canvasRef = React.useRef(null)
      const animated = !(props && props.animated === false)
      React.useEffect(() => {
        const canvas = canvasRef.current
        if (!canvas) return undefined
        const context = canvas.getContext('2d')
        if (!context) return undefined

        const reduced = !animated || (typeof window.matchMedia === 'function'
          && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        let frame = 0
        let width = 0
        let height = 0
        let dots = []
        let color = 'rgb(128,128,128)'

        const build = () => {
          const rect = canvas.getBoundingClientRect()
          width = Math.max(1, Math.round(rect.width))
          height = Math.max(1, Math.round(rect.height))
          canvas.width = Math.round(width * dpr)
          canvas.height = Math.round(height * dpr)
          context.setTransform(dpr, 0, 0, dpr, 0, 0)
          color = getComputedStyle(canvas).color || color
          dots = []
          const gap = 12
          const inset = 8
          for (let y = inset; y <= height - inset; y += gap) {
            for (let x = inset; x <= width - inset; x += gap) {
              dots.push({
                x,
                y,
                radius: 1.4 + Math.random() * 0.35,
                jitter: (Math.random() - 0.5) * 0.4,
                floor: 0.05 + Math.random() * 0.02,
                peak: 0.34 + Math.random() * 0.08,
              })
            }
          }
        }

        const draw = (time) => {
          context.clearRect(0, 0, width, height)
          context.fillStyle = color
          const seconds = time / 1000
          const halfWidth = Math.max(1, width / 2)
          const halfHeight = Math.max(1, height / 2)
          const maxRadius = Math.max(1, Math.hypot(halfWidth, halfHeight))
          const breath = 0.72 + 0.28 * Math.sin(seconds * 0.85)
          for (const dot of dots) {
            const radial = Math.hypot(dot.x - halfWidth, dot.y - halfHeight) / maxRadius
            const edgeT = Math.max(0, Math.min(1, (radial - 0.94) / 0.06))
            const mask = 1 - edgeT * edgeT * (3 - 2 * edgeT)
            const wave = 0.5 + 0.5 * Math.sin(seconds * 0.8 - radial * 2.4 + dot.jitter)
            context.globalAlpha = (reduced ? 0.22 : (dot.floor + (dot.peak - dot.floor) * wave) * breath) * mask
            context.beginPath()
            context.arc(dot.x, dot.y, dot.radius, 0, Math.PI * 2)
            context.fill()
          }
          context.globalAlpha = 1
          if (!reduced) frame = requestAnimationFrame(draw)
        }

        build()
        if (reduced) draw(1200)
        else frame = requestAnimationFrame(draw)

        const observer = typeof ResizeObserver === 'function'
          ? new ResizeObserver(() => {
            build()
            if (reduced) draw(1200)
          })
          : null
        if (observer) observer.observe(canvas)

        return () => {
          cancelAnimationFrame(frame)
          if (observer) observer.disconnect()
        }
      }, [])

      return h('canvas', { ref: canvasRef, className: 'is-dot-canvas', 'aria-hidden': 'true' })
    }

    // Only the public prompt modal uses these versioned Cache Storage buckets.
    // No service worker, global interception, local/private content or search terms.
    const PUBLIC_PROMPT_BUCKET = 'dsh-image-studio:public-prompts:v1:'
    const PUBLIC_PROMPT_POLICY = 'x-image-studio-public-persistence'
    const publicFilterKeys = {
      navxd: ['model', 'style', 'type'], upma: ['category', 'style', 'scene'],
      canghe: ['category', 'style', 'scene'], motuart: ['category'],
    }
    const publicImageRules = {
      navxd: [/(^|\.)navxd\.com$/, '/wp-content/uploads/'],
      upma: [/(^|\.)upma\.cn$/, '/website-assets/image-prompts/'],
      canghe: [/(^|\.)canghe\.ai$/, '/images/'],
      motuart: [/^api\.motuart\.com$/, '/api/v1/static/prompts/'],
    }
    const publicPageRules = {
      navxd: /^(?:www\.)?navxd\.com$/, upma: /^(?:www\.)?upma\.cn$/,
      canghe: /^(?:github\.com|gpt-image2\.canghe\.ai)$/, motuart: /^(?:www\.)?motuart\.com$/,
    }
    const publicCatalogFreshMs = 6 * 60 * 60 * 1000
    const publicCacheLimits = {
      pages: { entry: 2 * 1024 * 1024, bytes: 16 * 1024 * 1024, count: 64, ttl: 30 * 86400_000 },
      images: { entry: 12 * 1024 * 1024, bytes: 48 * 1024 * 1024, count: 160, ttl: 30 * 86400_000 },
    }
    const publicCacheWrites = new Map()
    const publicImageRequests = new Map()
    const publicCatalogRequests = new Map()
    const PUBLIC_PROMPT_LAST = 'dsh-image-studio:public-prompt-location:v1'
    const PUBLIC_PROMPT_FAVORITES = 'dsh-image-studio:public-prompt-favorites:v1'
    const PUBLIC_PROMPT_FAVORITE_LIMIT = 120
    const PROMPT_TOOLS_PREFERENCE = 'dsh-image-studio:prompt-tools:v1'
    const publicPromptSources = [
      { id: 'navxd', label: 'NavXD 提示词库' },
      { id: 'canghe', label: 'GPT-Image2 Gallery' },
      { id: 'upma', label: 'UPMA Prompt Atlas' },
      { id: 'motuart', label: '墨图 AI' },
    ]

    function readPromptBrowserPreference(key, fallback) {
      try { return JSON.parse(window.localStorage.getItem(key)) ?? fallback } catch { return fallback }
    }

    function writePromptBrowserPreference(key, value) {
      try { window.localStorage.setItem(key, JSON.stringify(value)); return true } catch { return false }
    }

    function parsePublicPromptLocation(key) {
      const prefix = `${API}/prompts/catalog?`
      if (typeof key !== 'string' || !key.startsWith(prefix) || key.length > 2048) return null
      const params = new URLSearchParams(key.slice(prefix.length))
      if (publicCatalogKey(params) !== key) return null
      const { source, page, ...filters } = Object.fromEntries(params)
      return { source, page: Number(page), filters }
    }

    function promptFavoriteId(source, item) {
      // URLs are only accepted through the same unsigned public-asset allowlist as the cache.
      const origin = canonicalPublicAsset(source, item.pageUrl, 'page')
      const id = typeof item.id === 'string' && /^[\p{L}\p{M}\p{N}_ .-]{1,256}$/u.test(item.id)
        && !/^public-item-\d+$/.test(item.id) ? item.id : ''
      const identity = origin || id || canonicalPublicAsset(source, item.image, 'image')
      return identity ? `${source}:${identity}` : ''
    }

    function readPromptFavorites() {
      const rows = readPromptBrowserPreference(PUBLIC_PROMPT_FAVORITES, [])
      return Array.isArray(rows) ? rows.slice(0, PUBLIC_PROMPT_FAVORITE_LIMIT).filter((entry) => {
        if (!entry || typeof entry.id !== 'string' || entry.id.length > 2060) return false
        if (entry.snapshot && typeof entry.source === 'string') return entry.id.startsWith(`${entry.source}:`)
        const location = parsePublicPromptLocation(entry.page)
        return location && entry.id.startsWith(`${location.source}:`)
      }) : []
    }

    function readPromptToolsPreference() {
      const raw = readPromptBrowserPreference(PROMPT_TOOLS_PREFERENCE, null)
      const loras = Array.isArray(raw?.loras) ? raw.loras.slice(0, 30).map((lora, index) => ({
        id: typeof lora?.id === 'string' ? lora.id : `lora-${index}`,
        name: typeof lora?.name === 'string' ? lora.name.slice(0, 80) : '',
        value: Math.min(1, Math.max(0, Number(lora?.value) || 0)),
        enabled: lora?.enabled !== false,
      })).filter((lora) => lora.name) : []
      return { expansion: raw?.expansion === true, deletePrompt: raw?.deletePrompt === true, loras }
    }

    function buildPromptToolsSuffix(tools) {
      const parts = []
      if (tools.expansion) parts.push('-prompt')
      if (tools.deletePrompt) parts.push('-delete')
      const enabledLoras = (tools.loras || []).filter((lora) => lora.enabled)
      if (enabledLoras.length > 0) {
        parts.push(`-lora ${enabledLoras.map((lora) => `${lora.name}:${Number(lora.value).toFixed(2)}`).join(' ')}`)
      }
      return parts.join(' ')
    }

    function mergeSeedSuffix(value, seedValue) {
      const text = String(value === undefined || value === null ? '' : value)
      const seed = String(seedValue === undefined || seedValue === null ? '' : seedValue).trim()
      if (seed === '') return text
      const stripped = text
        .replace(/(^|[\s\u4e00-\u9fff])--?seed\s*(?:[:：=]\s*)?\d+(?=\s|$)/gi, '$1')
        .replace(/[ \t]{2,}/g, ' ')
        .trim()
      return `${stripped}${stripped ? ' ' : ''}-seed ${seed}`
    }

    // Lucide Heart v0.468.0 (ISC); attribution and permission notice below.
    // https://github.com/lucide-icons/lucide/blob/0.468.0/icons/heart.svg
    /* ISC License
    Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.
    Permission to use, copy, modify, and/or distribute this software for any
    purpose with or without fee is hereby granted, provided that the above
    copyright notice and this permission notice appear in all copies.
    THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
    WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
    MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
    ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
    WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
    ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
    OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE. */
    const promptHeartPath = 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z'
    function promptHeart(active, photo) {
      return h('svg', { viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': 'true',
        fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' },
        photo ? h('path', { d: promptHeartPath, stroke: '#2B2023', strokeWidth: 1.6 }) : null,
        h('path', { d: promptHeartPath, stroke: 'currentColor', strokeWidth: 1, fill: active ? 'currentColor' : 'none' }))
    }

    function PromptFavoriteButton({ active, photo = false, card = false, label, onClick }) {
      return h('button', { type: 'button', className: `is-prompt-heart${card ? ' is-card-heart' : ''}${photo ? ' is-photo-heart' : ''}`,
        'aria-pressed': active, 'aria-label': label, title: label, onClick: (event) => { event.stopPropagation(); onClick() } },
      promptHeart(active, photo))
    }

    function canonicalPublicAsset(source, value, type) {
      try {
        if (typeof value !== 'string' || !value || value.length > 2048) return ''
        const url = new URL(value)
        if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return ''
        if (type === 'image') {
          const rule = Object.hasOwn(publicImageRules, source) && publicImageRules[source]
          return rule && rule[0].test(url.hostname) && url.pathname.startsWith(rule[1]) ? url.href : ''
        }
        return Object.hasOwn(publicPageRules, source) && publicPageRules[source].test(url.hostname) ? url.href : ''
      } catch { return '' }
    }

    function publicCatalogKey(params) {
      const source = params.get('source')
      if (!Object.hasOwn(publicFilterKeys, source) || params.has('q')) return ''
      const page = params.get('page')
      if (!/^\d{1,4}$/.test(page || '') || Number(page) < 1) return ''
      const key = new URLSearchParams({ source, page: String(Number(page)) })
      for (const [name] of params) {
        if (params.getAll(name).length !== 1 || !['source', 'page', ...publicFilterKeys[source]].includes(name)) return ''
      }
      for (const name of publicFilterKeys[source].slice().sort()) {
        const value = params.get(name)
        if (!value) continue
        if (value.length > 96 || !/^[\p{L}\p{M}\p{N} _・.-]+$/u.test(value)) return ''
        key.set(name, value)
      }
      return `${API}/prompts/catalog?${key}`
    }

    function canonicalPublicImage(proxy) {
      try {
        const url = new URL(proxy, window.location.origin)
        if (url.origin !== window.location.origin || url.pathname !== `${API}/prompts/image` || url.hash) return ''
        const source = url.searchParams.get('source')
        for (const [name] of url.searchParams) {
          if (!['source', 'url', 'tier'].includes(name) || url.searchParams.getAll(name).length !== 1) return ''
        }
        const stable = canonicalPublicAsset(source, url.searchParams.get('url'), 'image')
        const tier = url.searchParams.get('tier')
        if (!stable || (tier && !['thumb', 'full'].includes(tier))) return ''
        const params = new URLSearchParams({ source, url: stable })
        // Tier affects host eviction, not the actual image bytes.
        return `${API}/prompts/image?${params}`
      } catch { return '' }
    }

    function publicCatalogSnapshot(source, value) {
      if (!value || value.source !== source || !Array.isArray(value.items) || value.items.length > 100) return null
      const text = (value, limit) => typeof value === 'string' && value.length <= limit ? value : ''
      const items = []
      for (const item of value.items) {
        if (!item || typeof item !== 'object') return null
        const prompt = text(item.prompt, 120_000)
        if (item.prompt && !prompt) return null // Never persist a truncated prompt.
        const id = text(item.id, 256)
        items.push({ id: id && !/[/:?@#]/.test(id) ? id : `public-item-${items.length}`, title: text(item.title, 1024), description: text(item.description, 8192), prompt,
          image: canonicalPublicAsset(source, item.image, 'image'), pageUrl: canonicalPublicAsset(source, item.pageUrl, 'page'),
          category: text(item.category, 256), categoryLabel: text(item.categoryLabel, 256),
        })
      }
      const filters = {}
      for (const name of ['styles', 'types', 'models', 'categories', 'scenes']) {
        const rows = value.filters?.[name]
        filters[name] = Array.isArray(rows) ? rows.slice(0, 256).filter((row) => Array.isArray(row) && row.length === 2
          && row.every((part) => typeof part === 'string' && part.length <= 96)).map((row) => [...row]) : []
      }
      return { source, items, filters, page: Number(value.page) || 1, totalPages: Number(value.totalPages) || 1,
        total: Number(value.total) || 0, updatedAt: Number(value.updatedAt) || 0,
        checkedAt: Number(value.checkedAt || value.updatedAt) || 0 }
    }

    function fetchPublicCatalog(params, publicKey, forceRefresh) {
      const requestPath = '/prompts/catalog?' + params.toString()
      const requestKey = publicKey + (forceRefresh ? ':refresh' : '')
      const pending = publicCatalogRequests.get(requestKey)
      if (pending) return pending
      let policy = null
      const request = api(requestPath, { cache: 'no-store' }, (headers) => { policy = headers.get(PUBLIC_PROMPT_POLICY) })
        .then((value) => ({ value, policy })).finally(() => publicCatalogRequests.delete(requestKey))
      publicCatalogRequests.set(requestKey, request)
      return request
    }

    function publicCacheAvailable() {
      try { return !!window.caches } catch { return false }
    }

    const cacheRequest = (key) => new Request(new URL(key, window.location.origin).href)

    async function publicCacheRead(bucket, key) {
      if (!key || !publicCacheAvailable()) return null
      try {
        const cache = await window.caches.open(PUBLIC_PROMPT_BUCKET + bucket)
        const request = cacheRequest(key)
        const response = await cache.match(request)
        const stamp = Number(response?.headers.get('x-is-saved')) || 0
        if (!stamp || Date.now() - stamp > publicCacheLimits[bucket].ttl) return null
        return response
      } catch { return null }
    }

    function publicCacheUpdate(bucket, key, body, mime = 'application/json') {
      if (!key || !publicCacheAvailable()) return Promise.resolve(false)
      const limit = publicCacheLimits[bucket]
      if (body && body.size > limit.entry) return Promise.resolve(false)
      // Serialize insert+eviction for concurrent requests in this workbench, not fetches.
      const write = (publicCacheWrites.get(bucket) || Promise.resolve()).then(async () => {
        const cache = await window.caches.open(PUBLIC_PROMPT_BUCKET + bucket)
        const request = cacheRequest(key)
        if (!body) return cache.delete(request)
        const entries = await Promise.all((await cache.keys()).filter((existing) => existing.url !== request.url).map(async (existing) => {
          const current = await cache.match(existing)
          return { existing, at: Number(current?.headers.get('x-is-saved')) || 0,
            size: Number(current?.headers.get('x-is-bytes')) || limit.entry }
        }))
        entries.sort((a, b) => b.at - a.at)
        let total = body.size
        let count = 1
        for (const entry of entries) {
          if (Date.now() - entry.at > limit.ttl || total + entry.size > limit.bytes || count >= limit.count) {
            await cache.delete(entry.existing)
          } else {
            total += entry.size
            count++
          }
        }
        await cache.put(request, new Response(body, { headers: { 'content-type': mime,
          'x-is-bytes': String(body.size), 'x-is-saved': String(Date.now()) } }))
        return true
      }).catch(() => false)
      publicCacheWrites.set(bucket, write)
      return write
    }

    async function readPublicCatalog(key, source) {
      try {
        const response = await publicCacheRead('pages', key)
        const snapshot = response ? publicCatalogSnapshot(source, await response.json()) : null
        if (!snapshot || snapshot.page !== Number(new URL(key, window.location.origin).searchParams.get('page'))) return null
        return snapshot
      } catch { return null }
    }

    async function loadPublicImage(proxy, key) {
      const pending = publicImageRequests.get(key)
      if (pending) return pending
      const load = (async () => {
        const cached = await publicCacheRead('images', key)
        if (cached) return cached.blob()
        const response = await fetch(proxy, { cache: 'no-store', credentials: 'same-origin' })
        if (!response.ok || !/^image\/(?:png|jpe?g|webp|gif|avif|bmp|x-icon|tiff|heic|heif)(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
          throw new Error('无法读取公开预览图')
        }
        const blob = await response.blob()
        if (!blob.size || blob.size > publicCacheLimits.images.entry) throw new Error('公开预览图为空或超出大小限制')
        if (response.headers.get(PUBLIC_PROMPT_POLICY) === 'allow' && !/\bno-store\b/i.test(response.headers.get('cache-control') || '')) {
          await publicCacheUpdate('images', key, blob, blob.type)
        }
        return blob
      })().finally(() => publicImageRequests.delete(key))
      publicImageRequests.set(key, load)
      return load
    }

    function PublicPromptImage({ src, alt, loading, decoding }) {
      const ref = React.useRef(null)
      const [resolved, setResolved] = React.useState(null)
      const key = canonicalPublicImage(src)
      const enhanced = key && publicCacheAvailable() && typeof URL.createObjectURL === 'function'
      React.useEffect(() => {
        if (!enhanced) return undefined
        let active = true
        let objectUrl = ''
        const start = () => loadPublicImage(src, key).then((blob) => {
          if (!active) return
          objectUrl = URL.createObjectURL(blob)
          setResolved({ src, url: objectUrl })
        }).catch(() => { if (active) setResolved({ src, url: src }) }) // Preserve ordinary <img> behavior if enhancement fails.
        let observer
        if (loading === 'lazy' && typeof IntersectionObserver !== 'undefined' && ref.current) {
          observer = new IntersectionObserver((entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return
            observer.disconnect()
            start()
          }, { rootMargin: '160px' })
          observer.observe(ref.current)
        } else start()
        return () => {
          active = false
          observer?.disconnect()
          if (objectUrl) URL.revokeObjectURL(objectUrl)
        }
      }, [src, key, enhanced, loading])
      const visibleUrl = enhanced ? (resolved?.src === src ? resolved.url : '') : src
      return h('img', { ref, src: visibleUrl || undefined, alt, loading, decoding })
    }

    async function api(path, options, onHeaders) {
      const init = { ...options }
      init.headers = { accept: 'application/json', ...(options && options.headers) }
      if (init.body !== undefined) init.headers['content-type'] = 'application/json'
      let response
      try {
        response = await fetch(`${API}${path}`, init)
      } catch (error) {
        const failure = new Error(`无法连接宿主路由（${error instanceof Error ? error.message : String(error)}）。`)
        failure.code = 'host-unreachable'
        throw failure
      }
      let payload
      try {
        payload = await response.json()
      } catch {
        throw new Error(`宿主返回了无法解析的响应（HTTP ${response.status}）。`)
      }
      if (!response.ok || !payload || payload.ok !== true) {
        const detail = payload && payload.error ? payload.error : {}
        const failure = new Error(detail.message || `请求失败（HTTP ${response.status}）。`)
        failure.code = detail.code || 'internal'
        failure.status = response.status
        failure.provider = detail.provider
        throw failure
      }
      if (onHeaders) onHeaders(response.headers)
      return adaptApiAssetUrls(payload.value)
    }

    /* ---------------------------------------------------------------- */
    /* Styles                                                            */
    /* ---------------------------------------------------------------- */

    function ensureStyles() {
      if (typeof document === 'undefined') return
      const existing = document.getElementById(STYLE_ID)
      if (existing) existing.remove()
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = `
.is-page {
  height: 100%; overflow: hidden; box-sizing: border-box;
  display: flex; flex-direction: column;
  padding: calc(var(--dsh-frame-top-clearance, 0px) + 18px) 32px 24px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
}
.is-page *, .is-page *::before, .is-page *::after { box-sizing: border-box; }

/* 素雅配色：只覆盖工作台自己的作用域，跟随外观时完全沿用 DSH 变量。 */
.is-page[data-studio-theme="mist"] {
  color-scheme: light;
  --dsw-alias-bg-base: #f2f6f4; --dsw-alias-bg-layer-1: #fbfdfc; --dsw-alias-bg-layer-2: #eaf1ee; --dsw-alias-bg-layer-3: #dee9e4; --dsw-alias-bg-overlay: #fbfdfc;
  --dsw-alias-border-l1: #d8e3de; --dsw-alias-border-l2: #c6d6cf; --dsw-alias-border-l3: #b4c9c1;
  --dsw-alias-label-primary: #24312c; --dsw-alias-label-secondary: #586b63; --dsw-alias-label-tertiary: #7c8f87;
  --dsw-alias-state-idle-primary: #8ea19a; --dsw-alias-brand-primary: #5c8a7b; --dsw-alias-state-success-primary: #4d876c;
  --dsw-alias-state-warn-primary: #bd8a4e; --dsw-alias-state-error-primary: #b45b53;
  --dsw-alias-state-business-primary: #5c8a7b; --dsw-alias-state-business-tertiary: #dcebe5;
}
.is-page[data-studio-theme="cream"] {
  color-scheme: light;
  --dsw-alias-bg-base: #faf7f1; --dsw-alias-bg-layer-1: #fffdf8; --dsw-alias-bg-layer-2: #f3ece1; --dsw-alias-bg-layer-3: #eadfce; --dsw-alias-bg-overlay: #fffdf8;
  --dsw-alias-border-l1: #e6dac9; --dsw-alias-border-l2: #d8c8b1; --dsw-alias-border-l3: #c9b79d;
  --dsw-alias-label-primary: #3a3126; --dsw-alias-label-secondary: #6f6354; --dsw-alias-label-tertiary: #948674;
  --dsw-alias-state-idle-primary: #a89a86; --dsw-alias-brand-primary: #a97c54; --dsw-alias-state-success-primary: #5f8259;
  --dsw-alias-state-warn-primary: #c08b3f; --dsw-alias-state-error-primary: #b45a48;
  --dsw-alias-state-business-primary: #a97c54; --dsw-alias-state-business-tertiary: #f1e2ce;
}
.is-page[data-studio-theme="haze"] {
  color-scheme: light;
  --dsw-alias-bg-base: #f3f6fa; --dsw-alias-bg-layer-1: #fcfdff; --dsw-alias-bg-layer-2: #eaeff7; --dsw-alias-bg-layer-3: #dfe7f1; --dsw-alias-bg-overlay: #fcfdff;
  --dsw-alias-border-l1: #d6dfe9; --dsw-alias-border-l2: #c5d2e0; --dsw-alias-border-l3: #b3c4d6;
  --dsw-alias-label-primary: #28323f; --dsw-alias-label-secondary: #5b6878; --dsw-alias-label-tertiary: #7f8c9c;
  --dsw-alias-state-idle-primary: #91a0b1; --dsw-alias-brand-primary: #5f7fa5; --dsw-alias-state-success-primary: #4f7f74;
  --dsw-alias-state-warn-primary: #b5864a; --dsw-alias-state-error-primary: #b25b57;
  --dsw-alias-state-business-primary: #5f7fa5; --dsw-alias-state-business-tertiary: #e1e9f5;
}
.is-page[data-studio-theme="lilac"] {
  color-scheme: light;
  --dsw-alias-bg-base: #f8f5f8; --dsw-alias-bg-layer-1: #fefcff; --dsw-alias-bg-layer-2: #f2ebf3; --dsw-alias-bg-layer-3: #eadfec; --dsw-alias-bg-overlay: #fefcff;
  --dsw-alias-border-l1: #e3d7e5; --dsw-alias-border-l2: #d3c3d6; --dsw-alias-border-l3: #c2afc7;
  --dsw-alias-label-primary: #382f3d; --dsw-alias-label-secondary: #6b5f70; --dsw-alias-label-tertiary: #8f8194;
  --dsw-alias-state-idle-primary: #a294a8; --dsw-alias-brand-primary: #8a6f99; --dsw-alias-state-success-primary: #5c8272;
  --dsw-alias-state-warn-primary: #b88850; --dsw-alias-state-error-primary: #b45d5f;
  --dsw-alias-state-business-primary: #8a6f99; --dsw-alias-state-business-tertiary: #efe3f2;
}
.is-page[data-studio-night="true"] {
  color-scheme: dark;
  --dsw-alias-bg-base: #0e1311; --dsw-alias-bg-layer-1: #141a17; --dsw-alias-bg-layer-2: #1b2420; --dsw-alias-bg-layer-3: #24312b; --dsw-alias-bg-overlay: #141a17;
  --dsw-alias-border-l1: #27332e; --dsw-alias-border-l2: #35463e; --dsw-alias-border-l3: #465b50;
  --dsw-alias-label-primary: #e7f0eb; --dsw-alias-label-secondary: #a5b6ad; --dsw-alias-label-tertiary: #7c8f85;
  --dsw-alias-state-idle-primary: #6f8379; --dsw-alias-brand-primary: #78b39d; --dsw-alias-state-success-primary: #68b18c;
  --dsw-alias-state-warn-primary: #d1a15f; --dsw-alias-state-error-primary: #e08384;
  --dsw-alias-state-business-primary: #78b39d; --dsw-alias-state-business-tertiary: #22352e;
}
.is-page[data-studio-night="true"] .is-btn-primary {
  background-color: #3f7564;
  background-image: linear-gradient(135deg, #4e8875 0%, #3f7564 48%, #2f5a4c 100%);
  color: #f4fbf7;
  box-shadow: 0 8px 22px -12px rgba(0,0,0,.85), inset 0 0 0 1px rgba(120,179,157,.18);
}
.is-page[data-studio-night="true"] .is-btn-primary:hover:not(:disabled) { filter: brightness(1.05); }
.is-page[data-studio-night="true"] .is-btn-primary::after { background: linear-gradient(105deg, transparent 32%, rgba(255,255,255,.12) 46%, transparent 60%); }
.is-theme-block { margin: 2px 0 16px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.is-expansion-block { margin: 2px 0 16px; padding: 12px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, var(--dsw-alias-border-l1)); border-radius: 12px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 4%, var(--dsw-alias-bg-layer-1)); }
.is-expansion-block .is-field { margin-top: 9px; }
.is-theme-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.is-theme-option {
  display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-width: 0;
  padding: 8px 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; cursor: pointer;
  transition: border-color .15s ease, background .15s ease, box-shadow .15s ease;
}
.is-theme-option:hover { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.is-theme-option.active { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); }
.is-theme-swatches { display: flex; gap: 3px; }
.is-theme-swatch { width: 14px; height: 14px; border-radius: 4px; border: 1px solid rgba(0,0,0,.07); }
.is-theme-name { font-size: 12px; font-weight: 650; line-height: 1.2; }
@media (max-width: 760px) { .is-theme-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.is-shell { width: 100%; max-width: 1180px; margin: 0 auto; flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
.is-head { display: grid; grid-template-columns: minmax(320px, 420px) minmax(0, 1fr); column-gap: 20px; align-items: center; min-width: 0; }
.is-head-main { display: flex; align-items: center; gap: 12px; min-width: 0; grid-column: 1; }
.is-logo {
  position: relative; isolation: isolate; overflow: visible;
  width: 42px; height: 42px; border-radius: 13px; flex: none; display: grid; place-items: center;
  color: var(--dsw-alias-label-primary);
  background-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, var(--dsw-alias-bg-layer-2));
  background-image:
    linear-gradient(145deg, rgba(255,255,255,.52) 0%, rgba(255,255,255,.15) 34%, rgba(255,255,255,.04) 58%, rgba(255,255,255,.22) 100%),
    radial-gradient(90% 80% at 22% 10%, rgba(255,255,255,.62) 0%, transparent 58%);
  border: 1px solid color-mix(in srgb, #fff 55%, var(--dsw-alias-border-l1));
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.8),
    inset 0 -6px 12px rgba(255,255,255,.08),
    inset 0 0 0 1px rgba(255,255,255,.12),
    0 4px 14px rgba(0,0,0,.14),
    0 0 22px color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent),
    0 0 42px color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent);
  backdrop-filter: blur(16px) saturate(1.4);
  -webkit-backdrop-filter: blur(16px) saturate(1.4);
  transition: transform .25s var(--is-ease-spring), box-shadow .25s ease, border-color .25s ease;
}
.is-eyebrow { font-size: 10.5px; letter-spacing: .16em; font-weight: 700; color: var(--dsw-alias-label-secondary); margin: 1px 0 5px; }
.is-title { margin: 0; font-size: 24px; line-height: 1.2; font-weight: 660; letter-spacing: -.02em; }
.is-sub { margin: 6px 0 0; font-size: 13px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.is-head-right { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; grid-column: 2; }
.is-head-right .is-providers { height: 38px; box-sizing: border-box; align-items: center; flex: 0 1 auto; justify-content: flex-start; }
.is-provider-empty {
  height: 38px; box-sizing: border-box; display: inline-flex; align-items: center; gap: 7px;
  padding: 0 12px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary);
  font-size: 11.5px; font-weight: 600; white-space: nowrap;
}
.is-provider-empty-dot { width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--dsw-alias-state-warn-primary); }
.is-head-actions { display: flex; align-items: center; gap: 8px; flex: none; }
.is-head-right .is-head-actions .is-btn { height: 38px; padding: 0 14px; border-radius: 12px; font-size: 12px; }
.is-version-row { display: flex; align-items: center; gap: 8px; margin: 1px 0 5px; }
.is-version-row .is-eyebrow { margin: 0; }
.is-update-inline {
  appearance: none; border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary);
  border-radius: 999px; height: 21px; padding: 0 9px; font: inherit; font-size: 10px; font-weight: 650; letter-spacing: .02em;
  display: inline-flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap;
  transition: background .15s ease, border-color .15s ease, color .15s ease, opacity .15s ease;
}
.is-update-inline:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); }
.is-update-inline:disabled { opacity: .55; cursor: default; }
.is-update-inline.is-update-ready { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
.is-update-inline.is-update-error { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 55%, var(--dsw-alias-border-l1)); }
.is-head-actions .is-btn { height: 30px; padding: 0 10px; font-size: 11.5px; border-radius: 8px; }
.is-chip {
  display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1);
  font-size: 11.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap;
}
.is-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-warn-primary); }
.is-dot.ok { background: var(--dsw-alias-state-success-primary); }
.is-btn {
  appearance: none; border: 1px solid transparent; border-radius: 9px; height: 34px; padding: 0 14px;
  font: inherit; font-size: 12.5px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  cursor: pointer; white-space: nowrap; transition: background .15s ease, border-color .15s ease, opacity .15s ease;
}
.is-btn:disabled { cursor: default; opacity: .5; }
.is-btn-primary { background: var(--dsw-alias-brand-primary); color: #fff; }
.is-btn-primary:hover:not(:disabled) { filter: brightness(.94); }
.is-btn-ghost { background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
.is-btn-ghost:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.is-btn-quiet { background: transparent; color: var(--dsw-alias-label-secondary); padding: 0 8px; }
.is-btn-quiet:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.is-btn-sm { height: 30px; padding: 0 10px; font-size: 11.5px; border-radius: 8px; }
.is-update-btn { height: 30px; padding: 0 10px; font-size: 11.5px; border-radius: 8px; white-space: nowrap; }
.is-update-ready { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-1); }
.is-update-error { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 50%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-state-error-primary); }
.is-update-note { margin: 0 0 12px; padding: 8px 12px; border-radius: 8px; font-size: 12px; line-height: 1.5; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); }
.is-update-note-available {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
}
.is-update-note-updated {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 42%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
}
.is-update-note-error {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-state-error-primary);
}
.is-providers {
  margin: 0; min-width: 0; flex: 1 1 auto; width: auto; max-width: 100%; display: flex; flex-wrap: nowrap; justify-content: center; gap: 2px; padding: 3px 6px; overflow: hidden;
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
}
.is-provider {
  border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary);
  height: 30px; padding: 0 9px; border-radius: 8px; font: inherit; font-size: 12px; font-weight: 600;
  display: inline-flex; align-items: center; gap: 6px; cursor: pointer; white-space: nowrap;
}
.is-provider:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.is-provider.active { background: var(--dsw-alias-bg-base); border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
.is-provider.is-provider-placeholder { opacity: .72; }
.is-provider.is-provider-placeholder:hover, .is-provider.is-provider-placeholder.active { opacity: 1; }
.is-providers.is-setup-providers { width: 100%; max-width: none; flex-wrap: wrap; gap: 4px; overflow: visible; }
.is-providers.is-setup-providers .is-provider { flex: 0 0 auto; }
.is-provider-dot { flex: 0 0 6px; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-warn-primary); }
.is-provider-dot.ok { background: var(--dsw-alias-state-success-primary); }
.is-banner {
  margin-top: 12px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 11px 13px; border-radius: 11px; font-size: 12.5px; line-height: 1.5;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 32%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, var(--dsw-alias-bg-layer-1));
}
.is-banner.error {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 34%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
}
.is-banner .is-banner-main { flex: 1 1 240px; min-width: 0; }
.is-banner strong { font-weight: 650; }
.is-grid { margin-top: 16px; flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(320px, 420px) minmax(0, 1fr); gap: 20px; align-items: stretch; }
.is-card { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; padding: 18px; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.is-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.is-card-title { margin: 0; font-size: 13.5px; font-weight: 650; }
.is-card-hint { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.is-field { margin-bottom: 14px; }
.is-field:last-child { margin-bottom: 0; }
.is-label { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 7px; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.is-count { font-variant-numeric: tabular-nums; font-weight: 500; }
.is-input, .is-select, .is-textarea {
  width: 100%; font: inherit; font-size: 13.5px; color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; outline: none;
  transition: border-color .15s ease, box-shadow .15s ease;
}
.is-input, .is-select { height: 38px; padding: 0 11px; }
.is-select {
  cursor: pointer; appearance: none; padding-right: 28px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none' stroke='%238a94a6' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2.8 4.6 3.2 3.2 3.2-3.2'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 9px center;
}
.is-textarea { min-height: 110px; padding: 11px 13px; line-height: 1.65; resize: vertical; font-size: 14px; }
.is-prompt-card .is-prompt-field { flex: 1 1 auto; min-height: 96px; display: flex; flex-direction: column; }
.is-prompt-card .is-textarea { flex: 1 1 auto; height: auto; min-height: 84px; resize: none; }
.is-prompt-card .is-fields, .is-prompt-card .is-actions, .is-prompt-card .is-tips, .is-prompt-card .is-note, .is-prompt-card .is-banner { flex: none; }
.is-input:focus, .is-select:focus, .is-textarea:focus {
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent);
}
.is-textarea::placeholder, .is-input::placeholder { color: var(--dsw-alias-state-idle-primary); }
.is-reference { flex: 0 0 auto; margin-bottom: 10px; display: flex; flex-direction: column; }
.is-reference-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; row-gap: 6px; gap: 8px; margin-bottom: 6px; }
.is-reference-head .is-label { margin-bottom: 0; }
.is-reference-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-left: auto; }
.is-reference-stage {
  position: relative; flex: none; height: 86px; min-height: 86px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 12px;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 82%, var(--dsw-alias-bg-layer-2)); overflow: hidden; display: flex; align-items: center; justify-content: center;
}
.is-reference-stage.is-dragover {
  border-color: var(--dsw-alias-brand-primary); border-style: solid;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-base));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent);
}
.is-reference-stage.has-images { border-style: solid; justify-content: flex-start; gap: 6px; padding: 6px 8px; overflow-x: auto; overflow-y: hidden; }
.is-reference-stage.is-disabled { opacity: .55; }
.is-reference-item { position: relative; flex: 0 0 auto; width: 56px; height: 56px; border-radius: 7px; overflow: hidden; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }
.is-reference-label { position: absolute; left: 3px; bottom: 3px; z-index: 2; padding: 1px 4px; border-radius: 4px; background: rgba(10,12,16,.68); color: #fff; font-size: 9px; line-height: 1.4; pointer-events: none; }
.is-prompt-field { position: relative; }
.is-prompt-editor { position: relative; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.is-prompt-editor .is-textarea { flex: 1 1 auto; min-height: 84px; resize: none; padding-bottom: 42px; }
.is-prompt-actions { position: absolute; right: 10px; bottom: 10px; z-index: 3; display: flex; align-items: center; gap: 6px; }
.is-prompt-icon-btn {
  width: 28px; height: 28px; padding: 0; display: grid; place-items: center;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, var(--dsw-alias-border-l2)); border-radius: 8px;
  color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-layer-1));
  cursor: pointer; transition: background .16s ease, border-color .16s ease, opacity .16s ease;
}
.is-prompt-icon-btn:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, var(--dsw-alias-bg-layer-1)); }
.is-prompt-icon-btn:disabled { opacity: .45; cursor: not-allowed; }
.is-prompt-icon-btn svg { display: block; flex: none; }
.is-prompt-tools-toggle {
  position: static; z-index: 3; width: 28px; height: 28px; padding: 0;
  display: grid; place-items: center; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 88%, transparent);
  box-shadow: 0 2px 8px rgba(0,0,0,.10); cursor: pointer; transition: background .16s ease, border-color .16s ease, transform .16s ease;
}
.is-prompt-tools-toggle:hover { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-layer-1)); }
.is-prompt-tools-toggle svg { display: block; transition: transform .18s ease; }
.is-prompt-tools-toggle.is-open svg { transform: rotate(180deg); }
.is-prompt-tools-modal { z-index: 12620; }
.is-prompt-tools-dialog {
  width: min(430px, calc(100vw - 32px)); max-height: min(80vh, 560px); box-sizing: border-box;
  padding: 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1); box-shadow: 0 26px 80px rgba(0,0,0,.32);
  display: flex; flex-direction: column; overflow: hidden;
}
.is-prompt-tools-close { margin-left: auto; flex: none; }
.is-prompt-tools-head { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.is-prompt-tools-row { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; margin-top: 9px; font-size: 12px; color: var(--dsw-alias-label-primary); cursor: pointer; }
.is-prompt-tools-row input { accent-color: var(--dsw-alias-brand-primary); }
.is-prompt-tools-label { flex: none; }
.is-prompt-tools-hint { margin-left: auto; font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
.is-prompt-tools-divider { flex: 0 0 auto; height: 1px; margin: 12px 0 10px; background: var(--dsw-alias-border-l1); }
.is-lora-add { flex: 0 0 auto; display: flex; gap: 8px; margin-top: 9px; }
.is-lora-add .is-input { min-width: 0; flex: 1 1 auto; height: 32px; font-size: 12px; }
.is-lora-add .is-btn { flex: none; height: 32px; }
.is-lora-list { display: flex; flex: 1 1 auto; flex-direction: column; gap: 6px; min-height: 72px; max-height: 220px; margin-top: 10px; padding-right: 2px; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
.is-lora-item { display: flex; flex: none; align-items: center; gap: 7px; padding: 7px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); }
.is-lora-item input[type="checkbox"] { flex: none; accent-color: var(--dsw-alias-brand-primary); }
.is-lora-name { flex: 0 1 115px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; color: var(--dsw-alias-label-primary); }
.is-lora-slider { flex: 1 1 auto; min-width: 48px; accent-color: var(--dsw-alias-brand-primary); }
.is-lora-value { flex: none; width: 34px; text-align: right; font-size: 10.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.is-lora-remove { flex: none; display: grid; place-items: center; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px; color: var(--dsw-alias-label-tertiary); background: transparent; cursor: pointer; }
.is-lora-remove:hover { color: var(--dsw-alias-state-error); background: var(--dsw-alias-bg-layer-2); }
.is-prompt-tools-empty { flex: 0 0 auto; padding: 10px 0 2px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.is-prompt-tools-actions { display: flex; flex: none; justify-content: flex-end; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l1); }
.is-mention-menu { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 30; max-height: 230px; overflow: auto; padding: 4px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 12px 32px rgba(0,0,0,.2); }
.is-mention-item { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font-size: 12px; text-align: left; cursor: pointer; }
.is-mention-item:hover, .is-mention-item.active { background: var(--dsw-alias-bg-layer-2); }
.is-mention-thumb { width: 24px; height: 24px; flex: none; border-radius: 5px; overflow: hidden; background: var(--dsw-alias-bg-layer-3); }
.is-mention-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.is-mention-name { min-width: 0; margin-left: auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-secondary); font-size: 10.5px; }
.is-reference-item img { width: 100%; height: 100%; object-fit: cover; display: block; cursor: zoom-in; }
.is-reference-remove {
  position: absolute; top: 2px; right: 2px; width: 17px; height: 17px; padding: 0; border: 0; border-radius: 50%;
  display: grid; place-items: center; color: #fff; background: rgba(0, 0, 0, .58); cursor: pointer;
}
.is-reference-add {
  flex: 0 0 auto; width: 56px; height: 56px; padding: 0; border-radius: 7px; border: 1px dashed var(--dsw-alias-border-l2);
  display: grid; place-items: center; line-height: 0; transform-origin: 50% 50%;
  background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer;
}
.is-reference-add:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l3); }
.is-reference-empty {
  width: 100%; height: 100%; min-height: 0; border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
  display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 14px; padding: 0 14px; cursor: pointer; font: inherit; text-align: left;
}
.is-reference-empty:disabled { cursor: not-allowed; }
.is-reference-plus { flex: 0 0 32px; width: 32px; height: 32px; aspect-ratio: 1 / 1; padding: 0; border: 0; border-radius: 999px; display: grid; place-items: center; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); }
.is-reference-empty-title { font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary); white-space: nowrap; }
.is-reference-hint { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); text-align: left; }
.is-reference-hint span { display: block; }
.is-reference-notice { margin-top: 6px; font-size: 11px; line-height: 1.45; }
.is-reference-notice-info { color: var(--dsw-alias-label-secondary); }
.is-reference-notice-ok { color: var(--dsw-alias-state-success-primary); }
.is-reference-notice-error { color: var(--dsw-alias-state-error-primary, #b42318); }
.is-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(105px, 1fr)); gap: 10px; }
.is-fields .is-field { margin-bottom: 0; }
.is-span2 { grid-column: 1 / -1; }
.is-actions { display: flex; align-items: center; gap: 10px; margin-top: 14px; }
.is-actions .is-btn-primary { flex: 1; height: 42px; font-size: 13px; letter-spacing: .01em; }
.is-kbd { font-size: 10.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.is-studio { display: flex; flex-direction: column; min-height: 0; }
.is-result-head { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
.is-result-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.is-result-meta { display: flex; align-items: center; gap: 8px; flex: 1 1 0; min-width: 0; flex-wrap: wrap; font-size: 12px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.is-result-meta .is-tag { padding: 0; border-color: transparent; background: transparent; color: var(--dsw-alias-label-primary); }
.is-result-meta .is-tag:first-child { color: var(--dsw-alias-brand-primary); font-weight: 650; }
.is-result-meta .is-tag + .is-tag::before { content: '·'; margin-right: 8px; color: var(--dsw-alias-border-l3); }
.is-result-meta .is-result-time { color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.is-result-corner { flex: none; display: flex; align-items: center; gap: 6px; }
.is-result-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.is-layer-view {
  position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
  width: calc(100% - 24px); height: auto; max-height: calc(100% - 24px);
  aspect-ratio: var(--is-layer-aspect, 16 / 9);
  display: grid; place-items: center; transition: transform .2s ease, filter .2s ease;
}
.is-canvas .is-layer-view img {
  grid-area: 1 / 1; position: static; width: 100%; height: 100%;
  max-width: none; max-height: none; transform: none;
  object-fit: contain; border-radius: 10px; cursor: zoom-in;
  box-shadow: none; transition: none;
}
.is-canvas .is-layer-view:not(.is-expanded):hover {
  transform: translate(-50%, calc(-50% - 1px));
  filter: drop-shadow(0 8px 20px rgba(0,0,0,.16));
}
.is-canvas .is-layer-view:not(.is-expanded):hover img { box-shadow: none; }
.is-layer-view.is-expanded {
  height: auto; display: flex; flex-wrap: wrap; align-content: center; justify-content: center;
  gap: 10px; overflow: auto; padding: 12px;
}
.is-layer-card {
  position: relative; flex: 0 1 260px; width: 260px; max-width: 260px; height: auto; aspect-ratio: 4 / 3; border-radius: 12px;
  border: 1px solid var(--dsw-alias-border-l1); background-color: var(--dsw-alias-bg-base);
  background-image: linear-gradient(45deg, color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent) 25%, transparent 25%), linear-gradient(-45deg, color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent) 75%), linear-gradient(-45deg, transparent 75%, color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent) 75%);
  background-position: 0 0, 0 6px, 6px -6px, -6px 0; background-size: 12px 12px;
  cursor: pointer; transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease;
}
.is-layer-card:hover { transform: translateY(-4px); border-color: var(--dsw-alias-brand-primary); box-shadow: 0 10px 26px rgba(0,0,0,.18); }
.is-canvas .is-layer-card img { position: static; width: 100%; height: 100%; max-width: none; max-height: none; transform: none; object-fit: contain; border-radius: 11px; box-shadow: none; cursor: pointer; }
.is-layer-badge {
  position: absolute; top: 5px; left: 5px; z-index: 2; min-width: 18px; height: 18px; padding: 0 5px;
  border-radius: 6px; display: grid; place-items: center; font-size: 10px; font-weight: 700;
  color: #fff; background: rgba(18, 20, 26, .66); backdrop-filter: blur(4px);
}
.is-layer-delete {
  position: absolute; top: 4px; right: 4px; z-index: 3; width: 20px; height: 20px; padding: 0;
  border: 1px solid rgba(255,255,255,.4); border-radius: 50%; display: grid; place-items: center;
  color: #fff; background: rgba(18,20,26,.68); cursor: pointer; opacity: 0; transition: opacity .15s ease, background .15s ease;
}
.is-layer-card:hover .is-layer-delete { opacity: 1; }
.is-layer-delete:hover { background: #b42318; }
.is-thumb-layers {
  position: absolute; left: 5px; bottom: 5px; z-index: 2; padding: 1px 5px; border-radius: 5px;
  color: #fff; background: rgba(18,20,26,.68); font-size: 9.5px; line-height: 1.5;
}
.is-layer-modal { z-index: 12860; padding: 18px; }
.is-modal-card.is-layer-editor { width: min(1280px, 96vw); height: min(90vh, 880px); max-height: 90vh; overflow: hidden; display: flex; flex-direction: column; }
.is-layer-editor .is-modal-head { flex: none; margin-bottom: 10px; }
.is-layer-editor-body { display: grid; grid-template-columns: 184px minmax(0, 1fr) 304px; gap: 14px; min-height: 0; flex: 1 1 auto; }
.is-layer-editor-body > * { min-width: 0; }
.is-layer-nav { min-width: 0; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 7px; padding-right: 3px; }
.is-layer-nav .is-label { position: sticky; top: 0; z-index: 1; background: var(--dsw-alias-bg-layer-1); padding: 0 0 6px; }
.is-layer-thumb {
  display: flex; align-items: center; gap: 8px; padding: 5px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 9px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
  text-align: left; cursor: pointer; font: inherit;
}
.is-layer-thumb:hover { border-color: var(--dsw-alias-border-l2); }
.is-layer-thumb.active { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-base)); }
.is-layer-thumb-img { flex: 0 0 44px; width: 44px; height: 44px; border-radius: 6px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); display: grid; place-items: center; }
.is-layer-thumb-img img { width: 100%; height: 100%; object-fit: contain; }
.is-layer-thumb-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; }
.is-layer-thumb-mask { margin-left: auto; color: var(--dsw-alias-brand-primary); font-size: 9px; }
.is-layer-thumb-note { margin-left: auto; color: var(--dsw-alias-brand-primary); font-size: 9px; }
.is-layer-stage-wrap { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
.is-layer-stage {
  flex: 1 1 auto; min-height: 220px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px;
  display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 16px;
  background-color: var(--dsw-alias-bg-base);
  background-image: linear-gradient(45deg, color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent) 25%, transparent 25%), linear-gradient(-45deg, color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent) 75%), linear-gradient(-45deg, transparent 75%, color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent) 75%);
  background-position: 0 0, 0 7px, 7px -7px, -7px 0; background-size: 14px 14px;
}
.is-layer-stage img { width: 100%; height: 100%; max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px; box-shadow: none; transition: box-shadow .2s ease; }
.is-layer-stage img:hover { box-shadow: 0 10px 34px rgba(0,0,0,.18); }
.is-layer-stage-meta { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.is-layer-mask-state { color: var(--dsw-alias-brand-primary); }
.is-layer-side { min-width: 0; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 9px; }
.is-layer-edit-text { width: 100%; box-sizing: border-box; min-height: 112px; resize: vertical; }
.is-layer-mode { display: flex; gap: 6px; }
.is-layer-mode-btn {
  flex: 1; height: 28px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px;
  font: inherit; font-size: 10.5px; color: var(--dsw-alias-label-secondary); background: transparent; cursor: pointer;
}
.is-layer-mode-btn.active { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
.is-layer-tools { display: flex; gap: 6px; flex-wrap: wrap; }
.is-layer-apply { width: 100%; }
.is-layer-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-l1); }
@media (max-width: 1100px) {
  .is-modal-card.is-layer-editor { width: min(96vw, 760px); height: min(92vh, 900px); max-height: 92vh; }
  .is-layer-editor-body {
    grid-template-columns: 1fr; grid-template-rows: auto minmax(280px, 1fr) auto;
    overflow-y: auto; padding-right: 2px;
  }
  .is-layer-nav { flex-direction: row; overflow-x: auto; overflow-y: hidden; padding: 0 0 4px; }
  .is-layer-nav .is-label { display: none; }
  .is-layer-thumb { flex: 0 0 120px; }
  .is-layer-stage { min-height: 280px; }
  .is-layer-side { overflow: visible; }
}
.is-btn-annotate {
  height: 30px; padding: 0 11px; border-radius: 8px; font-size: 11.5px; font-weight: 650;
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 42%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-brand-primary);
}
.is-btn-annotate:hover:not(:disabled) {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 17%, var(--dsw-alias-bg-layer-1));
}
.is-tag { padding: 2px 7px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); }
.is-canvas {
  position: relative; flex: 1 1 0; min-height: 180px; max-height: 100%;
  border-radius: 13px; display: flex; align-items: center; justify-content: center;
  padding: 14px; overflow: hidden; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
}
.is-canvas img {
  position: absolute; top: 50%; left: 50%; z-index: 1; transform: translate(-50%, -50%);
  width: auto; height: auto; max-width: calc(100% - 24px); max-height: calc(100% - 24px);
  border-radius: 8px; display: block; box-shadow: 0 14px 44px rgba(0,0,0,.22);
}
.is-canvas img.is-result-image { cursor: zoom-in; }
.is-viewer {
  position: fixed; inset: 0; z-index: 12000; display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 42px 28px 24px; background: rgba(8, 10, 14, .93); backdrop-filter: blur(6px); overflow: hidden;
}
.is-viewer-frame { position: relative; display: inline-flex; max-width: 94vw; max-height: 82vh; }
.is-viewer-frame img { max-width: 94vw; max-height: 82vh; object-fit: contain; border-radius: 8px; box-shadow: 0 20px 80px rgba(0,0,0,.5); cursor: zoom-in; display: block; will-change: transform; }
.is-viewer-frame img.is-zoomed { cursor: grab; }
.is-viewer-frame img.is-zoomed:active { cursor: grabbing; }
.is-viewer-close {
  position: absolute; top: -15px; right: -15px; z-index: 2; width: 32px; height: 32px; border-radius: 50%; border: 1px solid rgba(255,255,255,.35);
  background: rgba(20,22,28,.9); color: #fff; display: grid; place-items: center; cursor: pointer;
  box-shadow: 0 4px 14px rgba(0,0,0,.45);
}
.is-viewer-close:hover { background: rgba(255,255,255,.16); }
.is-viewer-bar { position: absolute; left: 24px; right: 24px; bottom: 18px; display: flex; align-items: center; justify-content: space-between; gap: 16px; color: rgba(255,255,255,.78); }
.is-viewer-meta { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; }
.is-viewer-hint { flex: none; font-size: 11px; color: rgba(255,255,255,.45); }
.is-viewer .is-btn-primary { background: rgba(255,255,255,.92); color: #111; border-color: transparent; }
.is-viewer .is-btn-primary:hover { background: #fff; }
.is-viewer .is-btn-quiet { color: rgba(255,255,255,.86); border-color: rgba(255,255,255,.2); }
.is-viewer .is-btn-quiet:hover { background: rgba(255,255,255,.12); color: #fff; }
.is-prompt-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.is-prompt-modal { width: min(1180px, 98vw); height: min(90vh, 840px); }
.is-prompt-filters {
  display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-base);
}
.is-prompt-filter-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.is-prompt-filter-label { width: 26px; flex: none; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.is-prompt-style-set { width: min(420px, 100%); height: 30px; font-size: 11.5px; }
.is-prompt-chip {
  height: 24px; padding: 0 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px;
  background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; cursor: pointer;
}
.is-prompt-chip:hover { background: var(--dsw-alias-bg-layer-2); }
.is-prompt-chip.active { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-1); }
.is-prompt-composer {
  display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, var(--dsw-alias-border-l1));
  border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 4%, var(--dsw-alias-bg-base));
}
.is-prompt-composer-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.is-prompt-composer-title { font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.is-prompt-composer-sub { margin-top: 1px; font-size: 10px; color: var(--dsw-alias-label-secondary); }
.is-prompt-composer-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 22px; }
.is-prompt-composer-empty { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
.is-prompt-composer-chip {
  position: relative; display: inline-flex; align-items: center; gap: 5px; max-width: 240px; height: 24px;
  padding: 0 8px 0 4px; border: 1px solid color-mix(in srgb, var(--chip-accent) 30%, var(--dsw-alias-border-l1));
  border-radius: 7px; background: var(--chip-bg); color: var(--dsw-alias-label-primary); font-size: 10.5px; line-height: 1;
}
.is-prompt-composer-chip.is-styles { --chip-accent: #6f9488; --chip-bg: color-mix(in srgb, #6f9488 11%, var(--dsw-alias-bg-layer-2)); }
.is-prompt-composer-chip.is-layouts { --chip-accent: #8583a8; --chip-bg: color-mix(in srgb, #8583a8 11%, var(--dsw-alias-bg-layer-2)); }
.is-prompt-composer-chip.is-colors { --chip-accent: #b08068; --chip-bg: color-mix(in srgb, #b08068 11%, var(--dsw-alias-bg-layer-2)); }
.is-prompt-composer-chip-index {
  display: grid; place-items: center; flex: 0 0 15px; width: 15px; height: 15px; border-radius: 5px;
  background: color-mix(in srgb, var(--chip-accent) 18%, transparent); color: var(--chip-accent);
  font-size: 9px; font-weight: 700;
}
.is-prompt-composer-chip-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.is-prompt-composer-chip-x {
  position: absolute; top: -5px; right: -5px; display: grid; place-items: center; width: 13px; height: 13px;
  padding: 0; border: 1px solid var(--dsw-alias-border-l2); border-radius: 50%;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 9px; line-height: 1; cursor: pointer;
}
.is-prompt-composer-chip-x:hover { color: var(--dsw-alias-state-error); border-color: var(--dsw-alias-state-error); }
.is-prompt-composer-chip-x svg { display: block; }
.is-prompt-grid {
  flex: 1 1 auto; min-height: 0; overflow-y: auto; align-content: start;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  grid-auto-rows: max-content; gap: 12px; padding: 2px;
}
.is-prompt-grid.is-comfyui-grid {
  grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px;
}
.is-prompt-grid.is-comfyui-grid .is-plib-card img { aspect-ratio: 1 / 1; }
.is-prompt-grid.is-comfyui-grid .is-plib-body { gap: 3px; padding: 6px 7px 7px; }
.is-prompt-grid.is-comfyui-grid .is-plib-name { font-size: 10.5px; }
.is-prompt-grid.is-comfyui-grid .is-plib-desc { font-size: 9.5px; line-height: 1.35; min-height: 18px; }
.is-prompt-grid.is-comfyui-grid .is-plib-actions { gap: 3px; }
.is-prompt-grid.is-comfyui-grid .is-plib-actions .is-btn { height: 23px; padding: 0 5px; font-size: 9.5px; }
@media (max-width: 1000px) {
  .is-prompt-grid.is-comfyui-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .is-prompt-grid.is-comfyui-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.is-plib-card { position: relative; display: flex; flex-direction: column; height: max-content; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; overflow: hidden; background: var(--dsw-alias-bg-base); cursor: pointer; }
.is-prompt-heart { display: inline-grid; place-items: center; flex: none; width: 36px; height: 36px; color: var(--dsw-alias-text-primary, currentColor); background: transparent; border: 0; border-radius: 6px; cursor: pointer; }
.is-prompt-heart[aria-pressed="true"] { color: #AE3656; }
[data-studio-night="true"] .is-prompt-heart[aria-pressed="true"] { color: #F7A3B5; }
.is-prompt-heart.is-photo-heart { color: #FFF8F2; }
.is-prompt-heart.is-photo-heart[aria-pressed="true"] { color: #F7A3B5; }
.is-prompt-heart:focus-visible { outline: 2px solid currentColor; outline-offset: -3px; }
.is-card-heart {
  position: absolute; top: 6px; right: 6px; z-index: 2; width: 28px; height: 28px;
  padding: 0; border: 0; border-radius: 50%; background: transparent;
  backdrop-filter: none; box-shadow: none;
}
.is-card-heart svg { filter: drop-shadow(0 1px 2px rgba(0,0,0,.28)); }
.is-plib-card:hover { border-color: var(--dsw-alias-brand-primary); }
.is-plib-card img { flex: none; width: 100%; aspect-ratio: 3 / 4; object-fit: cover; display: block; background: var(--dsw-alias-bg-layer-2); }
.is-plib-body { display: flex; flex-direction: column; gap: 4px; padding: 7px 8px 8px; }
.is-plib-name { font-size: 11.5px; font-weight: 600; color: var(--dsw-alias-label-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.is-plib-desc {
  font-size: 10.5px; line-height: 1.4; color: var(--dsw-alias-label-secondary); min-height: 29px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.is-plib-actions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
.is-plib-actions .is-btn { height: 26px; padding: 0 8px; font-size: 10.5px; }
.is-gallery-layer.is-preview-layer { z-index: 12700; }
.is-lightbox { position: relative; display: inline-flex; max-width: 92vw; max-height: 86vh; }
.is-lightbox img { max-width: 92vw; max-height: 86vh; object-fit: contain; border-radius: 10px; box-shadow: 0 22px 80px rgba(0,0,0,.5); display: block; }
.is-preview-modal {
  width: min(1100px, 96vw); height: min(88vh, 780px); display: flex; flex-direction: column;
  padding: 16px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1); box-shadow: 0 24px 80px rgba(0,0,0,.35);
}
.is-preview-body { flex: 1 1 auto; min-height: 0; display: flex; gap: 14px; margin-top: 12px; }
.is-preview-body > img {
  flex: 1 1 auto; min-width: 0; max-width: 100%; height: 100%; object-fit: contain;
  border-radius: 10px; background: var(--dsw-alias-bg-base);
}
.is-preview-side { flex: 0 0 360px; min-height: 0; display: flex; flex-direction: column; gap: 10px; }
.is-preview-prompt {
  flex: 1 1 auto; min-height: 0; overflow: auto; margin: 0; padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-base);
  font-family: inherit; font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-primary);
  white-space: pre-wrap; word-break: break-word;
}
.is-preview-note { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.is-preview-variants { display: flex; flex-direction: column; gap: 8px; }
.is-preview-variant-actions { display: flex; align-items: center; gap: 8px; }
.is-preview-variant-count { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.is-preview-status { font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-brand-primary); }
.is-preview-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.is-gallery-layer {
  position: fixed; inset: 0; z-index: 12400; display: flex; align-items: center; justify-content: center;
  padding: 22px; background: rgba(8, 10, 14, .72); backdrop-filter: blur(5px);
}
.is-gallery-layer.is-offline-layer { z-index: 12750; }
.is-gallery-layer.is-storyboard-layer { z-index: 12650; }
.is-gallery-modal.is-offline-modal { width: min(640px, 100%); height: auto; max-height: 88vh; }
.is-offline-body { min-height: 0; overflow-y: auto; padding-right: 2px; }
.is-offline-section { margin-top: 14px; }
.is-offline-section-title { margin-bottom: 7px; font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.is-offline-pack {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 10px; margin-bottom: 6px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 9px; background: var(--dsw-alias-bg-base);
}
.is-offline-pack-main { min-width: 0; }
.is-offline-pack-name { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.is-offline-pack-meta { margin-top: 2px; font-size: 10.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.is-offline-empty { padding: 10px 0; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.is-offline-mode-tabs { display: flex; gap: 6px; margin-bottom: 10px; }
.is-offline-mode-tab {
  height: 30px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary); font-size: 11.5px; cursor: pointer;
}
.is-offline-mode-tab.active { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.is-offline-attribution { margin-top: 10px; font-size: 10.5px; color: var(--dsw-alias-label-secondary); }
.is-offline-attribution a { color: var(--dsw-alias-brand-primary); text-decoration: none; }
.is-offline-quick { display: flex; flex-wrap: wrap; gap: 8px; }
.is-offline-form { display: flex; flex-direction: column; gap: 9px; margin-top: 8px; padding-top: 12px; border-top: 1px dashed var(--dsw-alias-border-l1); }
.is-offline-form .is-field { margin-bottom: 0; }
.is-offline-note { margin-top: 14px; padding: 9px 11px; border-radius: 9px; background: var(--dsw-alias-bg-layer-2); font-size: 10.5px; line-height: 1.65; color: var(--dsw-alias-label-secondary); word-break: break-word; }
.is-offline-note > div + div { margin-top: 3px; }
.is-gallery-modal {
  width: min(1040px, 100%); height: min(86vh, 760px); display: flex; flex-direction: column;
  padding: 16px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1); box-shadow: 0 24px 80px rgba(0,0,0,.35);
}
.is-gallery-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.is-gallery-title { font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.is-gallery-sub { margin-top: 3px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.is-gallery-status { margin-top: 5px; font-size: 11.5px; line-height: 1.45; color: var(--dsw-alias-brand-primary); }
.is-gallery-tabs { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 12px 0 10px; }
.is-gallery-tab {
  height: 28px; padding: 0 10px; border: 1px solid transparent; border-radius: 8px; background: transparent;
  color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
}
.is-gallery-tab:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.is-gallery-tab.active { background: var(--dsw-alias-bg-base); border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
.is-gallery-search { margin-left: auto; max-width: 240px; height: 30px; }
.is-gallery-grid {
  flex: 1 1 auto; min-height: 0; overflow-y: auto; align-content: start;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  grid-auto-rows: max-content; gap: 10px; padding: 2px;
}
.is-gallery-card {
  position: relative; display: flex; flex-direction: column; height: max-content; padding: 0; overflow: hidden; text-align: left;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-base); cursor: pointer;
}
.is-gallery-card:hover { border-color: var(--dsw-alias-brand-primary); }
.is-gallery-card.is-added { border-color: var(--dsw-alias-state-success-primary); }
.is-gallery-card.is-busy { opacity: .6; }
.is-gallery-card img { flex: none; width: 100%; aspect-ratio: 3 / 4; object-fit: cover; display: block; background: var(--dsw-alias-bg-layer-2); }
.is-gallery-add {
  position: absolute; right: 5px; bottom: 5px; width: 24px; height: 24px; padding: 0; border-radius: 50%;
  border: 1px solid var(--dsw-alias-border-l1); background: rgba(255,255,255,.92); color: #111;
  display: grid; place-items: center; cursor: pointer;
}
.is-gallery-add:hover { background: #fff; border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.is-gallery-badge {
  position: absolute; top: 5px; right: 5px; padding: 1px 5px; border-radius: 5px;
  background: rgba(10, 12, 16, .72); color: #fff; font-size: 9.5px; line-height: 1.5;
}
.is-gallery-meta { display: flex; flex-direction: column; gap: 1px; padding: 5px 7px 6px; }
.is-gallery-name {
  font-size: 10.5px; line-height: 1.35; color: var(--dsw-alias-label-primary);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.is-gallery-cat { font-size: 9.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.is-gallery-foot {
  display: flex; align-items: center; gap: 8px; margin-top: 10px; padding-top: 10px;
  border-top: 1px solid var(--dsw-alias-border-l1); font-size: 11px; color: var(--dsw-alias-label-secondary);
}
.is-gallery-foot > span:first-child { margin-right: auto; }
.is-gallery-credit { display: inline-flex; align-items: center; gap: 7px; margin-left: auto; white-space: nowrap; }
.is-gallery-credit a { color: var(--dsw-alias-brand-primary); text-decoration: none; }
.is-gallery-credit a:hover { text-decoration: underline; }
.is-github-link { display: inline-flex; align-items: center; gap: 5px; padding: 0 7px; }
.is-gallery-empty { padding: 28px; text-align: center; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.is-prompt-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 38px 24px; text-align: center; }
.is-prompt-empty-title { font-size: 13px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.is-prompt-empty-text { max-width: 420px; font-size: 11.5px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }
.is-prompt-empty .is-btn { margin-top: 4px; }
.is-storyboard-modal { width: min(1080px, 100%); height: min(88vh, 820px); }
.is-storyboard-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 2px; }
.is-storyboard-group { margin-top: 14px; }
.is-storyboard-group:first-child { margin-top: 0; }
.is-storyboard-group-title { margin-bottom: 8px; font-size: 12.5px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.is-storyboard-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.is-storyboard-card {
  display: flex; flex-direction: column; gap: 5px; padding: 9px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px;
  background: var(--dsw-alias-bg-base); min-height: 142px;
}
.is-storyboard-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 5px; }
.is-storyboard-title { font-size: 11.5px; font-weight: 650; line-height: 1.3; color: var(--dsw-alias-label-primary); }
.is-storyboard-badge {
  flex: none; padding: 1px 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 4px;
  font-size: 8.5px; line-height: 1.4; color: var(--dsw-alias-label-secondary);
}
.is-storyboard-desc { font-size: 10px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.is-storyboard-preview {
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  padding: 5px 7px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2);
  font-size: 9.5px; line-height: 1.45; color: var(--dsw-alias-label-secondary); white-space: pre-wrap;
}
.is-storyboard-actions { display: flex; justify-content: flex-end; margin-top: auto; }
.is-storyboard-actions .is-btn { height: 26px; padding: 0 8px; font-size: 10.5px; border-radius: 7px; }
.is-camera-layer {
  position: fixed; inset: 0; z-index: 12500; display: flex; align-items: center; justify-content: center;
  padding: 24px; background: rgba(8, 10, 14, .72); backdrop-filter: blur(5px);
}
.is-camera-modal {
  width: min(880px, 100%); max-height: min(90vh, 720px); overflow: auto;
  padding: 18px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1); box-shadow: 0 24px 80px rgba(0,0,0,.35);
}
.is-camera-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.is-camera-title { font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.is-camera-sub { margin-top: 4px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.is-camera-close { width: 30px; height: 30px; padding: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 50%; background: transparent; color: var(--dsw-alias-label-secondary); display: grid; place-items: center; cursor: pointer; }
.is-camera-close:hover { background: var(--dsw-alias-bg-layer-2); }
.is-camera-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.is-camera-field { display: flex; flex-direction: column; gap: 6px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.is-camera-preview { margin-top: 12px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-2); }
.is-camera-preview-title { margin-bottom: 5px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.is-camera-preview-text { max-height: 96px; overflow: auto; font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-primary); }
.is-camera-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
@media (max-width: 1080px) {
  .is-storyboard-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@media (max-width: 860px) {
  .is-storyboard-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .is-camera-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .is-storyboard-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-height: 860px) {
  .is-page { padding-top: calc(var(--dsh-frame-top-clearance, 0px) + 10px); padding-bottom: 14px; }
  .is-card { padding: 12px; }
  .is-head { gap: 10px; }
  .is-grid { margin-top: 10px; gap: 12px; }
  .is-prompt-card .is-textarea { min-height: 64px; }
  .is-reference { min-height: 70px; margin-bottom: 8px; }
  .is-reference-stage { height: 62px; min-height: 62px; }
  .is-reference-item { width: 48px; height: 48px; }
  .is-reference-add { width: 48px; height: 48px; }
  .is-tips { margin-top: 6px; padding-top: 6px; }
  .is-canvas { min-height: 140px; }
  .is-field { margin-bottom: 10px; }
}
@media (max-height: 740px) {
  .is-prompt-card .is-textarea { min-height: 54px; }
  .is-reference-stage { min-height: 42px; }
  .is-history { margin-top: 8px; padding-top: 8px; }
}
.is-context-menu {
  position: fixed; z-index: 13000; min-width: 164px; padding: 4px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px;
  background: var(--dsw-alias-bg-layer-1); box-shadow: 0 12px 32px rgba(0,0,0,.2);
}
.is-context-item {
  display: flex; align-items: center; width: 100%; padding: 8px 10px;
  border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary);
  font-size: 12px; line-height: 1.4; text-align: left; cursor: pointer;
}
.is-context-item:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.is-context-item:disabled { opacity: .45; cursor: default; }
.is-copy-toast {
  position: fixed; left: 50%; bottom: 28px; z-index: 13001; transform: translateX(-50%);
  max-width: min(80vw, 420px); padding: 9px 14px; border-radius: 8px;
  background: rgba(20, 22, 28, .92); color: #fff; font-size: 12px; line-height: 1.45;
  box-shadow: 0 8px 28px rgba(0,0,0,.24); pointer-events: none;
}
.is-canvas.is-loading-canvas { background: var(--dsw-alias-bg-layer-1); }
.is-empty { position: relative; z-index: 1; max-width: 400px; margin: auto; padding: 28px 20px; text-align: center; color: var(--dsw-alias-label-secondary); }
.is-empty-icon { width: 54px; height: 54px; border-radius: 16px; display: grid; place-items: center; margin: 0 auto 16px; color: var(--dsw-alias-brand-primary); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, var(--dsw-alias-border-l1)); background: linear-gradient(145deg, color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1)), var(--dsw-alias-bg-layer-1)); box-shadow: 0 10px 28px rgba(0,0,0,.08), inset 0 1px 0 rgba(255,255,255,.5); }
.is-empty-title { font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary); margin-bottom: 7px; }
.is-empty-text { max-width: 330px; margin: 0 auto; font-size: 12.5px; line-height: 1.7; }
.is-empty-tags { display: flex; justify-content: center; flex-wrap: wrap; gap: 6px; margin-top: 14px; }
.is-empty-tag { padding: 3px 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary); font-size: 10.5px; line-height: 1.4; }
.is-loading {
  position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column;
  align-items: center; justify-content: center; text-align: center; padding: 24px;
}
.is-dot-canvas {
  position: absolute; inset: 0; width: 100%; height: 100%; display: block;
  color: var(--dsw-alias-label-secondary); opacity: .82; pointer-events: none;
}
.is-canvas:not(.is-loading-canvas) .is-dot-canvas { opacity: .46; }
.is-loading .is-empty-title, .is-loading .is-empty-text { position: relative; z-index: 1; }
.is-loading .is-empty-title { margin-bottom: 4px; }
.is-skeleton { height: 220px; border-radius: 9px; background: linear-gradient(100deg, var(--dsw-alias-bg-layer-2) 30%, var(--dsw-alias-bg-layer-1) 50%, var(--dsw-alias-bg-layer-2) 70%); background-size: 220% 100%; animation: is-shimmer 1.4s ease-in-out infinite; }
@keyframes is-shimmer { to { background-position: -120% 0; } }
.is-tips {
  margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-l1);
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
  font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary);
}
.is-tips-title { font-size: 11px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.is-tips-code { flex: none; padding: 1px 6px; border-radius: 5px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 10.5px; line-height: 1.6; white-space: nowrap; }
.is-tips-note { color: var(--dsw-alias-label-secondary); }
.is-history { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.is-history .is-card-head { margin-bottom: 8px; align-items: center; }
.is-history-title-row { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.is-history-actions { margin-left: auto; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.is-btn-danger { color: #fff; background: var(--dsw-alias-state-error-primary); border-color: transparent; }
.is-btn-danger:hover:not(:disabled) { filter: brightness(1.05); }
.is-btn-danger:disabled { opacity: .45; cursor: default; }
.is-history-list { display: flex; gap: 10px; overflow-x: auto; padding: 6px 1px 4px; }
.is-thumb-select {
  position: absolute; top: 3px; left: 3px; z-index: 3; width: 17px; height: 17px; display: grid; place-items: center;
  border: 1px solid rgba(255,255,255,.9); border-radius: 50%; background: rgba(10,12,16,.55);
  color: #fff; font-size: 10px; font-weight: 700; line-height: 1;
}
.is-thumb.is-selected { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary); }
.is-thumb.is-selected .is-thumb-select { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.is-history-list.is-selecting .is-thumb { cursor: pointer; }
.is-thumb { width: 64px; flex: none; padding: 0; border-radius: 10px; overflow: hidden; cursor: pointer; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); position: relative; aspect-ratio: 1; }
.is-thumb-wrap { position: relative; flex: none; width: 64px; height: 64px; }
.is-thumb-delete {
  position: absolute; top: 2px; right: 2px; z-index: 2; width: 17px; height: 17px; padding: 0; border: 0; border-radius: 50%;
  display: grid; place-items: center; color: #fff; background: rgba(0,0,0,.62); cursor: pointer;
}
.is-thumb-delete:hover { background: var(--dsw-alias-state-error-primary); }
.is-thumb-delete:disabled { opacity: .45; cursor: wait; }
.is-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.is-thumb:hover { border-color: var(--dsw-alias-brand-primary); }
.is-thumb.is-active { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, transparent); }
.is-thumb-time { position: absolute; right: 3px; bottom: 3px; font-size: 9.5px; padding: 1px 4px; border-radius: 5px; background: rgba(0,0,0,.55); color: #fff; font-variant-numeric: tabular-nums; }
.is-history-empty { font-size: 11.5px; color: var(--dsw-alias-label-secondary); padding: 3px 0 0; }
.is-modal { position: fixed; inset: 0; z-index: 12600; display: flex; align-items: center; justify-content: center; padding: 28px; background: rgba(8,10,16,.52); backdrop-filter: blur(4px); }
.is-btn.is-toggle-on {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 52%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-brand-primary);
}
.is-cache-pill {
  display: inline-flex; align-items: center; gap: 5px; font-size: 10.5px; color: var(--dsw-alias-label-secondary);
  padding: 2px 8px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base);
  font-variant-numeric: tabular-nums;
}
/* ---------- Bubble Annotation Editor ---------- */
.is-annotate-layer {
  position: fixed; inset: 0; z-index: 12850; display: flex; align-items: center; justify-content: center;
  padding: 22px; background: rgba(8, 10, 14, .72); backdrop-filter: blur(5px);
}
.is-annotate-modal {
  width: min(1120px, 96vw); height: min(88vh, 800px); display: flex; flex-direction: column;
  padding: 16px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1); box-shadow: 0 24px 80px rgba(0,0,0,.35);
  animation: is-modal-in .42s var(--is-ease-spring) both;
}
.is-annotate-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.is-annotate-title {
  display: flex; align-items: center; flex-wrap: wrap; gap: 7px;
  font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary);
}
.is-annotate-title .is-tag { font-size: 10.5px; font-weight: 500; color: var(--dsw-alias-label-secondary); }
.is-annotate-sub { margin-top: 3px; max-width: 760px; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.is-annotate-head-actions { flex: none; display: flex; align-items: center; gap: 8px; }
.is-annotate-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 14px; margin-top: 12px; }
.is-annotate-stage {
  position: relative; min-width: 0; min-height: 0; display: flex; align-items: center; justify-content: center;
  padding: 10px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base); overflow: hidden; user-select: none;
}
.is-annotate-canvas-wrap {
  position: relative; display: inline-flex; max-width: 100%; max-height: 100%;
  cursor: ${ANNOTATE_CURSOR};
}
.is-annotate-canvas-wrap > img {
  display: block; max-width: 100%; max-height: calc(88vh - 200px); width: auto; height: auto;
  object-fit: contain; border-radius: 8px; box-shadow: 0 10px 36px rgba(0,0,0,.22); pointer-events: none;
}
.is-annotate-pin {
  position: absolute; transform: translate(-50%, -100%); z-index: 3; padding: 0; border: 0; background: transparent;
  cursor: pointer; display: flex; flex-direction: column; align-items: center;
  animation: is-pop-in .26s var(--is-ease-spring) both;
}
.is-annotate-pin-head {
  position: relative; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center;
  background: #ff3b30; color: #fff; font-size: 11.5px; font-weight: 700; font-variant-numeric: tabular-nums;
  border: 2px solid #fff; box-shadow: 0 3px 10px rgba(0,0,0,.35);
  transition: transform .16s var(--is-ease-spring), background .15s ease, box-shadow .16s ease;
}
.is-annotate-pin-del {
  position: absolute; top: -6px; right: -6px; width: 15px; height: 15px; padding: 0; display: grid; place-items: center;
  border: 1px solid rgba(255,255,255,.9); border-radius: 50%; background: rgba(15,18,24,.82); color: #fff;
  cursor: pointer; opacity: 0; transition: opacity .15s ease;
}
.is-annotate-pin:hover .is-annotate-pin-del, .is-annotate-pin.is-active .is-annotate-pin-del { opacity: 1; }
.is-annotate-pin-tail {
  width: 0; height: 0; margin-top: -2px;
  border-left: 5px solid transparent; border-right: 5px solid transparent; border-top: 7px solid #fff;
  filter: drop-shadow(0 2px 3px rgba(0,0,0,.28));
}
.is-annotate-pin:hover .is-annotate-pin-head, .is-annotate-pin.is-active .is-annotate-pin-head {
  transform: scale(1.12); background: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--dsw-alias-brand-primary) 32%, transparent), 0 5px 14px rgba(0,0,0,.4);
}
.is-annotate-side {
  min-height: 0; display: flex; flex-direction: column; gap: 8px;
  padding: 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base);
}
.is-annotate-side-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 20px; }
.is-annotate-side-title { font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.is-annotate-side-head .is-count { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
.is-annotate-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding-right: 2px; }
.is-annotate-item {
  display: flex; flex-direction: column; gap: 6px; padding: 9px 10px 10px; border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1);
  transition: border-color .15s ease, box-shadow .15s ease;
}
.is-annotate-item.is-active { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); }
.is-annotate-item-top { display: flex; align-items: center; gap: 7px; min-width: 0; }
.is-annotate-badge { flex: none; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; background: #ff3b30; color: #fff; font-size: 10.5px; font-weight: 700; font-variant-numeric: tabular-nums; }
.is-annotate-item.is-active .is-annotate-badge { background: var(--dsw-alias-brand-primary); }
.is-annotate-item-title { flex: 1 1 auto; min-width: 0; font-size: 11.5px; font-weight: 600; color: var(--dsw-alias-label-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.is-annotate-coord { flex: none; font-size: 10px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.is-annotate-del { flex: none; height: 22px; padding: 0 5px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 10.5px; cursor: pointer; }
.is-annotate-del:hover { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); color: var(--dsw-alias-state-error-primary); }
.is-annotate-item textarea {
  width: 100%; min-height: 54px; max-height: 140px; resize: vertical; padding: 7px 8px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary); font: inherit; font-size: 11.5px; line-height: 1.5; outline: none;
}
.is-annotate-item textarea:focus { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); }
.is-annotate-empty { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 20px 14px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.65; }
.is-annotate-foot { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.is-annotate-foot-hint { flex: 1 1 auto; min-width: 0; font-size: 10.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.is-annotate-foot-actions { flex: none; display: flex; align-items: center; gap: 8px; }
/* ---------- Local Repaint Mask ---------- */
.is-mask-layer {
  position: fixed; inset: 0; z-index: 12860; display: flex; align-items: center; justify-content: center;
  padding: 22px; background: rgba(8, 10, 14, .72); backdrop-filter: blur(5px);
}
.is-mask-modal {
  width: min(1040px, 96vw); height: min(88vh, 820px); display: flex; flex-direction: column;
  padding: 16px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1); box-shadow: 0 24px 80px rgba(0,0,0,.35);
  animation: is-modal-in .42s var(--is-ease-spring) both;
}
.is-mask-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.is-mask-title { display: flex; align-items: center; gap: 7px; font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.is-mask-title .is-tag { font-size: 10.5px; font-weight: 500; color: var(--dsw-alias-label-secondary); }
.is-mask-sub { margin-top: 3px; max-width: 760px; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.is-mask-head-actions { flex: none; display: flex; align-items: center; gap: 8px; }
.is-mask-stage {
  flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center;
  margin-top: 12px; padding: 10px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base); overflow: hidden; user-select: none;
}
.is-mask-canvas {
  position: relative; width: 100%; max-height: 100%; overflow: hidden; border-radius: 8px;
  background: #fff; box-shadow: 0 10px 36px rgba(0,0,0,.22); touch-action: none; cursor: crosshair;
}
.is-mask-canvas > img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; object-fit: fill; pointer-events: none; user-select: none; }
.is-mask-svg { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; }
.is-mask-toolbar { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-top: 10px; padding: 8px 10px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); }
.is-mask-tools { display: flex; align-items: center; gap: 4px; padding: 2px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); }
.is-mask-tool { height: 28px; padding: 0 12px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 11.5px; cursor: pointer; }
.is-mask-tool:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); }
.is-mask-tool.is-active { color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-1); box-shadow: 0 1px 4px rgba(0,0,0,.12); }
.is-mask-size, .is-mask-expand { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.is-mask-size input[type="range"] { width: 110px; accent-color: var(--dsw-alias-brand-primary); }
.is-mask-expand input { accent-color: var(--dsw-alias-brand-primary); }
.is-mask-foot { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 10px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.is-mask-foot-hint { flex: 1 1 auto; min-width: 0; font-size: 10.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.is-mask-foot-actions { flex: none; display: flex; align-items: center; gap: 8px; }
@media (max-width: 920px) {
  .is-annotate-layer { padding: 12px; }
  .is-annotate-modal { width: 100%; height: min(94vh, 900px); }
  .is-annotate-head { flex-direction: column; gap: 8px; }
  .is-annotate-head-actions { align-self: flex-end; }
  .is-annotate-body { grid-template-columns: 1fr; grid-template-rows: minmax(240px, 1fr) minmax(220px, 300px); }
  .is-annotate-canvas-wrap > img { max-height: calc(94vh - 420px); }
  .is-annotate-foot { align-items: flex-start; flex-direction: column; gap: 10px; }
}
.is-modal-card { width: 480px; max-width: 100%; max-height: 88vh; overflow: auto; background: var(--dsw-alias-bg-overlay); border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; padding: 20px; box-shadow: 0 26px 80px rgba(0,0,0,.32); }
.is-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.is-modal-title { margin: 0; font-size: 15px; font-weight: 650; }
.is-modal-sub { margin: 5px 0 0; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.is-note { font-size: 11px; line-height: 1.55; color: var(--dsw-alias-label-secondary); margin: 5px 0 0; }
.is-command-toggle { display: flex; align-items: flex-start; gap: 8px; margin: 10px 0 2px; padding: 9px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); font-size: 12px; color: var(--dsw-alias-label-primary); cursor: pointer; }
.is-command-toggle input { margin: 1px 0 0; flex: 0 0 auto; accent-color: var(--dsw-alias-brand-primary); }
.is-command-toggle .is-note { flex: 1 1 auto; margin: 0; }
.is-key-link { display: flex; align-items: center; gap: 8px; margin-top: 7px; }
.is-key-link .is-note { margin: 0; text-decoration: underline; text-underline-offset: 2px; }
.is-modal-actions { display: flex; align-items: center; gap: 8px; margin-top: 18px; }
.is-modal-actions .is-spacer { flex: 1; }
.is-close { width: 28px; height: 28px; padding: 0; border-radius: 8px; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); display: grid; place-items: center; cursor: pointer; }
.is-close:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.is-close > svg, .is-camera-close > svg, .is-viewer-close > svg, .is-thumb-delete > svg, .is-reference-remove > svg, .is-annotate-pin-del > svg,
.is-reference-add > svg, .is-reference-plus > svg, .is-gallery-add > svg { display: block; }
.is-error-text { font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); margin: 10px 0 0; white-space: pre-wrap; }
.is-model-sniff { margin-top: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); padding: 8px; }
.is-model-sniff-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; font-size: 10.5px; color: var(--dsw-alias-label-secondary); }
.is-model-sniff-hint { color: var(--dsw-alias-label-tertiary); }
.is-model-sniff-list { display: flex; flex-wrap: wrap; gap: 5px; max-height: 150px; overflow-y: auto; }
.is-model-chip {
  display: inline-flex; align-items: center; gap: 5px; max-width: 100%; padding: 3px 7px; border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary);
  font: 10.5px/1.4 var(--ds-font-family-code); cursor: pointer; text-align: left;
}
.is-model-chip:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l3); }
.is-model-chip.active { border-color: var(--dsw-alias-state-business-primary); color: var(--dsw-alias-state-business-primary); background: var(--dsw-alias-state-business-tertiary); }
.is-model-chip-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.is-model-chip-check { flex: none; width: 10px; color: var(--dsw-alias-state-business-primary); font-size: 10px; }
.is-model-chip-tag { flex: none; font-size: 9px; padding: 0 3px; border-radius: 3px; background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent); color: var(--dsw-alias-state-business-primary); }
.is-command { margin: 2px 0; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); border-radius: 12px; padding: 12px; max-width: 560px; }
.is-command img { display: block; max-width: 100%; max-height: 360px; border-radius: 8px; margin-top: 8px; }
.is-command-title { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.is-command-sub { font-size: 11px; color: var(--dsw-alias-label-secondary); margin-top: 3px; }
.is-command-hint { margin-top: 7px; padding-top: 7px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 10.5px; color: var(--dsw-alias-label-secondary); }
.is-tool-image { display: flex; flex-direction: column; gap: 6px; width: min(100%, 520px); padding: 8px 0 4px; }
.is-tool-image-title { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary); letter-spacing: .04em; }
.is-tool-image img { max-width: 100%; max-height: 360px; border-radius: 8px; display: block; box-shadow: 0 10px 30px rgba(0,0,0,.16); }
.is-tool-image-meta { font-size: 10.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.is-tool-image-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.is-tool-image-hint { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
.is-tool-image-empty { padding: 8px 0; }
.is-tool-image-empty .is-tool-image-meta { white-space: pre-wrap; }
/* ---------- motion & polish ---------- */
.is-page {
  --is-ease-out: cubic-bezier(.22, 1, .36, 1);
  --is-ease-spring: cubic-bezier(.34, 1.56, .64, 1);
  --is-ease-snap: cubic-bezier(.2, .9, .25, 1);
  --is-dur-fast: 140ms;
  --is-dur-base: 240ms;
  --is-dur-slow: 520ms;
  background:
    radial-gradient(1200px 620px at 12% -12%, color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent), transparent 62%),
    radial-gradient(900px 520px at 100% 0%, color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 5%, transparent), transparent 60%),
    var(--dsw-alias-bg-base);
}
@keyframes is-rise-in { from { opacity: 0; translate: 0 8px; } to { opacity: 1; translate: 0 0; } }
@keyframes is-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes is-pop-in { 0% { opacity: 0; scale: .86; } 62% { opacity: 1; scale: 1.035; } 100% { opacity: 1; scale: 1; } }
@keyframes is-menu-in { from { opacity: 0; transform: translateY(-5px) scale(.96); } to { opacity: 1; transform: none; } }
@keyframes is-toast-in { from { opacity: 0; transform: translate(-50%, 16px) scale(.94); } to { opacity: 1; transform: translate(-50%, 0) scale(1); } }
@keyframes is-modal-in { from { opacity: 0; transform: translateY(16px) scale(.965); } to { opacity: 1; transform: none; } }
@keyframes is-viewer-in { from { opacity: 0; transform: scale(.93); } to { opacity: 1; transform: scale(1); } }
@keyframes is-reveal { from { opacity: 0; transform: translate(-50%, -50%) scale(.98); filter: blur(2px); } to { opacity: 1; transform: translate(-50%, -50%) scale(1); filter: blur(0); } }
@keyframes is-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
@keyframes is-orbit { to { transform: rotate(360deg); } }
@keyframes is-dot-pulse { 0%, 100% { opacity: 1; box-shadow: 0 0 0 0 color-mix(in srgb, var(--dsw-alias-state-success-primary) 42%, transparent); } 50% { opacity: .72; box-shadow: 0 0 0 4px transparent; } }
@keyframes is-white-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .58; transform: scale(.86); } }
@keyframes is-indeterminate { 0% { translate: -110% 0; } 100% { translate: 360% 0; } }
@keyframes is-text-shimmer { to { background-position: -200% 0; } }
@keyframes is-ripple { to { transform: scale(2.8); opacity: 0; } }
.is-head { animation: is-rise-in var(--is-dur-slow) var(--is-ease-out) both; }
.is-logo::before {
  content: ''; position: absolute; inset: -6px; z-index: -1; border-radius: 19px; pointer-events: none;
  background: radial-gradient(65% 65% at 32% 30%, color-mix(in srgb, var(--dsw-alias-brand-primary) 48%, transparent), transparent 72%);
  filter: blur(9px); opacity: .66;
  transition: opacity .3s ease, transform .3s ease;
}
.is-logo::after {
  content: ''; position: absolute; inset: 0; z-index: 0; border-radius: inherit; pointer-events: none;
  background:
    linear-gradient(135deg, rgba(255,255,255,.58) 0%, rgba(255,255,255,.12) 28%, transparent 50%, rgba(255,255,255,.18) 100%),
    repeating-linear-gradient(115deg, rgba(255,255,255,.06) 0 1px, transparent 1px 3px),
    radial-gradient(70% 55% at 72% 88%, rgba(255,255,255,.22), transparent 72%);
  mix-blend-mode: screen; opacity: .9;
}
.is-logo > * { position: relative; z-index: 1; filter: drop-shadow(0 1px 1.5px rgba(0,0,0,.18)); }
.is-head:hover .is-logo, .is-page.is-busy-page .is-logo {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, #fff 72%, var(--dsw-alias-border-l1));
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.9),
    inset 0 -6px 12px rgba(255,255,255,.1),
    inset 0 0 0 1px rgba(255,255,255,.16),
    0 6px 18px rgba(0,0,0,.16),
    0 0 28px color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, transparent);
}
.is-head:hover .is-logo::before, .is-page.is-busy-page .is-logo::before { opacity: .9; transform: scale(1.08); }
.is-page.is-busy-page .is-logo::before { animation: is-logo-glow 2.6s ease-in-out infinite; }
@keyframes is-logo-glow {
  0%, 100% { opacity: .5; transform: scale(.98); }
  50% { opacity: .92; transform: scale(1.12); }
}
.is-grid > .is-card { animation: is-rise-in .56s var(--is-ease-out) both; }
.is-grid > .is-card:nth-child(2) { animation-delay: 70ms; }
.is-card {
  position: relative;
  transition: border-color var(--is-dur-base) ease, box-shadow var(--is-dur-base) var(--is-ease-out);
}
.is-card::after {
  content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent);
}
.is-card:hover {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, var(--dsw-alias-border-l1));
  box-shadow: 0 12px 28px -24px rgba(0,0,0,.3), 0 2px 8px -7px rgba(0,0,0,.08);
}
.is-btn {
  position: relative; overflow: hidden;
  transition: background var(--is-dur-fast) ease, border-color var(--is-dur-fast) ease, color var(--is-dur-fast) ease, opacity var(--is-dur-fast) ease, box-shadow var(--is-dur-base) ease, transform 110ms var(--is-ease-snap);
}
.is-btn:active:not(:disabled) { transform: scale(.96); }
.is-btn:focus-visible { outline: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); outline-offset: 2px; }
.is-btn-primary {
  background-image: linear-gradient(135deg, color-mix(in srgb, var(--dsw-alias-brand-primary) 82%, #fff) 0%, var(--dsw-alias-brand-primary) 52%, color-mix(in srgb, var(--dsw-alias-brand-primary) 82%, #000) 100%);
  box-shadow: 0 8px 20px -12px color-mix(in srgb, var(--dsw-alias-brand-primary) 90%, transparent);
}
.is-btn-primary::after {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(105deg, transparent 32%, rgba(255,255,255,.34) 46%, transparent 60%);
  translate: -130% 0; transition: translate .65s var(--is-ease-out);
}
.is-btn-primary:hover:not(:disabled)::after { translate: 130% 0; }
.is-btn.is-generating::before {
  content: ''; flex: none; width: 6px; height: 6px; border-radius: 50%; background: #fff;
  animation: is-white-pulse 1.15s ease-in-out infinite;
}
.is-provider {
  position: relative; overflow: hidden;
  transition: background var(--is-dur-fast) ease, color var(--is-dur-fast) ease, border-color var(--is-dur-fast) ease, box-shadow var(--is-dur-base) ease, transform 110ms var(--is-ease-snap);
}
.is-provider:active { transform: scale(.96); }
.is-providers { position: relative; }
.is-provider { z-index: 1; }
.is-providers.has-glider .is-provider.active { background: transparent; border-color: transparent; box-shadow: none; }
.is-providers.has-glider .is-provider.active:hover { background: transparent; }
.is-provider-glider {
  position: absolute; top: 3px; bottom: 3px; left: 0; z-index: 0; pointer-events: none;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base);
  box-shadow: 0 1px 2px rgba(0,0,0,.08), 0 6px 16px -10px color-mix(in srgb, var(--dsw-alias-brand-primary) 70%, transparent);
  transition: transform .38s var(--is-ease-spring), width .3s var(--is-ease-out), opacity .18s ease;
}
.is-input, .is-select, .is-textarea { transition: border-color var(--is-dur-fast) ease, box-shadow var(--is-dur-base) ease, background-color var(--is-dur-base) ease; }
.is-input:hover:not(:focus), .is-select:hover:not(:focus), .is-textarea:hover:not(:focus) { border-color: var(--dsw-alias-border-l2); }
.is-reference-stage { transition: border-color var(--is-dur-base) ease, background-color var(--is-dur-base) ease, box-shadow var(--is-dur-base) ease; }
.is-reference-stage:hover { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, var(--dsw-alias-border-l2)); }
.is-reference-item {
  animation: is-pop-in .34s var(--is-ease-spring) both;
  transition: transform .22s var(--is-ease-out), border-color .22s ease, box-shadow .26s ease;
}
.is-reference-item:hover { transform: translateY(-2px) scale(1.035); border-color: var(--dsw-alias-brand-primary); box-shadow: 0 10px 20px -10px rgba(0,0,0,.5); z-index: 2; }
.is-reference-remove { opacity: 0; scale: .8; transition: opacity var(--is-dur-fast) ease, scale var(--is-dur-fast) var(--is-ease-spring), background var(--is-dur-fast) ease; }
.is-reference-item:hover .is-reference-remove, .is-reference-item:focus-within .is-reference-remove { opacity: 1; scale: 1; }
.is-reference-add { transition: transform .28s var(--is-ease-spring), border-color var(--is-dur-fast) ease, color var(--is-dur-fast) ease; }
.is-reference-add:hover { transform: scale(1.06); }
.is-reference-plus { transition: transform .28s var(--is-ease-spring), border-color var(--is-dur-fast) ease, color var(--is-dur-fast) ease; }
.is-reference-empty:hover .is-reference-plus { transform: scale(1.12); color: var(--dsw-alias-brand-primary); }
.is-thumb-wrap { animation: is-pop-in .32s var(--is-ease-spring) both; transition: transform .22s var(--is-ease-out); }
.is-thumb-wrap:hover, .is-thumb-wrap:focus-within { transform: translateY(-3px); }
.is-thumb { transition: border-color .22s ease, box-shadow .26s ease; }
.is-thumb-wrap:hover .is-thumb, .is-thumb-wrap:focus-within .is-thumb { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 10px 20px -10px rgba(0,0,0,.55); }
.is-thumb-delete { opacity: 0; scale: .8; transition: opacity var(--is-dur-fast) ease, scale var(--is-dur-fast) var(--is-ease-spring), background var(--is-dur-fast) ease; }
.is-thumb-wrap:hover .is-thumb-delete, .is-thumb-wrap:focus-within .is-thumb-delete { opacity: 1; scale: 1; }
.is-canvas { transition: border-color var(--is-dur-base) ease, box-shadow var(--is-dur-base) ease, background-color var(--is-dur-base) ease; }
.is-canvas.is-loading-canvas {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, var(--dsw-alias-border-l1));
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 26%, transparent);
  isolation: isolate;
}
.is-canvas.is-loading-canvas::before,
.is-canvas.is-loading-canvas::after {
  content: ''; position: absolute; inset: -24%; pointer-events: none; z-index: 0;
  filter: blur(36px); will-change: transform;
}
.is-canvas.is-loading-canvas::before {
  opacity: .78;
  background:
    radial-gradient(44% 60% at 28% 30%, color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent), transparent 72%),
    radial-gradient(38% 52% at 74% 68%, color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 10%, transparent), transparent 74%),
    radial-gradient(52% 66% at 50% 46%, color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent), transparent 78%);
  animation: is-silk-a 26s ease-in-out infinite alternate;
}
.is-canvas.is-loading-canvas::after {
  opacity: .38;
  background:
    linear-gradient(118deg, transparent 22%, rgba(255,255,255,.32) 46%, transparent 66%),
    radial-gradient(46% 62% at 62% 26%, color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent), transparent 76%);
  animation: is-silk-b 33s ease-in-out infinite alternate;
}
@keyframes is-silk-a {
  0% { transform: translate3d(-2.5%, -1.5%, 0) scale(1.02) rotate(-2deg); }
  50% { transform: translate3d(1.5%, 2%, 0) scale(1.08) rotate(1deg); }
  100% { transform: translate3d(3%, -1%, 0) scale(1.04) rotate(-1deg); }
}
@keyframes is-silk-b {
  0% { transform: translate3d(2%, 2%, 0) scale(1.06) rotate(2deg); }
  100% { transform: translate3d(-2%, -2.5%, 0) scale(1.02) rotate(-1deg); }
}
.is-loading .is-empty-title {
  font-size: 14px; font-weight: 600; letter-spacing: .01em; font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.is-progress {
  position: relative; z-index: 1; width: min(200px, 62%); height: 2px; margin-top: 16px;
  border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); overflow: hidden;
}
.is-progress-bar {
  position: absolute; inset: 0; width: 28%; border-radius: inherit;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--dsw-alias-brand-primary) 64%, transparent), transparent);
  animation: is-indeterminate 2.6s cubic-bezier(.45, 0, .55, 1) infinite;
}
.is-canvas img.is-result-image { animation: is-reveal .55s var(--is-ease-out) both; transition: box-shadow var(--is-dur-base) ease; }
.is-canvas img.is-result-image:hover { box-shadow: 0 18px 60px rgba(0,0,0,.34); }
.is-empty-icon { transition: transform .35s var(--is-ease-spring), border-color .22s ease; }
.is-canvas:hover .is-empty-icon { transform: translateY(-4px) scale(1.04); border-color: var(--dsw-alias-brand-primary); }
.is-modal, .is-gallery-layer, .is-camera-layer, .is-viewer, .is-annotate-layer { animation: is-fade-in .22s ease-out both; }
.is-modal-card, .is-gallery-modal, .is-camera-modal, .is-preview-modal { animation: is-modal-in .42s var(--is-ease-spring) both; }
.is-viewer-frame, .is-lightbox { animation: is-viewer-in .38s var(--is-ease-out) both; }
.is-close, .is-camera-close, .is-viewer-close { transition: background var(--is-dur-fast) ease, color var(--is-dur-fast) ease, border-color var(--is-dur-fast) ease, transform .2s var(--is-ease-spring); }
.is-close:hover, .is-camera-close:hover, .is-viewer-close:hover { transform: rotate(90deg) scale(1.04); }
.is-context-menu { transform-origin: top left; animation: is-menu-in .18s var(--is-ease-out) both; }
.is-mention-menu { transform-origin: top center; animation: is-menu-in .16s var(--is-ease-out) both; }
.is-copy-toast { animation: is-toast-in .34s var(--is-ease-spring) both; }
.is-copy-toast::before {
  content: ''; display: inline-block; width: 6px; height: 6px; margin-right: 7px; border-radius: 50%;
  background: var(--dsw-alias-state-success-primary); vertical-align: 1px;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-success-primary) 18%, transparent);
}
.is-gallery-card, .is-plib-card { transition: transform .22s var(--is-ease-out), border-color .2s ease, box-shadow .26s ease; }
.is-gallery-card:hover, .is-plib-card:hover { transform: translateY(-3px); box-shadow: 0 14px 28px -16px rgba(0,0,0,.55); }
.is-gallery-card img, .is-plib-card img { transition: scale .55s var(--is-ease-out); }
.is-gallery-card:hover img, .is-plib-card:hover img { scale: 1.045; }
.is-gallery-tab, .is-prompt-chip {
  position: relative; overflow: hidden;
  transition: background var(--is-dur-fast) ease, border-color var(--is-dur-fast) ease, color var(--is-dur-fast) ease, transform 110ms var(--is-ease-snap);
}
.is-gallery-tab:active, .is-prompt-chip:active { transform: scale(.96); }
.is-ripple {
  position: absolute; border-radius: 50%; pointer-events: none; background: currentColor; opacity: .22;
  transform: scale(0); animation: is-ripple .6s var(--is-ease-out) forwards;
}
.is-history-list, .is-gallery-grid, .is-prompt-grid { scroll-behavior: smooth; }
.is-history-list::-webkit-scrollbar, .is-gallery-grid::-webkit-scrollbar, .is-prompt-grid::-webkit-scrollbar, .is-model-sniff-list::-webkit-scrollbar { width: 8px; height: 8px; }
.is-history-list::-webkit-scrollbar-thumb, .is-gallery-grid::-webkit-scrollbar-thumb, .is-prompt-grid::-webkit-scrollbar-thumb, .is-model-sniff-list::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dsw-alias-label-primary) 16%, transparent); border-radius: 999px; }
.is-history-list::-webkit-scrollbar-track, .is-gallery-grid::-webkit-scrollbar-track, .is-prompt-grid::-webkit-scrollbar-track, .is-model-sniff-list::-webkit-scrollbar-track { background: transparent; }

@media (max-width: 900px) {
  .is-page { padding: calc(var(--dsh-frame-top-clearance, 0px) + 18px) 16px 30px; }
  .is-grid { grid-template-columns: 1fr; }
  .is-head { grid-template-columns: 1fr; gap: 10px; }
  .is-head-main { grid-column: 1; }
  .is-head-right { grid-column: 1; width: 100%; flex-wrap: wrap; }
  .is-head-actions { order: 1; width: 100%; justify-content: flex-end; }
  .is-providers { order: 2; flex: 1 1 100%; justify-content: flex-start; flex-wrap: wrap; overflow: visible; }
  .is-canvas { min-height: 240px; }
}
@media (prefers-reduced-motion: reduce) {
  .is-page *, .is-page *::before, .is-page *::after,
  .is-command *, .is-tool-image *, .is-modal *, .is-gallery-layer *, .is-camera-layer *, .is-viewer *, .is-annotate-layer * {
    animation-duration: .001ms !important;
    animation-delay: 0ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .001ms !important;
    scroll-behavior: auto !important;
  }
  .is-skeleton, .is-ripple { animation: none !important; }
  .is-progress { display: none; }
}
`
      document.head.appendChild(style)
    }

    function StudioIcon(props) {
      return icon(props && typeof props.size === 'number' ? props.size : 18)
    }

    /* ---------------------------------------------------------------- */
    /* Panel                                                             */
    /* ---------------------------------------------------------------- */

    function readFileAsDataURL(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(reader.error || new Error('读取参考图失败。'))
        reader.readAsDataURL(file)
      })
    }

    function loadImageElement(src, crossOrigin) {
      return new Promise((resolve, reject) => {
        const image = new Image()
        if (crossOrigin) image.crossOrigin = crossOrigin
        image.onload = () => resolve(image)
        image.onerror = () => reject(new Error('参考图解码失败，请换一张 PNG/JPEG/WebP。'))
        image.src = src
      })
    }

    async function renderAnnotatedReference(sourceUrl, markers, nameHint) {
      let image
      try {
        image = await loadImageElement(sourceUrl, 'anonymous')
      } catch {
        const res = await fetch(sourceUrl)
        if (!res.ok) throw new Error(`读取原图失败（HTTP ${res.status}）`)
        const blob = await res.blob()
        const dataUrl = await readFileAsDataURL(blob)
        image = await loadImageElement(dataUrl)
      }
      // Keep annotated references at their native dimensions too; the
      // provider receives the same pixels the user imported.
      const max = 8192
      const scale = Math.min(1, max / Math.max(image.width, image.height))
      const width = Math.max(1, Math.round(image.width * scale))
      const height = Math.max(1, Math.round(image.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('浏览器无法创建标注画布。')
      ctx.drawImage(image, 0, 0, width, height)

      const shortSide = Math.min(width, height)
      const radius = Math.max(15, Math.min(34, Math.round(shortSide * 0.026)))
      const tipOffset = Math.round(radius * 1.45)
      const strokeW = Math.max(2.5, Math.round(radius * 0.16))

      markers.forEach((marker, idx) => {
        const num = String(idx + 1)
        const tipX = Math.max(4, Math.min(width - 4, marker.x * width))
        const tipY = Math.max(4, Math.min(height - 4, marker.y * height))
        const flipDown = tipY < tipOffset + radius + 8
        const cx = Math.max(radius + 6, Math.min(width - radius - 6, tipX))
        const cy = flipDown ? tipY + tipOffset : tipY - tipOffset

        ctx.save()
        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
        ctx.shadowBlur = Math.round(radius * 0.45)
        ctx.shadowOffsetY = Math.round(radius * 0.14)

        // Target anchor dot at exact click point
        ctx.beginPath()
        ctx.arc(tipX, tipY, Math.max(3.5, radius * 0.22), 0, Math.PI * 2)
        ctx.fillStyle = '#ef4444'
        ctx.fill()
        ctx.lineWidth = Math.max(1.8, strokeW * 0.7)
        ctx.strokeStyle = '#ffffff'
        ctx.stroke()

        // Pointer triangle connecting bubble to anchor point
        const baseHalf = radius * 0.48
        const joinY = flipDown ? cy - radius * 0.72 : cy + radius * 0.72
        ctx.beginPath()
        ctx.moveTo(tipX, tipY)
        ctx.lineTo(cx - baseHalf, joinY)
        ctx.lineTo(cx + baseHalf, joinY)
        ctx.closePath()
        ctx.fillStyle = '#ef4444'
        ctx.fill()
        ctx.lineWidth = strokeW
        ctx.strokeStyle = '#ffffff'
        ctx.lineJoin = 'round'
        ctx.stroke()

        // Main numbered bubble circle
        ctx.beginPath()
        ctx.arc(cx, cy, radius, 0, Math.PI * 2)
        ctx.fillStyle = '#ef4444'
        ctx.fill()
        ctx.lineWidth = strokeW
        ctx.strokeStyle = '#ffffff'
        ctx.stroke()
        ctx.restore()

        // Crisp number label
        ctx.save()
        ctx.fillStyle = '#ffffff'
        ctx.font = `800 ${Math.round(radius * (num.length > 1 ? 0.95 : 1.12))}px system-ui, -apple-system, "Segoe UI", sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(num, cx, cy + 1)
        ctx.restore()
      })

      const dataUrl = canvas.toDataURL('image/png')
      return {
        dataUrl,
        name: `${nameHint || 'annotated'}-标注.png`,
        width,
        height,
        bytes: Math.round((dataUrl.length * 3) / 4),
        source: 'annotation',
      }
    }

    function paintMaskShape(ctx, shape, width, height, color) {
      if (!shape) return
      ctx.save()
      ctx.fillStyle = color
      ctx.strokeStyle = color
      if (shape.type === 'brush') {
        const points = Array.isArray(shape.points) ? shape.points : []
        if (points.length === 0) { ctx.restore(); return }
        ctx.beginPath()
        ctx.lineWidth = Math.max(1, Number(shape.width || 0.035) * Math.min(width, height))
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        const first = points[0]
        ctx.moveTo(first.x * width, first.y * height)
        for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x * width, points[i].y * height)
        if (points.length === 1) ctx.lineTo(first.x * width + 0.01, first.y * height + 0.01)
        ctx.stroke()
      } else if (shape.type === 'rect') {
        const x = Math.min(shape.start.x, shape.end.x) * width
        const y = Math.min(shape.start.y, shape.end.y) * height
        const w = Math.abs(shape.end.x - shape.start.x) * width
        const h = Math.abs(shape.end.y - shape.start.y) * height
        ctx.fillRect(x, y, w, h)
      } else if (shape.type === 'ellipse') {
        const cx = ((shape.start.x + shape.end.x) / 2) * width
        const cy = ((shape.start.y + shape.end.y) / 2) * height
        const rx = Math.abs(shape.end.x - shape.start.x) * width / 2
        const ry = Math.abs(shape.end.y - shape.start.y) * height / 2
        ctx.beginPath()
        ctx.ellipse(cx, cy, Math.max(rx, 0.5), Math.max(ry, 0.5), 0, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }

    async function renderMaskReference(sourceUrl, shapes, options, nameHint) {
      let image
      try {
        image = await loadImageElement(sourceUrl, 'anonymous')
      } catch {
        const res = await fetch(sourceUrl)
        if (!res.ok) throw new Error(`读取原图失败（HTTP ${res.status}）`)
        const blob = await res.blob()
        const dataUrl = await readFileAsDataURL(blob)
        image = await loadImageElement(dataUrl)
      }
      const max = 8192
      const scale = Math.min(1, max / Math.max(image.width, image.height))
      const baseWidth = Math.max(1, Math.round(image.width * scale))
      const baseHeight = Math.max(1, Math.round(image.height * scale))
      const padRatio = options && options.expand ? 0.18 : 0
      const width = Math.round(baseWidth * (1 + padRatio * 2))
      const height = Math.round(baseHeight * (1 + padRatio * 2))
      const offsetX = Math.round((width - baseWidth) / 2)
      const offsetY = Math.round((height - baseHeight) / 2)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('浏览器无法创建蒙版画布。')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(image, offsetX, offsetY, baseWidth, baseHeight)

      const baseCanvas = document.createElement('canvas')
      baseCanvas.width = baseWidth
      baseCanvas.height = baseHeight
      const baseCtx = baseCanvas.getContext('2d')
      if (!baseCtx) throw new Error('浏览器无法创建原图画布。')
      baseCtx.drawImage(image, 0, 0, baseWidth, baseHeight)

      const maskCanvas = document.createElement('canvas')
      maskCanvas.width = width
      maskCanvas.height = height
      const maskCtx = maskCanvas.getContext('2d')
      if (!maskCtx) throw new Error('浏览器无法创建蒙版图层。')
      maskCtx.fillStyle = '#ffffff'
      maskCtx.fillRect(0, 0, width, height)
      maskCtx.globalCompositeOperation = 'destination-out'
      shapes.forEach((shape) => paintMaskShape(maskCtx, shape, width, height, '#000000'))
      maskCtx.globalCompositeOperation = 'source-over'

      // Qwen expects white-on-black (white = editable), unlike OpenAI's
      // transparent-hole mask. Keep both so switching models stays painless.
      const whiteMaskCanvas = document.createElement('canvas')
      whiteMaskCanvas.width = width
      whiteMaskCanvas.height = height
      const whiteMaskCtx = whiteMaskCanvas.getContext('2d')
      if (!whiteMaskCtx) throw new Error('浏览器无法创建 Qwen 蒙版图层。')
      whiteMaskCtx.fillStyle = '#000000'
      whiteMaskCtx.fillRect(0, 0, width, height)
      shapes.forEach((shape) => paintMaskShape(whiteMaskCtx, shape, width, height, '#ffffff'))

      const previewCanvas = document.createElement('canvas')
      previewCanvas.width = width
      previewCanvas.height = height
      const previewCtx = previewCanvas.getContext('2d')
      if (!previewCtx) throw new Error('浏览器无法创建蒙版预览。')
      previewCtx.drawImage(canvas, 0, 0)
      shapes.forEach((shape) => paintMaskShape(previewCtx, shape, width, height, 'rgba(239, 68, 68, 0.46)'))

      const dataUrl = previewCanvas.toDataURL('image/png')
      return {
        dataUrl,
        imageDataUrl: canvas.toDataURL('image/png'),
        baseImageDataUrl: baseCanvas.toDataURL('image/png'),
        maskDataUrl: maskCanvas.toDataURL('image/png'),
        maskWhiteDataUrl: whiteMaskCanvas.toDataURL('image/png'),
        maskOutpaint: padRatio > 0
          ? {
              left: offsetX,
              right: width - offsetX - baseWidth,
              top: offsetY,
              bottom: height - offsetY - baseHeight,
            }
          : null,
        name: `${nameHint || 'result'}-局部重绘.png`,
        width,
        height,
        bytes: Math.round((dataUrl.length * 3) / 4),
        source: 'mask',
      }
    }

    function droppedImageUrls(dataTransfer) {
      if (!dataTransfer) return []
      const values = []
      const push = (value) => {
        const text = String(value || '').trim()
        if (text) values.push(text)
      }
      const addText = (text) => {
        if (!text) return
        const raw = String(text)
        const imageTag = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi
        let match
        while ((match = imageTag.exec(raw))) push(match[1])
        raw.split(/\r?\n/).forEach((line) => {
          const value = line.trim()
          if (!value || value.startsWith('#')) return
          if (/^(?:https?:|data:image\/|blob:|\/)/i.test(value)) push(value)
        })
      }
      addText(dataTransfer.getData('text/uri-list'))
      addText(dataTransfer.getData('text/plain'))
      addText(dataTransfer.getData('text/html'))
      return [...new Set(values)]
    }

    async function referenceFileFromUrl(url) {
      const source = String(url || '').trim()
      if (!source) throw new Error('没有识别到可添加的图片。')
      let response
      try {
        response = await fetch(source, { credentials: 'same-origin' })
      } catch {
        throw new Error('拖入的图片无法读取，请改用「添加参考图」。')
      }
      if (!response.ok) throw new Error(`拖入的图片读取失败（HTTP ${response.status}）。`)
      const blob = await response.blob()
      if (blob.size > 20 * 1024 * 1024) throw new Error('参考图不能超过 20MB。')
      let suffix = ''
      try {
        suffix = new URL(source, window.location.href).pathname.split('.').pop().toLowerCase()
      } catch {
        suffix = ''
      }
      const bySuffix = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }
      const type = /^image\/(png|jpe?g|webp)$/i.test(blob.type) ? blob.type : (bySuffix[suffix] || '')
      if (!type) throw new Error('参考图只支持 PNG / JPEG / WebP。')
      let name = `拖入图片.${suffix || (type === 'image/png' ? 'png' : (type === 'image/webp' ? 'webp' : 'jpg'))}`
      try {
        const candidate = decodeURIComponent(new URL(source, window.location.href).pathname.split('/').pop() || '')
        if (candidate && /\.(png|jpe?g|webp)$/i.test(candidate)) name = candidate
      } catch {
        // Keep the generic filename for data:/blob: URLs.
      }
      return new File([blob], name, { type })
    }

    async function prepareReferenceFile(file) {
      if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
        throw new Error('参考图只支持 PNG / JPEG / WebP。')
      }
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('参考图不能超过 20MB。')
      }
      const original = await readFileAsDataURL(file)
      const image = await loadImageElement(original)
      // References are sent at their native pixel size. Providers such as
      // GPT Image accept large PNG/JPEG/WebP inputs, so the old 1536px
      // long-edge cap only destroyed detail (and made 2x upscales start
      // from an already-reduced image). Size validation lives on the host.
      return {
        dataUrl: original,
        name: file.name,
        width: image.width,
        height: image.height,
        bytes: file.size,
      }
    }

    /** Keep one render error from blanking the whole panel. */
    class PluginErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      render() {
        if (this.state.error !== null) {
          const message = this.state.error instanceof Error ? this.state.error.message : String(this.state.error)
          return h('div', { className: 'is-page' },
            h('div', { className: 'is-card' },
              h('div', { className: 'is-card-title' }, '生图工作台渲染出错'),
              h('p', { className: 'is-sub' }, message),
              h('button', {
                className: 'is-btn is-btn-ghost',
                onClick: () => this.setState({ error: null }),
              }, '重试'),
            ),
          )
        }
        return this.props.children
      }
    }

    function StudioPage() {
      const [status, setStatus] = React.useState(null)
      const [statusError, setStatusError] = React.useState('')
      const [systemDark, setSystemDark] = React.useState(() => {
        try {
          return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
        } catch {
          return false
        }
      })
      const [history, setHistory] = React.useState([])
      const [activeId, setActiveId] = React.useState(FALLBACK_PROVIDERS[0])
      const providerBarRef = React.useRef(null)
      const [providerGlider, setProviderGlider] = React.useState({ left: 0, width: 0, ready: false })
      const [prompt, setPrompt] = React.useState('')
      const [promptTools, setPromptTools] = React.useState(readPromptToolsPreference)
      const [promptToolsOpen, setPromptToolsOpen] = React.useState(false)
      const [loraDraft, setLoraDraft] = React.useState('')
      const promptToolsSuffixRef = React.useRef('')
      const [model, setModel] = React.useState('')
      const [size, setSize] = React.useState('')
      const [ratio, setRatio] = React.useState('')
      const [quality, setQuality] = React.useState('')
      const [seed, setSeed] = React.useState('')
      const [outputFormat, setOutputFormat] = React.useState('png')
      const [complexity, setComplexity] = React.useState('auto')
      const [frameCount, setFrameCount] = React.useState(9)
      const [frameDurationMs, setFrameDurationMs] = React.useState(200)
      const [generating, setGenerating] = React.useState(false)
      const [activeJob, setActiveJob] = React.useState(null)
      const [elapsed, setElapsed] = React.useState(0)
      const [error, setError] = React.useState('')
      const [references, setReferences] = React.useState([])
      const referencesRef = React.useRef([])
      React.useEffect(() => {
        referencesRef.current = references
      }, [references])

      const [result, setResult] = React.useState(null)
      const [imageSize, setImageSize] = React.useState(null)
      const [setupOpen, setSetupOpen] = React.useState(false)
      const [setupProviderId, setSetupProviderId] = React.useState('')
      const [setupDraft, setSetupDraft] = React.useState({
        apiKey: '', baseUrl: '', endpointPath: '', model: '', size: '', ratio: '', quality: '', schema: '', promptToolsEnabled: false,
      })
      const [setupExpansion, setSetupExpansion] = React.useState({
        apiKey: '', baseUrl: '', endpointPath: '/chat/completions', model: '',
      })
      const [promptExpanding, setPromptExpanding] = React.useState(false)
      const [promptTranslating, setPromptTranslating] = React.useState(false)
      const [setupBusy, setSetupBusy] = React.useState(false)
      const [setupError, setSetupError] = React.useState('')
      const [sniffModels, setSniffModels] = React.useState([])
      const [sniffSelected, setSniffSelected] = React.useState([])
      const [sniffBusy, setSniffBusy] = React.useState(false)
      const [sniffError, setSniffError] = React.useState('')
      const [copied, setCopied] = React.useState('')
      const [contextMenu, setContextMenu] = React.useState(null)
      const [toast, setToast] = React.useState('')
      const toastTimer = React.useRef(null)
      const [viewerOpen, setViewerOpen] = React.useState(false)
      const [viewerZoomed, setViewerZoomed] = React.useState(false)
      const viewerTransformRef = React.useRef({ zoom: 1, x: 0, y: 0 })
      const viewerRef = React.useRef(null)
      const viewerFrameRef = React.useRef(null)
      const viewerImgRef = React.useRef(null)
      const viewerZoomTextRef = React.useRef(null)
      const [dragOverRef, setDragOverRef] = React.useState(false)
      const [annotateOpen, setAnnotateOpen] = React.useState(false)
      const [annotateMarkers, setAnnotateMarkers] = React.useState([])
      const [annotateActiveId, setAnnotateActiveId] = React.useState('')
      const [annotateBusy, setAnnotateBusy] = React.useState(false)
      const annotateInputRefs = React.useRef({})
      const [annotateSource, setAnnotateSource] = React.useState(null)
      const [maskOpen, setMaskOpen] = React.useState(false)
      const [maskTool, setMaskTool] = React.useState('brush')
      const [maskBrush, setMaskBrush] = React.useState(36)
      const [maskExpand, setMaskExpand] = React.useState(false)
      const [maskShapes, setMaskShapes] = React.useState([])
      const [maskBusy, setMaskBusy] = React.useState(false)
      const [maskSource, setMaskSource] = React.useState(null)
      const [maskFrame, setMaskFrame] = React.useState({ width: 0, height: 0 })
      const maskDragRef = React.useRef(null)
      const maskStageRef = React.useRef(null)
      const [cacheInfo, setCacheInfo] = React.useState(null)
      const [cacheBusy, setCacheBusy] = React.useState(false)
      const promptPageCacheRef = React.useRef({})
      const promptRequestRef = React.useRef(0)
      const [deletingId, setDeletingId] = React.useState('')
      const [historySelectionMode, setHistorySelectionMode] = React.useState(false)
      const [historySelectedIds, setHistorySelectedIds] = React.useState([])
      const [historyDeleting, setHistoryDeleting] = React.useState(false)
      const [layerExpanded, setLayerExpanded] = React.useState(false)
      const [layerEditorOpen, setLayerEditorOpen] = React.useState(false)
      const [layerDraft, setLayerDraft] = React.useState(null)
      const [layerActiveIndex, setLayerActiveIndex] = React.useState(0)
      const [layerEditText, setLayerEditText] = React.useState('')
      const [layerEditNotes, setLayerEditNotes] = React.useState({})
      const [layerEditMode, setLayerEditMode] = React.useState('single')
      const [layerBusy, setLayerBusy] = React.useState(false)
      const [update, setUpdate] = React.useState({ state: 'idle', latestVersion: '', currentVersion: '', message: '', releaseUrl: '', canUpdate: false })
      const [cameraOpen, setCameraOpen] = React.useState(false)
      const [storyboardOpen, setStoryboardOpen] = React.useState(false)
      const [storyboardGroups, setStoryboardGroups] = React.useState([])
      const [storyboardItems, setStoryboardItems] = React.useState([])
      const [storyboardLoading, setStoryboardLoading] = React.useState(false)
      const [storyboardError, setStoryboardError] = React.useState('')
      const [mention, setMention] = React.useState({ open: false, start: 0, end: 0, index: 0, query: '' })
      const promptRef = React.useRef(null)
      const [cameraDraft, setCameraDraft] = React.useState(CAMERA_DEFAULTS)
      const [galleryOpen, setGalleryOpen] = React.useState(false)
      const [galleryLibrary, setGalleryLibrary] = React.useState('pose')
      const [galleryItems, setGalleryItems] = React.useState([])
      const [galleryLoading, setGalleryLoading] = React.useState(false)
      const [galleryError, setGalleryError] = React.useState('')
      const [galleryQuery, setGalleryQuery] = React.useState('')
      const [galleryLimit, setGalleryLimit] = React.useState(60)
      const [galleryBusyId, setGalleryBusyId] = React.useState('')
      const [galleryAdded, setGalleryAdded] = React.useState({})
      const galleryCacheRef = React.useRef({})
      const [promptLibOpen, setPromptLibOpen] = React.useState(false)
      const [promptSource, setPromptSource] = React.useState('navxd')
      const [promptFavorites, setPromptFavorites] = React.useState(readPromptFavorites)
      const [promptFavoriteOnly, setPromptFavoriteOnly] = React.useState(false)
      const [promptFavoriteItems, setPromptFavoriteItems] = React.useState([])
      const [activePublicPromptPage, setActivePublicPromptPage] = React.useState('')
      const promptSourcesRequestRef = React.useRef(null)
      const promptOpenedRef = React.useRef(false)
      React.useEffect(() => {
        if (!promptLibOpen || !promptFavoriteOnly) return undefined
        let active = true
        const locations = [...new Set(promptFavorites.map(({ page }) => page).filter((page) => typeof page === 'string' && page))]
        Promise.all(locations.map((page) => readPublicCatalog(page, parsePublicPromptLocation(page).source))).then((snapshots) => {
          if (!active) return
          const indexed = new Map()
          snapshots.forEach((snapshot, i) => {
            for (const item of snapshot?.items || []) {
              const id = promptFavoriteId(snapshot.source, item)
              if (id) indexed.set(locations[i] + '\n' + id, { item, source: snapshot.source, page: locations[i] })
            }
          })
          setPromptFavoriteItems(promptFavorites.map(({ id, page, snapshot, source }) => snapshot && source ? { item: snapshot, source, page: page || '' } : indexed.get(page + '\n' + id)).filter(Boolean))
        })
        return () => { active = false }
      }, [promptLibOpen, promptFavoriteOnly, promptFavorites])
      const [promptItems, setPromptItems] = React.useState([])
      const [promptFilters, setPromptFilters] = React.useState({ sections: [], groups: [], styles: [], types: [], models: [], categories: [], styleSets: [], scenes: [] })
      const [promptFilter, setPromptFilter] = React.useState({ section: '', group: '', style: '', type: '', model: '', category: '', styleSet: '', scene: '' })
      const [promptComposer, setPromptComposer] = React.useState({ styles: [], layouts: [], colors: [] })
      const [composerSelection, setComposerSelection] = React.useState({ style: '', layout: '', color: '' })
      const composerRef = React.useRef(null)
      const [promptPage, setPromptPage] = React.useState(1)
      const [promptTotalPages, setPromptTotalPages] = React.useState(1)
      const [promptLoading, setPromptLoading] = React.useState(false)
      const [promptRefreshing, setPromptRefreshing] = React.useState(false)
      const [promptError, setPromptError] = React.useState('')
      const [promptQuery, setPromptQuery] = React.useState('')
      const [promptCopiedId, setPromptCopiedId] = React.useState('')
      const [promptSources, setPromptSources] = React.useState([])
      const [galleryLibraries, setGalleryLibraries] = React.useState([])
      const [offlineOpen, setOfflineOpen] = React.useState(false)
      const [offlineKind, setOfflineKind] = React.useState('prompts')
      const [offlineMode, setOfflineMode] = React.useState('github')
      const [offlineGithubUrl, setOfflineGithubUrl] = React.useState(HANDRAW_PACK_URL)
      const [offlinePacks, setOfflinePacks] = React.useState({ prompts: [], gallery: [] })
      const [offlineManifestPath, setOfflineManifestPath] = React.useState('')
      const [offlineBaseDir, setOfflineBaseDir] = React.useState('')
      const [offlineBusy, setOfflineBusy] = React.useState(false)
      const [offlineNotice, setOfflineNotice] = React.useState({ kind: '', text: '' })
      const [mediaPreview, setMediaPreview] = React.useState(null)
      const [imageLightbox, setImageLightbox] = React.useState(null)
      const [galleryStatus, setGalleryStatus] = React.useState('')
      const [sfwOnly, setSfwOnly] = React.useState(() => {
        try {
          return window.localStorage.getItem('image-studio:sfw') !== '0'
        } catch {
          return true
        }
      })
      React.useEffect(() => {
        try {
          window.localStorage.setItem('image-studio:sfw', sfwOnly ? '1' : '0')
        } catch {
          // private mode: keep the in-memory choice
        }
      }, [sfwOnly])
      const [referenceNotice, setReferenceNotice] = React.useState({ kind: '', text: '' })
      const galleryAddRef = React.useRef(false)

      const refreshForm = React.useCallback(() => {
        setPrompt('')
        setReferences([])
        setSeed('')
        setPromptToolsOpen(false)
        setLoraDraft('')
        setMention({ open: false, start: 0, end: 0, index: 0, query: '' })
        setReferenceNotice({ kind: '', text: '' })
        setError('')
        promptToolsSuffixRef.current = ''
      }, [])

      React.useEffect(() => {
        if (!generating) {
          setElapsed(0)
          return undefined
        }
        const startedAt = activeJob && Number.isFinite(activeJob.startedAt) ? activeJob.startedAt : Date.now()
        setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)))
        const timer = window.setInterval(() => {
          setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)))
        }, 1000)
        return () => window.clearInterval(timer)
      }, [generating, activeJob])
      const mounted = React.useRef(true)
      const fileInputRef = React.useRef(null)

      React.useEffect(() => () => { mounted.current = false }, [])

      // 自动跟随系统外观：macOS 深色模式开启时使用工作台专用夜景，切回浅色时恢复。
      React.useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
        const media = window.matchMedia('(prefers-color-scheme: dark)')
        const applySystemTheme = (event) => setSystemDark(!!(event && event.matches))
        setSystemDark(media.matches)
        if (typeof media.addEventListener === 'function') media.addEventListener('change', applySystemTheme)
        else if (typeof media.addListener === 'function') media.addListener(applySystemTheme)
        return () => {
          if (typeof media.removeEventListener === 'function') media.removeEventListener('change', applySystemTheme)
          else if (typeof media.removeListener === 'function') media.removeListener(applySystemTheme)
        }
      }, [])

      // 服务商页签的滑动底板：测量当前激活项，切换时平滑滑过去。
      React.useEffect(() => {
        const bar = providerBarRef.current
        if (!bar) return undefined
        const measure = () => {
          const target = bar.querySelector('.is-provider.active')
          if (!target) return
          setProviderGlider({
            left: target.offsetLeft,
            width: target.offsetWidth,
            ready: true,
          })
        }
        measure()
        const frame = window.requestAnimationFrame(measure)
        let observer = null
        if (typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(measure)
          observer.observe(bar)
        }
        window.addEventListener('resize', measure)
        return () => {
          window.cancelAnimationFrame(frame)
          if (observer) observer.disconnect()
          window.removeEventListener('resize', measure)
        }
      }, [activeId, status])

      // 点击涟漪：只在小控件上触发，响应式监听低动效偏好，避免大卡片生成巨型图层。
      React.useEffect(() => {
        if (typeof document === 'undefined') return undefined
        const mq = typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-reduced-motion: reduce)')
          : null
        const selector = '.is-btn, .is-provider, .is-gallery-tab, .is-prompt-chip'
        const onPointerDown = (event) => {
          if (mq && mq.matches) return
          const target = event.target && event.target.closest ? event.target.closest(selector) : null
          if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return
          const rect = target.getBoundingClientRect()
          if (!rect.width || !rect.height) return
          const size = Math.min(260, Math.max(rect.width, rect.height) * 1.35)
          const node = document.createElement('span')
          node.className = 'is-ripple'
          node.setAttribute('aria-hidden', 'true')
          node.style.width = `${size}px`
          node.style.height = `${size}px`
          node.style.left = `${event.clientX - rect.left - size / 2}px`
          node.style.top = `${event.clientY - rect.top - size / 2}px`
          target.appendChild(node)
          window.setTimeout(() => { if (node.parentNode) node.parentNode.removeChild(node) }, 620)
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        return () => document.removeEventListener('pointerdown', onPointerDown, true)
      }, [])

      const applyViewerTransform = React.useCallback((next) => {
        viewerTransformRef.current = next
        const img = viewerImgRef.current
        if (img) {
          img.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.zoom})`
        }
        const zoomNode = viewerZoomTextRef.current
        if (zoomNode) {
          zoomNode.textContent = next.zoom > 1.005 ? `  ·  ${Math.round(next.zoom * 100)}%` : ''
        }
        setViewerZoomed((prev) => {
          const z = next.zoom > 1.005
          return prev === z ? prev : z
        })
      }, [])

      React.useEffect(() => {
        if (!viewerOpen) return undefined
        if (!result) {
          setViewerOpen(false)
          return undefined
        }
        applyViewerTransform({ zoom: 1, x: 0, y: 0 })
        const previousOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        const node = viewerRef.current
        const onWheel = (event) => {
          event.preventDefault()
          const frame = viewerFrameRef.current
          const rect = frame ? frame.getBoundingClientRect() : null
          const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
          const current = viewerTransformRef.current
          const zoom = Math.min(6, Math.max(1, current.zoom * factor))
          if (Math.abs(zoom - current.zoom) < 0.0001) return
          if (zoom === 1) {
            applyViewerTransform({ zoom: 1, x: 0, y: 0 })
            return
          }
          const ratio = zoom / current.zoom
          const dx = rect ? event.clientX - (rect.left + rect.width / 2) : 0
          const dy = rect ? event.clientY - (rect.top + rect.height / 2) : 0
          applyViewerTransform({
            zoom,
            x: current.x * ratio + dx * (1 - ratio),
            y: current.y * ratio + dy * (1 - ratio),
          })
        }
        if (node) node.addEventListener('wheel', onWheel, { passive: false })
        return () => {
          document.body.style.overflow = previousOverflow
          if (node) node.removeEventListener('wheel', onWheel)
        }
      }, [viewerOpen, result, applyViewerTransform])

      // 全局顶层弹层 Escape 栈：优先关闭最上层的灯箱 / 预览 / 标注 / 全屏 / 相机 / 图库 / 提示词库 / 设置。
      React.useEffect(() => {
        if (!imageLightbox && !mediaPreview && !annotateOpen && !viewerOpen && !cameraOpen && !storyboardOpen && !galleryOpen && !promptLibOpen && !setupOpen) {
          return undefined
        }
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          if (imageLightbox) { setImageLightbox(null); return }
          if (mediaPreview) { setMediaPreview(null); return }
          if (annotateOpen && !annotateBusy) { setAnnotateOpen(false); return }
          if (viewerOpen) { setViewerOpen(false); return }
          if (cameraOpen) { setCameraOpen(false); return }
          if (storyboardOpen) { setStoryboardOpen(false); return }
          if (galleryOpen) { setGalleryOpen(false); return }
          if (promptLibOpen) { setPromptLibOpen(false); return }
          if (setupOpen && !setupBusy) { setSetupOpen(false) }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [imageLightbox, mediaPreview, annotateOpen, annotateBusy, viewerOpen, cameraOpen, storyboardOpen, galleryOpen, promptLibOpen, setupOpen, setupBusy])

      const providers = status && Array.isArray(status.providers) ? status.providers : []
      const configuredProviders = providers.filter((item) => item.configured)
      const active = configuredProviders.find((item) => item.id === activeId)
        || configuredProviders[0]
        || providers.find((item) => item.id === activeId)
        || providers[0]
      const studioTheme = (status && status.theme) || 'auto'
      const studioNight = systemDark
      const promptToolsAvailable = !!(active && active.id === 'openai-compatible' && active.promptToolsEnabled === true)
      React.useEffect(() => {
        if (!promptToolsAvailable) setPromptToolsOpen(false)
      }, [promptToolsAvailable])
      const versionLabel = status && status.version ? `IMAGE WORKBENCH · v${status.version}` : 'IMAGE WORKBENCH'
      const updateBusy = update.state === 'checking' || update.state === 'updating'
      const updateLabel = update.state === 'checking' ? '检查中…'
        : update.state === 'updating' ? '更新中…'
          : update.state === 'available' ? (update.canUpdate ? `更新到 v${update.latestVersion}` : `查看 v${update.latestVersion}`)
            : update.state === 'updated' ? '已更新 · 重启 DSH'
              : update.state === 'current' ? `已最新 v${update.currentVersion}`
                : update.state === 'error' ? '重试检查' : '检查更新'
      const ratioSupported = !!(active && active.supportsRatio
        && !(active.id === 'openai' && OPENAI_STANDARD_MODELS.has(model)))
      const seedSupported = !!(active && active.id === 'openai-compatible')
      const computedSize = active && active.id === 'openai' && /^[1-4]K$/i.test(size)
        ? (OPENAI_TIER_PIXELS[size.toUpperCase()]?.[ratio || '1:1'] || '')
        : ''

      const syncForm = React.useCallback((provider) => {
        if (!provider) return
        const saved = readFormPreference(provider.id)
        const models = Array.isArray(provider.models) ? provider.models : []
        const nextModel = models.includes(saved.model) ? saved.model : (provider.model || models[0] || '')
        const sizes = sizesFor(provider, nextModel)
        const qualities = qualitiesFor(provider, nextModel)
        setModel(nextModel)
        setSize(sizes.includes(saved.size) ? saved.size : (sizes.includes(provider.size) ? provider.size : (sizes[0] || '')))
        const ratios = Array.isArray(provider.ratios) ? provider.ratios : []
        setRatio(provider.supportsRatio
          ? (ratios.includes(saved.ratio) ? saved.ratio : (provider.ratio || ratios[0] || ''))
          : '')
        setQuality(provider.supportsQuality
          ? (qualities.includes(saved.quality) ? saved.quality : (qualities.includes(provider.quality) ? provider.quality : (qualities[0] || '')))
          : '')
        setSeed('')
        const formats = provider.kind === 'openai' && /^gpt-image-2\.6/i.test(nextModel) ? GPT_IMAGE_OUTPUT_FORMATS : ['png']
        setOutputFormat(formats.includes(provider.outputFormat) ? provider.outputFormat : 'png')
        setComplexity('auto')
        setFrameCount(9)
        setFrameDurationMs(200)
      }, [])

      React.useEffect(() => {
        if (!active || !active.id || !model) return
        writeFormPreference(active.id, { model, size, ratio, quality })
      }, [active, model, size, ratio, quality])

      const applyStatus = React.useCallback((next, shouldSync) => {
        setStatus(next)
        const list = next && Array.isArray(next.providers) ? next.providers : []
        const configured = list.filter((item) => item.configured)
        const chosen = configured.find((item) => item.id === next.defaultProvider)
          || configured[0]
          || list.find((item) => item.id === next.defaultProvider)
          || list[0]
        if (chosen) {
          setActiveId(chosen.id)
          if (shouldSync) syncForm(chosen)
        }
      }, [syncForm])

      const refreshStatus = React.useCallback(async () => {
        try {
          const next = await api('/status')
          if (!mounted.current) return
          applyStatus(next, true)
          setStatusError('')
        } catch (failure) {
          if (!mounted.current) return
          setStatusError(failure instanceof Error ? failure.message : String(failure))
        }
      }, [applyStatus])

      const refreshHistory = React.useCallback(async () => {
        try {
          const value = await api('/history')
          if (!mounted.current) return
          setHistory(Array.isArray(value.items) ? value.items : [])
        } catch {
          /* optional */
        }
      }, [])

      const checkUpdate = React.useCallback(async () => {
        setUpdate({ state: 'checking', latestVersion: '', currentVersion: '', message: '正在检查 GitHub 版本…', releaseUrl: '' })
        try {
          const value = await api('/update/check')
          if (!mounted.current) return
          setUpdate({
            state: value.hasUpdate ? 'available' : 'current',
            latestVersion: value.latestVersion || '',
            currentVersion: value.currentVersion || '',
            message: value.hasUpdate
              ? `发现新版本 v${value.latestVersion}（当前 v${value.currentVersion}）`
              : `已是最新版本 v${value.currentVersion}`,
            releaseUrl: value.releaseUrl || '',
            canUpdate: value.canUpdate === true,
          })
        } catch (failure) {
          if (!mounted.current) return
          setUpdate({ state: 'error', latestVersion: '', currentVersion: '', message: failure instanceof Error ? failure.message : String(failure), releaseUrl: '', canUpdate: false })
        }
      }, [])

      const applyUpdate = React.useCallback(async () => {
        setUpdate((previous) => ({ ...previous, state: 'updating', message: '正在执行 git pull…' }))
        try {
          const value = await api('/update/apply', { method: 'POST' })
          if (!mounted.current) return
          setUpdate({
            state: value.updated ? 'updated' : 'current',
            latestVersion: value.latestVersion || '',
            currentVersion: value.currentVersion || '',
            message: value.message || (value.updated ? '更新完成，重启 DSH 后生效。' : '已是最新版本。'),
            releaseUrl: value.releaseUrl || '',
            canUpdate: value.canUpdate !== false,
          })
        } catch (failure) {
          if (!mounted.current) return
          setUpdate((previous) => ({ ...previous, state: 'error', message: failure instanceof Error ? failure.message : String(failure) }))
        }
      }, [])

      const onUpdateClick = () => {
        if (update.state === 'available') {
          if (update.canUpdate) applyUpdate()
          else if (update.releaseUrl) window.open(update.releaseUrl, '_blank', 'noopener')
          return
        }
        if (update.state !== 'checking' && update.state !== 'updating') checkUpdate()
      }

      React.useEffect(() => {
        refreshStatus()
        refreshHistory()
      }, [refreshStatus, refreshHistory])

      const selectProvider = React.useCallback((id) => {
        const provider = providerById(status, id)
        if (!provider) return
        setActiveId(id)
        syncForm(provider)
        setError('')
        if (status && status.defaultProvider !== id) {
          setStatus({ ...status, defaultProvider: id })
          api('/setup', { method: 'POST', body: JSON.stringify({ providerId: id, defaultProvider: id }) }).catch(() => {})
        }
      }, [status, syncForm])

      const onModelChange = (nextModel) => {
        setModel(nextModel)
        if (!isGptImage26(nextModel)) { setOutputFormat('png'); setComplexity('auto') }
        const sizes = sizesFor(active, nextModel)
        if (!sizes.includes(size)) setSize(sizes[0] || '')
        const qualities = qualitiesFor(active, nextModel)
        if (qualities.length === 0) setQuality('')
        else if (!qualities.includes(quality)) setQuality(qualities[0])
      }

      const onRatioChange = (nextRatio) => {
        setRatio(nextRatio)
      }

      const openSetup = React.useCallback((providerId) => {
        const provider = providerById(status, providerId)
          || providerById(status, activeId)
          || active
        if (!provider) return
        setSetupProviderId(provider.id)
        setSetupDraft({
          apiKey: '',
          baseUrl: provider.baseUrl || '',
          endpointPath: provider.endpointPath || provider.endpointDefault || '',
          model: provider.model || '',
          size: provider.size || '',
          ratio: provider.ratio || '',
          quality: provider.quality || '',
          schema: provider.schema || (Array.isArray(provider.schemas) ? provider.schemas[0][0] : ''),
          promptToolsEnabled: provider.promptToolsEnabled === true,
        })
        const expansion = status && status.promptExpansion ? status.promptExpansion : {}
        setSetupExpansion({
          apiKey: '',
          baseUrl: expansion.baseUrl || '',
          endpointPath: expansion.endpointPath || '/chat/completions',
          model: expansion.model || '',
        })
        setSetupError('')
        setSniffModels([])
        setSniffSelected([])
        setSniffError('')
        setSetupOpen(true)
      }, [status, activeId, active])

      const setupProvider = providerById(status, setupProviderId) || active
      const setupSchemas = Array.isArray(setupProvider && setupProvider.schemas) ? setupProvider.schemas : null
      const setupSchema = setupDraft.schema || (setupSchemas ? setupSchemas[0][0] : '')
      const setupSchemaLabel = setupSchemas
        ? ((setupSchemas.find(([id]) => id === setupSchema) || setupSchemas[0])[1] || '')
        : ''
      const setupSizes = setupSchemas
        ? (setupSchema === 'minimax'
          ? ['1K', '2K', '4K']
          : (setupProvider && setupProvider.id === 'nanobanana' ? ['1K', '2K', '4K'] : ['1K', '2K', '3K', '4K', 'auto']))
        : (setupProvider ? sizesFor(setupProvider, setupDraft.model) : [])
      const setupQualities = setupSchemas
        ? (setupSchema === 'minimax' || (setupProvider && setupProvider.id === 'nanobanana') ? [] : qualitiesFor(setupProvider, setupDraft.model))
        : (setupProvider ? qualitiesFor(setupProvider, setupDraft.model) : [])
      const setupSupportsQuality = setupSchemas
        ? (setupSchema !== 'minimax' && !(setupProvider && setupProvider.id === 'nanobanana'))
        : !!(setupProvider && setupProvider.supportsQuality)
      const setupRatioSupported = setupSchemas
        ? true
        : !!(setupProvider && setupProvider.supportsRatio
          && !(setupProvider.id === 'openai' && OPENAI_STANDARD_MODELS.has(setupDraft.model)))

      const runModelSniff = React.useCallback(async () => {
        if (!setupProvider) return
        if (!setupProvider.configured) {
          setSniffError('先保存 Key，再嗅探模型。')
          return
        }
        setSniffBusy(true)
        setSniffError('')
        try {
          const value = await api('/models', {
            method: 'POST',
            body: JSON.stringify({ provider: setupProvider.id }),
          })
          if (!mounted.current) return
          const models = Array.isArray(value.models) ? value.models : []
          setSniffModels(models)
          if (models.length === 0) {
            setSniffError('接口返回了空模型列表。')
            return
          }
          const existing = Array.isArray(setupProvider.models) ? setupProvider.models : []
          const fromExisting = models.filter((item) => existing.includes(item.id)).map((item) => item.id)
          const imageModels = models.filter((item) => item.imageLike).map((item) => item.id)
          const initial = fromExisting.length > 0
            ? fromExisting
            : (imageModels.length > 0 ? imageModels : [models[0].id])
          setSniffSelected(initial)
          setSetupDraft((current) => {
            if (initial.includes(current.model)) return current
            return { ...current, model: initial[0] }
          })
        } catch (failure) {
          if (mounted.current) setSniffError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (mounted.current) setSniffBusy(false)
        }
      }, [setupProvider, api])

      const toggleSniffModel = (id) => {
        const next = sniffSelected.includes(id)
          ? sniffSelected.filter((item) => item !== id)
          : [...sniffSelected, id]
        setSniffSelected(next)
        if (next.length > 0 && !next.includes(setupDraft.model)) {
          setSetupDraft({ ...setupDraft, model: next[0] })
        }
      }

      const expandPrompt = React.useCallback(async () => {
        const text = prompt.trim()
        if (text === '') {
          setError('请先输入要扩写的提示词。')
          return
        }
        if (promptExpanding) return
        setPromptExpanding(true)
        setError('')
        try {
          const value = await api('/prompt-expand', {
            method: 'POST',
            body: JSON.stringify({
              prompt: text,
              target: active ? active.id : '',
              targetModel: model,
              hasReferenceImages: references.length > 0,
            }),
          })
          if (!mounted.current) return
          const expanded = typeof value.prompt === 'string' ? value.prompt.trim() : ''
          if (expanded === '') {
            setError('提示词扩写接口返回了空内容。')
            return
          }
          promptToolsSuffixRef.current = ''
          setPrompt(expanded)
          setPromptToolsOpen(false)
          showToast(value.style ? `提示词已按 ${value.style} 结构扩写` : '提示词已扩写')
          window.requestAnimationFrame(() => {
            const node = promptRef.current
            if (!node) return
            node.focus()
            node.setSelectionRange(expanded.length, expanded.length)
          })
        } catch (failure) {
          if (mounted.current) setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (mounted.current) setPromptExpanding(false)
        }
      }, [prompt, promptExpanding, active, model, references.length, api])

      const translatePrompt = React.useCallback(async () => {
        const text = prompt.trim()
        if (text === '') {
          setError('请先输入要翻译的提示词。')
          return
        }
        if (promptTranslating) return
        setPromptTranslating(true)
        setError('')
        try {
          const value = await api('/prompt-translate', {
            method: 'POST',
            body: JSON.stringify({ prompt: text }),
          })
          if (!mounted.current) return
          const translated = typeof value.prompt === 'string' ? value.prompt.trim() : ''
          if (translated === '') {
            setError('提示词翻译接口返回了空内容。')
            return
          }
          promptToolsSuffixRef.current = ''
          setPrompt(translated)
          setPromptToolsOpen(false)
          showToast(`提示词已翻译为${value.target || '目标语言'}`)
          window.requestAnimationFrame(() => {
            const node = promptRef.current
            if (!node) return
            node.focus()
            node.setSelectionRange(translated.length, translated.length)
          })
        } catch (failure) {
          if (mounted.current) setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (mounted.current) setPromptTranslating(false)
        }
      }, [prompt, promptTranslating, api])

      const saveSetup = React.useCallback(async (clearKey) => {
        if (!setupProvider) return
        setSetupBusy(true)
        setSetupError('')
        try {
          const body = {
            providerId: setupProvider.id,
            baseUrl: setupDraft.baseUrl,
            endpointPath: setupDraft.endpointPath,
            model: setupDraft.model,
            size: setupDraft.size,
            promptExpansion: {
              baseUrl: setupExpansion.baseUrl,
              endpointPath: setupExpansion.endpointPath,
              model: setupExpansion.model,
            },
          }
          if (setupExpansion.apiKey.trim() !== '') body.promptExpansion.apiKey = setupExpansion.apiKey.trim()
          if (setupSchemas) body.schema = setupSchema
          if (setupRatioSupported) body.ratio = setupDraft.ratio
          if (setupSupportsQuality) body.quality = setupDraft.quality
          if (setupProvider.id === 'openai-compatible') body.promptToolsEnabled = setupDraft.promptToolsEnabled === true
          if (sniffModels.length > 0) {
            if (sniffSelected.length === 0) {
              setSetupError('至少勾选一个模型；勾选的模型才会出现在主面板下拉。')
              return
            }
            const selected = [...sniffSelected]
            if (!selected.includes(body.model)) selected.push(body.model)
            body.models = selected
          }
          if (clearKey === true) body.clearKey = true
          else if (setupDraft.apiKey.trim() !== '') body.apiKey = setupDraft.apiKey.trim()
          const next = await api('/setup', { method: 'POST', body: JSON.stringify(body) })
          if (!mounted.current) return
          applyStatus(next, true)
          setSetupOpen(false)
          setSetupDraft({ apiKey: '', baseUrl: '', endpointPath: '', model: '', size: '', ratio: '', quality: '', schema: '', promptToolsEnabled: false })
          setSetupExpansion({ apiKey: '', baseUrl: '', endpointPath: '/chat/completions', model: '' })
        } catch (failure) {
          if (mounted.current) setSetupError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (mounted.current) setSetupBusy(false)
        }
      }, [setupProvider, setupDraft, setupExpansion, setupSchemas, setupSchema, setupRatioSupported, setupSupportsQuality, activeId, syncForm, applyStatus, sniffModels, sniffSelected])

      const finishJob = React.useCallback((job, state) => {
        try {
          window.sessionStorage.removeItem(JOB_KEY)
        } catch {
          // private mode: nothing to clean up
        }
        setActiveJob(null)
        setGenerating(false)
        if (state && state.status === 'done' && state.result) {
          setResult(state.result)
          setImageSize(null)
          refreshHistory()
          refreshForm()
          return
        }
        if (state && state.status === 'error') {
          setError(state.error && state.error.message ? state.error.message : '生成失败。')
          if (state.error && state.error.code === 'unconfigured') openSetup(state.error.provider || (job && job.provider))
        }
      }, [refreshHistory, refreshForm, openSetup])

      // Poll the host for the job instead of holding one long request open:
      // switching to another session no longer loses the generation.
      React.useEffect(() => {
        if (!activeJob || !activeJob.id) return undefined
        let alive = true
        let timer = null
        const poll = async () => {
          let state
          try {
            state = await api('/jobs/' + encodeURIComponent(activeJob.id))
          } catch (failure) {
            if (!alive) return
            if (failure && failure.code === 'not-found') {
              try {
                window.sessionStorage.removeItem(JOB_KEY)
              } catch {
                // ignore
              }
              setActiveJob(null)
              setGenerating(false)
              // The host may have restarted (and dropped its job table) while
              // the image was still written to history: adopt it if present.
              let recovered = null
              try {
                const listing = await api('/history')
                const items = listing && Array.isArray(listing.items) ? listing.items : []
                recovered = items.find((item) => item.createdAt && Date.parse(item.createdAt) >= activeJob.startedAt - 1000) || null
              } catch {
                recovered = null
              }
              if (recovered) {
                setResult(recovered)
                setImageSize(null)
              }
              refreshHistory()
              return
            }
            timer = window.setTimeout(poll, 2500)
            return
          }
          if (!alive) return
          if (!state || state.status === 'running') {
            timer = window.setTimeout(poll, 1500)
            return
          }
          finishJob(activeJob, state)
        }
        timer = window.setTimeout(poll, 1000)
        return () => {
          alive = false
          if (timer) window.clearTimeout(timer)
        }
      }, [activeJob, finishJob, refreshHistory])

      // Resume a job that was running when this panel unmounted.
      React.useEffect(() => {
        let stored = null
        try {
          stored = JSON.parse(window.sessionStorage.getItem(JOB_KEY) || 'null')
        } catch {
          stored = null
        }
        if (!stored || typeof stored.id !== 'string' || stored.id === '') return
        setGenerating(true)
        setActiveJob(stored)
      }, [])

      const generate = React.useCallback(async () => {
        if (!active || activeJob) return
        const text = prompt.trim()
        if (text === '') {
          setError('请先填写提示词。')
          return
        }
        const requestText = seedSupported ? mergeSeedSuffix(text, seed) : text
        setGenerating(true)
        setError('')
        try {
          const body = {
            provider: active.id,
            prompt: requestText,
            model,
            size,
          }
          if (ratioSupported) body.ratio = ratio
          if (active.supportsQuality) body.quality = quality
          if (active.kind === 'openai' && isGptImage26(model)) {
            body.outputFormat = outputFormat
            if (complexity !== 'auto') body.complexity = complexity
            if (outputFormat === 'gif') {
              body.frameCount = frameCount
              body.frameDurationMs = frameDurationMs
            }
          }
          if (references.length > 0) {
            body.referenceImages = references.map((item) => (
              maskGatewayModel && item.baseImageDataUrl ? item.baseImageDataUrl : (item.imageDataUrl || item.dataUrl)
            ))
            const maskEntries = references
              .map((item, index) => (item.maskDataUrl ? {
                index,
                dataUrl: item.maskDataUrl,
                whiteDataUrl: item.maskWhiteDataUrl || '',
                outpaint: item.maskOutpaint || null,
              } : null))
              .filter(Boolean)
            if (maskEntries.length > 0) body.referenceMasks = maskEntries
          }
          const started = await api('/generate', { method: 'POST', body: JSON.stringify({ ...body, async: true }) })
          if (!mounted.current) return
          const job = {
            id: started.id,
            startedAt: started.startedAt,
            prompt: started.prompt || requestText,
            provider: started.provider || active.id,
          }
          try {
            window.sessionStorage.setItem(JOB_KEY, JSON.stringify(job))
          } catch {
            // private mode: polling still works while the panel stays mounted
          }
          setActiveJob(job)
        } catch (failure) {
          if (!mounted.current) return
          const message = failure instanceof Error ? failure.message : String(failure)
          setError(message)
          setGenerating(false)
          if (failure && failure.code === 'unconfigured') openSetup(failure.provider || active.id)
        }
      }, [active, activeJob, prompt, model, size, ratio, quality, seed, references, refreshHistory, openSetup])

      const insertMention = (index) => {
        const reference = references[index]
        if (!reference) return
        const inserted = `@参考图${index + 1} `
        const next = prompt.slice(0, mention.start) + inserted + prompt.slice(mention.end)
        setPrompt(next)
        setMention({ open: false, start: 0, end: 0, index: 0, query: '' })
        window.setTimeout(() => {
          const textarea = promptRef.current
          if (!textarea) return
          const caret = mention.start + inserted.length
          textarea.focus()
          textarea.setSelectionRange(caret, caret)
        }, 0)
      }

      const updateMention = (value, caret) => {
        if (references.length === 0 || caret === null || caret === undefined) {
          setMention({ open: false, start: 0, end: 0, index: 0, query: '' })
          return
        }
        const before = value.slice(0, caret)
        // The picker opens for any "@" token, including one typed right after
        // other text (Chinese or English).
        const match = /@([^\s@]*)$/.exec(before)
        if (!match) {
          setMention({ open: false, start: 0, end: 0, index: 0, query: '' })
          return
        }
        const at = before.lastIndexOf('@')
        setMention({
          open: true,
          start: at,
          end: caret,
          index: 0,
          query: match[1],
        })
      }

      const mentionMatches = React.useMemo(() => {
        if (!mention.open) return []
        const query = String(mention.query || '').trim()
        return references
          .map((reference, index) => ({ reference, index, label: `参考图${index + 1}` }))
          .filter((entry) => query === '' || entry.label.includes(query) || String(entry.index + 1).startsWith(query))
      }, [references, mention.query, mention.open])

      const onKeyDown = (event) => {
        if (mention.open) {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setMention((current) => ({ ...current, index: (current.index + 1) % Math.max(1, mentionMatches.length) }))
            return
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault()
            setMention((current) => ({ ...current, index: (current.index - 1 + Math.max(1, mentionMatches.length)) % Math.max(1, mentionMatches.length) }))
            return
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            event.preventDefault()
            const chosen = mentionMatches[mention.index]
            if (chosen !== undefined) insertMention(chosen.index)
            return
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            setMention({ open: false, start: 0, end: 0, index: 0, query: '' })
            return
          }
        }
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
          event.preventDefault()
          if (!generating) generate()
        }
      }

      const showToast = React.useCallback((message) => {
        setToast(message)
        if (toastTimer.current) window.clearTimeout(toastTimer.current)
        toastTimer.current = window.setTimeout(() => setToast(''), 2000)
      }, [])

      const applyTheme = React.useCallback(async (themeId) => {
        if (!status || !STUDIO_THEMES.some((theme) => theme.id === themeId)) return
        const previous = status.theme || 'auto'
        if (previous === themeId) return
        setStatus({ ...status, theme: themeId })
        try {
          const next = await api('/setup', { method: 'POST', body: JSON.stringify({ theme: themeId }) })
          if (mounted.current) setStatus(next)
        } catch (failure) {
          if (!mounted.current) return
          setStatus({ ...status, theme: previous })
          showToast(`配色保存失败：${failure instanceof Error ? failure.message : String(failure)}`)
        }
      }, [status, showToast])

      React.useEffect(() => () => {
        if (toastTimer.current) window.clearTimeout(toastTimer.current)
      }, [])

      const copyText = React.useCallback(async (text, okMessage) => {
        const value = typeof text === 'string' ? text : ''
        if (value.trim() === '') {
          showToast('没有可复制的内容')
          return
        }
        let copiedOk = false
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(value)
            copiedOk = true
          }
        } catch {
          copiedOk = false
        }
        if (!copiedOk) {
          try {
            const textarea = document.createElement('textarea')
            textarea.value = value
            textarea.setAttribute('readonly', 'readonly')
            textarea.style.position = 'fixed'
            textarea.style.opacity = '0'
            textarea.style.pointerEvents = 'none'
            document.body.appendChild(textarea)
            textarea.select()
            textarea.setSelectionRange(0, textarea.value.length)
            copiedOk = document.execCommand('copy')
            textarea.remove()
          } catch {
            copiedOk = false
          }
        }
        showToast(copiedOk ? okMessage : '复制失败，请手动选择复制')
      }, [showToast])

      const toPngBlob = async (blob) => {
        if (blob.type === 'image/png') return blob
        let source
        try {
          source = await createImageBitmap(blob)
        } catch {
          const objectUrl = URL.createObjectURL(blob)
          try {
            source = await new Promise((resolve, reject) => {
              const image = new Image()
              image.onload = () => resolve(image)
              image.onerror = () => reject(new Error('图片解码失败'))
              image.src = objectUrl
            })
          } finally {
            URL.revokeObjectURL(objectUrl)
          }
        }
        const canvas = document.createElement('canvas')
        canvas.width = source.width || source.naturalWidth
        canvas.height = source.height || source.naturalHeight
        const context = canvas.getContext('2d')
        if (!context) throw new Error('无法创建图片画布')
        context.drawImage(source, 0, 0)
        if (typeof source.close === 'function') source.close()
        return new Promise((resolve, reject) => {
          canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('PNG 转换失败'))), 'image/png')
        })
      }

      const copyImage = React.useCallback(async (url) => {
        setContextMenu(null)
        const candidates = []
        try {
          const parsed = new URL(url, window.location.href)
          candidates.push(parsed.pathname + parsed.search)
        } catch {
          // keep the absolute URL below
        }
        candidates.push(url)
        let lastError = null
        for (const candidate of [...new Set(candidates)]) {
          try {
            const response = await fetch(candidate, { credentials: 'same-origin' })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const blob = await toPngBlob(await response.blob())
            const ClipboardItemCtor = window.ClipboardItem
            if (!navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof ClipboardItemCtor !== 'function') {
              throw new Error('当前浏览器不支持复制图片')
            }
            await navigator.clipboard.write([new ClipboardItemCtor({ 'image/png': blob })])
            showToast('图片已复制，可直接粘贴发送')
            return
          } catch (error) {
            lastError = error
          }
        }
        showToast(`复制图片失败：${lastError instanceof Error ? lastError.message : String(lastError || '无法读取图片')}`)
      }, [showToast])

      const openImageMenu = (event, url, text, seedValue) => {
        event.preventDefault()
        event.stopPropagation()
        const width = 176
        const hasSeed = seedValue !== undefined && seedValue !== null && String(seedValue).trim() !== ''
        const height = hasSeed ? 120 : 88
        setContextMenu({
          x: Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8)),
          y: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8)),
          kind: 'image',
          url,
          text: typeof text === 'string' ? text : '',
          seed: hasSeed ? String(seedValue) : '',
        })
      }

      const openPromptMenu = (event) => {
        event.preventDefault()
        const target = event.currentTarget
        const selected = target && typeof target.value === 'string'
          ? target.value.slice(target.selectionStart || 0, target.selectionEnd || 0)
          : ''
        setContextMenu({
          x: Math.max(8, Math.min(event.clientX, window.innerWidth - 176 - 8)),
          y: Math.max(8, Math.min(event.clientY, window.innerHeight - 56 - 8)),
          kind: 'prompt',
          url: '',
          text: selected || prompt,
        })
      }

      const openReferenceMenu = (event, index) => {
        event.preventDefault()
        event.stopPropagation()
        if (!references[index]) return
        const height = 132
        setContextMenu({
          x: Math.max(8, Math.min(event.clientX, window.innerWidth - 176 - 8)),
          y: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8)),
          kind: 'reference',
          index,
          url: '',
          text: '',
        })
      }

      React.useEffect(() => {
        if (!contextMenu) return undefined
        const close = () => setContextMenu(null)
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setContextMenu(null)
        }
        window.addEventListener('click', close)
        window.addEventListener('scroll', close, true)
        window.addEventListener('resize', close)
        window.addEventListener('keydown', onKeyDown)
        return () => {
          window.removeEventListener('click', close)
          window.removeEventListener('scroll', close, true)
          window.removeEventListener('resize', close)
          window.removeEventListener('keydown', onKeyDown)
        }
      }, [contextMenu])

      const copyPath = async () => {
        if (!result) return
        const text = result.filePath || result.url
        if (!text) return
        let copiedOk = false
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text)
            copiedOk = true
          }
        } catch {
          copiedOk = false
        }
        if (!copiedOk) {
          try {
            const textarea = document.createElement('textarea')
            textarea.value = text
            textarea.setAttribute('readonly', 'readonly')
            textarea.style.position = 'fixed'
            textarea.style.opacity = '0'
            textarea.style.pointerEvents = 'none'
            document.body.appendChild(textarea)
            textarea.select()
            textarea.setSelectionRange(0, textarea.value.length)
            copiedOk = document.execCommand('copy')
            textarea.remove()
          } catch {
            copiedOk = false
          }
        }
        if (!copiedOk) {
          try { window.prompt('复制路径（Ctrl+C）', text) } catch { /* prompt unavailable */ }
        }
        setCopied(copiedOk ? '已复制' : '复制失败')
        window.setTimeout(() => setCopied(''), 1600)
      }

      const applyCamera = () => {
        const fragment = buildCameraPrompt(cameraDraft)
        const next = prompt.trim() === '' ? fragment : `${prompt.trim()}\n${fragment}`
        if (next.length > 4000) {
          setError('提示词加相机参数超过 4000 字，请先精简提示词。')
          return
        }
        setPrompt(next)
        setCameraOpen(false)
        setError('')
      }

      const deleteImage = React.useCallback(async (id) => {
        if (!id || deletingId !== '') return
        if (!window.confirm('删除这张图片？会同时删除本地文件，且不可恢复。')) return
        setDeletingId(id)
        try {
          await api(`/history/${encodeURIComponent(id)}`, { method: 'DELETE' })
          if (!mounted.current) return
          setHistory((current) => current.filter((item) => item.id !== id))
          setHistorySelectedIds((current) => current.filter((itemId) => itemId !== id))
          if (result && result.id === id) {
            setViewerOpen(false)
            setResult(null)
            setImageSize(null)
          }
        } catch (failure) {
          if (mounted.current) setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (mounted.current) setDeletingId('')
        }
      }, [api, deletingId, result])

      const toggleHistorySelection = React.useCallback((id) => {
        setHistorySelectedIds((current) => current.includes(id)
          ? current.filter((itemId) => itemId !== id)
          : [...current, id])
      }, [])

      const openLayerEditor = (item, index = 0) => {
        if (!item) return
        const layers = resultLayers(item).map((layer, layerIndex) => ({
          ...layer,
          name: layer.name || `图层 ${layerIndex + 1}`,
        }))
        if (layers.length === 0) return
        setLayerDraft({ ...item, layers })
        setLayerActiveIndex(Math.max(0, Math.min(layers.length - 1, index)))
        setLayerEditText('')
        setLayerEditNotes({})
        setLayerEditMode('single')
        setLayerEditorOpen(true)
      }

      const closeLayerEditor = () => {
        if (layerBusy) return
        setLayerEditorOpen(false)
        setLayerDraft(null)
        setLayerEditNotes({})
      }

      const layerAsDataUrl = async (url) => {
        const text = String(url || '')
        if (text.startsWith('data:')) return text
        const response = await fetch(text, { credentials: 'same-origin' })
        if (!response.ok) throw new Error(`读取图层失败（HTTP ${response.status}）`)
        return readFileAsDataURL(await response.blob())
      }

      const saveBlob = (blob, name) => {
        const objectUrl = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = objectUrl
        link.download = name
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 5000)
      }

      const downloadLayer = async () => {
        const current = layerDraft && layerDraft.layers[layerActiveIndex]
        if (!current || !current.url) return
        try {
          const response = await fetch(current.url, { credentials: 'same-origin' })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const extension = String(current.mime || 'image/png').split('/')[1] || 'png'
          saveBlob(await response.blob(), `layer-${layerActiveIndex + 1}.${extension === 'jpeg' ? 'jpg' : extension}`)
          showToast('图层已下载')
        } catch (failure) {
          showToast(`下载失败：${failure instanceof Error ? failure.message : String(failure)}`)
        }
      }

      const downloadLayerComposite = async () => {
        if (!layerDraft || !Array.isArray(layerDraft.layers) || layerDraft.layers.length === 0) return
        setLayerBusy(true)
        try {
          const images = []
          for (const layer of layerDraft.layers) {
            const response = await fetch(layer.url, { credentials: 'same-origin' })
            if (!response.ok) throw new Error(`读取图层失败（HTTP ${response.status}）`)
            const objectUrl = URL.createObjectURL(await response.blob())
            try {
              images.push(await loadImageElement(objectUrl))
            } finally {
              window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
            }
          }
          if (images.length === 0) return
          const width = Math.max(...images.map((image) => image.naturalWidth || image.width))
          const height = Math.max(...images.map((image) => image.naturalHeight || image.height))
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new Error('浏览器无法创建合成画布。')
          images.forEach((image) => ctx.drawImage(image, 0, 0, width, height))
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
          if (!blob) throw new Error('合成图片失败。')
          saveBlob(blob, `layer-composite-${Date.now()}.png`)
          showToast('合成图已下载')
        } catch (failure) {
          showToast(`导出失败：${failure instanceof Error ? failure.message : String(failure)}`)
        } finally {
          if (mounted.current) setLayerBusy(false)
        }
      }

      const removeLayer = async () => {
        const current = layerDraft && layerDraft.layers[layerActiveIndex]
        if (!current || !current.id || layerBusy) return
        if (!window.confirm('删除当前图层？会同时删除本地文件，且不可恢复。')) return
        setLayerBusy(true)
        try {
          await api(`/history/${encodeURIComponent(current.id)}`, { method: 'DELETE' })
          if (!mounted.current) return
          const remaining = layerDraft.layers.filter((layer) => layer.id !== current.id)
          setLayerEditNotes((previous) => {
            const next = { ...previous }
            delete next[current.id]
            return next
          })
          if (remaining.length === 0) {
            setLayerEditorOpen(false)
            setLayerDraft(null)
            setResult(null)
            setImageSize(null)
          } else {
            const nextIndex = Math.max(0, Math.min(remaining.length - 1, layerActiveIndex))
            setLayerDraft({ ...layerDraft, layers: remaining })
            setLayerActiveIndex(nextIndex)
            setLayerEditText(layerEditNotes[remaining[nextIndex].id] || '')
          }
          refreshHistory()
          showToast('图层已删除')
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (mounted.current) setLayerBusy(false)
        }
      }

      const deleteLayerFromResult = async (layerId) => {
        if (!layerId || !result) return
        if (!window.confirm('删除这个图层？会同时删除本地文件，且不可恢复。')) return
        try {
          await api(`/history/${encodeURIComponent(layerId)}`, { method: 'DELETE' })
          if (!mounted.current) return
          const remaining = resultLayers(result).filter((layer) => layer.id !== layerId)
          if (remaining.length === 0) {
            setResult(null)
          } else {
            setResult({
              ...result,
              id: remaining[0].id,
              url: remaining[0].url,
              mime: remaining[0].mime,
              bytes: remaining[0].bytes,
              layers: remaining,
              layerCount: remaining.length,
              layerGroup: remaining.length > 1,
            })
          }
          if (layerEditorOpen && layerDraft) {
            const left = layerDraft.layers.filter((layer) => layer.id !== layerId)
            if (left.length === 0) setLayerEditorOpen(false)
            else {
              setLayerDraft({ ...layerDraft, layers: left })
              setLayerActiveIndex(Math.max(0, Math.min(left.length - 1, layerActiveIndex)))
            }
          }
          refreshHistory()
          showToast('图层已删除')
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        }
      }

      const applyLayerEdit = async () => {
        const current = layerDraft && layerDraft.layers[layerActiveIndex]
        if (!current || layerBusy) return
        const currentNote = String(layerEditNotes[current.id] ?? layerEditText).trim()
        if (layerEditMode === 'single' && currentNote === '' && !current.pendingMask) {
          showToast('请先描述要怎样修改当前图层，或添加蒙版。')
          return
        }
        const notes = layerDraft.layers.map((layer) => String(layerEditNotes[layer.id] ?? '').trim())
        if (layerEditMode === 'merge') {
          if (!notes.some(Boolean)) {
            showToast('改后合并请至少给一个图层填写修改意见。')
            return
          }
          if (layerDraft.layers.some((layer) => layer.pendingMask)) {
            showToast('改后合并暂不支持蒙版；请先在「只改当前层」里处理蒙版。')
            return
          }
        }
        setLayerBusy(true)
        setError('')
        try {
          if (layerEditMode === 'merge') {
            const referenceImages = []
            for (const layer of layerDraft.layers) {
              referenceImages.push(await layerAsDataUrl(layer.url))
            }
            const lines = [
              '请根据以下逐层修改意见编辑图层，然后生成一张所有图层严格对齐、按顺序合成的完整画面。',
              `输入图顺序：${layerDraft.layers.map((layer, index) => `图${index + 1}=图层${index + 1}${isLayerBackground(layer) ? '（不透明背景层）' : '（透明前景层）'}`).join('；')}。`,
              ...layerDraft.layers.map((layer, index) => `图层${index + 1}：${notes[index] || '保持不变'}`),
              '输出要求：只输出最终合成图一张，不要输出分层图；画布尺寸和比例必须与图1（背景层）完全一致，不要添加白边、黑边或上下留白；保持构图和未修改区域不变。',
            ]
            const body = {
              provider: layerDraft.provider || active.id,
              model: layerDraft.model || model,
              prompt: lines.join('\n'),
              referenceImages,
              outputFormat: 'png',
              layerMode: 'merge',
            }
            if (layerDraft.size) body.size = layerDraft.size
            if (layerDraft.ratio) body.ratio = layerDraft.ratio
            const value = await api('/generate', { method: 'POST', body: JSON.stringify(body) })
            if (!mounted.current) return
            const generated = resultLayers(value)
            if (generated.length === 0) throw new Error('图层合并没有返回图片。')
            setResult(value)
            setLayerEditorOpen(false)
            setLayerDraft(null)
            setLayerEditNotes({})
            setLayerEditText('')
            refreshHistory()
            showToast('合并图已生成并保存到最近生成')
            return
          }

          const referenceDataUrl = await layerAsDataUrl(current.url)
          const body = {
            provider: layerDraft.provider || active.id,
            model: layerDraft.model || model,
            prompt: `请只修改下面提供的图层${layerActiveIndex + 1}（${isLayerBackground(current) ? '不透明背景层' : '透明前景层'}）。修改意见：${currentNote || '按蒙版区域修改当前图层，其他区域保持不变。'}\n保持画布尺寸、图层位置和透明通道不变；只输出这一张 PNG 图层，不要加入背景或合并其他图层。`,
            referenceImages: [referenceDataUrl],
            outputFormat: 'png',
            layerMode: 'single',
            layerGroupId: layerDraft.id,
            layerIndex: layerActiveIndex,
          }
          if (layerDraft.size) body.size = layerDraft.size
          if (layerDraft.ratio) body.ratio = layerDraft.ratio
          if (current.pendingMask) {
            body.referenceMasks = [{
              index: 0,
              dataUrl: current.pendingMask.maskDataUrl,
              whiteDataUrl: current.pendingMask.maskWhiteDataUrl || '',
              outpaint: current.pendingMask.maskOutpaint || null,
            }]
          }
          const value = await api('/generate', { method: 'POST', body: JSON.stringify(body) })
          if (!mounted.current) return
          const generated = resultLayers(value)
          if (generated.length === 0) throw new Error('图层修改没有返回图片。')
          setLayerDraft({ ...value, layers: generated })
          setLayerActiveIndex(Math.max(0, Math.min(generated.length - 1, layerActiveIndex)))
          setLayerEditNotes((previous) => {
            const next = { ...previous }
            delete next[current.id]
            return next
          })
          setLayerEditText('')
          setResult(value)
          refreshHistory()
          showToast('当前图层已更新')
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (mounted.current) setLayerBusy(false)
        }
      }

      const deleteSelectedHistory = React.useCallback(async () => {
        const ids = historySelectedIds.slice()
        if (ids.length === 0 || historyDeleting) return
        if (!window.confirm(`删除选中的 ${ids.length} 张图片？会同时删除本地文件，且不可恢复。`)) return
        setHistoryDeleting(true)
        try {
          const value = await api('/history/delete', { method: 'POST', body: JSON.stringify({ ids }) })
          if (!mounted.current) return
          const removed = new Set(Array.isArray(value && value.ids) ? value.ids : ids)
          setHistory((current) => current.filter((item) => !removed.has(item.id)))
          setHistorySelectedIds([])
          setHistorySelectionMode(false)
          if (result && removed.has(result.id)) {
            setViewerOpen(false)
            setResult(null)
            setImageSize(null)
          }
          showToast(`已删除 ${removed.size} 张图片`)
        } catch (failure) {
          if (mounted.current) setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (mounted.current) setHistoryDeleting(false)
        }
      }, [api, historyDeleting, historySelectedIds, result, showToast])

      const openOutputDirectory = React.useCallback(async () => {
        try {
          await api('/open-output-dir', { method: 'POST' })
          if (mounted.current) showToast('已打开输出目录')
        } catch (failure) {
          if (mounted.current) setError(failure instanceof Error ? failure.message : String(failure))
        }
      }, [api, showToast])

      const maxReferences = maxReferencesFor(active)
      const supports26 = !!(active && active.kind === 'openai' && isGptImage26(model))
      const gifOutput = supports26 && outputFormat === 'gif'
      const referenceDisabledHint = gifOutput ? 'GIF 动图只支持文生图' : 'DALL·E 3 不支持参考图'
      const referenceSupported = !(active && active.id === 'openai' && /^dall-e-3$/i.test(model)) && !gifOutput
      const maskGatewayModel = isMaskGatewayModel(model)
      const maskSupported = referenceSupported && !!(active && (active.kind === 'openai' || active.kind === 'qwen' || maskGatewayModel))
      const loadReferences = async (files, urls) => {
        const fileList = Array.from(files || []).filter((file) => file && typeof file === 'object')
        const urlList = Array.from(urls || []).map((url) => String(url || '').trim()).filter(Boolean)
        const list = [
          ...fileList.map((file) => ({ file })),
          ...urlList.map((url) => ({ url })),
        ]
        if (list.length === 0) return
        if (!referenceSupported) {
          setError(gifOutput ? 'GIF 动图只支持文生图，请先移除参考图或改回静态格式。' : 'DALL·E 3 不支持参考图编辑，请切换到 gpt-image 系列模型。')
          return
        }
        const room = maxReferences - references.length
        if (room <= 0) {
          setError(`参考图最多 ${maxReferences} 张，先移除一张再添加。`)
          return
        }
        setError(list.length > room ? `参考图最多 ${maxReferences} 张，只添加前 ${room} 张。` : '')
        const prepared = []
        for (const source of list.slice(0, room)) {
          try {
            const file = source.file || await referenceFileFromUrl(source.url)
            prepared.push(await prepareReferenceFile(file))
          } catch (failure) {
            if (mounted.current) setError(failure instanceof Error ? failure.message : String(failure))
          }
        }
        if (prepared.length > 0 && mounted.current) {
          setError('')
          setReferences((current) => [...current, ...prepared].slice(0, maxReferences))
          setReferenceNotice({ kind: 'ok', text: `已添加 ${prepared.length} 张参考图` })
        }
      }
      const pickReference = () => {
        if (!referenceSupported) {
          setError(gifOutput ? 'GIF 动图只支持文生图，请先移除参考图或改回静态格式。' : 'DALL·E 3 不支持参考图编辑，请切换到 gpt-image 系列模型。')
          return
        }
        if (references.length >= maxReferences) {
          setError(`参考图最多 ${maxReferences} 张，先移除一张再添加。`)
          return
        }
        if (fileInputRef.current) fileInputRef.current.click()
      }
      const onReferenceChange = async (event) => {
        const files = event.target.files ? Array.from(event.target.files) : []
        event.target.value = ''
        await loadReferences(files)
      }
      const onReferenceDrop = async (event) => {
        event.preventDefault()
        setDragOverRef(false)
        const dataTransfer = event.dataTransfer
        const files = dataTransfer ? Array.from(dataTransfer.files || []) : []
        const urls = droppedImageUrls(dataTransfer)
        if (files.length === 0 && urls.length === 0) {
          setReferenceNotice({ kind: 'error', text: '没有识别到可添加的图片，请改用「添加参考图」。' })
          return
        }
        await loadReferences(files, urls)
      }
      const removeReference = (index) => {
        setReferences((current) => current.filter((_, itemIndex) => itemIndex !== index))
        setReferenceNotice({ kind: '', text: '' })
      }

      const openAnnotateEditor = (source = null) => {
        const target = source || (result && result.url
          ? { kind: 'result', url: result.url, name: result.id || 'result' }
          : null)
        if (!target || !target.url) return
        if (!referenceSupported) {
          setError(referenceDisabledHint)
          showToast(referenceDisabledHint)
          return
        }
        setAnnotateSource(target)
        setAnnotateMarkers([])
        setAnnotateActiveId('')
        setAnnotateOpen(true)
      }

      const addAnnotateMarker = (event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        if (!rect.width || !rect.height) return
        const x = Math.max(0.01, Math.min(0.99, (event.clientX - rect.left) / rect.width))
        const y = Math.max(0.01, Math.min(0.99, (event.clientY - rect.top) / rect.height))
        const id = `mk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        setAnnotateMarkers((current) => [...current, { id, x, y, text: '' }])
        setAnnotateActiveId(id)
        window.requestAnimationFrame(() => {
          const input = annotateInputRefs.current[id]
          if (input && typeof input.focus === 'function') input.focus()
        })
      }

      const updateAnnotateMarkerText = (id, text) => {
        setAnnotateMarkers((current) => current.map((item) => (item.id === id ? { ...item, text } : item)))
      }

      const removeAnnotateMarker = (id) => {
        setAnnotateMarkers((current) => current.filter((item) => item.id !== id))
        setAnnotateActiveId((current) => (current === id ? '' : current))
      }

      const finishAnnotation = async () => {
        const source = annotateSource
        if (!source || !source.url || annotateMarkers.length === 0 || annotateBusy) return
        setAnnotateBusy(true)
        try {
          const prepared = await renderAnnotatedReference(source.url, annotateMarkers, source.name || 'result')
          if (source.kind === 'layer' && Number.isInteger(source.layerIndex)) {
            setLayerDraft((draft) => {
              if (!draft) return draft
              return {
                ...draft,
                layers: draft.layers.map((layer, index) => (
                  index === source.layerIndex
                    ? { ...layer, url: prepared.dataUrl, dataUrl: prepared.dataUrl, pendingMask: null, edited: true }
                    : layer
                )),
              }
            })
            setAnnotateOpen(false)
            setAnnotateSource(null)
            showToast(`已标记图层 ${source.layerIndex + 1}，点「应用修改」生成新图`)
            return
          }
          const currentRefs = referencesRef.current
          const editingReference = source.kind === 'reference' && Number.isInteger(source.index) && source.index >= 0 && source.index < currentRefs.length
          let nextRefs
          let refIndex
          let replaced = 0
          if (editingReference) {
            nextRefs = currentRefs.map((item, index) => (index === source.index ? prepared : item))
            refIndex = source.index + 1
          } else {
            const keptRefs = currentRefs.filter((item) => item.source !== 'annotation')
            nextRefs = [...keptRefs, prepared]
            if (nextRefs.length > maxReferences) nextRefs.splice(0, nextRefs.length - maxReferences)
            replaced = currentRefs.length - keptRefs.length
            refIndex = nextRefs.length
          }
          const lines = annotateMarkers.map((item, idx) => {
            const detail = item.text.trim() || '按标记微调此处细节'
            return `${idx + 1}. 标记${idx + 1}处：${detail}`
          })
          const refTag = nextRefs.length > 1 ? `@参考图${refIndex} ` : ''
          const composed = `请基于${refTag}图中的红色序号标记修改对应区域（其余画面主体、光影与构图保持一致，并在最终成图中去除所有红色序号气泡标记）：\n${lines.join('\n')}`
          setReferences(nextRefs)
          setReferenceNotice({ kind: 'ok', text: editingReference
            ? `已更新参考图${source.index + 1}（${annotateMarkers.length} 个序号标记）`
            : `已生成带 ${annotateMarkers.length} 个序号标记的参考图${replaced > 0 ? '，已替换上一次标注图' : ''}` })
          setPrompt(composed.slice(0, 4000))
          setError('')
          setAnnotateOpen(false)
          setAnnotateSource(null)
          showToast(`已生成标注参考图与 ${annotateMarkers.length} 条修改提示词`)
          window.requestAnimationFrame(() => {
            if (promptRef.current && typeof promptRef.current.focus === 'function') {
              promptRef.current.focus()
            }
          })
        } catch (failure) {
          const msg = failure instanceof Error ? failure.message : String(failure)
          showToast(`生成标注参考图失败：${msg}`)
        } finally {
          if (mounted.current) setAnnotateBusy(false)
        }
      }

      const openMaskEditor = (source = null) => {
        const target = source || (result && result.url
          ? { kind: 'result', url: result.url, name: result.id || 'result' }
          : null)
        if (!target || !target.url) return
        if (!referenceSupported) {
          setError(referenceDisabledHint)
          showToast(referenceDisabledHint)
          return
        }
        if (!maskSupported) {
          showToast('当前模型不支持原生蒙版，请切换到 Qwen Image 2.1、Krea2 编辑版或 OpenAI GPT Image 模型。')
          return
        }
        if (target.kind === 'result' && result && result.outputFormat === 'gif') {
          showToast('GIF 结果暂不支持局部重绘。')
          return
        }
        setMaskSource(target)
        if (target.width > 0 && target.height > 0) {
          setImageSize({ w: target.width, h: target.height })
        } else if (target.kind === 'reference') {
          setImageSize(null)
        }
        setMaskShapes([])
        setMaskTool('brush')
        setMaskBrush(36)
        setMaskExpand(false)
        setMaskOpen(true)
      }

      const maskPointFromEvent = (event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        if (!rect.width || !rect.height) return null
        return {
          x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
          y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
        }
      }

      const startMaskShape = (event) => {
        if (maskBusy) return
        const point = maskPointFromEvent(event)
        if (!point) return
        event.preventDefault()
        const id = `mask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        const tool = maskTool
        setMaskShapes((current) => [...current, tool === 'brush'
          ? { id, type: 'brush', width: maskBrush / 1000, points: [point] }
          : { id, type: tool, start: point, end: point }])
        maskDragRef.current = { id, tool }
        try {
          if (typeof event.currentTarget.setPointerCapture === 'function') {
            event.currentTarget.setPointerCapture(event.pointerId)
          }
        } catch {
          // pointer capture is best-effort
        }
      }

      const moveMaskShape = (event) => {
        const drag = maskDragRef.current
        if (!drag) return
        const point = maskPointFromEvent(event)
        if (!point) return
        setMaskShapes((current) => current.map((item) => {
          if (item.id !== drag.id) return item
          if (drag.tool === 'brush') return { ...item, points: [...item.points, point] }
          return { ...item, end: point }
        }))
      }

      const endMaskShape = () => {
        maskDragRef.current = null
      }

      const clearMaskShapes = () => {
        setMaskShapes([])
      }

      const finishMask = async () => {
        const source = maskSource
        if (!source || !source.url || maskShapes.length === 0 || maskBusy) return
        setMaskBusy(true)
        try {
          const prepared = await renderMaskReference(source.url, maskShapes, { expand: maskExpand }, source.name || 'result')
          if (source.kind === 'layer' && Number.isInteger(source.layerIndex)) {
            setLayerDraft((draft) => {
              if (!draft) return draft
              return {
                ...draft,
                layers: draft.layers.map((layer, index) => (
                  index === source.layerIndex ? { ...layer, pendingMask: prepared } : layer
                )),
              }
            })
            setMaskOpen(false)
            setMaskSource(null)
            showToast(`已为图层 ${source.layerIndex + 1} 添加蒙版，点「应用修改」生成新图`)
            return
          }
          const currentRefs = referencesRef.current
          const editingReference = source.kind === 'reference' && Number.isInteger(source.index) && source.index >= 0 && source.index < currentRefs.length
          let nextRefs
          if (editingReference) {
            nextRefs = [prepared, ...currentRefs.filter((item, index) => index !== source.index && item.source !== 'mask')]
          } else {
            const keptRefs = currentRefs.filter((item) => item.source !== 'mask')
            nextRefs = [prepared, ...keptRefs]
            if (nextRefs.length > maxReferences) nextRefs.splice(maxReferences)
          }
          setReferences(nextRefs)
          const replaced = currentRefs.length - currentRefs.filter((item) => item.source !== 'mask').length
          setReferenceNotice({ kind: 'ok', text: editingReference
            ? '已生成局部重绘参考图（已置于第 1 张，蒙版只作用于第一张）'
            : `已生成局部重绘参考图${replaced > 0 ? '，已替换上一次蒙版图' : ''}` })
          setError('')
          setMaskOpen(false)
          setMaskSource(null)
          showToast(`已生成局部重绘参考图（${maskShapes.length} 个蒙版区域）`)
        } catch (failure) {
          const msg = failure instanceof Error ? failure.message : String(failure)
          showToast(`生成局部重绘参考图失败：${msg}`)
        } finally {
          if (mounted.current) setMaskBusy(false)
        }
      }

      React.useEffect(() => {
        if (!maskOpen) return undefined
        const stage = maskStageRef.current
        if (!stage) return undefined
        const measure = () => {
          const rect = stage.getBoundingClientRect()
          const availableWidth = Math.max(160, rect.width - 20)
          const availableHeight = Math.max(160, rect.height - 20)
          const dimensions = maskSource && maskSource.width > 0 && maskSource.height > 0
            ? { w: maskSource.width, h: maskSource.height }
            : (imageSize && imageSize.w > 0 && imageSize.h > 0 ? imageSize : { w: 1, h: 1 })
          const ratio = dimensions.w / dimensions.h
          let width = availableWidth
          let height = width / ratio
          if (height > availableHeight) {
            height = availableHeight
            width = height * ratio
          }
          setMaskFrame((current) => (
            Math.abs(current.width - width) < 0.5 && Math.abs(current.height - height) < 0.5
              ? current
              : { width: Math.round(width), height: Math.round(height) }
          ))
        }
        measure()
        let observer = null
        if (typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(measure)
          observer.observe(stage)
        } else {
          window.addEventListener('resize', measure)
        }
        return () => {
          if (observer) observer.disconnect()
          else window.removeEventListener('resize', measure)
        }
      }, [maskOpen, maskSource, imageSize])

      const refreshCacheStatus = React.useCallback(async () => {
        try {
          const info = await api('/cache/status')
          if (mounted.current) setCacheInfo(info)
        } catch {
          // ignore on older host
        }
      }, [])

      const loadPromptSources = React.useCallback(async (force = false) => {
        if (promptSourcesRequestRef.current && !force) return promptSourcesRequestRef.current
        // The public tabs are built in; discover local packs lazily, once per panel.
        const request = api('/prompts/sources').then((list) => {
          if (mounted.current) setPromptSources(Array.isArray(list) ? list : [])
        }).catch(() => {
          if (promptSourcesRequestRef.current === request) promptSourcesRequestRef.current = null
        })
        promptSourcesRequestRef.current = request
        return request
      }, [])

      const loadGalleryLibraries = React.useCallback(async () => {
        try {
          const list = await api('/gallery/libraries')
          if (mounted.current) setGalleryLibraries(Array.isArray(list) ? list : [])
        } catch {
          // Older host: keep the built-in tabs.
        }
      }, [])

      const loadOfflinePacks = React.useCallback(async () => {
        try {
          const value = await api('/offline/packs')
          if (mounted.current) {
            setOfflinePacks({
              prompts: Array.isArray(value && value.prompts) ? value.prompts : [],
              gallery: Array.isArray(value && value.gallery) ? value.gallery : [],
            })
          }
        } catch {
          // Older host: no offline packs yet.
        }
      }, [])

      const openOfflineDialog = React.useCallback((kind, preset = '') => {
        setOfflineKind(kind === 'gallery' ? 'gallery' : 'prompts')
        setOfflineMode(kind === 'gallery' ? 'package' : 'github')
        setOfflineGithubUrl(kind === 'gallery' ? '' : (preset === 'comfyui' ? COMFYUI_PACK_URL : HANDRAW_PACK_URL))
        setOfflineNotice({ kind: '', text: '' })
        setOfflineManifestPath('')
        setOfflineBaseDir('')
        setOfflineOpen(true)
        loadOfflinePacks()
      }, [loadOfflinePacks])

      const finishOfflineImport = React.useCallback(async (pack) => {
        await loadOfflinePacks()
        await loadPromptSources(true)
        await loadGalleryLibraries()
        setOfflineNotice({
          kind: 'ok',
          text: `已导入「${pack.label || pack.id || '资源包'}」：${pack.itemCount || 0} 条${pack.skipped ? `，跳过 ${pack.skipped} 条` : ''}。`,
        })
        showToast('资源包已导入')
        promptPageCacheRef.current = {}
        galleryCacheRef.current = {}
      }, [loadOfflinePacks, loadPromptSources, loadGalleryLibraries, showToast])

      const submitGithubPull = React.useCallback(async (event) => {
        if (event) event.preventDefault()
        if (offlineKind !== 'prompts') {
          setOfflineNotice({ kind: 'error', text: 'GitHub 拉取仅用于提示词资源。' })
          return
        }
        const url = offlineGithubUrl.trim()
        if (url === '') {
          setOfflineNotice({ kind: 'error', text: '请填写资源包地址。' })
          return
        }
        setOfflineBusy(true)
        setOfflineNotice({ kind: 'info', text: '正在从 GitHub 拉取资源包…' })
        try {
          const result = await api('/offline/pull', { method: 'POST', body: JSON.stringify({ kind: offlineKind, url }) })
          await finishOfflineImport(result && result.pack ? result.pack : {})
        } catch (failure) {
          setOfflineNotice({ kind: 'error', text: failure instanceof Error ? failure.message : String(failure) })
        } finally {
          if (mounted.current) setOfflineBusy(false)
        }
      }, [offlineGithubUrl, offlineKind, finishOfflineImport])

      const submitOfflineImport = React.useCallback(async (event) => {
        if (event) event.preventDefault()
        if (offlineManifestPath.trim() === '') {
          setOfflineNotice({ kind: 'error', text: '请填写 manifest.json 的路径，或包含清单文件的目录。' })
          return
        }
        setOfflineBusy(true)
        setOfflineNotice({ kind: 'info', text: '正在导入资源包…' })
        try {
          const body = { kind: offlineKind, manifestPath: offlineManifestPath.trim() }
          if (offlineBaseDir.trim() !== '') body.baseDir = offlineBaseDir.trim()
          const result = await api('/offline/import', { method: 'POST', body: JSON.stringify(body) })
          await finishOfflineImport(result && result.pack ? result.pack : {})
        } catch (failure) {
          setOfflineNotice({ kind: 'error', text: failure instanceof Error ? failure.message : String(failure) })
        } finally {
          if (mounted.current) setOfflineBusy(false)
        }
      }, [offlineKind, offlineManifestPath, offlineBaseDir, finishOfflineImport])

      const removeOfflinePackById = React.useCallback(async (id) => {
        const pack = (offlinePacks[offlineKind] || []).find((entry) => entry.id === id)
        const name = pack ? pack.label : id
        if (!window.confirm(`删除资源包「${name}」？图片文件不会删除。`)) return
        setOfflineBusy(true)
        setOfflineNotice({ kind: 'info', text: '正在删除…' })
        try {
          await api('/offline/remove', { method: 'POST', body: JSON.stringify({ kind: offlineKind, id }) })
          await loadOfflinePacks()
          await loadPromptSources(true)
          await loadGalleryLibraries()
          promptPageCacheRef.current = {}
          galleryCacheRef.current = {}
          setOfflineNotice({ kind: 'ok', text: `已删除「${name}」。` })
        } catch (failure) {
          setOfflineNotice({ kind: 'error', text: failure instanceof Error ? failure.message : String(failure) })
        } finally {
          if (mounted.current) setOfflineBusy(false)
        }
      }, [offlineKind, offlinePacks, loadOfflinePacks, loadPromptSources, loadGalleryLibraries])

      const clearImageCache = React.useCallback(async () => {
        if (cacheBusy) return
        setCacheBusy(true)
        try {
          const info = await api('/cache/clear', { method: 'POST', body: JSON.stringify({ scope: 'images' }) })
          if (publicCacheAvailable()) {
            await Promise.allSettled([...publicImageRequests.values()])
            await window.caches.delete(PUBLIC_PROMPT_BUCKET + 'images').catch(() => {})
          }
          if (mounted.current) {
            setCacheInfo(info)
            showToast('已清理图库与提示词图片缓存')
          }
        } catch (failure) {
          showToast(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (mounted.current) setCacheBusy(false)
        }
      }, [cacheBusy, showToast])

      const loadGallery = React.useCallback(async (library, forceRefresh = false) => {
        setGalleryLibrary(library)
        if (!forceRefresh) setGalleryQuery('')
        setGalleryLimit(60)
        setGalleryError('')
        const cached = !forceRefresh ? galleryCacheRef.current[library] : null
        if (Array.isArray(cached)) {
          setGalleryItems(cached)
          return
        }
        setGalleryLoading(true)
        if (!forceRefresh) setGalleryItems([])
        try {
          const suffix = forceRefresh ? '&refresh=1' : ''
          const value = await api(`/gallery/catalog?library=${encodeURIComponent(library)}${suffix}`)
          if (!mounted.current) return
          const items = Array.isArray(value.items) ? value.items : []
          galleryCacheRef.current[library] = items
          setGalleryItems(items)
          refreshCacheStatus()
          if (forceRefresh) showToast('图库索引已检查更新')
        } catch (failure) {
          if (!mounted.current) return
          const hostMissingRoute = failure && (failure.code === 'not-found' || failure.status === 404)
          setGalleryError(hostMissingRoute
            ? '宿主还在运行旧版本：请重启 DSH 后再打开图库。'
            : (failure instanceof Error ? failure.message : String(failure)))
        } finally {
          if (mounted.current) setGalleryLoading(false)
        }
      }, [refreshCacheStatus, showToast])

      const openGallery = () => {
        setGalleryStatus('')
        if (!referenceSupported) {
          setError(referenceDisabledHint)
          return
        }
        setGalleryOpen(true)
        loadGallery(galleryLibrary, false)
        loadGalleryLibraries()
        refreshCacheStatus()
      }

      const addGalleryImage = React.useCallback(async (item) => {
        if (!item) return
        if (galleryAddRef.current) {
          showToast('正在读取上一张，请稍候')
          return
        }
        if (referencesRef.current.length >= maxReferences) {
          setGalleryStatus(`参考图已满（${maxReferences} 张），先移除一张`)
          setReferenceNotice({ kind: 'error', text: `参考图已满（${maxReferences}/${maxReferences}），先移除一张` })
          showToast(`参考图最多 ${maxReferences} 张，先移除一张再添加`)
          return
        }
        galleryAddRef.current = true
        setGalleryBusyId(item.id)
        setGalleryStatus('正在读取图片…')
        setReferenceNotice({ kind: 'info', text: `正在读取${item.title ? `「${item.title}」` : '图片'}…` })
        try {
          // The host fetches the bytes and returns a data URL, so the browser
          // never has to decode or re-encode the image here. Prefer the full
          // image and fall back to the thumbnail when it is too large.
          const stored = await api('/gallery/reference', {
            method: 'POST',
            body: JSON.stringify({
              path: item.full || item.thumb,
              fallbackPath: item.thumb,
            }),
          })
          if (!stored || typeof stored.dataUrl !== 'string') {
            throw new Error('读取图库图片失败')
          }
          const prepared = {
            dataUrl: stored.dataUrl,
            name: stored.name || `${item.id}.png`,
            width: 0,
            height: 0,
            bytes: Number.isFinite(stored.bytes) ? stored.bytes : 0,
          }
          if (!mounted.current) return
          setReferences((current) => (current.length >= maxReferences
            ? current
            : [...current, prepared].slice(0, maxReferences)))
          setGalleryAdded((current) => ({ ...current, [item.id]: true }))
          const total = Math.min(maxReferences, referencesRef.current.length + 1)
          setGalleryStatus(`已加入参考图（${total}/${maxReferences}）`)
          window.setTimeout(() => {
            if (mounted.current) setGalleryOpen(false)
          }, 350)
          setReferenceNotice({ kind: 'ok', text: `已加入（${total}/${maxReferences}）` })
          showToast('已加入参考图')
          window.setTimeout(() => {
            if (mounted.current) setMediaPreview(null)
          }, 350)
        } catch (failure) {
          const reason = failure instanceof Error ? failure.message : String(failure)
          setGalleryStatus(`加入失败：${reason}`)
          setReferenceNotice({ kind: 'error', text: `加入失败：${reason}` })
          showToast(`加入失败：${reason}`)
        } finally {
          galleryAddRef.current = false
          if (mounted.current) setGalleryBusyId('')
        }
      }, [maxReferences, showToast])

      const galleryFiltered = React.useMemo(() => {
        const query = galleryQuery.trim().toLowerCase()
        if (query === '') return galleryItems
        return galleryItems.filter((item) => `${item.title} ${item.category} ${item.group} ${item.search}`.toLowerCase().includes(query))
      }, [galleryItems, galleryQuery])

      const isSensitiveGalleryItem = (item) => {
        if (!item) return false
        const category = String(item.category || '')
        const group = String(item.group || '')
        if (group.includes('性感')) return true
        return ['内衣・睡衣', '性感穿搭', '泳装・度假', '内衣', '泳装'].some((name) => category.includes(name))
      }

      const galleryVisible = React.useMemo(() => (sfwOnly ? galleryFiltered.filter((item) => !isSensitiveGalleryItem(item)) : galleryFiltered), [galleryFiltered, sfwOnly])
      const galleryHiddenCount = galleryFiltered.length - galleryVisible.length
      const galleryOffline = galleryLibrary.startsWith('offline:')

      const loadPrompts = React.useCallback(async (source, page, filters, query, forceRefresh = false) => {
        const params = new URLSearchParams({ source, page: String(page) })
        for (const key of ['section', 'group', 'style', 'type', 'model', 'category', 'styleSet', 'scene']) {
          if (typeof filters[key] === 'string' && filters[key] !== '') params.set(key, filters[key])
        }
        if (typeof query === 'string' && query.trim() !== '') params.set('q', query.trim())
        const revision = ++promptRequestRef.current
        const current = () => mounted.current && promptRequestRef.current === revision
        const cacheKey = params.toString()
        const publicKey = publicCatalogKey(params)
        const apply = (value) => {
          if (!current()) return
          setPromptSource(source)
          setPromptItems(value.items)
          setPromptTotalPages(value.totalPages)
          setPromptPage(value.page)
          if (value.filters) setPromptFilters(value.filters)
        }
        setActivePublicPromptPage('')
        setPromptRefreshing(forceRefresh)
        const memHit = !forceRefresh && !(publicKey && publicCacheAvailable()) ? promptPageCacheRef.current[cacheKey] : null
        if (memHit && Date.now() - memHit.at < 10 * 60 * 1000) {
          apply(memHit)
          setPromptError('')
          setPromptLoading(false)
          return
        }
        setPromptLoading(!publicKey)
        setPromptError('')
        let disk = null
        try {
          disk = await readPublicCatalog(publicKey, source)
          if (!current()) return
          if (disk) {
            apply(disk)
            setActivePublicPromptPage(publicKey)
            writePromptBrowserPreference(PUBLIC_PROMPT_LAST, publicKey)
            // A copy from host disk does not renew freshness; only a source check does.
            const age = Date.now() - disk.checkedAt
            if (!forceRefresh && (navigator.onLine === false || (age >= 0 && age < publicCatalogFreshMs))) return
          } else {
            setPromptLoading(true)
          }
          if (forceRefresh) params.set('refresh', '1')
          const { value, policy } = publicKey
            ? await fetchPublicCatalog(params, publicKey, forceRefresh)
            : { value: await api('/prompts/catalog?' + params.toString()), policy: null }
          if (!current()) return
          if (publicKey && policy === 'deny') {
            await publicCacheUpdate('pages', publicKey, null)
            delete promptPageCacheRef.current[cacheKey]
            if (current()) setActivePublicPromptPage('')
          }
          if (!current()) return
          if (policy === 'partial' && disk) {
            if (forceRefresh) showToast('部分详情暂不可用，继续显示已保存的公开提示词')
            return
          }
          if (policy !== 'deny' && disk && value.cached && Number(value.checkedAt || value.updatedAt || 0) <= disk.checkedAt) {
            if (forceRefresh) showToast('未取得新数据，继续显示已保存的公开提示词')
            return
          }
          const items = Array.isArray(value.items) ? value.items : []
          const totalPages = Number(value.totalPages) || 1
          const resolvedPage = Number(value.page) || page
          const resolvedFilters = value.filters ? {
            sections: value.filters.sections || [],
            groups: value.filters.groups || [],
            styles: value.filters.styles || [],
            types: value.filters.types || [],
            models: value.filters.models || [],
            categories: value.filters.categories || [],
            styleSets: value.filters.styleSets || [],
            scenes: value.filters.scenes || [],
          } : null
          const resolved = { at: Date.now(), items, totalPages, page: resolvedPage, filters: resolvedFilters }
          if ((policy !== 'deny' && policy !== 'partial') || !publicKey) promptPageCacheRef.current[cacheKey] = resolved
          apply(resolved)
          if (publicKey && policy === 'allow' && (!disk || Number(value.checkedAt || value.updatedAt) > disk.checkedAt)) {
            // Store a first visit, revalidated data, or a newer server-side disk hit.
            const snapshot = publicCatalogSnapshot(source, value)
            if (snapshot && publicCacheAvailable()) {
              const stored = await publicCacheUpdate('pages', publicKey, new Blob([JSON.stringify(snapshot)]))
              if (stored && current()) {
                setActivePublicPromptPage(publicKey)
                writePromptBrowserPreference(PUBLIC_PROMPT_LAST, publicKey)
              }
            }
          }
          if (!current()) return
          refreshCacheStatus()
          if (forceRefresh) showToast(value.cached ? '未取得新数据，继续显示已缓存条目' : '提示词库已检查最新条目')
        } catch (failure) {
          if (!current()) return
          if (disk) {
            if (forceRefresh) showToast('刷新失败，继续显示已保存的公开提示词')
          } else {
            const hostMissingRoute = failure && (failure.code === 'not-found' || failure.status === 404)
            setPromptError(hostMissingRoute
              ? '宿主还在运行旧版本：请重启 DSH 后再打开提示词库。'
              : (failure instanceof Error ? failure.message : String(failure)))
          }
        } finally {
          if (current()) {
            setPromptLoading(false)
            setPromptRefreshing(false)
          }
        }
      }, [refreshCacheStatus, showToast])

      const loadPromptComposerOptions = React.useCallback(async (source) => {
        if (!source.startsWith('offline:') && source !== 'handraw') {
          setPromptComposer({ styles: [], layouts: [], colors: [] })
          return
        }
        try {
          const sections = ['styles', 'layouts', 'colors']
          const fetchAll = async (section) => {
            const query = `source=${encodeURIComponent(source)}&section=${section}&pageSize=500`
            const first = await api(`/prompts/catalog?${query}&page=1`)
            const items = Array.isArray(first && first.items) ? [...first.items] : []
            const totalPages = Math.max(1, Number(first && first.totalPages) || 1)
            if (totalPages > 1) {
              const rest = await Promise.all(Array.from({ length: totalPages - 1 }, (_, index) => api(`/prompts/catalog?${query}&page=${index + 2}`)))
              for (const value of rest) {
                if (Array.isArray(value && value.items)) items.push(...value.items)
              }
            }
            return items
          }
          const results = await Promise.all(sections.map(fetchAll))
          const next = { styles: [], layouts: [], colors: [] }
          sections.forEach((section, index) => {
            next[section] = results[index]
          })
          if (mounted.current) setPromptComposer(next)
        } catch {
          if (mounted.current) setPromptComposer({ styles: [], layouts: [], colors: [] })
        }
      }, [])

      const openPromptLibrary = () => {
        setPromptLibOpen(true)
        loadPromptSources()
        refreshCacheStatus()
        if (promptOpenedRef.current) {
          if (!promptFavoriteOnly) loadPrompts(promptSource, promptPage, promptFilter, promptQuery)
          return
        }
        promptOpenedRef.current = true
        const last = parsePublicPromptLocation(readPromptBrowserPreference(PUBLIC_PROMPT_LAST, ''))
          || { source: promptSource, page: 1, filters: {} }
        setPromptFilter((filters) => ({ ...filters, ...last.filters }))
        loadPrompts(last.source, last.page, last.filters, '')
      }

      const favoriteProps = (source, item, page) => {
        const id = promptFavoriteId(source, item)
        if (!id) return null
        const active = promptFavorites.some((entry) => entry.id === id)
        return { active, label: active ? '取消收藏' : '收藏', onClick: () => {
          const saved = readPromptFavorites()
          const snapshot = page ? null : {
            id: item.id, title: item.title, description: item.description, prompt: item.prompt,
            image: item.image, pageUrl: item.pageUrl, section: item.section, category: item.category,
            group: item.group, styleSet: item.styleSet,
          }
          const next = active ? saved.filter((entry) => entry.id !== id)
            : [{ id, page: page || '', source, snapshot }, ...saved.filter((entry) => entry.id !== id)]
          if (next.length > PUBLIC_PROMPT_FAVORITE_LIMIT) { showToast('收藏已满，请先取消一项收藏'); return }
          if (!writePromptBrowserPreference(PUBLIC_PROMPT_FAVORITES, next)) { showToast('无法保存收藏：浏览器存储不可用'); return }
          setPromptFavorites(next)
        } }
      }

      const switchPromptSource = (source) => {
        setPromptFavoriteOnly(false)
        setPromptFilter({ section: '', group: '', style: '', type: '', model: '', category: '', styleSet: '', scene: '' })
        setComposerSelection({ style: '', layout: '', color: '' })
        setPromptQuery('')
        loadPrompts(source, 1, {}, '')
        loadPromptComposerOptions(source)
      }

      const applyPromptFilter = (key, value) => {
        setPromptFavoriteOnly(false)
        const next = { ...promptFilter, [key]: value }
        if (key === 'section') {
          next.group = ''
          next.style = ''
          next.type = ''
          next.model = ''
          next.category = ''
          next.styleSet = ''
          next.scene = ''
        }
        if (key === 'group') {
          next.style = ''
          next.category = ''
          next.styleSet = ''
        }
        if (key === 'styleSet') {
          next.style = ''
          next.category = ''
        }
        setPromptFilter(next)
        loadPrompts(promptSource, 1, next, promptQuery)
      }

      const submitPromptSearch = () => {
        setPromptFavoriteOnly(false)
        loadPrompts(promptSource, 1, promptFilter, promptQuery)
      }

      const gotoPromptPage = (page) => {
        if (page < 1 || page > promptTotalPages || promptLoading) return
        loadPrompts(promptSource, page, promptFilter, promptQuery)
      }

      const fillPromptFromLibrary = (item) => {
        if (!item || typeof item.prompt !== 'string' || item.prompt.trim() === '') return
        const styled = item.section === 'styles' && item.prompt.includes('{prompt}')
        const subject = prompt.trim() === '' ? '画面主体' : prompt.trim()
        const next = styled
          ? item.prompt.replace(/\{prompt\}/g, () => subject).trim()
          : (prompt.trim() === '' ? item.prompt.trim() : `${prompt.trim()}\n${item.prompt.trim()}`)
        if (next.length > 4000) {
          showToast('提示词超过 4000 字，请先精简当前提示词')
          return
        }
        setPrompt(next)
        setPromptLibOpen(false)
        setMediaPreview(null)
        showToast(styled ? '已按当前主体填入风格提示词' : '已填入提示词')
      }

      const copyPromptFromLibrary = (item) => {
        if (!item || typeof item.prompt !== 'string') return
        copyText(item.prompt, '提示词已复制')
        setPromptCopiedId(item.id)
        window.setTimeout(() => setPromptCopiedId(''), 1500)
      }

      const openStoryboard = React.useCallback(async () => {
        setStoryboardOpen(true)
        if (storyboardItems.length > 0) return
        setStoryboardLoading(true)
        setStoryboardError('')
        try {
          const value = await api('/storyboard/prompts')
          if (!mounted.current) return
          setStoryboardGroups(Array.isArray(value && value.groups) ? value.groups : [])
          setStoryboardItems(Array.isArray(value && value.items) ? value.items : [])
        } catch (failure) {
          if (!mounted.current) return
          setStoryboardError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (mounted.current) setStoryboardLoading(false)
        }
      }, [storyboardItems.length])

      const fillStoryboardPrompt = (item) => {
        if (!item || typeof item.prompt !== 'string' || item.prompt.trim() === '') return
        const next = prompt.trim() === '' ? item.prompt.trim() : `${prompt.trim()}\n${item.prompt.trim()}`
        if (next.length > 4000) {
          showToast('提示词超过 4000 字，请先精简当前提示词')
          return
        }
        setPrompt(next)
        setStoryboardOpen(false)
        showToast('已加入提示词')
      }

      const composedPromptText = () => {
        const pick = (items, id) => (Array.isArray(items) ? items.find((item) => item.id === id) : null)
        return [
          pick(promptComposer.styles, composerSelection.style),
          pick(promptComposer.layouts, composerSelection.layout),
          pick(promptComposer.colors, composerSelection.color),
        ].filter((item) => item && typeof item.prompt === 'string' && item.prompt.trim() !== '')
          .map((item) => item.prompt.trim())
          .join('\n')
      }

      const fillComposedPrompt = () => {
        const text = composedPromptText()
        if (text === '') {
          showToast('先选择风格、版式或配色')
          return
        }
        const next = prompt.trim() === '' ? text : `${prompt.trim()}\n${text}`
        if (next.length > 4000) {
          showToast('提示词超过 4000 字，请先精简当前提示词')
          return
        }
        setPrompt(next)
        setPromptLibOpen(false)
        setMediaPreview(null)
        showToast('已填入组合提示词')
      }

      const updatePromptTools = (nextTools) => {
        setPromptTools(nextTools)
        writePromptBrowserPreference(PROMPT_TOOLS_PREFERENCE, nextTools)
      }

      const applyPromptTools = () => {
        const nextSuffix = buildPromptToolsSuffix(promptTools)
        setPrompt((current) => {
          const previousSuffix = promptToolsSuffixRef.current
          let base = current
          if (previousSuffix && base.endsWith(previousSuffix)) base = base.slice(0, -previousSuffix.length).trimEnd()
          const next = nextSuffix ? (base ? `${base} ${nextSuffix}` : nextSuffix) : base
          promptToolsSuffixRef.current = nextSuffix
          return next.slice(0, 4000)
        })
        setPromptToolsOpen(false)
        showToast(nextSuffix ? '已加入提示词命令' : '已清除提示词命令')
      }

      const addLora = () => {
        const name = loraDraft.trim()
        if (name === '') return
        if (promptTools.loras.some((lora) => lora.name === name)) {
          showToast('已有同名 LoRA')
          return
        }
        if (promptTools.loras.length >= 30) {
          showToast('LoRA 最多添加 30 个')
          return
        }
        const loras = [...promptTools.loras, { id: `lora-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name, value: 0.8, enabled: false }]
        updatePromptTools({ ...promptTools, loras })
        setLoraDraft('')
      }

      const updateLora = (id, patch) => {
        updatePromptTools({ ...promptTools, loras: promptTools.loras.map((lora) => lora.id === id ? { ...lora, ...patch } : lora) })
      }

      const removeLora = (id) => {
        updatePromptTools({ ...promptTools, loras: promptTools.loras.filter((lora) => lora.id !== id) })
      }

      const selectComposerItem = (item) => {
        if (!item) return
        const section = String(item.section || '')
        const listKey = section === 'styles' ? 'styles' : section === 'layouts' ? 'layouts' : section === 'colors' ? 'colors' : ''
        const selectKey = section === 'styles' ? 'style' : section === 'layouts' ? 'layout' : section === 'colors' ? 'color' : ''
        if (!listKey || !selectKey) {
          showToast('当前提示词不支持组合')
          return
        }
        setPromptComposer((current) => {
          if (current[listKey].some((entry) => entry.id === item.id)) return current
          return { ...current, [listKey]: [...current[listKey], item] }
        })
        setComposerSelection((current) => ({ ...current, [selectKey]: item.id }))
        if (composerRef.current) composerRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        showToast(`已加入组合：${item.title || item.id}`)
      }

      const previewVariant = (preview) => {
        if (!preview || !preview.item) return null
        const variants = preview.kind === 'reference' && Array.isArray(preview.item.variants) ? preview.item.variants : []
        if (variants.length === 0) return preview.item
        const index = Math.max(0, Math.min(preview.variantIndex || 0, variants.length - 1))
        return { ...preview.item, ...variants[index], variantCount: variants.length, variantIndex: index }
      }

      const previewUrlOf = (preview) => {
        if (!preview || !preview.item) return ''
        if (preview.kind === 'prompt') {
          const source = preview.source || promptSource
          const version = source === 'comfyui' ? '&v=2' : ''
          return `${API}/prompts/image?source=${source}&url=${encodeURIComponent(preview.item.image)}${version}`
        }
        const variant = previewVariant(preview)
        return `${API}/gallery/image?path=${encodeURIComponent(variant.full || variant.thumb)}`
      }

      const downloadPreviewImage = async () => {
        if (!mediaPreview) return
        const url = previewUrlOf(mediaPreview)
        const variant = previewVariant(mediaPreview)
        const sourcePath = mediaPreview.kind === 'prompt'
          ? mediaPreview.item.image
          : (variant.full || variant.thumb)
        const extension = String(sourcePath).split('?')[0].split('.').pop() || 'jpg'
        const name = `${mediaPreview.item.id || 'image'}.${extension}`
        try {
          const imageKey = mediaPreview.kind === 'prompt' ? canonicalPublicImage(url) : ''
          const blob = imageKey ? await loadPublicImage(url, imageKey) : await (async () => {
            const response = await fetch(url, { credentials: 'same-origin' })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.blob()
          })()
          const objectUrl = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = objectUrl
          link.download = name
          document.body.appendChild(link)
          link.click()
          link.remove()
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 5000)
          showToast('已开始下载')
        } catch (failure) {
          showToast(`下载失败：${failure instanceof Error ? failure.message : String(failure)}`)
        }
      }

      React.useEffect(() => {
        if (!promptLibOpen) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setPromptLibOpen(false)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [promptLibOpen])

      const clearReferences = () => {
        setReferences([])
        setReferenceNotice({ kind: '', text: '' })
      }

      if (statusError !== '') {
        return h('div', { className: 'is-page', 'data-studio-theme': studioTheme, 'data-studio-night': studioNight ? 'true' : 'false' },
          h('div', { className: 'is-shell' },
            h('div', { className: 'is-card' },
              h('div', { className: 'is-card-title' }, '生图工作台暂时不可用'),
              h('p', { className: 'is-sub' }, statusError),
              h('div', { className: 'is-actions' },
                h('button', { className: 'is-btn is-btn-ghost', onClick: refreshStatus }, '重试'),
              ),
            ),
          ),
        )
      }

      if (status === null || !active) {
        return h('div', { className: 'is-page', 'data-studio-theme': studioTheme, 'data-studio-night': studioNight ? 'true' : 'false' },
          h('div', { className: 'is-shell' },
            h('div', { className: 'is-head' },
              h('div', { className: 'is-head-main' },
                h('div', { className: 'is-logo' }, icon(22)),
                h('div', {},
                  h('div', { className: 'is-eyebrow' }, versionLabel),
                  h('h1', { className: 'is-title' }, '生图工作台'),
                  h('p', { className: 'is-sub' }, '正在连接宿主服务…'),
                ),
              ),
            ),
            h('div', { className: 'is-grid' },
              h('div', { className: 'is-card' }, h('div', { className: 'is-skeleton', style: { height: 320 } })),
              h('div', { className: 'is-card' }, h('div', { className: 'is-skeleton' })),
            ),
          ),
        )
      }

      const modelOptions = (() => {
        const list = modelsFor(active)
        return model && !list.includes(model) ? [model, ...list] : list
      })()
      const sizeOptions = sizesFor(active, model)
      const qualityOptions = qualitiesFor(active, model)

      const currentLayer = layerDraft && Array.isArray(layerDraft.layers)
        ? layerDraft.layers[layerActiveIndex] || null
        : null
      const layerEditorDialog = layerEditorOpen && layerDraft && currentLayer ? h('div', {
        className: 'is-modal is-layer-modal',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) closeLayerEditor()
        },
      },
        h('div', { className: 'is-modal-card is-layer-editor', role: 'dialog', 'aria-modal': 'true', 'aria-label': '图层编辑' },
          h('div', { className: 'is-modal-head' },
            h('div', {},
              h('h2', { className: 'is-modal-title' }, '图层编辑'),
              h('p', { className: 'is-modal-sub' }, '选择单个图层查看、标注、蒙版或描述修改；导出时会按图层顺序合成。'),
            ),
            h('button', { className: 'is-close', onClick: closeLayerEditor, 'aria-label': '关闭' }, closeIcon(14)),
          ),
          h('div', { className: 'is-layer-editor-body' },
            h('div', { className: 'is-layer-nav' },
              h('div', { className: 'is-label' }, h('span', {}, '图层'), h('span', { className: 'is-count' }, `${layerDraft.layers.length} 层`)),
              layerDraft.layers.map((layer, index) => h('button', {
                key: layer.id || index,
                type: 'button',
                className: 'is-layer-thumb' + (index === layerActiveIndex ? ' active' : ''),
                onClick: () => {
                  setLayerActiveIndex(index)
                  setLayerEditText(layerEditNotes[layer.id] || '')
                },
              },
                h('span', { className: 'is-layer-thumb-img' }, h('img', { src: layer.url, alt: `图层 ${index + 1}`, loading: 'lazy' })),
                h('span', { className: 'is-layer-thumb-label' }, layerLabel(layer, index)),
                layer.pendingMask ? h('span', { className: 'is-layer-thumb-mask' }, '蒙版') : null,
                layerEditNotes[layer.id] ? h('span', { className: 'is-layer-thumb-note' }, '意见') : null,
              )),
            ),
            h('div', { className: 'is-layer-stage-wrap' },
              h('div', { className: 'is-layer-stage' },
                h('img', { src: currentLayer.url, alt: `图层 ${layerActiveIndex + 1}`, decoding: 'async' }),
              ),
              h('div', { className: 'is-layer-stage-meta' },
                h('span', {}, `当前：图层 ${layerActiveIndex + 1} / ${layerDraft.layers.length}`),
                currentLayer.pendingMask ? h('span', { className: 'is-layer-mask-state' }, '已添加蒙版，应用修改时生效') : null,
              ),
            ),
            h('div', { className: 'is-layer-side' },
              h('div', { className: 'is-label' }, h('span', {}, '修改当前图层')),
              h('textarea', {
                className: 'is-textarea is-layer-edit-text',
                value: layerEditText,
                maxLength: 2000,
                placeholder: '例如：把头发改成银白色，保持透明背景和图层位置不变…',
                onChange: (event) => {
                  const text = event.target.value
                  setLayerEditText(text)
                  setLayerEditNotes((previous) => ({ ...previous, [currentLayer.id]: text }))
                },
              }),
              h('div', { className: 'is-layer-mode' },
                h('button', {
                  type: 'button',
                  className: 'is-layer-mode-btn' + (layerEditMode === 'single' ? ' active' : ''),
                  onClick: () => setLayerEditMode('single'),
                }, '只改当前层'),
                h('button', {
                  type: 'button',
                  className: 'is-layer-mode-btn' + (layerEditMode === 'merge' ? ' active' : ''),
                  onClick: () => setLayerEditMode('merge'),
                }, '改后合并'),
              ),
              h('div', { className: 'is-layer-tools' },
                h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-ghost is-btn-sm',
                  disabled: !referenceSupported || layerBusy,
                  onClick: () => openAnnotateEditor({
                    kind: 'layer',
                    url: currentLayer.url,
                    name: `${layerDraft.id || 'layer'}-${layerActiveIndex + 1}`,
                    layerIndex: layerActiveIndex,
                  }),
                }, annotatePinIcon(13), '标注编辑'),
                h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-ghost is-btn-sm',
                  disabled: !referenceSupported || !maskSupported || layerBusy,
                  onClick: () => openMaskEditor({
                    kind: 'layer',
                    url: currentLayer.url,
                    name: `${layerDraft.id || 'layer'}-${layerActiveIndex + 1}`,
                    layerIndex: layerActiveIndex,
                  }),
                }, maskIcon(13), '局部重绘'),
              ),
              h('button', {
                type: 'button',
                className: 'is-btn is-btn-primary is-layer-apply',
                disabled: layerBusy || (layerEditMode === 'single'
                  ? (layerEditText.trim() === '' && !currentLayer.pendingMask)
                  : !Object.values(layerEditNotes).some((value) => String(value).trim() !== '')),
                onClick: applyLayerEdit,
              }, layerBusy ? '处理中…' : (layerEditMode === 'single' ? '应用修改并生成图层' : '应用修改并合并')),
              h('p', { className: 'is-note' }, layerEditMode === 'single'
                ? '只改当前层：输出一张保持透明通道的 PNG 图层，并更新当前图层组。'
                : '改后合并：每个图层都可以填写修改意见；应用后按图层顺序合成一张完整图片。'),
              h('div', { className: 'is-layer-actions' },
                h('button', { type: 'button', className: 'is-btn is-btn-ghost is-btn-sm', onClick: downloadLayer }, '下载本层'),
                h('button', { type: 'button', className: 'is-btn is-btn-ghost is-btn-sm', onClick: downloadLayerComposite }, '导出合成图'),
                h('button', { type: 'button', className: 'is-btn is-btn-danger is-btn-sm', onClick: removeLayer, disabled: layerBusy }, '删除本层'),
              ),
            ),
          ),
        ),
      ) : null

      const promptToolsDialog = promptToolsAvailable && promptToolsOpen ? h('div', {
        className: 'is-modal is-prompt-tools-modal',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) setPromptToolsOpen(false)
        },
      },
        h('div', { className: 'is-prompt-tools-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': '提示词工具' },
          h('div', { className: 'is-prompt-tools-head' },
            h('span', {}, '提示词工具'),
            h('button', {
              type: 'button',
              className: 'is-close is-prompt-tools-close',
              'aria-label': '关闭提示词工具',
              onClick: () => setPromptToolsOpen(false),
            }, closeIcon(14)),
          ),
          h('label', { className: 'is-prompt-tools-row' },
            h('input', { type: 'checkbox', checked: promptTools.expansion, onChange: (event) => updatePromptTools({ ...promptTools, expansion: event.target.checked }) }),
            h('span', { className: 'is-prompt-tools-label' }, '提示词扩写'),
            h('span', { className: 'is-prompt-tools-hint' }, '末尾追加 -prompt'),
          ),
          h('label', { className: 'is-prompt-tools-row' },
            h('input', { type: 'checkbox', checked: promptTools.deletePrompt, onChange: (event) => updatePromptTools({ ...promptTools, deletePrompt: event.target.checked }) }),
            h('span', { className: 'is-prompt-tools-label' }, '删除'),
            h('span', { className: 'is-prompt-tools-hint' }, '末尾追加 -delete'),
          ),
          h('div', { className: 'is-prompt-tools-divider' }),
          h('div', { className: 'is-prompt-tools-head' }, h('span', {}, 'LoRA')),
          h('div', { className: 'is-lora-add' },
            h('input', {
              className: 'is-input',
              value: loraDraft,
              placeholder: '输入 LoRA 名称，如 天魔',
              onChange: (event) => setLoraDraft(event.target.value),
              onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); addLora() } },
            }),
            h('button', { type: 'button', className: 'is-btn is-btn-ghost is-btn-sm', onClick: addLora }, '添加'),
          ),
          promptTools.loras.length > 0 ? h('div', { className: 'is-lora-list' },
            promptTools.loras.map((lora) => h('div', { className: 'is-lora-item', key: lora.id },
              h('input', { type: 'checkbox', checked: lora.enabled, onChange: (event) => updateLora(lora.id, { enabled: event.target.checked }) }),
              h('span', { className: 'is-lora-name', title: lora.name }, lora.name),
              h('input', { className: 'is-lora-slider', type: 'range', min: 0, max: 1, step: 0.05, value: lora.value, onChange: (event) => updateLora(lora.id, { value: Number(event.target.value) }) }),
              h('span', { className: 'is-lora-value' }, Number(lora.value).toFixed(2)),
              h('button', { type: 'button', className: 'is-lora-remove', 'aria-label': `删除 ${lora.name}`, onClick: () => removeLora(lora.id) }, closeIcon(7)),
            )),
          ) : h('div', { className: 'is-prompt-tools-empty' }, '还没有 LoRA，添加一个开始。'),
          h('div', { className: 'is-prompt-tools-actions' },
            h('button', { type: 'button', className: 'is-btn is-btn-primary is-btn-sm', onClick: applyPromptTools }, '确认加入'),
          ),
        ),
      ) : null

      return h('div', { className: 'is-page' + (generating ? ' is-busy-page' : ''), 'data-studio-theme': studioTheme, 'data-studio-night': studioNight ? 'true' : 'false' },
        h('div', { className: 'is-shell' },
          h('div', { className: 'is-head' },
            h('div', { className: 'is-head-main' },
              h('div', { className: 'is-logo' }, icon(22)),
              h('div', {},
                h('div', { className: 'is-version-row' },
                  h('div', { className: 'is-eyebrow' }, versionLabel),
                  h('button', {
                    className: 'is-update-inline' + (update.state === 'available' ? ' is-update-ready' : '') + (update.state === 'error' ? ' is-update-error' : ''),
                    onClick: onUpdateClick,
                    disabled: updateBusy,
                    title: update.message || '检查 GitHub 最新 Release；有新版时执行 git pull，重启 DSH 后生效',
                  }, updateLabel),
                ),
                h('h1', { className: 'is-title' }, '生图工作台'),
              ),
            ),
            h('div', { className: 'is-head-right' },
              configuredProviders.length > 0
                ? h('div', { className: 'is-providers has-glider', ref: providerBarRef },
                  h('span', {
                    className: 'is-provider-glider',
                    'aria-hidden': 'true',
                    style: {
                      transform: `translateX(${providerGlider.left}px)`,
                      width: `${providerGlider.width}px`,
                      opacity: providerGlider.ready ? 1 : 0,
                    },
                  }),
                  configuredProviders.map((provider) => h('button', {
                    key: provider.id,
                    className: 'is-provider' + (provider.id === active.id ? ' active' : ''),
                    onClick: () => selectProvider(provider.id),
                    title: `${provider.label} · Key 已配置`,
                  },
                    h('span', { className: 'is-provider-dot ok' }),
                    provider.shortLabel || provider.label,
                  )),
                )
                : h('div', { className: 'is-provider-empty' },
                  h('span', { className: 'is-provider-empty-dot', 'aria-hidden': 'true' }),
                  '需要先配置一个 API Key 才可以使用',
                ),
              h('div', { className: 'is-head-actions' },
                h('button', { className: 'is-btn is-btn-ghost is-btn-sm', onClick: () => openSetup(active.id) }, '配置'),
              ),
            ),
          ),

          ['available', 'updated', 'error'].includes(update.state) && update.message
            ? h('div', { className: 'is-update-note is-update-note-' + update.state }, update.message)
            : null,

          configuredProviders.length === 0 ? h('div', { className: 'is-banner' },
            h('div', { className: 'is-banner-main' },
              h('strong', {}, '还没有配置 API Key。'),
              ' 先在右上角「配置」里添加一个服务商的 Key，才可以使用。',
            ),
            h('button', { className: 'is-btn is-btn-ghost', onClick: () => openSetup(active.id) }, '现在配置'),
          ) : null,

          h('div', { className: 'is-grid' },
            h('div', { className: 'is-card is-prompt-card' },
              h('div', { className: 'is-card-head' },
                h('h2', { className: 'is-card-title' }, '提示词'),
                h('div', { className: 'is-prompt-head-actions' },
                  h('button', {
                    className: 'is-btn is-btn-ghost is-btn-sm',
                    onClick: openStoryboard,
                    title: '漫剧生图：分镜、全景与工具提示词',
                  }, '漫剧生图'),
                  h('button', {
                    className: 'is-btn is-btn-ghost is-btn-sm',
                    onClick: openPromptLibrary,
                    title: '打开提示词库：按来源/风格筛选，复制或填入提示词',
                  }, '提示词库'),
                  h('button', {
                    className: 'is-btn is-btn-ghost is-btn-sm',
                    onClick: () => setCameraOpen(true),
                    title: '追加相机、镜头、焦段和光圈参数',
                  }, '相机控制'),
                ),
              ),
              referenceNotice.text === '' ? null : h('div', {
                className: 'is-reference-notice is-reference-notice-' + referenceNotice.kind,
              }, referenceNotice.text),
              h('div', { className: 'is-field is-prompt-field' },
                h('div', { className: 'is-label' },
                  h('span', {}, '画面描述'),
                  h('span', { className: 'is-count' }, `${prompt.length} / 4000`),
                ),
                h('div', { className: 'is-prompt-editor' },
                  h('textarea', {
                    className: 'is-textarea',
                    ref: promptRef,
                    value: prompt,
                    maxLength: 4000,
                    placeholder: '例如：雨夜的霓虹街道，湿润路面反射灯光，电影感广角，青橙色调，高细节',
                    onChange: (event) => {
                      const value = event.target.value
                      if (promptToolsSuffixRef.current && !value.endsWith(promptToolsSuffixRef.current)) promptToolsSuffixRef.current = ''
                      setPrompt(value)
                      updateMention(value, event.target.selectionStart)
                    },
                    onKeyDown,
                    onBlur: () => window.setTimeout(() => setMention({ open: false, start: 0, end: 0, index: 0, query: '' }), 150),
                    onContextMenu: openPromptMenu,
                    'aria-label': '画面描述',
                  }),
                  h('div', { className: 'is-prompt-actions' },
                    h('button', {
                      type: 'button',
                      className: 'is-prompt-expand-btn is-prompt-icon-btn',
                      title: '提示词扩写：用配置的大模型扩写成结构化提示词',
                      'aria-label': '提示词扩写',
                      disabled: promptExpanding || promptTranslating || prompt.trim() === '',
                      onClick: expandPrompt,
                    }, penIcon(15)),
                    h('button', {
                      type: 'button',
                      className: 'is-prompt-translate-btn is-prompt-icon-btn',
                      title: '翻译提示词：中文自动译成英文，英文自动译成中文',
                      'aria-label': '翻译提示词',
                      disabled: promptTranslating || promptExpanding || prompt.trim() === '',
                      onClick: translatePrompt,
                    }, translateIcon(15)),
                    promptToolsAvailable ? h('button', {
                      type: 'button',
                      className: 'is-prompt-tools-toggle' + (promptToolsOpen ? ' is-open' : ''),
                      title: '提示词工具',
                      'aria-label': '提示词工具',
                      'aria-expanded': promptToolsOpen,
                      onClick: () => setPromptToolsOpen((open) => !open),
                    }, h('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('path', { d: 'M6 14l6-6 6 6' }))) : null,
                  ),
                ),
                mention.open ? h('div', { className: 'is-mention-menu', role: 'listbox', 'aria-label': '插入参考图' },
                  mentionMatches.map((entry, position) => h('button', {
                    key: `mention-${entry.index}`,
                    type: 'button',
                    className: 'is-mention-item' + (mention.index === position ? ' active' : ''),
                    role: 'option',
                    'aria-selected': mention.index === position,
                    onMouseDown: (event) => event.preventDefault(),
                    onClick: () => insertMention(entry.index),
                  },
                    h('span', { className: 'is-mention-thumb' }, h('img', { src: entry.reference.dataUrl, alt: '' })),
                    h('span', {}, entry.label),
                    h('span', { className: 'is-mention-name' }, entry.reference.name || ''),
                  )),
                ) : null,
              ),
              gifOutput ? null : h('div', { className: 'is-reference' },
                h('div', { className: 'is-reference-head' },
                  h('div', { className: 'is-label' },
                    h('span', {}, '参考图'),
                    h('span', { className: 'is-count' }, `${references.length} / ${maxReferences}`),
                  ),
                  h('div', { className: 'is-reference-actions' },
                    h('button', {
                      className: 'is-btn is-btn-ghost is-btn-sm',
                      onClick: openGallery,
                      disabled: !referenceSupported,
                      title: '打开参考图库，点图片直接加入参考图',
                    }, '参考图库'),
                    references.length > 0 ? h('button', {
                      className: 'is-btn is-btn-ghost is-btn-sm',
                      onClick: pickReference,
                      disabled: !referenceSupported || references.length >= maxReferences,
                      title: referenceSupported
                        ? (references.length >= maxReferences ? `最多 ${maxReferences} 张` : '选择一张或多张参考图')
                        : referenceDisabledHint,
                    }, '继续添加') : null,
                    references.length > 0 ? h('button', {
                      className: 'is-btn is-btn-quiet is-btn-sm',
                      onClick: clearReferences,
                    }, '清空') : null,
                  ),
                ),
                h('div', {
                  className: 'is-reference-stage'
                    + (references.length > 0 ? ' has-images' : '')
                    + (referenceSupported ? '' : ' is-disabled')
                    + (dragOverRef && referenceSupported ? ' is-dragover' : ''),
                  onDragEnter: (event) => {
                    event.preventDefault()
                    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
                    if (referenceSupported) setDragOverRef(true)
                  },
                  onDragOver: (event) => {
                    event.preventDefault()
                    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
                    if (referenceSupported && !dragOverRef) setDragOverRef(true)
                  },
                  onDragLeave: (event) => {
                    if (event.currentTarget === event.target) setDragOverRef(false)
                  },
                  onDrop: onReferenceDrop,
                },
                  references.length > 0
                    ? [
                      ...references.map((item, index) => h('div', {
                        className: 'is-reference-item',
                        key: `reference-${index}`,
                        title: item.width > 0 && item.height > 0 ? `${item.name} · ${item.width}×${item.height}` : item.name,
                        onContextMenu: (event) => openReferenceMenu(event, index),
                      },
                        h('img', {
                          src: item.dataUrl,
                          alt: item.name,
                          title: '点击预览大图',
                          onClick: (event) => {
                            event.stopPropagation()
                            setImageLightbox({ src: item.dataUrl, title: item.name || `参考图${index + 1}` })
                          },
                          onContextMenu: (event) => openReferenceMenu(event, index),
                        }),
                        h('span', { className: 'is-reference-label' }, `参考图${index + 1}`),
                        h('button', {
                          className: 'is-reference-remove',
                          onClick: () => removeReference(index),
                          title: '移除此参考图',
                        }, closeIcon(9)),
                      )),
                      referenceSupported && references.length < maxReferences
                        ? h('button', {
                          className: 'is-reference-add',
                          key: 'reference-add',
                          onClick: pickReference,
                          title: '继续添加参考图',
                        }, plusIcon(18))
                        : null,
                    ]
                    : h('button', {
                      className: 'is-reference-empty',
                      onClick: pickReference,
                      disabled: !referenceSupported,
                    },
                      h('div', { className: 'is-reference-plus' }, dashedCirclePlusIcon(30)),
                      h('div', { className: 'is-reference-empty-title' }, referenceSupported ? '添加参考图' : '当前模型不支持参考图'),
                      referenceSupported
                        ? h('div', { className: 'is-reference-hint' },
                          h('span', {}, 'PNG / JPEG / WebP，可拖入；'),
                          h('span', {}, `最多 ${maxReferences} 张，用于图生图`),
                        )
                        : h('div', { className: 'is-reference-hint' }, referenceDisabledHint),
                    ),
                ),
                h('input', {
                  ref: fileInputRef,
                  type: 'file',
                  accept: 'image/png,image/jpeg,image/webp',
                  multiple: true,
                  style: { display: 'none' },
                  onChange: onReferenceChange,
                }),
              ),
              h('div', { className: 'is-fields' },
                h('div', { className: 'is-field is-span2' },
                  h('div', { className: 'is-label' }, h('span', {}, '模型')),
                  h('select', {
                    className: 'is-select',
                    value: model,
                    onChange: (event) => onModelChange(event.target.value),
                    'aria-label': '模型',
                  }, modelOptions.map((item) => h('option', { key: item, value: item }, item))),
                ),
                gifOutput ? null : h('div', { className: 'is-field' },
                  h('div', { className: 'is-label' }, h('span', {}, '尺寸')),
                  h('select', {
                    className: 'is-select',
                    value: size,
                    onChange: (event) => setSize(event.target.value),
                    'aria-label': '尺寸',
                  }, sizeOptions.map((item) => h('option', { key: item, value: item }, item))),
                ),
                ratioSupported ? h('div', { className: 'is-field' },
                  h('div', { className: 'is-label' }, h('span', {}, '比例')),
                  h('select', {
                    className: 'is-select',
                    value: ratio,
                    onChange: (event) => onRatioChange(event.target.value),
                    'aria-label': '比例',
                  }, (active.ratios || []).map((item) => h('option', { key: item, value: item }, item))),
                ) : null,
                seedSupported ? h('div', { className: 'is-field' },
                  h('div', { className: 'is-label' }, h('span', {}, '种子')),
                  h('input', {
                    className: 'is-input',
                    type: 'text',
                    inputMode: 'numeric',
                    placeholder: '留空随机',
                    maxLength: 12,
                    value: seed,
                    onChange: (event) => setSeed(event.target.value.replace(/\D/g, '')),
                    'aria-label': '种子',
                    title: '填入后会在提示词末尾追加 -seed 数值；留空由模型随机生成',
                  }),
                ) : null,
                active.supportsQuality && qualityOptions.length > 0 ? h('div', { className: 'is-field' },
                  h('div', { className: 'is-label' }, h('span', {}, '质量')),
                  h('select', {
                    className: 'is-select',
                    value: quality,
                    onChange: (event) => setQuality(event.target.value),
                    'aria-label': '质量',
                  }, qualityOptions.map((item) => h('option', { key: item, value: item }, item))),
                ) : null,
                supports26 ? h('div', { className: 'is-field' },
                  h('div', { className: 'is-label' }, h('span', {}, '复杂度')),
                  h('select', {
                    className: 'is-select',
                    value: complexity,
                    onChange: (event) => setComplexity(event.target.value),
                    'aria-label': '复杂度',
                    title: '规划投入，和渲染质量分开；复杂排版可用 high',
                  }, GPT_IMAGE_COMPLEXITIES.map((item) => h('option', { key: item, value: item }, item))),
                ) : null,
                supports26 ? h('div', { className: 'is-field' },
                  h('div', { className: 'is-label' }, h('span', {}, '格式')),
                  h('select', {
                    className: 'is-select',
                    value: outputFormat,
                    onChange: (event) => {
                      const next = event.target.value
                      setOutputFormat(next)
                      if (next === 'gif' && references.length > 0) {
                        setReferences([])
                        setError('GIF 动图只支持文生图，已清空参考图。')
                      }
                    },
                    'aria-label': '输出格式',
                  }, GPT_IMAGE_OUTPUT_FORMATS.map((item) => h('option', { key: item, value: item }, item === 'gif' ? 'gif（动图）' : item))),
                ) : null,
                gifOutput ? h('div', { className: 'is-field' },
                  h('div', { className: 'is-label' }, h('span', {}, '帧数')),
                  h('select', {
                    className: 'is-select',
                    value: String(frameCount),
                    onChange: (event) => setFrameCount(Number(event.target.value)),
                    'aria-label': '帧数',
                  }, GIF_FRAME_OPTIONS.map((item) => h('option', { key: item, value: String(item) }, `${item} 帧`))),
                ) : null,
                gifOutput ? h('div', { className: 'is-field' },
                  h('div', { className: 'is-label' }, h('span', {}, '每帧')),
                  h('select', {
                    className: 'is-select',
                    value: String(frameDurationMs),
                    onChange: (event) => setFrameDurationMs(Number(event.target.value)),
                    'aria-label': '每帧毫秒',
                  }, GIF_MS_OPTIONS.map((item) => h('option', { key: item, value: String(item) }, `${item} ms`))),
                ) : null,
              ),
              !gifOutput && computedSize ? h('p', { className: 'is-note' }, `实际输出：${computedSize}`) : null,
              gifOutput ? h('p', { className: 'is-note' }, `GIF 动图：每帧 ${GPT_IMAGE_GIF_SIZES[ratio || '1:1'] || '512x512'}（尺寸档不生效）· ${frameCount} 帧 · ${frameDurationMs}ms（约 ${(frameCount * frameDurationMs / 1000).toFixed(1)}s 循环）`) : null,
              supports26 ? h('p', { className: 'is-note', title: '复杂排版或多人物关系可用 high；简单画面用 low 更快。' }, '复杂度只影响规划投入，与质量独立。') : null,
              error === '' ? null : h('div', { className: 'is-banner error' },
                h('div', { className: 'is-banner-main' }, error),
                (error.includes('Key') || error.includes('鉴权') || error.includes('401'))
                  ? h('button', { className: 'is-btn is-btn-ghost', onClick: () => openSetup(active.id) }, '检查 Key')
                  : null,
              ),
              h('div', { className: 'is-actions' },
                h('button', {
                  className: 'is-btn is-btn-primary' + (generating ? ' is-generating' : ''),
                  onClick: generate,
                  disabled: generating || prompt.trim() === '' || (references.length > 0 && !referenceSupported) || !active.configured,
                  title: !active.configured
                    ? '先配置一个 API Key 才可以使用'
                    : (references.length > 0 && !referenceSupported ? referenceDisabledHint : undefined),
                }, generating ? '生成中…' : '生成图片'),
                h('span', { className: 'is-kbd' }, generating ? (elapsed > 0 ? `已等待 ${elapsed}s · 最长 ${layerEditMode === 'merge' && layerEditorOpen ? '15' : '5'} 分钟` : '通常需要 10–60 秒') : '结果会自动保存到本机'),
              ),
              h('div', { className: 'is-tips' },
                h('span', { className: 'is-tips-title' }, '快捷'),
                h('span', {
                  className: 'is-tips-code',
                  title: '服务商 + 尺寸 + 比例；也支持 --provider / --size / --ratio',
                }, '/image gpt 2k 16:9'),
                h('span', { className: 'is-tips-note' }, 'Ctrl / ⌘ + Enter 生成'),
              ),
            ),

            h('div', { className: 'is-card is-studio' },
              h('div', { className: 'is-result-head' },
                h('div', { className: 'is-result-top' },
                  h('div', { className: 'is-result-meta' },
                    result
                      ? [
                        h('span', { key: 'p', className: 'is-tag' }, result.providerLabel || result.provider || ''),
                        h('span', { key: 'm', className: 'is-tag' }, result.model),
                        h('span', { key: 's', className: 'is-tag' }, result.size),
                        result.ratio ? h('span', { key: 'r', className: 'is-tag' }, result.ratio) : null,
                        result.quality ? h('span', { key: 'q', className: 'is-tag' }, result.quality) : null,
                        result.outputFormat && result.outputFormat !== 'png'
                          ? h('span', { key: 'fmt', className: 'is-tag' }, result.outputFormat === 'gif' ? 'GIF 动图' : String(result.outputFormat).toUpperCase())
                          : null,
                        h('span', {
                          key: 't',
                          className: 'is-result-time',
                          title: (() => {
                            const genMs = Number.isFinite(result.postMs) ? result.postMs : result.elapsedMs
                            const dlMs = Number.isFinite(Number(result.downloadMs)) ? Number(result.downloadMs) : 0
                            return `生成请求 ${(genMs / 1000).toFixed(1)}s`
                              + (Number.isFinite(result.headersMs) && Number.isFinite(result.bodyMs)
                                ? `（头 ${(result.headersMs / 1000).toFixed(1)}s / 体 ${(result.bodyMs / 1000).toFixed(1)}s）`
                                : '')
                              + ` · 图片取回 ${(dlMs / 1000).toFixed(1)}s`
                              + (result.sourceKind === 'url' && Number.isFinite(result.bytes) && dlMs > 5000
                                ? `（${(result.bytes / 1048576).toFixed(1)}MB${result.downloadMode === 'range' ? ' · 分段并发' : ''}）`
                                : '')
                          })(),
                        }, `生成 ${(((Number.isFinite(result.postMs) ? result.postMs : result.elapsedMs)) / 1000).toFixed(1)}s · 取回 ${((Number.isFinite(Number(result.downloadMs)) ? Number(result.downloadMs) : 0) / 1000).toFixed(1)}s`),
                      ].filter(Boolean)
                      : h('span', {}, '结果'),
                  ),
                  result
                    ? h('div', { className: 'is-result-corner' },
                      resultLayers(result).length > 1 ? h('button', {
                        type: 'button',
                        className: 'is-btn is-btn-sm is-btn-annotate',
                        onClick: () => openLayerEditor(result, 0),
                        title: '查看并编辑拆图层结果',
                      }, '图层编辑') : null,
                      resultLayers(result).length > 1 ? h('button', {
                        type: 'button',
                        className: 'is-btn is-btn-sm is-btn-ghost',
                        onClick: () => setLayerExpanded((value) => !value),
                        title: '展开/收起图层缩略图',
                      }, layerExpanded ? '收起图层' : '展开图层') : null,
                      h('button', {
                        type: 'button',
                        className: 'is-btn is-btn-sm is-btn-annotate',
                        onClick: () => openAnnotateEditor(),
                        disabled: !referenceSupported || result.outputFormat === 'gif',
                        title: !referenceSupported
                          ? referenceDisabledHint
                          : '放大当前图片，用气泡序号标记要修改的位置并生成图生图参考与提示词',
                      }, annotatePinIcon(14), '标注编辑'),
                      h('button', {
                        type: 'button',
                        className: 'is-btn is-btn-sm is-btn-annotate',
                        onClick: () => openMaskEditor(),
                        disabled: !referenceSupported || result.outputFormat === 'gif',
                        title: !referenceSupported
                          ? referenceDisabledHint
                          : '在图上涂出要重绘的区域，生成带透明蒙版的参考图；可扩展画布做扩图',
                      }, maskIcon(14), '局部重绘'),
                    )
                    : null,
                ),
                result
                  ? h('div', { className: 'is-result-actions' },
                    h('button', {
                      className: 'is-btn is-btn-ghost is-btn-sm',
                      onClick: () => setViewerOpen(true),
                      title: '全屏看图',
                      'aria-label': '全屏看图',
                    }, expandIcon(14)),
                    h('button', {
                      className: 'is-btn is-btn-quiet is-btn-sm',
                      onClick: () => deleteImage(result.id),
                      disabled: deletingId !== '',
                      title: '删除这张图',
                    }, deletingId === result.id ? '删除中…' : '删除'),
                    h('a', {
                      className: 'is-btn is-btn-ghost is-btn-sm',
                      href: result.url + '?download=1',
                      download: true,
                      title: '下载原图',
                    }, downloadIcon(14), '下载原图'),
                    h('button', {
                      className: 'is-btn is-btn-quiet is-btn-sm',
                      onClick: copyPath,
                      title: '复制本地路径',
                    }, copied || '复制路径'),
                  )
                  : null,
              ),
              h('div', { className: generating ? 'is-canvas is-loading-canvas' : 'is-canvas' },
                generating
                  ? h('div', { className: 'is-loading', role: 'status', 'aria-live': 'polite' },
                    h(DotField, { key: 'dots' }),
                    h('div', { className: 'is-empty-title' }, elapsed > 0 ? `正在生成 · ${elapsed}s` : '正在生成'),
                    h('div', { className: 'is-empty-text' }, `${active.label} 正在绘制，完成后会自动显示在这里。通常 10–60 秒；复杂提示词、高分辨率或多层合并可能更久（最长 ${layerEditMode === 'merge' && layerEditorOpen ? '15' : '5'} 分钟）。`),
                    h('div', { className: 'is-progress', 'aria-hidden': 'true' },
                      h('div', { className: 'is-progress-bar' }),
                    ),
                  )
                  : result
                    ? [
                      h(DotField, { key: 'static', animated: false }),
                      resultLayers(result).length > 1
                        ? h('div', {
                          key: `layers-${result.id}`,
                          className: 'is-layer-view' + (layerExpanded ? ' is-expanded' : ''),
                          style: imageSize?.w && imageSize?.h
                            ? { '--is-layer-aspect': `${imageSize.w} / ${imageSize.h}` }
                            : undefined,
                        },
                          resultLayers(result).map((layer, layerIndex) => (
                            layerExpanded
                              ? h('div', {
                                key: layer.id || layerIndex,
                                className: 'is-layer-card',
                                style: { zIndex: layerIndex + 1 },
                                title: `${layerLabel(layer, layerIndex)} · 点击编辑`,
                                onClick: (event) => {
                                  event.stopPropagation()
                                  openLayerEditor(result, layerIndex)
                                },
                                onContextMenu: (event) => openImageMenu(event, layer.url, result.prompt, result.seed),
                              },
                                h('span', { className: 'is-layer-badge' }, `${layerIndex + 1}`),
                                h('img', {
                                  src: layer.url,
                                  alt: `图层 ${layerIndex + 1}`,
                                  loading: 'lazy',
                                  decoding: 'async',
                                  draggable: true,
                                }),
                                h('button', {
                                  type: 'button',
                                  className: 'is-layer-delete',
                                  title: '删除这个图层',
                                  'aria-label': '删除这个图层',
                                  onClick: (event) => {
                                    event.stopPropagation()
                                    deleteLayerFromResult(layer.id)
                                  },
                                }, closeIcon(9)),
                              )
                              : h('img', {
                                key: layer.id || layerIndex,
                                src: layer.url,
                                alt: `图层 ${layerIndex + 1}`,
                                decoding: 'async',
                                draggable: true,
                                style: { zIndex: layerIndex + 1 },
                                title: `${layerLabel(layer, layerIndex)} · 点击打开图层编辑`,
                                onDragStart: (event) => {
                                  event.dataTransfer.effectAllowed = 'copy'
                                  event.dataTransfer.setData('text/plain', layer.url)
                                  event.dataTransfer.setData('text/uri-list', layer.url)
                                },
                                onClick: () => openLayerEditor(result, layerIndex),
                                onContextMenu: (event) => openImageMenu(event, layer.url, result.prompt, result.seed),
                                onLoad: layerIndex === 0 ? (event) => setImageSize({
                                  w: event.currentTarget.naturalWidth,
                                  h: event.currentTarget.naturalHeight,
                                }) : undefined,
                              })
                          )),
                        )
                        : h('img', {
                          key: `result-${result.id}`,
                          className: 'is-result-image',
                          src: result.url,
                          alt: result.prompt || '生成的图片',
                          decoding: 'async',
                          draggable: true,
                          title: '点击全屏查看 · 可拖到左侧参考图' + (imageSize ? ` · ${imageSize.w} × ${imageSize.h}` : ''),
                          onDragStart: (event) => {
                            event.dataTransfer.effectAllowed = 'copy'
                            event.dataTransfer.setData('text/plain', result.url)
                            event.dataTransfer.setData('text/uri-list', result.url)
                          },
                          onClick: () => setViewerOpen(true),
                          onContextMenu: (event) => openImageMenu(event, result.url, result.prompt, result.seed),
                          onLoad: (event) => setImageSize({
                            w: event.currentTarget.naturalWidth,
                            h: event.currentTarget.naturalHeight,
                          }),
                        }),
                    ]
                    : [
                      h(DotField, { key: 'static', animated: false }),
                      h('div', { key: 'empty', className: 'is-empty' },
                        h('div', { className: 'is-empty-icon' }, emptyCanvasIcon(26)),
                        h('div', { className: 'is-empty-title' }, '准备开始创作'),
                        h('div', { className: 'is-empty-text' }, '在左侧写下画面描述，或加入参考图。点击「生成图片」后，结果会显示在这里。'),
                        h('div', { className: 'is-empty-tags' },
                          h('span', { className: 'is-empty-tag' }, '文生图'),
                          h('span', { className: 'is-empty-tag' }, '图生图'),
                          h('span', { className: 'is-empty-tag' }, '多参考图'),
                        ),
                      ),
                    ],
              ),
              h('div', { className: 'is-history' },
                h('div', { className: 'is-card-head' },
                  h('div', { className: 'is-history-title-row' },
                    h('h2', { className: 'is-card-title' }, '最近生成'),
                    h('span', { className: 'is-card-hint' }, history.length > 0 ? `${history.length} 张` : '本机保存全部生成记录'),
                  ),
                  h('div', { className: 'is-history-actions' },
                    h('button', {
                      type: 'button',
                      className: 'is-btn is-btn-ghost is-btn-sm',
                      onClick: openOutputDirectory,
                      title: status.outputDir || '打开输出目录',
                    }, '输出目录'),
                    history.length > 0 ? h('button', {
                      type: 'button',
                      className: 'is-btn is-btn-ghost is-btn-sm',
                      onClick: () => {
                        setHistorySelectionMode((value) => !value)
                        setHistorySelectedIds([])
                      },
                    }, historySelectionMode ? '取消选择' : '批量选择') : null,
                    historySelectionMode ? h('button', {
                      type: 'button',
                      className: 'is-btn is-btn-ghost is-btn-sm',
                      onClick: () => {
                        setHistorySelectedIds(historySelectedIds.length === history.length
                          ? []
                          : history.map((item) => item.id))
                      },
                    }, historySelectedIds.length === history.length ? '取消全选' : '全选') : null,
                    historySelectionMode ? h('button', {
                      type: 'button',
                      className: 'is-btn is-btn-danger is-btn-sm',
                      onClick: deleteSelectedHistory,
                      disabled: historySelectedIds.length === 0 || historyDeleting,
                    }, historyDeleting ? '删除中…' : `删除 ${historySelectedIds.length} 张`) : null,
                  ),
                ),
                history.length === 0
                  ? h('div', { className: 'is-history-empty' }, '还没有生成记录。')
                  : h('div', { className: 'is-history-list' + (historySelectionMode ? ' is-selecting' : '') },
                    history.map((item) => h('div', {
                      key: item.id,
                      className: 'is-thumb-wrap',
                    },
                      h('button', {
                        className: 'is-thumb' + (result && result.id === item.id ? ' is-active' : '') + (historySelectedIds.includes(item.id) ? ' is-selected' : ''),
                        title: `${item.providerLabel || item.provider || ''} · ${item.prompt || item.id}`,
                        onClick: () => {
                          if (historySelectionMode) {
                            toggleHistorySelection(item.id)
                            return
                          }
                          setResult(item)
                          setImageSize(null)
                        },
                      },
                        h('img', {
                          src: item.url,
                          alt: item.prompt || '历史图片',
                          loading: 'lazy',
                          decoding: 'async',
                          draggable: true,
                          onDragStart: (event) => {
                            event.dataTransfer.effectAllowed = 'copy'
                            event.dataTransfer.setData('text/plain', item.url)
                            event.dataTransfer.setData('text/uri-list', item.url)
                          },
                        }),
                        h('span', { className: 'is-thumb-time' }, formatTime(item.createdAt)),
                        item.layerCount > 1 ? h('span', { className: 'is-thumb-layers' }, `${item.layerCount} 层`) : null,
                        historySelectionMode ? h('span', { className: 'is-thumb-select', 'aria-hidden': 'true' }, historySelectedIds.includes(item.id) ? '✓' : '') : null,
                      ),
                      !historySelectionMode ? h('button', {
                        className: 'is-thumb-delete',
                        onClick: () => deleteImage(item.id),
                        disabled: deletingId !== '',
                        title: '删除这张图',
                        'aria-label': '删除这张图',
                      }, closeIcon(9)) : null,
                    )),
                  ),
              ),
            ),
          ),
        ),

        layerEditorDialog,
        promptToolsDialog,

        setupOpen && setupProvider ? h('div', {
          className: 'is-modal',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget && !setupBusy) setSetupOpen(false)
          },
        },
          h('div', { className: 'is-modal-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': '生图设置' },
            h('div', { className: 'is-modal-head' },
              h('div', {},
                h('h2', { className: 'is-modal-title' }, '生图设置'),
                h('p', { className: 'is-modal-sub' }, '每个服务商有独立 Key；只保存在本机插件目录，不写入 dsh 的其他配置，也不会回显。'),
              ),
              h('button', {
                className: 'is-close',
                onClick: () => { if (!setupBusy) setSetupOpen(false) },
                'aria-label': '关闭',
              }, closeIcon(14)),
            ),
            h('div', { className: 'is-theme-block' },
              h('div', { className: 'is-label' },
                h('span', {}, '工作台配色'),
                h('span', { className: 'is-count' }, '素雅'),
              ),
              h('div', { className: 'is-theme-grid' },
                STUDIO_THEMES.map((theme) => h('button', {
                  key: theme.id,
                  type: 'button',
                  className: 'is-theme-option' + ((status.theme || 'auto') === theme.id ? ' active' : ''),
                  'aria-pressed': (status.theme || 'auto') === theme.id,
                  title: theme.hint,
                  onClick: () => applyTheme(theme.id),
                },
                  h('span', { className: 'is-theme-swatches' },
                    theme.swatches.map((color, index) => h('span', {
                      key: index,
                      className: 'is-theme-swatch',
                      style: { background: color },
                    })),
                  ),
                  h('span', { className: 'is-theme-name' }, theme.label),
                )),
              ),
            ),
            h('div', { className: 'is-expansion-block' },
              h('div', { className: 'is-label' },
                h('span', {}, '提示词扩写 / 翻译'),
                h('span', { className: 'is-count' },
                  status.promptExpansion && status.promptExpansion.configured
                    ? `已保存 ${status.promptExpansion.masked}`
                    : '未配置',
                ),
              ),
              h('p', { className: 'is-note' },
                '接入任意兼容 OpenAI chat/completions 的大模型；用于把画面描述扩写成结构化提示词，以及中英文提示词互译，不影响生图服务商。',
              ),
              h('div', { className: 'is-field' },
                h('div', { className: 'is-label' }, h('span', {}, '扩写接口 API Key')),
                h('input', {
                  className: 'is-input',
                  type: 'password',
                  autoComplete: 'off',
                  spellCheck: false,
                  value: setupExpansion.apiKey,
                  placeholder: status.promptExpansion && status.promptExpansion.configured ? '留空保持不变；输入新 Key 可替换' : 'sk-...',
                  onChange: (event) => setSetupExpansion({ ...setupExpansion, apiKey: event.target.value }),
                }),
              ),
              h('div', { className: 'is-field' },
                h('div', { className: 'is-label' }, h('span', {}, 'Base URL')),
                h('input', {
                  className: 'is-input',
                  type: 'url',
                  value: setupExpansion.baseUrl,
                  placeholder: 'https://api.openai.com/v1',
                  onChange: (event) => setSetupExpansion({ ...setupExpansion, baseUrl: event.target.value }),
                }),
              ),
              h('div', { className: 'is-fields' },
                h('div', { className: 'is-field' },
                  h('div', { className: 'is-label' }, h('span', {}, '接口路径')),
                  h('input', {
                    className: 'is-input',
                    type: 'text',
                    value: setupExpansion.endpointPath,
                    placeholder: '/chat/completions',
                    onChange: (event) => setSetupExpansion({ ...setupExpansion, endpointPath: event.target.value }),
                  }),
                ),
                h('div', { className: 'is-field' },
                  h('div', { className: 'is-label' }, h('span', {}, '扩写模型')),
                  h('input', {
                    className: 'is-input',
                    type: 'text',
                    value: setupExpansion.model,
                    placeholder: 'gpt-4.1-mini',
                    onChange: (event) => setSetupExpansion({ ...setupExpansion, model: event.target.value }),
                  }),
                ),
              ),
            ),
            h('div', { className: 'is-field' },
              h('div', { className: 'is-label' },
                h('span', {}, '服务商'),
                h('span', { className: 'is-count' }, `${providers.length} 个`),
              ),
              h('select', {
                className: 'is-select is-setup-provider-select',
                value: setupProvider.id,
                onChange: (event) => {
                  if (setupBusy) return
                  const provider = providerById(status, event.target.value)
                  if (!provider) return
                  setSetupProviderId(provider.id)
                  setSetupDraft({
                    apiKey: '',
                    baseUrl: provider.baseUrl || '',
                    endpointPath: provider.endpointPath || provider.endpointDefault || '',
                    model: provider.model || '',
                    size: provider.size || '',
                    ratio: provider.ratio || '',
                    quality: provider.quality || '',
                    schema: provider.schema || (Array.isArray(provider.schemas) ? provider.schemas[0][0] : ''),
                  })
                  setSetupError('')
                  setSniffModels([])
                  setSniffSelected([])
                  setSniffError('')
                },
              }, providers.map((provider) => h('option', {
                key: provider.id,
                value: provider.id,
              }, `${provider.label}${provider.placeholder ? '（接入中）' : ''}`))),
            ),
            setupProvider.placeholder ? h('div', { className: 'is-banner' },
              h('div', { className: 'is-banner-main' },
                h('strong', {}, '接入中'),
                ` ${setupProvider.label} 目前是占位入口，生成与模型嗅探暂未开放。`,
              ),
            ) : null,
            h('div', { style: { height: 14 } }),
            setupSchemas ? h('div', { className: 'is-field' },
              h('div', { className: 'is-label' },
                h('span', {}, '协议 / Payload'),
                h('span', { className: 'is-count' }, setupSchemaLabel),
              ),
              h('select', {
                className: 'is-select',
                value: setupSchema,
                onChange: (event) => {
                  const next = event.target.value
                  let defaults
                  if (setupProvider.id === 'nanobanana') {
                    const model = setupDraft.model || 'gemini-2.5-flash-image'
                    defaults = next === 'openai'
                      ? { endpointPath: '/v1/images/generations', size: '1K', ratio: '1:1', quality: '', model }
                      : { endpointPath: `/v1beta/models/${model}:generateContent`, size: '1K', ratio: '1:1', quality: '', model }
                  } else {
                    defaults = next === 'minimax'
                      ? { size: '2K', ratio: '1:1', quality: '', model: setupDraft.model || 'MiniMax-H3-Image' }
                      : { size: '1K', ratio: '1:1', quality: 'auto', model: setupDraft.model || 'gpt-image-2.5-sunburst' }
                  }
                  setSetupDraft({ ...setupDraft, schema: next, ...defaults })
                },
              }, setupSchemas.map(([id, label]) => h('option', { key: id, value: id }, label))),
              h('p', { className: 'is-note' },
                setupProvider.id === 'nanobanana'
                  ? 'Gemini 原生走 generateContent（imageConfig）；OpenAI 兼容走 /v1/images/generations（model + prompt）。'
                  : '兼容接口按所选协议组包：GPT Image 走 Images generations/edits；MiniMax H3 用 area + aspect_ratio，编辑走 images[].image_url。'),
            ) : null,
            setupProvider.id === 'openai-compatible' ? h('label', { className: 'is-command-toggle' },
              h('input', {
                type: 'checkbox',
                checked: setupDraft.promptToolsEnabled === true,
                onChange: (event) => setSetupDraft({ ...setupDraft, promptToolsEnabled: event.target.checked }),
              }),
              h('span', {}, '启用提示词命令'),
              h('span', { className: 'is-note' }, '勾选后，此兼容接口的提示词框右下角会出现「提示词工具」（-prompt / -delete / -lora）。'),
            ) : null,
            h('div', { className: 'is-field' },
              h('div', { className: 'is-label' },
                h('span', {}, `${setupProvider.label} API Key`),
                setupProvider.configured ? h('span', { className: 'is-count' }, `已保存 ${setupProvider.masked}`) : null,
              ),
              h('input', {
                className: 'is-input',
                type: 'password',
                autoComplete: 'off',
                spellCheck: false,
                value: setupDraft.apiKey,
                placeholder: setupProvider.configured ? '留空保持不变；输入新 Key 可替换' : setupProvider.keyPlaceholder,
                onChange: (event) => setSetupDraft({ ...setupDraft, apiKey: event.target.value }),
              }),
              h('p', { className: 'is-note' }, `${setupProvider.keyHint}。存储位置：${status.storageDir || '~/.dsh/image-studio'}（credentials.json）`),
              setupProvider.id === 'agnes' ? h('div', { className: 'is-key-link' },
                h('a', {
                  className: 'is-btn is-btn-ghost is-btn-sm',
                  href: 'https://platform.agnes-ai.cn/',
                  target: '_blank',
                  rel: 'noopener noreferrer',
                }, '获取 Agnes Key ↗'),
                h('a', {
                  className: 'is-note',
                  href: 'https://platform.agnes-ai.com/',
                  target: '_blank',
                  rel: 'noopener noreferrer',
                }, '国际站'),
              ) : null,
            ),
            h('div', { className: 'is-field' },
              h('div', { className: 'is-label' }, h('span', {}, 'Base URL')),
              h('input', {
                className: 'is-input',
                type: 'url',
                value: setupDraft.baseUrl,
                placeholder: setupProvider.baseUrlDefault,
                onChange: (event) => setSetupDraft({ ...setupDraft, baseUrl: event.target.value }),
              }),
            ),
            h('div', { className: 'is-field' },
              h('div', { className: 'is-label' }, h('span', {}, '接口路径')),
              h('input', {
                className: 'is-input',
                type: 'text',
                value: setupDraft.endpointPath,
                placeholder: setupProvider.endpointDefault,
                onChange: (event) => setSetupDraft({ ...setupDraft, endpointPath: event.target.value }),
              }),
              h('p', { className: 'is-note' }, `默认 ${setupProvider.endpointDefault}；兼容中转可改成自己的路径。`),
            ),
            h('div', { className: 'is-field' },
              h('div', { className: 'is-label' },
                h('span', {}, '默认模型'),
                h('button', {
                  className: 'is-btn is-btn-quiet is-btn-sm',
                  type: 'button',
                  onClick: runModelSniff,
                  disabled: sniffBusy || !setupProvider.configured,
                  title: setupProvider.configured ? '用已保存的 Key 拉取服务商模型列表' : '先保存 Key，再嗅探模型',
                }, sniffBusy ? '嗅探中…' : '嗅探模型'),
              ),
              h('input', {
                className: 'is-input',
                type: 'text',
                value: setupDraft.model,
                placeholder: setupProvider.modelDefault,
                onChange: (event) => setSetupDraft({ ...setupDraft, model: event.target.value }),
              }),
              sniffError === '' ? null : h('p', { className: 'is-error-text' }, sniffError),
              sniffModels.length > 0 ? h('div', { className: 'is-model-sniff' },
                h('div', { className: 'is-model-sniff-head' },
                  h('span', {}, `已勾选 ${sniffSelected.length} / 找到 ${sniffModels.length} 个`),
                  h('span', { className: 'is-model-sniff-hint' }, '只有勾选的会出现在主面板下拉'),
                ),
                h('div', { className: 'is-model-sniff-list' },
                  sniffModels.slice(0, 160).map((item) => {
                    const selected = sniffSelected.includes(item.id)
                    return h('button', {
                      key: item.id,
                      className: 'is-model-chip' + (selected ? ' active' : ''),
                      type: 'button',
                      title: item.id,
                      'aria-pressed': selected,
                      onClick: () => toggleSniffModel(item.id),
                    },
                      h('span', { className: 'is-model-chip-check' }, selected ? '✓' : ''),
                      h('span', { className: 'is-model-chip-name' }, item.id),
                      item.imageLike ? h('span', { className: 'is-model-chip-tag' }, '图像') : null,
                    )
                  }),
                ),
              ) : null,
              h('p', { className: 'is-note' }, '嗅探使用已保存的 Key；改了 Base URL 或 Key 后先保存再嗅探。'),
              sniffModels.length > 0 ? h('p', { className: 'is-note' }, '取消勾选不会删除已有历史；保存后只有勾选的模型会进入主面板下拉。') : null,
            ),
            h('div', { className: 'is-fields' },
              h('div', { className: 'is-field' },
                h('div', { className: 'is-label' }, h('span', {}, '默认尺寸')),
                h('select', {
                  className: 'is-select',
                  value: setupDraft.size,
                  onChange: (event) => setSetupDraft({ ...setupDraft, size: event.target.value }),
                }, setupSizes.map((item) => h('option', { key: item, value: item }, item))),
              ),
              setupRatioSupported ? h('div', { className: 'is-field' },
                h('div', { className: 'is-label' }, h('span', {}, '默认比例')),
                h('select', {
                  className: 'is-select',
                  value: setupDraft.ratio,
                  onChange: (event) => setSetupDraft({ ...setupDraft, ratio: event.target.value }),
                }, (setupProvider.ratios || []).map((item) => h('option', { key: item, value: item }, item))),
              ) : null,
              setupSupportsQuality && setupQualities.length > 0 ? h('div', { className: 'is-field' },
                h('div', { className: 'is-label' }, h('span', {}, '默认质量')),
                h('select', {
                  className: 'is-select',
                  value: setupDraft.quality,
                  onChange: (event) => setSetupDraft({ ...setupDraft, quality: event.target.value }),
                }, setupQualities.map((item) => h('option', { key: item, value: item }, item))),
              ) : null,
            ),
            setupError === '' ? null : h('div', { className: 'is-error-text' }, setupError),
            h('div', { className: 'is-modal-actions' },
              setupProvider.configured
                ? h('button', {
                  className: 'is-btn is-btn-quiet',
                  disabled: setupBusy,
                  onClick: () => saveSetup(true),
                }, '清除 Key')
                : null,
              h('div', { className: 'is-spacer' }),
              h('button', {
                className: 'is-btn is-btn-ghost',
                disabled: setupBusy,
                onClick: () => setSetupOpen(false),
              }, '取消'),
              h('button', {
                className: 'is-btn is-btn-primary',
                disabled: setupBusy,
                onClick: () => saveSetup(false),
              }, setupBusy ? '保存中…' : '保存'),
            ),
          ),
        ) : null,

        mediaPreview ? h('div', {
          className: 'is-gallery-layer is-preview-layer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '大图预览',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) setMediaPreview(null)
          },
        },
          h('div', { className: 'is-preview-modal' },
            h('div', { className: 'is-gallery-head' },
              h('div', {},
                h('div', { className: 'is-gallery-title' }, mediaPreview.item.title || '预览'),
                h('div', { className: 'is-gallery-sub' },
                  mediaPreview.kind === 'prompt'
                    ? (mediaPreview.item.description || '提示词示例图')
                    : (mediaPreview.item.category || '参考图')),
              ),
              mediaPreview.kind === 'prompt' ? (() => {
                const props = favoriteProps(mediaPreview.source, mediaPreview.item, mediaPreview.page)
                return props ? h(PromptFavoriteButton, props) : null
              })() : null,
              h('button', {
                className: 'is-camera-close',
                onClick: () => setMediaPreview(null),
                'aria-label': '关闭预览',
              }, closeIcon(14)),
            ),
            h('div', { className: 'is-preview-body' },
              h(mediaPreview.kind === 'prompt' ? PublicPromptImage : 'img', {
                src: mediaPreview.kind === 'prompt' && !mediaPreview.item.image ? '' : previewUrlOf(mediaPreview),
                alt: mediaPreview.item.title || '预览图',
              }),
              h('div', { className: 'is-preview-side' },
                mediaPreview.kind === 'prompt'
                  ? h('pre', { className: 'is-preview-prompt' }, mediaPreview.item.prompt || '')
                  : h('div', { className: 'is-preview-variants' },
                    (() => {
                      const variants = Array.isArray(mediaPreview.item.variants) ? mediaPreview.item.variants : []
                      if (variants.length <= 1) return h('div', { className: 'is-preview-note' }, '这张图会作为参考图参与生图。')
                      const index = Math.max(0, Math.min(mediaPreview.variantIndex || 0, variants.length - 1))
                      return [
                        h('div', { className: 'is-preview-note' }, `共 ${variants.length} 个角度：${variants[index].angle || `第 ${index + 1} 个`}`),
                        h('div', { className: 'is-preview-variant-actions' },
                          h('button', {
                            className: 'is-btn is-btn-ghost is-btn-sm',
                            disabled: index <= 0,
                            onClick: () => setMediaPreview({ ...mediaPreview, variantIndex: index - 1 }),
                          }, '‹ 上一个'),
                          h('span', { className: 'is-preview-variant-count' }, `${index + 1} / ${variants.length}`),
                          h('button', {
                            className: 'is-btn is-btn-ghost is-btn-sm',
                            disabled: index >= variants.length - 1,
                            onClick: () => setMediaPreview({ ...mediaPreview, variantIndex: index + 1 }),
                          }, '下一个 ›'),
                        ),
                      ]
                    })(),
                  ),
                galleryStatus !== '' ? h('div', { className: 'is-preview-status' }, galleryStatus) : null,
                h('div', { className: 'is-preview-actions' },
                  mediaPreview.kind === 'prompt'
                    ? [
                      h('button', {
                        key: 'copy',
                        className: 'is-btn is-btn-ghost',
                        onClick: () => copyPromptFromLibrary(mediaPreview.item),
                      }, promptCopiedId === mediaPreview.item.id ? '已复制' : '复制提示词'),
                      h('button', {
                        key: 'fill',
                        className: 'is-btn is-btn-primary',
                        onClick: () => fillPromptFromLibrary(mediaPreview.item),
                      }, '填入提示词'),
                    ]
                    : [
                      h('button', {
                        key: 'add',
                        className: 'is-btn is-btn-primary',
                        title: references.length >= maxReferences ? `参考图已满（${maxReferences} 张）` : '加入参考图',
                        onClick: () => addGalleryImage(previewVariant(mediaPreview)),
                      }, galleryBusyId === mediaPreview.item.id ? '读取中…' : (galleryAdded[mediaPreview.item.id] ? '已加入参考图' : '加入参考图')),
                    ],
                  h('button', {
                    key: 'download',
                    className: 'is-btn is-btn-ghost',
                    disabled: mediaPreview.kind === 'prompt' && !mediaPreview.item.image,
                    onClick: downloadPreviewImage,
                  }, '下载图片'),
                  mediaPreview.kind === 'prompt' && mediaPreview.item.pageUrl
                    ? h('a', {
                      key: 'page',
                      className: 'is-btn is-btn-quiet',
                      href: mediaPreview.item.pageUrl,
                      target: '_blank',
                      rel: 'noopener noreferrer',
                    }, '原页')
                    : null,
                ),
              ),
            ),
          ),
        ) : null,

        promptLibOpen ? h('div', {
          className: 'is-gallery-layer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '提示词库',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) setPromptLibOpen(false)
          },
        },
          h('div', { className: 'is-gallery-modal is-prompt-modal' },
            h('div', { className: 'is-gallery-head' },
              h('div', {},
                h('div', { className: 'is-gallery-title' }, '提示词库'),
                h('div', { className: 'is-gallery-sub' }, '选来源和筛选条件，复制提示词或直接填入输入框 · 本机增量缓存，点开即存'),
              ),
              h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
                cacheInfo
                  ? h('span', {
                    className: 'is-cache-pill',
                    title: `缩略图 ${cacheInfo.thumbCount || 0} 张（${formatBytesCompact(cacheInfo.thumbBytes)}）· 原图 ${cacheInfo.fullCount || 0} 张（${formatBytesCompact(cacheInfo.fullBytes)}）· 索引 ${formatBytesCompact(cacheInfo.metaBytes)}`,
                  }, `缓存 ${formatBytesCompact(cacheInfo.totalBytes)}`)
                  : null,
                h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-ghost is-btn-sm',
                  onClick: () => loadPrompts(promptSource, promptPage, promptFilter, promptQuery, true),
                  disabled: promptFavoriteOnly || promptLoading || promptRefreshing,
                  'aria-busy': promptRefreshing,
                  title: '向源站增量检查是否有新提示词',
                }, promptRefreshing ? '检查中…' : '检查更新'),
                cacheInfo && cacheInfo.blobBytes > 0
                  ? h('button', {
                    type: 'button',
                    className: 'is-btn is-btn-quiet is-btn-sm',
                    onClick: clearImageCache,
                    disabled: cacheBusy,
                    title: '清理已缓存的提示词与图库图片（保留轻量索引）',
                  }, cacheBusy ? '清理中…' : '清图片缓存')
                  : null,
                h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-ghost is-btn-sm',
                  onClick: () => openOfflineDialog('prompts'),
                  title: '导入资源：手绘风格库或本地资源包',
                }, '导入资源'),
                h('button', {
                  className: 'is-camera-close',
                  onClick: () => setPromptLibOpen(false),
                  'aria-label': '关闭提示词库',
                }, closeIcon(14)),
              ),
            ),
            h('div', { className: 'is-gallery-tabs' },
              (promptSources.length > 0
                ? promptSources
                : publicPromptSources).map((entry) => {
                const id = typeof entry === 'string' ? entry : entry.id
                const label = typeof entry === 'string' ? entry : entry.label
                return h('button', {
                  key: id,
                  type: 'button',
                  className: 'is-gallery-tab' + (!promptFavoriteOnly && promptSource === id ? ' active' : ''),
                  onClick: () => switchPromptSource(id),
                  title: entry && entry.offline ? `资源包 · ${entry.itemCount || 0} 条` : undefined,
                }, label)
              }),
              h(PromptFavoriteButton, {
                active: promptFavoriteOnly, label: '仅看收藏', onClick: () => setPromptFavoriteOnly(!promptFavoriteOnly),
              }),
              h('input', {
                className: 'is-input is-gallery-search',
                placeholder: '搜索提示词 / 关键词…',
                value: promptQuery,
                onChange: (event) => setPromptQuery(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') submitPromptSearch()
                },
                'aria-label': '搜索提示词',
              }),
              h('button', { className: 'is-btn is-btn-ghost is-btn-sm', onClick: submitPromptSearch, disabled: promptLoading }, '搜索'),
            ),
            (() => {
              if (promptFavoriteOnly) return null
              const isComfyui = promptSource === 'comfyui'
              const isHandraw = promptSource === 'handraw'
              const sectioned = (promptSource.startsWith('offline:') || isComfyui || isHandraw) && promptFilters.sections.length > 1
              const rows = []
              if (sectioned) {
                const rawSectionKey = promptFilter.section
                const sectionKey = isComfyui
                  ? ({ styles: 'base', emotions: 'moodboard', '风格': 'base', '情绪卡': 'moodboard' }[rawSectionKey] || rawSectionKey)
                  : rawSectionKey
                const sectionItems = isComfyui ? [] : (promptComposer[sectionKey] || []).filter((item) => item.section === sectionKey)
                const categoryValues = [...new Set(sectionItems.map((item) => String(item.category || '').trim()).filter(Boolean))]
                const categoryOptions = [['', '全部'], ...categoryValues.map((value) => [value, value])]
                const styleMap = new Map()
                if (!isComfyui && sectionKey === 'styles') {
                  for (const item of sectionItems) {
                    for (const code of item.styles || []) styleMap.set(code, item.category || code)
                  }
                }
                const styleOptions = [['', '全部'], ...[...styleMap.entries()]]
                rows.push(['分区', 'section', promptFilters.sections])
                if (isComfyui) {
                  if (sectionKey === 'base' || sectionKey === 'moodboard') {
                    rows.push(['分类', 'category', promptFilters.categories])
                  }
                } else if (sectionKey === 'styles') rows.push(['风格', 'style', styleOptions])
                else if (sectionKey === 'layouts' || sectionKey === 'colors') rows.push(['分类', 'category', categoryOptions])
              } else {
                rows.push(
                  ['模型', 'model', promptFilters.models],
                  ['分类', 'category', promptFilters.categories],
                  ['风格', 'style', promptFilters.styles],
                  ['类型', 'type', promptFilters.types],
                  ['场景', 'scene', promptFilters.scenes],
                )
              }
              const visibleRows = rows.filter(([, , options]) => Array.isArray(options) && options.length > 1)
              if (visibleRows.length === 0) return null
              return h('div', { className: 'is-prompt-filters' },
                visibleRows.map(([label, key, options]) => h('div', { className: 'is-prompt-filter-row', key },
                  h('span', { className: 'is-prompt-filter-label' }, label),
                  key === 'styleSet'
                    ? h('select', {
                      className: 'is-select is-prompt-style-set',
                      value: promptFilter.styleSet || '',
                      onChange: (event) => applyPromptFilter('styleSet', event.target.value),
                      'aria-label': '风格类型',
                    }, options.map((entry) => {
                      const value = Array.isArray(entry) ? entry[0] : entry
                      const text = Array.isArray(entry) ? entry[1] : entry
                      return h('option', { key: `${key}-${value || 'all'}`, value }, text)
                    }))
                    : options.map((entry) => {
                      const value = Array.isArray(entry) ? entry[0] : entry
                      const rawText = Array.isArray(entry) ? entry[1] : entry
                      const text = key === 'section'
                        ? (isComfyui
                          ? rawText
                          : ({ styles: '风格', layouts: '版式', colors: '配色', emotions: '情绪卡' }[rawText] || rawText))
                        : rawText
                      return h('button', {
                        key: `${key}-${value || 'all'}`,
                        type: 'button',
                        className: 'is-prompt-chip' + (promptFilter[key] === value ? ' active' : ''),
                        onClick: () => applyPromptFilter(key, value),
                      }, text)
                    }),
                )),
              )
            })(),
            !promptFavoriteOnly && promptError !== '' ? h('div', { className: 'is-banner error' },
              h('div', { className: 'is-banner-main' }, promptError),
              h('button', { className: 'is-btn is-btn-ghost is-btn-sm', onClick: () => loadPrompts(promptSource, promptPage, promptFilter, promptQuery) }, '重试'),
            ) : null,
            !promptFavoriteOnly && promptLoading ? h('div', { className: 'is-gallery-empty' }, '正在读取提示词…') : null,
            promptFavoriteOnly && promptFavoriteItems.length === 0
              ? h('div', { className: 'is-gallery-empty' }, promptFavorites.length ? '收藏所在的缓存页不可用，请重新访问来源页面' : '还没有收藏的公开案例') : null,
            !promptFavoriteOnly && !promptLoading && promptError === '' && promptItems.length === 0
              ? (promptSource === 'comfyui'
                ? h('div', { className: 'is-prompt-empty' },
                  h('div', { className: 'is-prompt-empty-title' }, 'ComfyUI 资源包未导入'),
                  h('div', { className: 'is-prompt-empty-text' }, '在「导入资源」中下载或导入 ComfyUI 提示词包，导入后会在这里直接显示风格和情绪卡。'),
                  h('button', { className: 'is-btn is-btn-primary is-btn-sm', onClick: () => openOfflineDialog('prompts', 'comfyui') }, '导入资源'))
                : promptSource === 'handraw'
                  ? h('div', { className: 'is-prompt-empty' },
                    h('div', { className: 'is-prompt-empty-title' }, '手绘风格库资源包未导入'),
                    h('div', { className: 'is-prompt-empty-text' }, '在「导入资源」中从 GitHub 下载手绘风格库资源包，导入后会在这里显示风格、版式和配色提示词。'),
                    h('button', { className: 'is-btn is-btn-primary is-btn-sm', onClick: () => openOfflineDialog('prompts', 'handraw') }, '导入资源'))
                  : h('div', { className: 'is-gallery-empty' }, '没有匹配的提示词'))
              : null,
            (() => {
              const composerReady = !promptFavoriteOnly && (promptSource.startsWith('offline:') || promptSource === 'handraw')
                && promptComposer.styles.length > 0
                && promptComposer.layouts.length > 0
                && promptComposer.colors.length > 0
              if (!composerReady) return null
              const composed = composedPromptText()
              const fields = [
                ['风格', 'styles', 'style'],
                ['版式', 'layouts', 'layout'],
                ['配色', 'colors', 'color'],
              ]
              const selectedChips = fields.map(([label, listKey, selectKey], index) => {
                const item = promptComposer[listKey].find((entry) => entry.id === composerSelection[selectKey])
                return item ? { label, listKey, selectKey, item, index: index + 1 } : null
              }).filter(Boolean)
              return h('div', { className: 'is-prompt-composer', ref: composerRef },
                h('div', { className: 'is-prompt-composer-head' },
                  h('div', {},
                    h('div', { className: 'is-prompt-composer-title' }, '组合提示词'),
                    h('div', { className: 'is-prompt-composer-sub' }, '点击卡片「组合」加入，点 × 移除'),
                  ),
                  h('button', {
                    type: 'button',
                    className: 'is-btn is-btn-primary is-btn-sm',
                    disabled: composed === '',
                    onClick: fillComposedPrompt,
                  }, '填入组合提示词'),
                ),
                h('div', { className: 'is-prompt-composer-chips' },
                  selectedChips.length === 0
                    ? h('span', { className: 'is-prompt-composer-empty' }, '点击卡片上的「组合」加入风格、版式或配色。')
                    : selectedChips.map(({ label, listKey, selectKey, item, index }) => h('span', {
                      className: `is-prompt-composer-chip is-${listKey}`,
                      key: selectKey,
                      title: `${label}：${item.title || item.id}`,
                    },
                      h('span', { className: 'is-prompt-composer-chip-index' }, String(index)),
                      h('span', { className: 'is-prompt-composer-chip-name' }, `${label} · ${item.title || item.id}`),
                      h('button', {
                        type: 'button',
                        className: 'is-prompt-composer-chip-x',
                        'aria-label': `移除${label}`,
                        onClick: (event) => {
                          event.stopPropagation()
                          setComposerSelection((current) => ({ ...current, [selectKey]: '' }))
                        },
                      }, closeIcon(7)),
                    )),
                ),
              )
            })(),
            h('div', { className: promptSource === 'comfyui' ? 'is-prompt-grid is-comfyui-grid' : 'is-prompt-grid' },
              (promptFavoriteOnly ? promptFavoriteItems : promptItems.map((item) => ({ item, source: promptSource, page: activePublicPromptPage })))
                .map(({ item, source, page }) => h('div', {
                className: 'is-plib-card',
                key: source + ':' + item.id,
                onClick: () => {
                  setGalleryStatus('')
                  setMediaPreview({ kind: 'prompt', item, source, page })
                },
                title: '点击查看大图和完整提示词',
              },
                h(PublicPromptImage, {
                  src: item.image ? previewUrlOf({ kind: 'prompt', item, source }) : '',
                  alt: item.title || '提示词示例',
                  loading: 'lazy',
                  decoding: 'async',
                }),
                (() => {
                  const props = favoriteProps(source, item, page)
                  return props ? h(PromptFavoriteButton, { ...props, card: true, photo: false }) : null
                })(),
                h('div', { className: 'is-plib-body' },
                  h('div', { className: 'is-plib-name', title: item.title }, item.title || item.description || '未命名'),
                  h('div', { className: 'is-plib-desc', title: item.prompt }, item.description || item.prompt || ''),
                  h('div', { className: 'is-plib-actions' },
                    h('button', {
                      className: 'is-btn is-btn-ghost is-btn-sm',
                      onClick: (event) => {
                        event.stopPropagation()
                        copyPromptFromLibrary(item)
                      },
                    }, promptCopiedId === item.id ? '已复制' : '复制'),
                    item.section === 'styles' || item.section === 'layouts' || item.section === 'colors'
                      ? h('button', {
                        className: 'is-btn is-btn-ghost is-btn-sm',
                        onClick: (event) => {
                          event.stopPropagation()
                          selectComposerItem(item)
                        },
                      }, '组合')
                      : null,
                    h('button', {
                      className: 'is-btn is-btn-primary is-btn-sm',
                      onClick: (event) => {
                        event.stopPropagation()
                        fillPromptFromLibrary(item)
                      },
                    }, '填入'),
                    item.pageUrl
                      ? h('a', {
                        className: 'is-btn is-btn-quiet is-btn-sm',
                        href: item.pageUrl,
                        target: '_blank',
                        rel: 'noopener noreferrer',
                        onClick: (event) => event.stopPropagation(),
                      }, '原页')
                      : null,
                  ),
                ),
              )),
            ),
            promptFavoriteOnly ? h('div', { className: 'is-gallery-foot' }, `已收藏 ${promptFavorites.length} 项 · 可查看 ${promptFavoriteItems.length} 项`)
              : h('div', { className: 'is-gallery-foot' },
              h('span', {}, `第 ${promptPage} / ${promptTotalPages} 页 · 本页 ${promptItems.length} 条`),
              h('button', {
                className: 'is-btn is-btn-ghost is-btn-sm',
                onClick: () => gotoPromptPage(promptPage - 1),
                disabled: promptLoading || promptPage <= 1,
              }, '上一页'),
              h('button', {
                className: 'is-btn is-btn-ghost is-btn-sm',
                onClick: () => gotoPromptPage(promptPage + 1),
                disabled: promptLoading || promptPage >= promptTotalPages,
              }, '下一页'),
              (() => {
                const info = promptSources.find((entry) => entry.id === promptSource)
                const home = info && info.home
                  ? info.home
                  : (promptSource === 'canghe'
                    ? 'https://gpt-image2.canghe.ai/#gallery'
                    : promptSource === 'upma'
                      ? 'https://www.upma.cn/image-prompts'
                      : promptSource === 'navxd' ? 'https://navxd.com/prompt-template-library?cat=image' : '')
                return h('div', { className: 'is-gallery-credit' },
                  info && info.author
                    ? h('span', {}, '感谢 ', h('a', {
                      href: info.authorUrl || home,
                      target: '_blank',
                      rel: 'noopener noreferrer',
                    }, info.author), ' 大佬提供')
                    : null,
                  home === '' ? null : h('a', {
                    className: 'is-btn is-btn-quiet is-btn-sm',
                    href: home,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                  }, '在浏览器打开'),
                )
              })(),
            ),
          ),
        ) : null,

        galleryOpen ? h('div', {
          className: 'is-gallery-layer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '参考图库',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) setGalleryOpen(false)
          },
        },
          h('div', { className: 'is-gallery-modal' },
            h('div', { className: 'is-gallery-head' },
              h('div', {},
                h('div', { className: 'is-gallery-title' }, '参考图库'),
                h('div', { className: 'is-gallery-sub' }, '未点开仅缓存轻量缩略图，点开/加入才缓存高清原图 · 版权归原作者'),
                galleryStatus !== '' ? h('div', { className: 'is-gallery-status' }, galleryStatus) : null,
              ),
              h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
                cacheInfo
                  ? h('span', {
                    className: 'is-cache-pill',
                    title: `缩略图 ${cacheInfo.thumbCount || 0} 张（${formatBytesCompact(cacheInfo.thumbBytes)}）· 原图 ${cacheInfo.fullCount || 0} 张（${formatBytesCompact(cacheInfo.fullBytes)}）· 索引 ${formatBytesCompact(cacheInfo.metaBytes)}`,
                  }, `缓存 ${formatBytesCompact(cacheInfo.totalBytes)}`)
                  : null,
                galleryOffline ? null : h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-ghost is-btn-sm',
                  onClick: () => loadGallery(galleryLibrary, true),
                  disabled: galleryLoading,
                  title: '通过 ETag 向源站增量检查新图',
                }, '检查更新'),
                cacheInfo && cacheInfo.blobBytes > 0
                  ? h('button', {
                    type: 'button',
                    className: 'is-btn is-btn-quiet is-btn-sm',
                    onClick: clearImageCache,
                    disabled: cacheBusy,
                    title: '清理已缓存的图库与提示词图片（保留轻量索引）',
                  }, cacheBusy ? '清理中…' : '清图片缓存')
                  : null,
                h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-ghost is-btn-sm',
                  onClick: () => openOfflineDialog('gallery'),
                  title: '导入本地爬取的参考图资源包',
                }, '导入资源'),
                h('button', {
                  className: 'is-camera-close',
                  onClick: () => setGalleryOpen(false),
                  'aria-label': '关闭图库',
                }, closeIcon(14)),
              ),
            ),
            h('div', { className: 'is-gallery-tabs' },
              (galleryLibraries.length > 0
                ? galleryLibraries
                : [{ id: 'pose', label: '姿势' }, { id: 'costume', label: '服装' }, { id: 'portrait', label: '人像' }]).map((entry) => {
                const id = typeof entry === 'string' ? entry : entry.id
                const label = typeof entry === 'string' ? entry : entry.label
                return h('button', {
                  key: id,
                  type: 'button',
                  className: 'is-gallery-tab' + (galleryLibrary === id ? ' active' : ''),
                  onClick: () => loadGallery(id),
                  title: entry && entry.offline ? `资源包 · ${entry.itemCount || 0} 条` : undefined,
                }, label)
              }),
              h('input', {
                className: 'is-input is-gallery-search',
                placeholder: '搜索姿势 / 服装 / 发型…',
                value: galleryQuery,
                onChange: (event) => {
                  setGalleryQuery(event.target.value)
                  setGalleryLimit(60)
                },
                'aria-label': '搜索图库',
              }),
            ),
            galleryError !== '' ? h('div', { className: 'is-banner error' },
              h('div', { className: 'is-banner-main' }, galleryError),
              h('button', { className: 'is-btn is-btn-ghost is-btn-sm', onClick: () => loadGallery(galleryLibrary) }, '重试'),
            ) : null,
            galleryLoading ? h('div', { className: 'is-gallery-empty' }, '正在读取图库索引…') : null,
            !galleryLoading && galleryError === '' && galleryVisible.length === 0
              ? h('div', { className: 'is-gallery-empty' }, '没有匹配的图片')
              : null,
            h('div', { className: 'is-gallery-grid' },
              galleryVisible.slice(0, galleryLimit).map((item) => h('div', {
                key: item.id,
                role: 'button',
                tabIndex: 0,
                className: 'is-gallery-card'
                  + (galleryAdded[item.id] ? ' is-added' : '')
                  + (galleryBusyId === item.id ? ' is-busy' : ''),
                onClick: () => {
                  setGalleryStatus('')
                  setMediaPreview({ kind: 'reference', item, variantIndex: 0 })
                },
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    setMediaPreview({ kind: 'reference', item, variantIndex: 0 })
                  }
                },
                title: `${item.title}${item.category === '' ? '' : ` · ${item.category}`}（点击查看大图）`,
              },
                h('img', {
                  src: `${API}/gallery/image?path=${encodeURIComponent(item.thumb)}`,
                  alt: item.title,
                  loading: 'lazy',
                  decoding: 'async',
                }),
                Array.isArray(item.variants) && item.variants.length > 1
                  ? h('span', { className: 'is-gallery-badge' }, `${item.variants.length} 角度`)
                  : (galleryAdded[item.id] ? h('span', { className: 'is-gallery-badge' }, '已加入') : null),
                h('button', {
                  type: 'button',
                  className: 'is-gallery-add',
                  title: '直接加入参考图',
                  onClick: (event) => {
                    event.stopPropagation()
                    try {
                      setGalleryStatus('')
                      addGalleryImage(item)
                    } catch (failure) {
                      const reason = failure instanceof Error ? failure.message : String(failure)
                      setGalleryStatus(`点击处理失败：${reason}`)
                      setReferenceNotice({ kind: 'error', text: `点击处理失败：${reason}` })
                    }
                  },
                }, plusIcon(12)),
                galleryBusyId === item.id ? h('span', { className: 'is-gallery-badge' }, '读取中…') : null,
                h('span', { className: 'is-gallery-meta' },
                  h('span', { className: 'is-gallery-name' }, item.title),
                  item.category === '' ? null : h('span', { className: 'is-gallery-cat' }, item.category),
                ),
              )),
            ),
            h('div', { className: 'is-gallery-foot' },
              h('span', {}, `共 ${galleryVisible.length} 张${galleryHiddenCount > 0 ? `（已隐藏 ${galleryHiddenCount} 条敏感内容）` : ''} · 已显示 ${Math.min(galleryLimit, galleryVisible.length)}`),
              galleryLimit < galleryVisible.length
                ? h('button', { className: 'is-btn is-btn-ghost is-btn-sm', onClick: () => setGalleryLimit((current) => current + 120) }, '加载更多')
                : null,
              h('button', {
                className: 'is-btn is-btn-ghost is-btn-sm' + (sfwOnly ? ' is-toggle-on' : ''),
                onClick: () => setSfwOnly((current) => !current),
                title: '开启后隐藏姿势「性感系」与服装「内衣/性感/泳装」分类',
              }, sfwOnly ? 'SFW 开' : 'SFW 关'),
              galleryOffline ? null : h('a', {
                className: 'is-btn is-btn-quiet is-btn-sm',
                href: 'https://ai-pose-gallery.anhao.app/',
                target: '_blank',
                rel: 'noopener noreferrer',
              }, '在浏览器打开'),
              galleryOffline ? null : h('a', {
                className: 'is-btn is-btn-quiet is-btn-sm is-github-link',
                href: 'https://github.com/anhao/ai-pose-gallery-zh',
                target: '_blank',
                rel: 'noopener noreferrer',
                title: '源项目 GitHub：anhao/ai-pose-gallery-zh',
              }, githubIcon(14)),
            ),
          ),
        ) : null,

        offlineOpen ? h('div', {
          className: 'is-gallery-layer is-offline-layer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '导入资源',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) setOfflineOpen(false)
          },
        },
          h('div', { className: 'is-gallery-modal is-offline-modal' },
            h('div', { className: 'is-gallery-head' },
              h('div', {},
                h('div', { className: 'is-gallery-title' }, '导入资源'),
                h('div', { className: 'is-gallery-sub' }, '从 GitHub 拉取资源包，或导入本地资源；插件默认不捆绑资源包'),
              ),
              h('button', {
                className: 'is-camera-close',
                onClick: () => setOfflineOpen(false),
                'aria-label': '关闭导入资源',
              }, closeIcon(14)),
            ),
            h('div', { className: 'is-gallery-tabs' },
              [['prompts', '提示词库'], ['gallery', '参考图库']].map(([id, label]) => h('button', {
                key: id,
                type: 'button',
                className: 'is-gallery-tab' + (offlineKind === id ? ' active' : ''),
                onClick: () => {
                  setOfflineKind(id)
                  setOfflineMode(id === 'gallery' ? 'package' : 'github')
                  setOfflineGithubUrl(id === 'gallery' ? '' : HANDRAW_PACK_URL)
                  setOfflineNotice({ kind: '', text: '' })
                },
              }, `${label} · ${(offlinePacks[id] || []).length} 个包`)),
            ),
            offlineNotice.text !== ''
              ? h('div', { className: `is-banner ${offlineNotice.kind === 'error' ? 'error' : ''}` }, offlineNotice.text)
              : null,
            h('div', { className: 'is-offline-body' },
              h('div', { className: 'is-offline-section' },
                h('div', { className: 'is-offline-section-title' }, `已导入的${offlineKind === 'prompts' ? '提示词' : '参考图'}资源包`),
                (offlinePacks[offlineKind] || []).length === 0
                  ? h('div', { className: 'is-offline-empty' }, '还没有资源包。可以从 GitHub 拉取，或导入本地资源包。')
                  : (offlinePacks[offlineKind] || []).map((pack) => h('div', { key: pack.id, className: 'is-offline-pack' },
                    h('div', { className: 'is-offline-pack-main' },
                      h('div', { className: 'is-offline-pack-name' }, pack.label || pack.id),
                      h('div', { className: 'is-offline-pack-meta' }, `${pack.itemCount || 0} 条${pack.author ? ` · ${pack.author}` : ''}${pack.home ? ` · ${pack.home}` : ''}`),
                    ),
                    h('button', {
                      type: 'button',
                      className: 'is-btn is-btn-quiet is-btn-sm',
                      disabled: offlineBusy,
                      onClick: () => removeOfflinePackById(pack.id),
                    }, '删除'),
                  )),
              ),
              h('div', { className: 'is-offline-section' },
                h('div', { className: 'is-offline-section-title' }, '导入新资源'),
                h('div', { className: 'is-offline-mode-tabs' },
                  (offlineKind === 'prompts'
                    ? [['github', '从 GitHub 拉取'], ['package', '导入资源包']]
                    : [['package', '导入资源包']]).map(([mode, label]) => h('button', {
                    key: mode,
                    type: 'button',
                    className: 'is-offline-mode-tab' + (offlineMode === mode ? ' active' : ''),
                    onClick: () => {
                      setOfflineMode(mode)
                      setOfflineNotice({ kind: '', text: '' })
                    },
                  }, label)),
                ),
                offlineMode === 'github'
                  ? h('form', { className: 'is-offline-form', onSubmit: submitGithubPull },
                    h('div', { className: 'is-offline-quick' },
                      h('button', {
                        type: 'button',
                        className: 'is-btn is-btn-quiet is-btn-sm',
                        onClick: () => setOfflineGithubUrl(HANDRAW_PACK_URL),
                      }, '手绘风格库'),
                      h('button', {
                        type: 'button',
                        className: 'is-btn is-btn-quiet is-btn-sm',
                        onClick: () => setOfflineGithubUrl(COMFYUI_PACK_URL),
                      }, 'ComfyUI 提示词库'),
                    ),
                    h('label', { className: 'is-field' },
                      h('span', { className: 'is-field-label' }, '资源包地址'),
                      h('input', {
                        className: 'is-input',
                        value: offlineGithubUrl,
                        onChange: (event) => setOfflineGithubUrl(event.target.value),
                        placeholder: 'https://github.com/.../资源包.zip',
                      }),
                    ),
                    h('div', { className: 'is-offline-attribution' },
                      'ComfyUI GitHub 下载：',
                      h('a', { href: COMFYUI_PACK_URL, target: '_blank', rel: 'noreferrer' }, 'comfyui-pack-v2.zip'),
                      ' · 原作者：',
                      h('a', { href: 'https://pan.quark.cn/s/8e9f47e61174', target: '_blank', rel: 'noreferrer' }, '黑鹤（夸克网盘）'),
                      h('br'),
                      '手绘风格库原作者：',
                      h('a', { href: 'https://github.com/yang0/handraw-style', target: '_blank', rel: 'noreferrer' }, 'yang0/handraw-style'),
                    ),
                    h('button', {
                      type: 'submit',
                      className: 'is-btn is-btn-primary is-btn-sm',
                      disabled: offlineBusy,
                    }, offlineBusy ? '拉取中…' : '拉取资源包'),
                  )
                  : h('form', { className: 'is-offline-form', onSubmit: submitOfflineImport },
                h('label', { className: 'is-field' },
                  h('span', { className: 'is-field-label' }, '清单路径'),
                  h('input', {
                    className: 'is-input',
                    value: offlineManifestPath,
                    onChange: (event) => setOfflineManifestPath(event.target.value),
                    placeholder: 'D:\\爬取资源\\manifest.json，或包含 manifest.json 的目录',
                  }),
                ),
                h('label', { className: 'is-field' },
                  h('span', { className: 'is-field-label' }, '图片根目录（可选）'),
                  h('input', {
                    className: 'is-input',
                    value: offlineBaseDir,
                    onChange: (event) => setOfflineBaseDir(event.target.value),
                    placeholder: '默认使用清单文件所在目录',
                  }),
                ),
                h('button', {
                  type: 'submit',
                  className: 'is-btn is-btn-primary is-btn-sm',
                  disabled: offlineBusy,
                }, offlineBusy ? '导入中…' : '导入资源包'),
                  ),
              ),
              h('div', { className: 'is-offline-note' },
                h('div', {}, '资源清单：{ "id": "my-pack", "label": "我的资源", "author": "原作者", "authorUrl": "https://github.com/...", "home": "https://来源", "items": [...] }'),
                h('div', {}, '提示词条目：id、prompt、image 必填；section、title、category、styles、scenes 可选。'),
                h('div', {}, '参考图条目：id、thumb 或 full 必填；title、category、group、tags 可选，也支持中文键名。'),
                h('div', {}, '图片路径相对于清单目录，且必须位于该目录内；单包最多 20000 条，单图最大 32MB。'),
                h('div', {}, '开发者接口：POST /image-studio/offline/import · POST /image-studio/offline/pull · GET /image-studio/offline/packs · POST /image-studio/offline/remove。'),
              ),
            ),
          ),
        ) : null,

        storyboardOpen ? h('div', {
          className: 'is-gallery-layer is-storyboard-layer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '漫剧生图',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) setStoryboardOpen(false)
          },
        },
          h('div', { className: 'is-gallery-modal is-storyboard-modal' },
            h('div', { className: 'is-gallery-head' },
              h('div', {},
                h('div', { className: 'is-gallery-title' }, '漫剧生图'),
                h('div', { className: 'is-gallery-sub' }, '分镜、全景与工具提示词 · 点击「加入提示词」直接写入画面描述'),
              ),
              h('button', {
                className: 'is-camera-close',
                onClick: () => setStoryboardOpen(false),
                'aria-label': '关闭漫剧生图',
              }, closeIcon(14)),
            ),
            h('div', { className: 'is-storyboard-body' },
              storyboardLoading
                ? h('div', { className: 'is-gallery-empty' }, '正在读取提示词…')
                : storyboardError
                  ? h('div', { className: 'is-gallery-empty' }, `读取失败：${storyboardError}`)
                  : storyboardGroups.map((group) => {
                    const items = storyboardItems.filter((item) => item.group === group.id)
                    if (items.length === 0) return null
                    return h('section', { key: group.id, className: 'is-storyboard-group' },
                      h('div', { className: 'is-storyboard-group-title' }, group.label),
                      h('div', { className: 'is-storyboard-grid' },
                        items.map((item) => h('article', { key: item.id, className: 'is-storyboard-card' },
                          h('div', { className: 'is-storyboard-card-head' },
                            h('div', { className: 'is-storyboard-title' }, item.title),
                            h('span', { className: 'is-storyboard-badge' }, item.groupLabel),
                          ),
                          h('div', { className: 'is-storyboard-desc' }, item.description),
                          h('div', { className: 'is-storyboard-preview' }, item.prompt),
                          h('div', { className: 'is-storyboard-actions' },
                            h('button', {
                              type: 'button',
                              className: 'is-btn is-btn-primary is-btn-sm',
                              onClick: () => fillStoryboardPrompt(item),
                            }, '加入提示词'),
                          ),
                        )),
                      ),
                    )
                  }),
            ),
            h('div', { className: 'is-gallery-foot' },
              h('span', {}, '来源：',
                h('a', {
                  className: 'is-github-link',
                  href: 'https://github.com/ganbo-gab/open-storyboard-canvas',
                  target: '_blank',
                  rel: 'noreferrer',
                }, 'ganbo-gab/open-storyboard-canvas'),
                ' · 仅内置选定提示词',
              ),
              h('span', {}, `共 ${storyboardItems.length} 条`),
            ),
          ),
        ) : null,

        cameraOpen ? h('div', {
          className: 'is-camera-layer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '相机控制',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) setCameraOpen(false)
          },
        },
          h('div', { className: 'is-camera-modal' },
            h('div', { className: 'is-camera-head' },
              h('div', {},
                h('div', { className: 'is-camera-title' }, '相机控制'),
                h('div', { className: 'is-camera-sub' }, '选择机身、镜头、焦段和光圈，确认后追加到提示词末尾'),
              ),
              h('button', {
                className: 'is-camera-close',
                onClick: () => setCameraOpen(false),
                'aria-label': '关闭相机控制',
              }, closeIcon(14)),
            ),
            h('div', { className: 'is-camera-grid' },
              h('label', { className: 'is-camera-field' },
                h('span', {}, '相机'),
                h('select', {
                  className: 'is-select',
                  value: cameraDraft.camera,
                  onChange: (event) => setCameraDraft({ ...cameraDraft, camera: event.target.value }),
                }, CAMERA_PROFILES.map((item) => h('option', { key: item.id, value: item.id }, item.label))),
              ),
              h('label', { className: 'is-camera-field' },
                h('span', {}, '镜头'),
                h('select', {
                  className: 'is-select',
                  value: cameraDraft.lens,
                  onChange: (event) => setCameraDraft({ ...cameraDraft, lens: event.target.value }),
                }, LENS_PROFILES.map((item) => h('option', { key: item.id, value: item.id }, item.label))),
              ),
              h('label', { className: 'is-camera-field' },
                h('span', {}, '焦段'),
                h('select', {
                  className: 'is-select',
                  value: String(cameraDraft.focal),
                  onChange: (event) => setCameraDraft({ ...cameraDraft, focal: Number(event.target.value) }),
                }, CAMERA_FOCALS.map((mm) => h('option', { key: mm, value: String(mm) }, `${mm}mm`))),
              ),
              h('label', { className: 'is-camera-field' },
                h('span', {}, '光圈'),
                h('select', {
                  className: 'is-select',
                  value: String(cameraDraft.aperture),
                  onChange: (event) => setCameraDraft({ ...cameraDraft, aperture: Number(event.target.value) }),
                }, CAMERA_APERTURES.map((f) => h('option', { key: f, value: String(f) }, `f/${f}`))),
              ),
            ),
            h('div', { className: 'is-camera-preview' },
              h('div', { className: 'is-camera-preview-title' }, '将追加到提示词'),
              h('div', { className: 'is-camera-preview-text' }, buildCameraPrompt(cameraDraft)),
            ),
            h('div', { className: 'is-camera-actions' },
              h('button', { className: 'is-btn is-btn-ghost', onClick: () => setCameraOpen(false) }, '取消'),
              h('button', { className: 'is-btn is-btn-primary', onClick: applyCamera }, '确认并追加'),
            ),
          ),
        ) : null,

        imageLightbox ? h('div', {
          className: 'is-gallery-layer is-preview-layer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '参考图预览',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) setImageLightbox(null)
          },
        },
          h('div', { className: 'is-lightbox' },
            h('button', {
              className: 'is-viewer-close',
              onClick: () => setImageLightbox(null),
              'aria-label': '关闭预览',
            }, closeIcon(14)),
            h('img', { src: imageLightbox.src, alt: imageLightbox.title || '参考图' }),
          ),
        ) : null,

        viewerOpen && result ? h('div', {
          className: 'is-viewer',
          ref: viewerRef,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '全屏查看生成图片',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) setViewerOpen(false)
          },
        },
          h('div', { className: 'is-viewer-frame', ref: viewerFrameRef },
            h('button', {
              className: 'is-viewer-close',
              onClick: () => setViewerOpen(false),
              'aria-label': '关闭全屏',
            }, closeIcon(14)),
            h('img', {
              ref: viewerImgRef,
              src: result.url,
              alt: result.prompt || '生成的图片',
              className: viewerZoomed ? 'is-zoomed' : '',
              title: '滚轮缩放 · 拖动平移 · 双击复位',
              onDoubleClick: () => applyViewerTransform({ zoom: 1, x: 0, y: 0 }),
              onMouseDown: (event) => {
                event.stopPropagation()
                const start = viewerTransformRef.current
                if (start.zoom <= 1) return
                event.preventDefault()
                const startX = event.clientX
                const startY = event.clientY
                const onMove = (moveEvent) => {
                  applyViewerTransform({
                    zoom: start.zoom,
                    x: start.x + moveEvent.clientX - startX,
                    y: start.y + moveEvent.clientY - startY,
                  })
                }
                const onUp = () => {
                  window.removeEventListener('mousemove', onMove)
                  window.removeEventListener('mouseup', onUp)
                }
                window.addEventListener('mousemove', onMove)
                window.addEventListener('mouseup', onUp)
              },
              onContextMenu: (event) => openImageMenu(event, result.url, result.prompt, result.seed),
            }),
          ),
          h('div', { className: 'is-viewer-bar' },
            h('div', { className: 'is-viewer-meta' },
              result.prompt || '',
              h('span', { ref: viewerZoomTextRef }, ''),
            ),
            h('div', { className: 'is-viewer-hint' }, '滚轮缩放 · 拖动平移 · 双击复位'),
            h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flex: 'none' } },
              referenceSupported && result.outputFormat !== 'gif'
                ? h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-sm is-btn-annotate',
                  onClick: () => {
                    setViewerOpen(false)
                    openAnnotateEditor()
                  },
                }, annotatePinIcon(13), '标注编辑')
                : null,
              referenceSupported && result.outputFormat !== 'gif'
                ? h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-sm is-btn-annotate',
                  onClick: () => {
                    setViewerOpen(false)
                    openMaskEditor()
                  },
                }, maskIcon(13), '局部重绘')
                : null,
              h('button', {
                className: 'is-btn is-btn-quiet is-btn-sm',
                onClick: () => deleteImage(result.id),
                disabled: deletingId !== '',
                title: '删除这张图',
              }, deletingId === result.id ? '删除中…' : '删除'),
              h('a', {
                className: 'is-btn is-btn-primary is-btn-sm',
                href: result.url + '?download=1',
                download: true,
              }, downloadIcon(14), '下载原图'),
            ),
          ),
        ) : null,

        annotateOpen && annotateSource ? h('div', {
          className: 'is-annotate-layer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '气泡标注编辑',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget && !annotateBusy) setAnnotateOpen(false)
          },
        },
          h('div', { className: 'is-annotate-modal' },
            h('div', { className: 'is-annotate-head' },
              h('div', {},
                h('div', { className: 'is-annotate-title' },
                  annotatePinIcon(16),
                  '气泡标注编辑',
                  annotateMarkers.length > 0
                    ? h('span', { className: 'is-tag' }, `已标 ${annotateMarkers.length} 处`)
                    : null,
                ),
                h('div', { className: 'is-annotate-sub' }, '在左侧放大图上点击要修改的位置放置序号气泡，填写每处的修改提示词；点「完成标注」自动生成带序号的参考图并填入提示词。'),
              ),
              h('div', { className: 'is-annotate-head-actions' },
                annotateMarkers.length > 0
                  ? h('button', {
                    type: 'button',
                    className: 'is-btn is-btn-quiet is-btn-sm',
                    onClick: () => {
                      setAnnotateMarkers([])
                      setAnnotateActiveId('')
                    },
                    disabled: annotateBusy,
                  }, '清空标记')
                  : null,
                h('button', {
                  type: 'button',
                  className: 'is-camera-close',
                  onClick: () => { if (!annotateBusy) setAnnotateOpen(false) },
                  'aria-label': '关闭标注编辑',
                }, closeIcon(14)),
              ),
            ),
            h('div', { className: 'is-annotate-body' },
              h('div', { className: 'is-annotate-stage' },
                h('div', {
                  className: 'is-annotate-canvas-wrap',
                  style: { cursor: ANNOTATE_CURSOR },
                  onClick: addAnnotateMarker,
                  title: '点击图像任意位置添加气泡序号标记',
                },
                  h('img', {
                    src: annotateSource.url,
                    alt: annotateSource.name || result.prompt || '待标注图片',
                    draggable: false,
                  }),
                  annotateMarkers.map((marker, idx) => h('div', {
                    key: marker.id,
                    className: 'is-annotate-pin' + (annotateActiveId === marker.id ? ' is-active' : ''),
                    style: {
                      left: `${(marker.x * 100).toFixed(3)}%`,
                      top: `${(marker.y * 100).toFixed(3)}%`,
                    },
                    onClick: (event) => {
                      event.stopPropagation()
                      setAnnotateActiveId(marker.id)
                      const input = annotateInputRefs.current[marker.id]
                      if (input && typeof input.focus === 'function') input.focus()
                    },
                    title: marker.text ? `${idx + 1}. ${marker.text}` : `标记 ${idx + 1}（点击编辑或右上角 × 删除）`,
                  },
                    h('div', { className: 'is-annotate-pin-head' },
                      String(idx + 1),
                      h('button', {
                        type: 'button',
                        className: 'is-annotate-pin-del',
                        title: '删除该标记',
                        onClick: (event) => {
                          event.stopPropagation()
                          removeAnnotateMarker(marker.id)
                        },
                      }, closeIcon(8)),
                    ),
                    h('div', { className: 'is-annotate-pin-tail' }),
                  )),
                ),
              ),
              h('div', { className: 'is-annotate-side' },
                h('div', { className: 'is-annotate-side-head' },
                  h('span', { className: 'is-annotate-side-title' }, '修改说明（按序号排列）'),
                  h('span', { className: 'is-count' }, `${annotateMarkers.length} 处`),
                ),
                h('div', { className: 'is-annotate-list' },
                  annotateMarkers.length === 0
                    ? h('div', { className: 'is-annotate-empty' }, '点击左侧画面任意位置，放置第 1 个气泡标记，并输入该位置想怎么改（例如「把包包换成白色链条包」「去掉路人」「眼神看向镜头」）。')
                    : annotateMarkers.map((marker, idx) => h('div', {
                      key: marker.id,
                      className: 'is-annotate-item' + (annotateActiveId === marker.id ? ' is-active' : ''),
                      onClick: () => setAnnotateActiveId(marker.id),
                    },
                      h('div', { className: 'is-annotate-item-top' },
                        h('span', { className: 'is-annotate-badge' }, String(idx + 1)),
                        h('span', { className: 'is-annotate-item-title' }, `标记 ${idx + 1}`),
                        h('span', { className: 'is-annotate-coord' }, `${Math.round(marker.x * 100)}%, ${Math.round(marker.y * 100)}%`),
                        h('button', {
                          type: 'button',
                          className: 'is-annotate-del',
                          onClick: (event) => {
                            event.stopPropagation()
                            removeAnnotateMarker(marker.id)
                          },
                        }, '删除'),
                      ),
                      h('textarea', {
                        ref: (node) => {
                          if (node) annotateInputRefs.current[marker.id] = node
                          else delete annotateInputRefs.current[marker.id]
                        },
                        rows: 2,
                        placeholder: `描述标记 ${idx + 1} 处要修改的内容…`,
                        value: marker.text,
                        onFocus: () => setAnnotateActiveId(marker.id),
                        onChange: (event) => updateAnnotateMarkerText(marker.id, event.target.value),
                      }),
                    )),
                ),
              ),
            ),
            h('div', { className: 'is-annotate-foot' },
              h('div', { className: 'is-annotate-foot-hint' }, '完成后自动生成带序号的参考图，并按序号把修改说明填入提示词。'),
              h('div', { className: 'is-annotate-foot-actions' },
                h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-ghost',
                  onClick: () => setAnnotateOpen(false),
                  disabled: annotateBusy,
                }, '取消'),
                h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-primary',
                  onClick: finishAnnotation,
                  disabled: annotateMarkers.length === 0 || annotateBusy,
                }, annotateBusy ? '正在合成参考图…' : `完成标注（${annotateMarkers.length}）`),
              ),
            ),
          ),
        ) : null,

        maskOpen && maskSource ? h('div', {
          className: 'is-mask-layer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '局部重绘蒙版',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget && !maskBusy) setMaskOpen(false)
          },
        },
          h('div', { className: 'is-mask-modal' },
            h('div', { className: 'is-mask-head' },
              h('div', {},
                h('div', { className: 'is-mask-title' },
                  maskIcon(16),
                  '局部重绘',
                  h('span', { className: 'is-tag' }, `${maskShapes.length} 个区域`),
                ),
                h('div', { className: 'is-mask-sub' }, '直接涂出要改的区域；矩形/圆形点住拖拽。勾选“扩展画布”后，可在原图四周画矩形或圆形，让模型向外扩图。'),
              ),
              h('div', { className: 'is-mask-head-actions' },
                h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-ghost is-btn-sm',
                  onClick: clearMaskShapes,
                  disabled: maskShapes.length === 0 || maskBusy,
                }, '清空'),
                h('button', {
                  type: 'button',
                  className: 'is-close',
                  onClick: () => setMaskOpen(false),
                  disabled: maskBusy,
                  'aria-label': '关闭局部重绘',
                }, closeIcon(14)),
              ),
            ),
            h('div', { className: 'is-mask-stage', ref: maskStageRef },
              h('div', {
                className: 'is-mask-canvas',
                style: {
                  aspectRatio: `${imageSize ? imageSize.w : 1} / ${imageSize ? imageSize.h : 1}`,
                  ...(maskFrame.width > 0 && maskFrame.height > 0
                    ? { width: `${maskFrame.width}px`, height: `${maskFrame.height}px` }
                    : {}),
                },
                onPointerDown: startMaskShape,
                onPointerMove: moveMaskShape,
                onPointerUp: endMaskShape,
                onPointerCancel: endMaskShape,
                onPointerLeave: endMaskShape,
              },
                h('img', {
                  src: maskSource.url,
                  alt: maskSource.name || '局部重绘底图',
                  draggable: false,
                  style: maskExpand ? { inset: '13.24%', width: '73.52%', height: '73.52%' } : undefined,
                }),
                h('svg', {
                  className: 'is-mask-svg',
                  viewBox: '0 0 1000 1000',
                  preserveAspectRatio: 'none',
                  'aria-hidden': 'true',
                }, maskShapes.map((shape) => {
                  if (shape.type === 'brush') {
                    return h('polyline', {
                      key: shape.id,
                      points: shape.points.map((point) => `${point.x * 1000},${point.y * 1000}`).join(' '),
                      fill: 'none',
                      stroke: 'rgba(239, 68, 68, 0.5)',
                      strokeWidth: Math.max(4, shape.width * 1000),
                      strokeLinecap: 'round',
                      strokeLinejoin: 'round',
                    })
                  }
                  if (shape.type === 'rect') {
                    return h('rect', {
                      key: shape.id,
                      x: Math.min(shape.start.x, shape.end.x) * 1000,
                      y: Math.min(shape.start.y, shape.end.y) * 1000,
                      width: Math.abs(shape.end.x - shape.start.x) * 1000,
                      height: Math.abs(shape.end.y - shape.start.y) * 1000,
                      fill: 'rgba(239, 68, 68, 0.46)',
                    })
                  }
                  return h('ellipse', {
                    key: shape.id,
                    cx: ((shape.start.x + shape.end.x) / 2) * 1000,
                    cy: ((shape.start.y + shape.end.y) / 2) * 1000,
                    rx: Math.abs(shape.end.x - shape.start.x) * 500,
                    ry: Math.abs(shape.end.y - shape.start.y) * 500,
                    fill: 'rgba(239, 68, 68, 0.46)',
                  })
                })),
              ),
            ),
            h('div', { className: 'is-mask-toolbar' },
              h('div', { className: 'is-mask-tools' },
                [['brush', '画笔'], ['rect', '矩形'], ['ellipse', '圆形']].map(([tool, label]) => h('button', {
                  key: tool,
                  type: 'button',
                  className: 'is-mask-tool' + (maskTool === tool ? ' is-active' : ''),
                  onClick: () => setMaskTool(tool),
                  disabled: maskBusy,
                }, label)),
              ),
              maskTool === 'brush' ? h('label', { className: 'is-mask-size' },
                '笔刷',
                h('input', {
                  type: 'range',
                  min: 10,
                  max: 100,
                  value: maskBrush,
                  onChange: (event) => setMaskBrush(Number(event.target.value)),
                  disabled: maskBusy,
                }),
                `${maskBrush}px`,
              ) : null,
              h('label', { className: 'is-mask-expand' },
                h('input', {
                  type: 'checkbox',
                  checked: maskExpand,
                  onChange: (event) => setMaskExpand(event.target.checked),
                  disabled: maskBusy,
                }),
                '扩展画布（四周 18%）',
              ),
            ),
            h('div', { className: 'is-mask-foot' },
              h('div', { className: 'is-mask-foot-hint' }, maskExpand
                ? '蒙版保存为透明 PNG：涂抹区域透明，模型重绘透明区域；原图四周新增的空白可用来扩图。'
                : '蒙版保存为透明 PNG：涂抹区域透明，模型只重绘透明区域。'),
              h('div', { className: 'is-mask-foot-actions' },
                h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-ghost',
                  onClick: () => setMaskOpen(false),
                  disabled: maskBusy,
                }, '取消'),
                h('button', {
                  type: 'button',
                  className: 'is-btn is-btn-primary',
                  onClick: finishMask,
                  disabled: maskShapes.length === 0 || maskBusy,
                }, maskBusy ? '正在合成蒙版…' : `确认加入（${maskShapes.length}）`),
              ),
            ),
          ),
        ) : null,

        contextMenu ? h('div', {
          className: 'is-context-menu',
          style: { left: `${contextMenu.x}px`, top: `${contextMenu.y}px` },
          role: 'menu',
          onMouseDown: (event) => event.stopPropagation(),
          onClick: (event) => event.stopPropagation(),
        },
          contextMenu.kind === 'reference'
            ? [
              h('button', {
                className: 'is-context-item',
                role: 'menuitem',
                disabled: !referenceSupported,
                onClick: () => {
                  const item = references[contextMenu.index]
                  setContextMenu(null)
                  if (item) {
                    openAnnotateEditor({
                      kind: 'reference',
                      index: contextMenu.index,
                      url: item.imageDataUrl || item.dataUrl,
                      name: item.name || `参考图${contextMenu.index + 1}`,
                    })
                  }
                },
              }, '标注编辑'),
              h('button', {
                className: 'is-context-item',
                role: 'menuitem',
                disabled: !referenceSupported,
                onClick: () => {
                  const item = references[contextMenu.index]
                  setContextMenu(null)
                  if (item) {
                    openMaskEditor({
                      kind: 'reference',
                      index: contextMenu.index,
                      url: item.imageDataUrl || item.dataUrl,
                      name: item.name || `参考图${contextMenu.index + 1}`,
                      width: item.width,
                      height: item.height,
                    })
                  }
                },
              }, '蒙版编辑'),
            ]
            : null,
          contextMenu.kind === 'image'
            ? h('button', {
              className: 'is-context-item',
              role: 'menuitem',
              onClick: () => copyImage(contextMenu.url),
            }, '复制图片')
            : null,
          h('button', {
            className: 'is-context-item',
            role: 'menuitem',
            disabled: !contextMenu.text || contextMenu.text.trim() === '',
            onClick: () => {
              const text = contextMenu.text
              setContextMenu(null)
              copyText(text, '提示词已复制')
            },
          }, '复制提示词'),
          contextMenu.kind === 'image' && contextMenu.seed
            ? h('button', {
              className: 'is-context-item',
              role: 'menuitem',
              onClick: () => {
                const seedValue = contextMenu.seed
                setContextMenu(null)
                copyText(String(seedValue), '种子已复制')
              },
            }, '复制种子')
            : null,
        ) : null,

        toast ? h('div', { className: 'is-copy-toast', role: 'status', 'aria-live': 'polite' }, toast) : null,
      )
    }

    /* ---------------------------------------------------------------- */
    /* /image result card                                                */
    /* ---------------------------------------------------------------- */

    function ImageCommandView(props) {
      const node = props && props.node ? props.node : null
      const outcome = node && node.outcome ? node.outcome : null
      const text = outcome && typeof outcome.text === 'string' ? outcome.text : ''
      const markdown = /!\[[^\]]*\]\(([^)]+)\)/.exec(text)
      const plain = /图片地址：\s*(\S+)/.exec(text)
      const source = adaptAssetUrl(markdown ? markdown[1] : (plain ? plain[1] : null))
      const summary = text.split('\n')[0] || '生图完成'
      if (source === null) {
        return h('div', { className: 'is-command' },
          h('div', { className: 'is-command-title' }, '生图工作台'),
          h('div', { className: 'is-command-sub' }, text || '没有可显示的结果。'),
        )
      }
      return h('div', { className: 'is-command' },
        h('div', { className: 'is-command-title' }, '生图工作台'),
        h('img', { src: source, alt: '生图结果', loading: 'lazy' }),
        h('div', { className: 'is-command-sub' }, summary),
        h('div', { className: 'is-command-hint' }, '继续 /image 修改上一张；/image --new 重新生成'),
      )
    }

    function ImageToolView(props) {
      const block = props && props.block ? props.block : null
      const parts = block && Array.isArray(block.content) ? block.content : []
      const text = parts.map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part.text === 'string') return part.text
        return ''
      }).filter(Boolean).join('\n')
      const markdown = /!\[[^\]]*\]\(([^)]+)\)/.exec(text)
      const fileUrl = /(\/image-studio\/files\/[A-Za-z0-9._-]+)/.exec(text)
      const source = adaptAssetUrl(markdown ? markdown[1] : (fileUrl ? fileUrl[1] : null))
      const pathLine = /本地文件：(.+)/.exec(text)
      const localPath = pathLine ? pathLine[1].trim() : ''
      if (source === null) {
        const finished = block !== null && (Array.isArray(block.content) || block.kind !== undefined)
        return h('div', { className: 'is-tool-image is-tool-image-empty' },
          h('div', { className: 'is-tool-image-title' }, '生图工作台'),
          h('div', { className: 'is-tool-image-meta' }, finished ? (text || '生图完成，但没有返回图片。') : '正在生成图片…'),
        )
      }
      return h('div', { className: 'is-tool-image' },
        h('div', { className: 'is-tool-image-title' }, '生图工作台'),
        h('img', { src: source, alt: '生图结果', loading: 'lazy' }),
        h('div', { className: 'is-tool-image-meta' }, localPath ? `本地文件：${localPath}` : '图片已生成'),
        h('div', { className: 'is-tool-image-actions' },
          localPath && props && typeof props.openFile === 'function'
            ? h('button', {
              className: 'is-btn is-btn-quiet is-btn-sm',
              onClick: () => props.openFile(localPath),
              title: '用系统默认方式打开本地图片',
            }, '打开本地文件')
            : null,
          h('a', {
            className: 'is-btn is-btn-ghost is-btn-sm',
            href: source,
            target: '_blank',
            rel: 'noopener noreferrer',
            title: '在浏览器中打开原图',
          }, '打开原图'),
        ),
        h('div', { className: 'is-tool-image-hint' }, '继续在对话里说修改；要重新生成一张可以说「新图」。'),
      )
    }

    /* ---------------------------------------------------------------- */
    /* Plugin entry                                                      */
    /* ---------------------------------------------------------------- */

    function apply(ctx) {
      ensureStyles()

      ctx.inject(['slots'], (slotsCtx) => {
        const slots = slotsCtx.slots
        return slots.inject('sidebar.panellist', () => {
          try {
            return slots.register({
              name: 'sidebar.panellist',
              id: 'image-studio',
              order: 30,
              label: () => '生图工作台',
            }, StudioIcon)
          } catch {
            return () => {}
          }
        })
      })

      ctx.inject(['slots'], (slotsCtx) => {
        const slots = slotsCtx.slots
        return slots.inject('main', () => {
          try {
            return slots.register({
              name: 'main',
              key: 'image-studio',
            }, (props) => h(PluginErrorBoundary, null, h(StudioPage, props)))
          } catch {
            return () => {}
          }
        })
      })

      ctx.inject(['slots'], (slotsCtx) => {
        const slots = slotsCtx.slots
        return slots.inject('conversation.chat.commandview', () => {
          try {
            return slots.register({
              name: 'conversation.chat.commandview',
              key: 'image',
            }, ImageCommandView)
          } catch {
            return () => {}
          }
        })
      })

      ctx.inject(['slots'], (slotsCtx) => {
        const slots = slotsCtx.slots
        return slots.inject('tool.call.toolview', () => {
          try {
            return slots.register({
              name: 'tool.call.toolview',
              key: 'image_studio_generate',
            }, ImageToolView)
          } catch {
            return () => {}
          }
        })
      })
    }

    module.exports = { name: 'image-studio', apply, inject: [] }
    return module.exports
  },
})
