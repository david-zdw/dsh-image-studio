# dsh-image-studio · 生图工作台

DeepSeek Harness 的多服务商生图插件：**Agnes / OpenAI GPT Image / Grok Image / MiniMax H3 / 豆包 Seedream / Gemini Nano Banana / OpenAI 兼容**，每个服务商独立 Key；侧边栏一级页面 + `/image` 对话调用，复用 `open-storyboard-canvas` 的 Agnes 请求契约，并补齐 OpenAI Images 与 Grok Imagine 接口；支持文生图与按服务商上限的参考图生图（Seedream 5.5 / 5.0 Pro 10 张、4.0 14 张）。

当前版本：**v0.48.13** · [CHANGELOG](CHANGELOG.md)

![多服务商生图面板](docs/panel.png)

## 功能

- **七个服务商入口，各自独立 Key**：Agnes / GPT / Grok / MiniMax / 豆包 Seedream / Gemini / 自定义兼容接口，互不回退、互不覆盖；Key 只保存在本机插件目录。主面板只显示已配置 Key 的服务商，按 Agnes 到兼容接口的顺序自适应展开，「配置」按钮固定在右侧；全部未配置时提示先配置一个 API Key。Seedream 5.5 / 5.0 Pro 支持 1K/1.5K/2K 档位与最多 10 张参考图，4.0 支持 1K/2K/4K 与最多 14 张；Gemini 支持原生 `generateContent` 或 OpenAI 兼容 `/v1/images/generations` 两种协议，最多 8 张参考图。
- **侧边栏一级入口**：与「插件」「自动化任务」「上下文洞察」同级，点击直接打开完整面板。
- **提示词库**：提示词卡片头部「提示词库」打开弹窗，可选 **NavXD 提示词库**、**GPT-Image2 Gallery**、**UPMA Prompt Atlas**、**ComfyUI**、**手绘风格库** 和 **墨图 AI** 六个来源；**手绘风格库**页面固定显示，未导入资源包时会提示从「导入资源」下载，导入后按风格/版式/配色浏览；UPMA 自动解析 Next.js 页面里的 420 条案例（13 个分类，长提示词从 RSC 分块还原），支持分类/风格/场景筛选、关键词搜索、分页；点卡片可看大图与完整提示词，支持「复制」「填入」「下载图片」「原页」。其他来源只在运行时读取，不打包内容；ComfyUI 资源包默认不随发布包提供，需从「导入资源」安装。
- **ComfyUI 提示词库**：**3946 条提示词**，由 **397 条风格** + **3549 条情绪卡**组成，按「全部 / 风格 / 情绪卡」分区，并支持分类筛选；分类沿用最初可选 styles 包的 47 个 JSON 文件名口径，共 **21 个分类**（3D渲染 / 动漫 / 卡通 / 漫画 / 封面艺术 / 设计 / 数字绘画 / 素描 / 绘画 / 摄影 / 动漫卡通 / 电影色调 / 插画 / 其他 / 摄影超现模糊感 / 摄影特效冷 / 摄影特效暖 / 摄影哥特和神秘 / 摄影简洁 / 摄影写实 / 摄影超现实）。「分区」固定为「全部 / 风格 / 情绪卡」两个大分类；风格和情绪卡各自使用自己的分类标签筛选，同名分类不会跨区混用。六列紧凑小卡片浏览，几千条也能快速扫过。每条都有完整提示词，点击「填入」直接追加到画面描述。开发仓库保留缩略图版用于调试；发布包默认不含 ComfyUI 提示词或图片资源，请从 GitHub Release 下载 **ComfyUI 标准包（约 83MB，含原图）** 后通过「导入资源」安装。感谢 **黑鹤** 大佬整理，原始资源可由作者处下载：<https://pan.quark.cn/s/8e9f47e61174>。
- **提示词收藏与工具面板**：提示词库所有卡片右上角都有空心心形收藏按钮，点击后变为素雅红色并可再次点击取消；收藏保存在本机，支持「仅看收藏」。画面描述框右下角向上箭头打开提示词工具弹窗（固定于视口内，不会被页面裁切），可勾选「提示词扩写」追加 `-prompt`、勾选「删除」追加 `-delete`；勾选只改面板预览，点底部「确认加入」后才写入画面描述。LoRA 支持手动添加/删除名称，启用后按单个 `-lora 名称1:0.00 名称2:0.00` 追加（多个同时勾选会合并为一个 `-lora` 参数），并用 0–1 滑条调整数值，配置会自动保存。该工具面板仅在「OpenAI 兼容接口」配置页勾选「启用提示词命令」后显示，其他服务商不显示。
- **提示词扩写 / 翻译**：画面描述框右下角新增笔形「提示词扩写」和双语「翻译」两个图标按钮，通过配置页单独接入的 OpenAI 兼容 `chat/completions` 大模型，把当前描述扩写成「画面目标 / 主体 / 场景与环境 / 构图与镜头 / 光线与色彩 / 风格与质感 / 细节与限制 / 画面文字」结构的中文提示词；扩写完成后直接覆写画面描述。翻译按钮自动识别中英文：中文译成英文，英文译成中文。扩写接口与生图服务商独立，可配置 Base URL、接口路径、模型和 Key；扩写时会先识别原风格，补全的光线、材质、肤质和镜头必须与原风格一致，不会给动漫/插画硬加写实皮肤，也不会给写实照片硬加卡通质感；没有参考图时侧重完整画面生成，有参考图时额外写明参考图角色和只修改范围。
- **局部重绘与参考图右键编辑**：结果图和查看大图都有「局部重绘」，可用画笔、矩形或圆形涂抹蒙版，也支持把矩形画到图片外扩图；确认后自动放回参考图。上传的参考图右键可直接选择「标注编辑」或「蒙版编辑」，非工作台生成的图片也能就地修改。蒙版按各家 `images/edits` 的原生 `mask` 字段发送：OpenAI 用白底透明洞 PNG，Qwen Image 2.1 与 Krea2 编辑版用白底=编辑区的灰度 PNG，并由网关按提示词自动识别局部重绘、移除、扩图分支；只作用于第 1 张参考图，不走「涂一张带颜色的图」这种伪蒙版；不支持的模型会提示切换。
- **多图层拆图与图层编辑**：Gemini Nano Banana 3 经 `/v1/images/edits` 返回的 `data` 数组会完整保存，第一张为不透明背景、后续透明 PNG 前景层按实际张数成组记录；结果区以堆叠卡片展示，支持展开、单层预览、下载单层、导出合成图、单层删除和「图层编辑」。图层编辑页左侧切换图层，中间看大图，右侧可改画面描述、标注或蒙版；「只改当前层」只重绘选中的透明图层并原地更新图层组，「改后合并」可给每层分别填写意见，把所有图层按顺序传回模型生成一张最终合成图。one2api 图片响应上限已提升到 128MB，2K 多图层可完整返回；工作台读取上限同步提高到 128MB。若上游返回 502 `UpstreamResponseTooLarge`，请减少图层数或尺寸。
- **种子复现**：OpenAI 兼容接口的尺寸/比例旁新增「种子」输入框，留空由模型随机生成；填入数字后自动在提示词末尾追加 `-seed 数值`，本地模型返回的 `seed` 会随结果保存，右键结果图可「复制种子」。也兼容网关的 `-seed 123`、`--seed=123`、`-seed：123` 等写法（中文紧贴也可）；`-seed` 由网关从提示词中剥离，不会传给模型，且只对走兼容网关的请求生效，直接请求 ComfyUI `:8188` 不会解析。
- **墨图 AI 提示词库**：首次打开时在线读取 <https://motuart.com/prompts> 的 **1104 条 AI 绘画提示词**，按头像、信息图、UI/App、海报、社交、漫画、动漫、产品、摄影、3D/游戏、中式、地图、贴纸、其他 14 个分类浏览，支持分类筛选与关键词搜索；目录缓存 30 分钟，卡片详情按需加载并缓存，图片按原站地址加载，点击「原页」可查看作者原帖。
- **漫剧生图**：提示词卡片头部新增「漫剧生图」入口，内置 [ganbo-gab/open-storyboard-canvas](https://github.com/ganbo-gab/open-storyboard-canvas) 的 15 条精提示词（5 条分镜、4 条全景、6 条工具），按分组展示，点击「加入提示词」直接追加到画面描述；每条包含标题、说明和完整提示词，来源与原作者在弹窗底部标注。
- **导入资源**：提示词库和参考图库右上角「导入资源」支持两种方式：从 GitHub 拉取 ZIP 资源包，或导入本地 `manifest.json` / 目录 / ZIP。GitHub 拉取提供「手绘风格库」和「ComfyUI 提示词库」快捷入口；ComfyUI 标准包包含 3946 条提示词与原始示例图（约 83MB），独立放在 GitHub Release（[下载](https://github.com/david-zdw/dsh-image-studio/releases/download/comfyui-pack-v2/comfyui-pack-v2.zip)），发布包不包含该资源，导入后直接填充 ComfyUI 页，不再额外出现独立来源。资源包可作为新的提示词来源或参考图库；也提供 `POST /image-studio/offline/import`、`POST /image-studio/offline/pull` 等接口给外部爬虫/脚本调用。图片保留在本地，不占工作台图片缓存。
- **兼容接口可选协议**：配置页顶部「协议 / Payload」可切换 **GPT Image**、**Qwen Image 2.1** 或 **MiniMax H3**；切换后复用对应服务商的尺寸/比例/质量/参考图上限与请求体（GPT 走 Images generations/edits，Qwen/Krea2 编辑版走 images + 原生 mask，MiniMax 走 area + aspect_ratio + images[]）。
- **SFW 开关**：参考图库默认隐藏敏感内容（姿势「性感系」、服装「内衣/性感/泳装」），底部「SFW 开/关」可切换，选择保存在本机；当前默认隐藏 80 组姿势、393 套服装。
- **参考图库**：参考图区「参考图库」打开弹窗，内置姿势 / 服装 / 人像三个库，可中文搜索；姿势按「体系 + 编号」合并成一组，卡片标「N 角度」；点开预览可左右切换角度，再加入参考图（原图，过大自动回退缩略图）或下载。图库走 Host 代理读取公开索引，插件不打包图片；可用 `galleryBaseUrl` 指向自建镜像。
- **输出目录与批量删除**：最近生成标题栏「输出目录」可直接打开图片集中存放的文件夹；「批量选择」支持多选缩略图后一次删除，工作台会同步清理 `history.json` 与磁盘文件。直接在系统文件夹里删除图片会让对应历史缩略图失效，建议优先用工作台内批量删除。
- **右键复制**：大图或全屏图右键可「复制图片」「复制提示词」「复制种子」（本地模型返回 seed 时）；复制图片会自动转 PNG 写入剪贴板，直接粘贴即可发送。提示词输入框右键也可复制提示词（有选区复制选区）。
- **动效与视效**：统一缓动/时长令牌，标题与卡片错峰入场、卡片悬停浮起、按钮扫光与按压缩放、服务商页签滑动底板；加载态有旋转描边、扫描光束和不定进度条，结果图模糊放大入场；弹层弹簧入场、缩略图/图库卡片悬停反馈、点击涟漪；支持 `prefers-reduced-motion` 静态降级。
- **完整面板**：服务商切换、模型/尺寸/比例/质量、提示词、参考图（按原图像素尺寸上传）、Ctrl/⌘+Enter、**整块画布中心扩散的矩阵点动画（遮罩扩展到画布边界与四角）**、结果预览、**全屏看图与删除**、**下载原图**、复制路径、右键复制图片/提示词、`@参考图N`、相机控制、提示词库、漫剧生图、完整历史记录（不设 80 张上限）；静止/出图状态也用静态矩阵点，不再显示棋盘格；结果图按画布大小等比缩放，1:1 图不会把面板撑出窗口。
- **GPT 1K/2K/3K/4K + 比例**：自定义 GPT Image 2.5 模型尺寸只显示 1K/2K/3K/4K 四档，比例选择后自动算官方合法像素（宽高为 16 的倍数、比例 1:3–3:1、最长边≤3840、总像素 655,360–8,294,400）：`1K + 16:9 → 1280x720`、`2K + 16:9 → 2048x1152`、`4K + 16:9 → 3840x2160`；质量支持 `xhigh` / `max`。官方 gpt-image-1.x 仍只显示其支持的官方尺寸。
- **gpt-image-2.6（含动图）**：`gpt-image-2.6-sunburst` / `gpt-image-2.6-flare`，新增「复杂度」和「格式」；格式选 `gif` 时按每帧预算（1:1 = 512x512、16:9 = 896x512）生成动图，可设 2–16 帧、20–2000ms；GIF 仅文生图，参考图编辑用 png/jpeg/webp。`/image` 也支持 `--format gif --frames 12 --frame-ms 120`。
- **MiniMax H3 Image**：`MiniMax-H3-Image` / `MiniMax-H3-Image-Highspeed`，文生图和最多 16 张参考图编辑；按 `area`（1K/2K/4K）+ `aspect_ratio` 生成，编辑走 `/v1/images/edits` 的 `images[].image_url`，默认返回 `b64_json` PNG。
- **多端口预览**：图片与历史地址使用主 Web 服务的绝对 origin，不再跟随当前页面的 6355/6356 端口变成 401；对话内和工具卡都能直接预览。DSH Desktop 0.3+ 的 `dsh-app://app` 认证页面会在客户端自动把 `/image-studio/files/...` 绝对地址转为同源相对路径，经已认证的桌面协议桥加载。
- **Grok 取图**：`resolution` 使用小写 `1k/2k`；优先请求 `b64_json`，省掉“生成成功后再下载 URL”的第二次等待；下载 xAI 子域图片时带 Key，401/403 自动无 Key 重试，失败信息带 HTTP 状态和响应片段，方便定位。
- **GitHub 更新按钮**：标题栏「检查更新」读取 GitHub 最新 Release；有新版时执行 `git pull --ff-only`，本地有未提交改动会停止并提示，更新后重启 DSH 生效；非 Git 安装则显示「查看 vX」跳转 Release。
- **反向代理/远程入口**：默认仍只允许本机；profile 里显式设 `allowRemoteAccess: true` 后，交给 dsh `connection` 做 Host/Origin 和登录态检查，图片地址按当前入口生成，不再出现 `0.0.0.0` 图片。
- **多 IP 连接回退**：`api.one2api.top` 这类域名有多个 A 记录时，Node fetch 10 秒只试第一个地址；失败后自动用原生 HTTPS + `autoSelectFamily` 重试其余地址（JSON 和 multipart 都支持）。
- **等待与超时**：默认生图超时从 180 秒提高到 **300 秒**，多层合并单独放宽到 **900 秒**；图片 URL 回传单独给 **120 秒**预算，不会因为生成耗时占满总超时而在最后下载失败；支持“JSON 已完整但上游不关连接”时提前返回；面板显示已等待秒数，以及请求（响应头/响应体）、回传分段耗时。
- **图生图（按服务商上限，Seedream 5.5 / 5.0 Pro 最多 10 张，4.0 最多 14 张）**：提示词下方「添加参考图」，支持 PNG / JPEG / WebP，可点选或拖入多张，也可把右侧生成结果或「最近生成」缩略图直接拖到参考图区；缩略图逐张可移除；Agnes 走 `extra_body.image[]`，OpenAI / 兼容走 `multipart /v1/images/edits`（重复 `image` 字段），Grok 走 JSON `/v1/images/edits` 的 `images[]`，Seedream 走 `image[]`；DALL·E 3 不支持参考图。
- **`/image` 对话调用**：作为普通消息发送，模型调用 `image_studio_generate` 工具生成/修改；不注册 slash command，也不写 session 消息（避免缺少 `message.id` 的旧问题）。模型会把图片 Markdown 带回聊天内联显示，工具卡还提供「打开本地文件 / 打开原图」。输入框正常清空，可继续聊天；同一对话首条文生图，后续自动基于上一张修改，`--new` 重新生成。工具报错时模型不再自动重试（尤其是上游 HTTP 524 网关超时），先报告并询问是否重新生成，避免一次 30 秒的图拖成 5 分钟。
- **模型嗅探**：配置 Key 后在「生图设置」点「嗅探模型」，用已保存的 Key 拉取服务商 `/v1/models`；结果可多选，只有勾选的模型保存后会进入主面板下拉，图像模型带「图像」标记。
- **素雅工作台配色**：配置弹窗顶部可选「跟随外观 / 雾青 / 米杏 / 黛蓝 / 藕荷」5 套低饱和配色，点选即保存并即时生效，不影响 dsh 全局主题；底层仍使用 `--dsw-alias-*`、`--dsh-frame-top-clearance` 等实时 token。
- **自动夜晚模式**：读取系统 `prefers-color-scheme` 自动切换工作台专用深色配色，macOS 开启深色模式时立即生效、切回浅色时恢复；Windows 没有系统深色偏好时保持浅色，不再出现左右明暗割裂。夜晚模式不依赖 DSH 的全局深色变量，修正深色系统下生成按钮过亮、文字对比度不足。
- **明确失败**：未配置 / 401 / 402 / 429 / 超时 / 网络 / 无图片数据分别有可执行提示；上游 404 “Parameter error” 会被识别为中转渠道/参数问题，而不是本地接口路径错误；内容审核会单独提示。

![生成中的矩阵点动画](docs/loading.png)

*生成中：矩阵点铺满整块画布，中心向外扩散波动，遮罩扩展到画布边界与四角；左右卡片等高，下方「最近生成」在同一屏内可见。*

## 服务商

| id | 面板名称 | 默认 Base URL | 默认模型 | 参数形态 | 图生图 |
|---|---|---|---|---|---|
| `agnes` | Agnes | `https://apihub.agnes-ai.cn` | `agnes-image-2.5-flash` | `size` 档位 1K–4K + `ratio` | 同 generations，`extra_body.image` |
| `openai` | OpenAI GPT Image | `https://api.openai.com` | `gpt-image-1.5` | 像素 `size` + `quality`；DALL·E 3 自动切换尺寸/质量 | `multipart /v1/images/edits`（DALL·E 3 不支持） |
| `grok` | Grok Image | `https://api.x.ai` | `grok-imagine-image-2.0` | `aspect_ratio` + `resolution`（1K/2K）+ `quality` | JSON `/v1/images/edits`，`images[]` |
| `minimax` | MiniMax H3 Image | `https://api.minimax.io` | `MiniMax-H3-Image` | `area` 档位 + `aspect_ratio` | `/v1/images/edits`，`images[].image_url` |
| `seedream` | 豆包 Seedream | `https://ark.cn-beijing.volces.com` | `doubao-seedream-5-5-261028` | 5.5 / 5.0 Pro：1K/1.5K/2K；4.0：1K/2K/4K；比例 -> 像素 `size`；`response_format:b64_json`、`watermark:false` | 同 generations，`image[]` 参考图（5.5 / 5.0 Pro 最多 10 张，4.0 最多 14 张） |
| `nanobanana` | Gemini Nano Banana | `https://generativelanguage.googleapis.com` | `gemini-2.5-flash-image` | Gemini 原生 `generateContent`（`generationConfig.imageConfig`）或 OpenAI 兼容 `/v1/images/generations`；1K/2K/4K | 原生 `inlineData` parts（最多 8 张） |
| `openai-compatible` | OpenAI 兼容 | `https://api.example.com` | `gpt-image-1` | 自己填 Base URL / 接口路径 / 模型，标准 Images body | `multipart /v1/images/edits` |

OpenAI 兼容档可接任意 `POST /images/generations` 风格的中转/聚合器；模型名、尺寸、接口路径都可以在面板里改。图生图接口按生成路径把 `generations` 替换为 `edits`（默认 `/v1/images/edits`），Base URL 不变。

## 本地模型推荐：H3Panel

如果你想用本机 NVIDIA GPU 跑 MiniMax-H3-Image，推荐搭配 [david-zdw/H3Panel](https://github.com/david-zdw/H3Panel)：它是 H3 的 Windows 本地部署控制面板，负责 ComfyUI / H3 API 启停、GPU 与显存监控、LoRA 管理，并提供 OpenAI 兼容网关。H3Panel 可独立安装，模型权重不包含在本插件内。

工作台接入方式（「配置」→ 服务商选「OpenAI 兼容」）：

| 配置项 | 填写值 |
| --- | --- |
| Base URL | `http://127.0.0.1:8000` |
| 接口路径 | `/v1/images/generations` |
| 模型 | `minimax-h3-image` |
| API Key | H3Panel 默认未启用鉴权，可随便填；若设置了 `api_key`，填同一个值 |

保存后点「嗅探模型」选择 `minimax-h3-image`，主面板即可像云端服务商一样切换；图生图会自动使用 `/v1/images/edits`，最多 16 张参考图。建议出图档位选 2K / 4K（H3 有效面积下限约 4MP，1K 会被自动抬高）。

## 安装

> **包名注意**：本插件的包名是 `dsh-image-studio-workbench`，仓库名才是 `dsh-image-studio`。
> npm 上另有一个同名的 `dsh-image-studio@0.1.x`（作者 meliodascz89，带 Stable Diffusion worker），**不是这个插件**，装错会出现「与当前 DSH 不兼容」。
> 请用下面的 GitHub 方式安装，或从插件市场的 `david-zdw/dsh-image-studio` 条目安装。

```powershell
# 直接装 GitHub 版本（推荐，不用 clone）
dsh plugin --profile desktop add github:david-zdw/dsh-image-studio

# 或者 clone 下来用本地 link 安装
git clone https://github.com/david-zdw/dsh-image-studio.git

# 在 DSH profile 中安装这个本地包（路径换成你的 clone 目录）
dsh plugin --profile desktop add link:D:/path/to/dsh-image-studio
# macOS / Linux:
# dsh plugin --profile desktop add link:/path/to/dsh-image-studio
```

也可以在 DSH 插件管理器里选择 `install_bundle`，目标目录指向 clone 下来的仓库。

安装后侧边栏出现「生图工作台」。如果当前窗口是在安装前启动的，重新加载窗口/重启 DSH 一次即可。卸载：

```powershell
dsh plugin --profile desktop remove dsh-image-studio-workbench
```

## 更新

当前版本 `v0.48.4`。更新后顶栏会显示 `IMAGE WORKBENCH · v0.48.4`，可以用它确认是否生效。

### 本地 link 安装（推荐）

```powershell
cd D:/path/to/dsh-image-studio
git fetch --tags
git pull --ff-only

# 或固定到某个版本
git checkout v0.29.0
```

然后重启 DSH，或在插件管理器里禁用/启用一次「生图工作台」。HMR 只用于开发；普通用户重启最稳。

### 插件管理器安装

在插件管理器里更新/重装 `dsh-image-studio-workbench`，目标仍指向同一个 clone 目录。也可以走 profile 的 pnpm：

```powershell
dsh plugin --profile desktop update dsh-image-studio-workbench
```

注意：`dsh plugin` 只是把参数转发给 pnpm。如果当初是 `link:` 安装，`pnpm update` 不会帮你拉取 git 更新，仍然要先 `git pull`。

### 更新不会丢配置

Key、Base URL、模型、历史都在：

```text
$DSH_HOME/image-studio/
```

更新/重装插件不会清空这个目录。不要为了更新去删除它。

## 发布（GitHub-only）

1. 修改 `package.json` 的 `version`；
2. 提交并推送 `main`：`git push origin main`；
3. 可选但推荐：打 tag 并创建 Release：`git tag -a vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z`，再 `gh release create vX.Y.Z`。

插件内「检查更新」会比较 `main/package.json` 和最新 Release，取较高版本；市场更新跟随 GitHub 提交，不需要 npm。


## 使用

1. 点击侧边栏「生图工作台」。
2. 主面板选择服务商页签（Agnes / GPT Image / Grok / MiniMax H3 / 豆包 Seedream / Gemini Nano Banana / 兼容接口）。
3. 点右上角「配置」，在「服务商」下拉里选择，给**当前服务商**填 Key、Base URL、模型、默认参数；Agnes 配置里有「获取 Agnes Key」直达平台。保存 Key 后可点「嗅探模型」，从服务商 `/v1/models` 拉取列表；勾选需要的模型（可多选）后保存，主面板下拉只显示勾选的模型。Nano Banana 在配置页可选择 **Gemini 原生**（`generateContent` / `imageConfig`）或 **OpenAI 兼容**（`/v1/images/generations`，适合 New API / Sub2API 中转）；Seedream 使用火山方舟 ARK Key，默认模型为 Seedream 5.5，也可切换到 5.0 Pro / 4.0。
4. 需要图生图时，在提示词下方点「添加参考图」，可选择或拖入多张 PNG / JPEG / WebP（按服务商上限，Seedream 5.5 / 5.0 Pro 最多 10 张，4.0 最多 14 张，Nano Banana 最多 5 张）；缩略图会显示在参考图区域，可逐张移除。
5. 输入提示词，点「生成图片」。
6. 生成后结果右上角有全屏图标、**删除**、**下载原图**（PNG/JPEG/WebP）和「复制路径」；点全屏图标或图片本身可全屏查看（Esc/点背景关闭，全屏内也可删除/下载），历史缩略图右上角也可删除。

或直接发送：

```text
# 第一条：文生图
/image gpt 2k 16:9 一只戴宇航头盔的橘猫

# 同一对话第二条：自动基于上一张修改
/image 把背景改成雨夜霓虹街道，保留橘猫和头盔

# 同一对话想重新文生图：加 --new
/image --new agnes 1k 1:1 一只在窗边晒太阳的猫

# 也支持显式参数（老写法）
/image --provider openai --size 1024x1024 --quality high 一只戴宇航头盔的橘猫
```

`/image` 不是 DSH 斜杠命令，而是消息里的调用语法；发送后由模型调用 `image_studio_generate` 工具。工具返回的图片会留在当前对话里，不会跳到工作台；输入框会像普通消息一样清空，之后可以继续聊天。需要下载原图、看历史或换更多参数时再点侧边栏「生图工作台」。

提示：GPT Image 没有 2K/4K 档，`gpt 2k 16:9` 会映射为 `1536x1024`（竖图为 `1024x1536`，方形为 `1024x1024`）；Grok/Agnes 保留原生 2K 档。

简写规则：**开头的服务商/尺寸/比例可以任意顺序写**，遇到第一个不认识的词就开始当提示词。`gpt 2k 16:9`、`grok 2k 9:16`、`agnes 1k 1:1`、`2k 16:9` 都行。

`--provider` 支持 `agnes`、`openai`（别名 `gpt`）、`grok`、`minimax`、`seedream`（别名 `doubao`/`doubao-seedream`）、`nanobanana`（别名 `nano-banana`/`gemini`）、`openai-compatible`（别名 `compatible`/`custom`）。

`/image` 工具支持对话内连续修改：第一条生成，第二条起自动把上一张作为参考图；`/image --new <提示词>` 强制重新文生图。

## 数据位置

| 路径 | 内容 |
|---|---|
| `$DSH_HOME/image-studio/credentials.json` | `{ "keys": { "agnes": "...", "openai": "...", "grok": "...", "openai-compatible": "..." } }` |
| `$DSH_HOME/image-studio/config.json` | `defaultProvider` 与每个服务商的 Base URL / 模型 / 默认参数 |
| `$DSH_HOME/image-studio/history.json` | 全部生成元数据（含 provider，不设上限） |
| `$DSH_HOME/image-studio/outputs/` | 生成的 PNG/JPEG/WebP/GIF |
| `$DSH_HOME/image-studio/offline/` | 资源包索引：`prompts/<id>.json`、`gallery/<id>.json`；图片仍留在用户自己的目录 |
| 参考图 | 只在浏览器内存中参与当前请求；不写入 history、outputs 或任何配置文件 |

`$DSH_HOME` 默认是 `~/.dsh`（Windows：`C:\Users\<你>\.dsh`）。

## 导入资源

提示词库或参考图库右上角点「导入资源」：

- **从 GitHub 拉取**：仅用于「手绘风格库」ZIP 资源包，填写 ZIP URL，Host 会下载并导入。
- **导入资源包**：填写 `manifest.json` 的路径（或包含 `manifest.json` / `index.json` / `pack.json` 的目录），也可以直接选 ZIP。图片路径相对于清单文件所在目录，也可以额外指定「图片根目录」。
- ComfyUI 资源包需单独导入（开发仓库可内置缩略图用于调试）；墨图 AI 首次在线读取并缓存；NavXD、GPT-Image2、UPMA 仍直接访问各自网页，不通过 GitHub 资源包。

手绘风格库资源包：由 `scripts/build-handraw-pack.mjs` 从 [yang0/handraw-style](https://github.com/yang0/handraw-style) 的 reference 数据构建，包含 **372 个风格 + 170 个版式 + 36 个主题色**，约 34MB。原作者：**yang0**，原仓库：<https://github.com/yang0/handraw-style>。该资源包不随插件打包，默认从 GitHub Release 的 `handraw-pack-v1.zip` 拉取。
- 导入后，在提示词卡片上点击「组合」即可把该条加入顶部「组合提示词」对应分区（风格/版式/配色）；已选项显示为带序号的小标签，右上角 × 可单独清除。点击「填入组合提示词」按顺序拼接后填入主输入框，ID 只用于选择，不会写进提示词。卡片上的「填入」仍会直接填入该条提示词。

提示词包示例：

```json
{
  "id": "my-prompts",
  "label": "我的爬取提示词",
  "home": "https://example.com/prompts",
  "items": [
    {
      "id": "p1",
      "title": "示例提示词",
      "prompt": "完整的提示词正文",
      "image": "images/p1.jpg",
      "category": "插画",
      "styles": ["扁平"],
      "scenes": ["室内"]
    }
  ]
}
```

参考图包示例：

```json
{
  "id": "my-gallery",
  "label": "我的参考图",
  "items": [
    {
      "id": "g1",
      "title": "示例姿势",
      "thumb": "thumbs/g1.jpg",
      "full": "full/g1.jpg",
      "category": "站姿",
      "group": "标准系",
      "tags": ["全身"]
    }
  ]
}
```

参考图包也接受中文键名：`缩略图` / `原图` / `预览图` / `姿势名称` / `服装名称` / `分类` / `体系` / `标签` / `检索` / `姿势编号` / `角度`。

开发者接口（本机 Host，前缀 `/image-studio`）：

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/offline/packs` | 列出 `{ prompts: [...], gallery: [...] }` |
| `POST` | `/offline/import` | `{ "kind": "prompts" \| "gallery", "manifestPath": "..." }`，支持目录、`manifest.json` 或 ZIP；或直接提交 `{ "kind": "...", "manifest": {...}, "baseDir": "..." }` |
| `POST` | `/offline/pull` | `{ "kind": "prompts" \| "gallery", "url": "https://.../pack.zip" }`，从 HTTPS 拉取 ZIP 资源包 |
| `POST` | `/offline/remove` | `{ "kind": "...", "id": "..." }`，只删索引，不删图片 |
| `GET` | `/offline/file?kind=prompts&pack=my-prompts&path=images/p1.jpg` | 读取包内图片 |
| `GET` | `/prompts/catalog?source=offline:my-prompts` | 提示词包目录（支持 `q` / `page` / `section` / `category` / `style` / `scene`） |
| `GET` | `/gallery/catalog?library=offline:my-gallery` | 参考图包目录 |

安全限制：所有图片必须位于清单目录（或 `baseDir`）内，只接受 png / jpg / jpeg / webp / gif；单个资源包最多 20,000 条、清单最大 64MB、ZIP 最大 160MB、解压后最大 512MB，单张图片最大 32MB。资源包提示词条目还支持 `section` 分区（`styles` / `layouts` / `colors`）以及 `author` / `authorUrl` 署名信息。

## 配置字段

顶层：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `enabled` | `true` | 总开关 |
| `defaultProvider` | `agnes` | `/image` 未写 `--provider` 时使用；点击面板服务商页签会自动更新 |
| `providers.<id>.*` | 见下表 | 每个服务商的独立配置 |
| `allowRemoteAccess` | `false` | 开启后允许经反向代理 / 远程入口访问；授权交给 dsh 的 `connection` 服务（Host/Origin + 登录态） |
| `allowedHostnames` | `[]` | `connection` 服务不可用时的兜底 Host 白名单；端口会被忽略 |
| `schema` | `openai` | 仅兼容接口：`openai`（GPT Image）或 `minimax`（MiniMax H3），决定 payload 与面板字段 |
| `galleryBaseUrl` | `https://ai-pose-gallery.anhao.app` | 参考图库地址；可改成自建镜像 |

每个 `providers.<id>`：

| 字段 | 说明 |
|---|---|
| `baseUrl` | 根地址；不能带查询参数 |
| `endpointPath` | 默认 `/v1/images/generations`，兼容中转可改 |
| `model` | 默认模型 |
| `size` | 默认尺寸；Agnes/Grok 用 1K/2K，OpenAI 用 1024x1024 等 |
| `ratio` | 仅 Agnes/Grok 使用 |
| `quality` | 仅 OpenAI/Grok 使用 |

Key 的环境变量兜底（文件 Key 优先）：

| 服务商 | 环境变量 |
|---|---|
| Agnes | `DSH_IMAGE_STUDIO_AGNES_API_KEY`，兼容旧 `DSH_IMAGE_STUDIO_API_KEY` |
| OpenAI | `DSH_IMAGE_STUDIO_OPENAI_API_KEY` |
| Grok | `DSH_IMAGE_STUDIO_GROK_API_KEY` |
| MiniMax H3 | `DSH_IMAGE_STUDIO_MINIMAX_API_KEY` |
| 豆包 Seedream | `DSH_IMAGE_STUDIO_SEEDREAM_API_KEY` |
| Gemini Nano Banana | `DSH_IMAGE_STUDIO_NANOBANANA_API_KEY` |
| 兼容接口 | `DSH_IMAGE_STUDIO_OPENAI_COMPATIBLE_API_KEY` |

Key 优先级：**`credentials.json` 中该服务商的 Key > 该服务商环境变量 > 无**；不会读取其他服务商的 Key，也不会读取 dsh 的模型凭据。

### 反向代理与远程入口

默认只服务回环连接（`127.0.0.1` / `::1`），带 `X-Forwarded-For` 的请求一律拒绝。要让 `https://dsh.example.com` 这类入口也能用，在 profile patch 中显式开启：

```yaml
- id: image-studio
  name: dsh-image-studio-workbench
  config:
    allowRemoteAccess: true
    # 可选：仅在 connection 服务不可用时作为兜底
    allowedHostnames:
      - dsh.example.com
      - 203.0.113.7:3080
```

开启后每个请求交给 dsh 的 `connection.requestRejection()`——和 dsh 其他路由同一套 Host/Origin 围栏和浏览器登录态检查，未登录返回 401。没有该服务时退回 `allowedHostnames`，名单外仍然 403。

图片地址按**当前请求的入口**生成（域名、tailnet 名、裸 IP 各用各的）；没有请求上下文时用 dsh 的对外地址（`--public-url`），再拿不到就退回相对路径，不会出现 `http://0.0.0.0:3080/...` 这种浏览器加载不了的地址。在 DSH Desktop 的 `dsh-app://app` 页面中，工作台和自定义工具卡会把这类插件图片地址在客户端转为同源相对路径，经由已认证的桌面协议桥加载；普通 HTTP(S) 页面保持绝对地址。

## 开发与测试

```powershell
# 多服务商宿主冒烟（mock 上游）：Key 隔离、请求体、image_studio_generate、文件路由
$env:DSH_HOME='D:\deepseek\_smoke-home'
node scripts/smoke-host.mjs
```

设计、请求映射、Key 存储、两条调用链路和改动点见 [docs/design.md](docs/design.md)。

## 致谢

参考图库与提示词库的数据来自以下公开项目/站点，版权归各自作者所有。除「漫剧生图」内置的 15 条选定提示词外，本插件只在运行时读取，不打包内容；ComfyUI 资源包需单独导入：

- **AI 角色参考图库（中文版）** — 姿势 / 服装 / 人像三库：<https://github.com/anhao/ai-pose-gallery-zh> · <https://ai-pose-gallery.anhao.app/>
- **NavXD 提示词库** — 社区出图与可复制 prompt：<https://navxd.com/prompt-template-library?cat=image>
- **GPT-Image2 Prompt Gallery** — GPT-Image2 案例库：<https://gpt-image2.canghe.ai/#gallery>
- **Open Storyboard Canvas** — 漫剧生图的分镜/全景/工具提示词：<https://github.com/ganbo-gab/open-storyboard-canvas>
- **ComfyUI 风格 / 情绪卡提示词** — 黑鹤大佬整理：<https://pan.quark.cn/s/8e9f47e61174>
- **墨图 AI 提示词库** — 公开 AI 绘画提示词：<https://motuart.com/prompts>

感谢以上作者与维护者。

## 备注

- GPT Image 使用标准 `/v1/images/generations` JSON body；参考图编辑走 `/v1/images/edits` multipart，支持 1–5 张（重复 `image` 字段）。
- Grok Imagine 使用 `grok-imagine-image-2.0` 的 `aspect_ratio` + `resolution` + `quality`；如果 xAI 改了参数，Base URL/模型可改，body 变更需要同步 `lib/providers.js`。
- OpenAI 兼容档的 `auto` 尺寸会省略 `size` 字段，尽量兼容不同中转。
