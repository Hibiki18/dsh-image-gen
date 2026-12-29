<p align="center">
  <img src="icon.svg" width="64" height="64" alt="">
</p>

<h1 align="center">DSH 图片创作</h1>

<p align="center">在 DeepSeek Harness 侧栏或 DSH Go 手机面板生成、编辑图片，也可以让助手拟好提示词，由你确认后再生成。</p>

<p align="center">
  <a href="https://github.com/Hibiki18/dsh-image-gen/releases"><strong>查看发布的安装包</strong></a> ·
  <a href="docs/DSH-Go.md">Android 安装与使用</a> ·
  <a href="#安装">桌面安装</a> ·
  <a href="#连接图片模型">连接图片模型</a> ·
  <a href="#在会话里生图">会话生图</a> ·
  <a href="#常见问题">常见问题</a>
</p>

<p align="center">
  <img src="docs/narrow.png" width="26%" alt="深色侧栏中输入提示词，选择尺寸、画质和张数">
  <img src="docs/conversation.png" width="69%" alt="会话中直接预览并下载生成的山谷插画">
</p>

支持 Grok Imagine、GPT Image、MiniMax、Seedream、通义万相、Gemini、Venice 和兼容中转站。插件会下载图片链接或解码 Base64，将原图保存到本机。你可以从历史里挑一张继续编辑，也可以复用上次的提示词和参数。

> **费用提示**　侧栏点击「生成」会直接提交。助手通过本插件发起的每次生成都需要单独批准。请先核对站点、模型和张数，费用由你选择的图片服务收取。

## 安装

**Android 用户**可下载 [DSH Go 测试包 v1.5.0-beta.4](https://github.com/Hibiki18/dsh-image-gen/releases/download/v1.5.0-beta.4/dsh-image-gen-1.5.0-beta.4.tgz)。在本机引擎的「设置 → 插件 → 已安装 → 从本地导入」中直接选择 `.tgz`，无需解压。重启引擎后，点聊天输入框上方的「生图」打开原生精简页，无需启动 WebView。可选的紧凑画布在「全部功能 → 图片创作（画布）」。升级和密钥输入说明见 [DSH Go 使用说明](docs/DSH-Go.md)。

### 桌面和本机 Web

面向 Windows 上的 DeepSeek Harness 桌面版及本机 Web 版，适配版本为 `0.3.0-rc.3`。安装包内已包含编译好的前端，无需单独安装 Node.js。使用前请准备图片服务的 API Key。

1. **下载并解压。** 从 [Releases](https://github.com/Hibiki18/dsh-image-gen/releases/latest) 下载对应版本的 `dsh-image-gen-*.tgz`，解压到固定目录。如果第一次解压得到 `.tar` 文件，再解压一次。
2. **添加插件。** 打开 DSH 的 **插件 → 添加插件 → 本地文件夹**，选择解压后的 `package` 文件夹。选中的目录里应直接包含 `package.json`、`index.js`、`client.js` 和 `cordis.patch.yml`。使用源码 ZIP 时，先在仓库根目录运行 `npm ci`，再选择该目录。
3. **启用并重启。** 启用 `dsh-image-gen`，从系统托盘完全退出 DSH，再重新打开。请保留安装目录，DSH 通过本地链接加载插件。
4. **打开图片创作。** 在会话右上角展开右侧栏，新建标签页并选择 **图片创作**。已有会话也可点击输入区下方的 **生图**。

<details>
<summary>可选方式 · 用 PowerShell 安装到桌面版或本机 Web</summary>

已通过界面安装的用户可以跳过。首次使用时先启动一次 DSH，再完全退出。在解压后的 `package` 目录或仓库根目录打开 PowerShell，使用桌面版自带的 CLI。

```powershell
$cli = Join-Path $env:USERPROFILE 'AppData\Local\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd'
$folder = (Get-Location).Path.Replace('\', '/')
& $cli --version
& $cli plugin --profile desktop add "link:$folder"
```

安装到本机 Web 版时，将最后一行的 `desktop` 换成 `web`，然后重启对应服务。插件的管理和图片接口仅供本机已登录的所有者使用。

</details>

## 连接图片模型

进入 **图片创作 → 连接 → 添加连接**，或打开 **设置 → 图片创作**。

1. 选择协议，给连接起一个容易识别的名字。使用官方服务可保留预填地址，使用中转站请填写它提供的 API 前缀。
2. 填入 API Key。点击 **从站点读取模型**，再从列表添加所需型号。这一步不会生图。如果站点不提供模型列表，请直接输入完整模型 ID，保留 `-preview` 等后缀。
3. 点击 **保存连接**。回到「创作」，先选一张、保留其余默认值，输入提示词后再点击生成。

**同一站点可以添加多个连接。** 如果不同模型需要不同分组的 Key，可以按分组分别保存。用「设为默认」选择助手默认使用的连接，用「置顶」选择该连接的首个模型。侧栏临时切换模型不会改变助手的默认设置。

<details>
<summary>查看添加连接的界面</summary>

<img src="docs/connection.png" width="520" alt="填写协议、接口地址、密钥和模型 ID 的连接表单">

截图使用本机模拟服务。请用自己的服务地址和模型 ID 替换图中的示例值。

</details>

### 选择协议

对照服务商文档中的请求路径选择协议。同一个模型在不同站点可能使用不同的请求格式。

| 协议 | 适用场景 | 配置要点 |
| --- | --- | --- |
| [GPT Image](https://developers.openai.com/api/reference/resources/images/methods/generate/) | 文生图、[参考图编辑](https://developers.openai.com/api/reference/resources/images/methods/edit/)、局部重绘 | 可选尺寸、画质、背景和文件格式。JPEG 与 WebP 可调压缩质量。 |
| [MiniMax](https://platform.minimax.cn/docs/api-reference/image-generation-h3-generations) | H3、[image-01](https://platform.minimax.cn/docs/api-reference/image-generation-t2i) 系列 | H3 可指定像素宽高，或用画幅搭配分辨率。预设优先返回 Base64，H3 超过总面积限制时自动改用 URL。 |
| [Seedream](https://console.volcengine.com/ark/region%3Acn-beijing/docs/image-generation-api) | 火山方舟文生图、多参考图、组图 | 可填完整模型 ID 或 `ep-` 接入点。组图的张数代表上限，5.5 和 5.0 Pro / Flash 预设仅支持单图。 |
| [万相 Wan](https://help.aliyun.com/zh/model-studio/wan-image-generation-and-editing-api-reference) | 2.7 生成与编辑、2.6 文生图或编辑、旧版异步任务 | `wan2.6-image` 需要参考图。纯文字可选 `wan2.6-t2i`。百炼专属地址保留 `/api/v1`。 |
| [Gemini](https://ai.google.dev/gemini-api/docs/image-generation) | 原生 `generateContent` | 通常使用 `/v1beta` 前缀和 `x-goog-api-key`，从 `inlineData` 解码图片。 |
| [Venice](https://docs.venice.ai/api-reference/endpoint/image/generate) | 原生文生图、[单图编辑](https://docs.venice.ai/api-reference/endpoint/image/edit)、[多图编辑](https://docs.venice.ai/api-reference/endpoint/image/multi-edit) | 自动读取图片模型目录，按模型显示尺寸、画幅、分辨率、画质和参考图上限。 |
| [Grok Imagine](https://docs.grok.com/developers/model-capabilities/images/generation) | 文生图、单图和多图编辑 | 使用 xAI API Key，最多五张参考图，可按模型选择画幅、分辨率、画质和返回方式。 |
| 中转站 · Images | 兼容 OpenAI Images 的同步生成和编辑 | 按站点要求选择 multipart 或 JSON 编辑方式，可指定 URL 或 Base64 返回。 |
| 中转站 · Chat | 通过 `/chat/completions` 返回图片 | 支持消息图片块、图片链接和 Markdown 图片。站点要求时可开启图文输出。 |

### 配置 Venice

1. 添加连接时选择 **Venice**，保留 `https://api.venice.ai/api/v1` 和 Bearer 鉴权。插件会匿名读取[公开模型目录](https://docs.venice.ai/api-reference/endpoint/models/list)，在文生图和编辑两类中各预选首个可用模型。填入自己的 API Key，按需搜索、添加或移除模型，再保存连接。
2. 选择标有「文生图」的模型可一次申请 1–4 张。选择「编辑」模型并添加一张参考图可做单图编辑。输入多张图时，第一张是底图，后续图片按顺序提交。编辑每次输出一张。会话里可明确指定连接和编辑模型 ID。
3. 画幅、分辨率、画质等以连接保存时的模型能力为准。需要更新时，在编辑连接里点击 **从站点读取模型** 并保存。目录仅表示站点公布了该模型，实际可用性取决于密钥权限。高画质和高分辨率可能影响计费，提示词增强和联网搜索可能额外收费。

### 配置 Grok Imagine

添加连接时选择 **Grok Imagine**，保留 `https://api.grok.com/v1`，填入 xAI API Key。默认模型为 `grok-imagine-image-2.0`，点击 **从站点读取模型** 可查看该 Key 可用的图片模型。

空参考图时生成新图。添加一张时沿用原图画幅，添加两到五张时可指定新画幅。参考图可使用公开链接、会话附件、本地 PNG、JPEG、WebP 或历史图片。Windows 下 HTTPS 图片 API 请求和 Grok 官方图片下载可自动使用当前用户启用的手动系统代理，并遵守代理例外。

### 中转站地址怎么填

假设站点给出的文生图接口是 `https://example.com/v1/images/generations`，选择 **中转站 · Images**，接口地址填 `https://example.com/v1`。插件会在生成时拼接 `/images/generations`，添加参考图后改用 `/images/edits`。

- 转发厂商原生请求时，选择对应厂商协议，再替换 API 前缀。例如 Gemini 原生接口 `https://example.com/v1beta/models/{model}:generateContent` 的前缀是 `https://example.com/v1beta`。
- 在「高级连接选项」中选择 Bearer、`api-key`、`x-api-key`、`x-goog-api-key` 或无鉴权。**固定请求路径通常留空**，填写后生成与编辑都会使用同一路径。
- 远程服务请用 HTTPS，本机允许 HTTP。地址中不要包含密钥、账号密码或查询参数。更改地址或鉴权方式后需要重新输入密钥。
- 模型列表只说明站点公布了该 ID。请确认你的 Key 有相应权限。当前通用中转协议需要完整的非流式响应，万相以外的专用异步任务接口、SVG 和分层输出未适配。

## 在会话里生图

使用支持工具调用的聊天模型，试着发送下面任意一条消息。

> 请用图片创作生成一张横向插画。杏色的落日悬在蓝紫色的山谷上，远山层层叠叠，天空留白，不要文字。

> 以我这条消息的第一张附件为参考。保留山脊轮廓，把日落改成月夜，月亮放在左上角。

助手拟好请求后，你可以核对**完整提示词、目标站点、模型、张数和参考图**，展开「请求详情」查看其他参数。点击「批准本次生成」只授权这一次。拒绝、取消或无法获得批准时，插件不会提交请求。

<p align="center">
  <img src="docs/attachment.png" width="680" alt="会话审批卡片展示目标站点、模型、完整提示词和参考图，底部有拒绝与批准按钮">
</p>

### 内置 imagegen 技能

1.2.0 起，插件会在支持技能的 DSH 中注册 `imagegen`。日常直接说“帮我画……”即可，是否自动加载取决于会话模型及可用工具。要明确启用，在消息里输入 `/imagegen`，后面留一个空格再写需求。无需另装技能、配置第二个模型或把提示词转给其他服务。

> /imagegen 参考这两张立绘，画她们在夕阳下放学回家的横向插画。只参考造型，动作重新设计。

> /imagegen 只改刚才第二张里握书的手，保留人物表情、镜头、线条和配色。

> /imagegen 只帮我整理海报提示词，标题逐字写“夏日航线”，先别生成。

- 会话模型按任务区分新图、参考创作和局部编辑。简短要求会适度补足构图、视角和动作，明确要求“原样使用提示词”时按原文提交。多图按实际发送顺序在提示词中说明用途，审批卡可核对图号与附件号。
- 只整理提示词时无需提交图片请求。要出图时仍由你批准，再发到选定连接。侧栏直接生成沿用输入框原文。厂商自己的增强选项和会话技能各自独立。
- 会话生图成功或失败后，助手都会收到图片接口已返回的响应正文和 HTTP 状态。已保存的 Base64 图片和二进制图片会替换为本机绝对路径，其余识别出的 Base64 会替换为 `<base64，已省略>`。正文会遮盖已识别的凭据，保留临时签名链接。万相异步任务返回提交和最近一次查询的响应。
- 技能正文在 [skills/imagegen/SKILL.md](skills/imagegen/SKILL.md)。宿主未启用技能注册表或技能工具时，原有生图工具与侧栏仍可用。若已有同名项目或用户技能，DSH 优先使用它们。

如果同时启用了其他生图工具，可在消息里点名 `image_gen_generate`。想先了解可用模型，可以让助手调用 `image_gen_models`，它只读取本机配置。

<details>
<summary>查看工具参数和参考图编号</summary>

| 工具 | 用法 |
| --- | --- |
| `image_gen_models` | 可传 `profile`、`model`、参考图数量 `ref_count`（不含蒙版）和连续组图开关 `sequential`。每个连接只显示首个匹配模型的详细参数。 |
| `image_gen_generate` | 必填 `prompt`。可传 `profile`、`model`、`n`、`images`、`mask` 和当前协议支持的其他参数。 |

```json
{
  "prompt": "保留山脊轮廓，将日落改为月夜，月亮放在左上角",
  "images": ["attachment:1"],
  "n": 1
}
```

`attachment:1` 代表最近一条用户消息里的第一张图片。也可使用公网图片链接、上次结果的 `asset:编号` 或本机图片绝对路径。生成图片由会话卡片展示。需要助手观察成图时，请把图片附给支持视觉的聊天模型。

例如，给助手发送“用 D:/图片/参考图.png 做底图，把白天改成傍晚”。助手可把路径直接填入 `images`，也可以用已保存的图片路径继续编辑。`mask` 同样支持本机 PNG 路径。审批卡会显示实际路径和缩略图，批准后插件把预览对应的图片内容发送给图片服务。

</details>

## 编辑和保存

| 想做什么 | 操作 |
| --- | --- |
| 添加参考图 | 在提示词框粘贴或拖入 PNG、JPEG、WebP，点击「参考图」上传，或通过链接按钮添加公网图片。 |
| 局部重绘 | 选择支持蒙版的 GPT 或兼容连接，先添加参考图，再上传小于 4 MiB、与首图尺寸相同的 PNG 蒙版。透明区域表示需要重绘的位置。 |
| 继续编辑 | 打开「历史」，点图片下方的加号用作参考。选择「复用提示词和参数」可重新填入表单，参考图和蒙版需重新添加。 |
| 查看原图 | 点击图片放大，多张结果可用左右方向键切换。点击下载图标保存副本。 |
| 更改保存位置 | 在「连接 → 图片保存位置」选择文件夹，或输入本机绝对路径，点击「保存目录」。恢复默认后也要点击保存。 |

侧栏与会话共用图片目录。每个任务在提交时确定保存位置，切换目录不会搬移旧图。历史记录仍从原位置读取图片，请避免手动移动或重命名文件。

## 查看原始响应

DSH Go 从 **beta.4** 起支持在「生图 → 历史 → 选择记录 → 原始响应」中查看正文。手机端可复制当前页或保存完整响应，详见 [DSH Go 使用说明](docs/DSH-Go.md)。

从 **v1.1.0** 起，可以在生成结果、会话图片卡片和「历史」中点击 **原始响应**。如果已经收到链接但图片下载失败，先打开失败记录，尝试 **复制链接**，避免重复提交。

- 查看 HTTP 状态、内容类型、收到时间和响应正文。格式化视图会折叠长字段，切换「原文」可分页查看。复制与下载包含完整长字段。
- 二进制图片可用 Base64 预览，下载时保留原始文件。万相异步任务可以在「提交响应」和「最近查询」之间切换。
- 查看已保存的响应不会调用上游。旧版历史、审批被拒、没有收到完整响应或响应超限时没有可查看的原文。

> **分享前请检查内容。** 响应正文会遮盖已识别的密钥和常见凭据字段，但仍可能包含提示词、完整图片和带签名的临时链接。请勿将原始响应直接贴到公开 Issue。

## 常见问题

**填了密钥却没有模型，或遇到 401、403、404？**

先核对 API 前缀、协议、鉴权方式和 Key 所属分组。读取列表失败时可以手动添加模型 ID。路径中不要重复填写 `/v1`。保存过新连接但侧栏没有更新时，重新打开「图片创作」标签页。

**为什么显示生成超时或下载地址受限？**

等待上限为 10 分钟。「停止等待」不会撤销已发出的请求。有任务编号的万相记录可以在「历史」中继续查询，不会重新生成。其他情况先核对服务商的使用记录。下载结果时插件不会转发 API Key，代理、私网地址或过期链接可能导致下载失败。如果服务支持，下次可在「更多参数 → 返回方式」选择 Base64。

**图片、凭据和历史存在哪里？**

API Key 由 DSH 凭据服务管理。插件数据默认位于用户主目录下的 `.dsh/image-gen`，设置了 `DSH_HOME` 时使用 `$DSH_HOME/image-gen`。图片默认存放在 `images`，历史和响应分别保存在 `history` 和 `responses`。Base64 响应会额外占用磁盘空间。

**删除历史会同时删除该记录的原图和原始响应**，包括自选目录中的图片。需要保留的图片请先另存副本。删除连接只会移除该连接及其凭据。

**支持哪些格式和大小？**

结果支持 PNG、JPEG、WebP 和 GIF。本地参考图合计最多 45 MiB，单张图片最多 32 MiB，JSON 请求最多 64 MiB，响应最多 96 MiB。服务商可能有更严格的限制。

## 在电脑上预览手机面板

在项目根目录运行 `npm ci` 后执行 `npm run preview:go`，双击生成的 `preview/index.html`。修改代码期间也可运行 `npm run preview:go -- --watch`，保存后刷新浏览器即可。预览文件可单独复制到其他电脑，离线打开。

左侧模拟默认的原生精简页，右侧复用可选画布的 `ui/go/` 布局和控件。两边同步操作、独立滚动。可以试选本地图片、切换模型、检查小屏和大字体。首屏数据为浏览器测量值。预览仅使用模拟服务，不读写真实连接、历史和凭据。请用 `demo` 测试密钥输入框。

## 开发与验证

在仓库根目录使用 Node.js 24 运行以下命令。

```sh
npm ci
npm test
npm run build
npm pack
```

`lib/` 包含服务端逻辑和共享参数定义，`ui/` 中的 React 组件构建为 `client.js`。`mobile/` 提供 DSH Go 原生视图、凭据绑定、缩略图和会话媒体适配。`ui/go/` 中的紧凑页编译到 `canvas/`。`npm pack` 会重新构建两端，电脑预览的模拟服务不会打入安装包。原生 SDK 联调方法见 [DSH Go 使用说明](docs/DSH-Go.md#开发验证)。

[验证记录](https://github.com/Hibiki18/dsh-image-gen/blob/main/docs/验证记录.md) · [更多界面截图](https://github.com/Hibiki18/dsh-image-gen/tree/main/docs)

截图来自早期版本的 DSH 本机测试环境，使用模拟接口和示例插画。当前版本新增的保存位置和原始响应入口未出现在部分截图中。实际可用型号、参数、费用和生成效果取决于你配置的服务。
