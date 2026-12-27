# 大肥鱼 · DeepSeek Chat for Android

一个类似 Chatbox 的轻量 Android 聊天客户端：**只接入 DeepSeek 官方 API**，支持流式对话、思考过程、联网搜索与引用、图片理解、SVG 绘图并导出 PNG、本地会话历史、API 余额查询与官方充值入口、每轮花费估算与余额/上下文提醒、深浅主题，以及基于 GitHub 的应用内更新。

> 这是一个非官方个人客户端，与 DeepSeek 官方无关；使用需自备 DeepSeek API Key，并遵守 DeepSeek 开放平台协议。按需求**不包含 skills 系统**。

![界面预览](docs/screenshots/chat.png)

## 基本信息

| 项目 | 值 |
|---|---|
| 应用名 | 大肥鱼 |
| 包名 | `com.dafeiyu.app` |
| 版本 | 1.2.0（versionCode 3） |
| minSdk / targetSdk | 29（Android 10）/ 36（Android 16） |
| 架构 | 任意（纯 Java + WebView，无原生 so） |
| APK 体积 | 约 0.6 MB |
| 技术栈 | Android 原生 Java 壳 + 本地 WebView 前端（无 Gradle、无第三方 Android 依赖）；marked 与 DOMPurify 已内置在 assets |

目标设备：**ColorOS 17（Android 17）** 及其他 Android 10+ 设备。

## 功能

- **仅 DeepSeek 官方 API**：固定访问 `https://api.deepseek.com`，不接任何第三方模型 / 搜索服务。使用 Anthropic 兼容的 Messages 接口（`/anthropic/v1/messages`），SSE 流式。
- **模型**：
  - `deepseek-flash`（V4.1 Flash-1214）：原生多模态，支持联网搜索、阅读链接、图片理解。
  - `deepseek-v4-pro`：更强推理，**不支持图片理解**；开启联网搜索或附带图片时本次请求自动改用 `deepseek-flash`（界面会提示）；阅读链接工具仅 flash 生效。
- **思考过程**：`thinking` 开启/关闭，思考强度 低 / 高 / 最大（`output_config.effort`），流式展示可折叠思考过程。
- **联网搜索**：声明 DeepSeek 服务端工具 `deepseek_web_search`（非思考模式=联网搜索，思考模式=深度思考搜索）与 `deepseek_read_url`；展示搜索步骤、来源列表、正文引用角标。工具调用在服务端完成，客户端不执行任何工具。
- **图片理解**：系统相册/文件选择器选图 → 本地压缩为最长边 2048 的 JPEG → Base64 内联发送（单轮最多 4 张）。
- **创建简单图像**：DeepSeek API 没有图像生成模型，因此走「模型输出 SVG → 应用内渲染 → 保存 PNG」路线，适合图表、流程图、简笔画、海报卡片。聊天中「绘图」按钮会强化 SVG 输出指令；模型输出的 ```svg 代码块自动渲染成图片，点「保存图片」存到相册 `Pictures/大肥鱼`。**不是扩散模型那种照片级绘画。**
- **会话历史**：本地保存（`conversations.json`，带 `schemaVersion`），左侧抽屉按时间分组、搜索、重命名、删除；支持导出 JSON。
- **API Key 安全**：用 Android Keystore 的 AES-256-GCM 加密后保存在本机 SharedPreferences；界面只显示掩码；明文只会在请求时用于 `x-api-key` 头发送给 `api.deepseek.com`。
- **余额与充值**：设置页新增「余额与充值」，通过官方 `GET /user/balance` 查询账户金额（总额 / 充值余额 / 赠送余额）与可用状态；「去充值」和「用量 / 账单」会跳转到 platform.deepseek.com 官方网页（支付在网页完成）。抽屉底部新增钱包图标入口；打开设置时会自动刷新一次余额。
- **本轮花费**：每次助手回复完成后，在该条回复下方显示「本次花费约 ¥…」，按 DeepSeek 官网单价 × 本轮 token 用量（未命中缓存输入 / 缓存命中输入 / 输出）计算；按北京时间区分高峰 / 空闲时段，并内置 2026–2027 年中国法定节假日。费用为客户端估算，实际以 DeepSeek 官方账单为准。
- **提醒**：CNY 余额不足 ¥5 时，在输入框上方显示「大白饭要吃完啦」；最近一次请求估算的上下文 token 超过 1M 上限的 50% 时显示「上下文有点长了，接下来的对话会很贵喔」。两条提醒均使用 `#9980F6`。余额在每次对话结束、启动 App 和打开设置时后台查询；上下文用量按 API `message_start` 返回的输入 token 估算。
- **主题**：深色 / 浅色 / 跟随系统；状态栏图标颜色自动适配。
- **应用内更新**：读取 HTTPS 上的 `update.json`，下载 APK，校验 SHA-256、包名、版本号与签名证书（必须与已安装版本一致），用户确认后交给系统 PackageInstaller 覆盖安装；不静默下载/安装。支持启动时每天最多一次静默检查（只提示，不自动装）。

## 安装（ColorOS 17 / Android 17）

最新 APK 下载：[Releases](https://github.com/zlk555/dafeiyu-updates/releases)（本机构建输出：`build/dafeiyu-1.2.0.apk`）。

- 源码仓库：[zlk555/dafeiyu](https://github.com/zlk555/dafeiyu)
- 更新仓库：[zlk555/dafeiyu-updates](https://github.com/zlk555/dafeiyu-updates)

1. 把 APK 传到手机，用文件管理器打开；按提示允许「安装未知应用」。
2. 若系统提示「开发者验证 / 未经验证的应用」：这是 Android 17 / ColorOS 17 的新机制。可尝试在系统设置中关闭安全安装增强/验证后重试，或使用电脑执行（ADB 安装通常不受该弹窗影响）：

   ```bash
   adb install -r dafeiyu-1.2.0.apk
   ```

3. 首次打开会弹出欢迎页：填写 DeepSeek API Key（可在 [platform.deepseek.com](https://platform.deepseek.com/api_keys) 获取）→「保存并开始」。
4. 设置 →「测试连接」可验证 Key（调用 `GET /models`，不消耗生成 token）。
5. 更新功能首次使用需要允许「大肥鱼」安装未知应用（系统设置 → 应用 → 特殊应用权限 → 安装未知应用）。

### Android 开发者验证（有限范围分发）

如需在已启用 Android 开发者验证的地区/设备上通过邀请安装，可参考 [有限范围分发办理指南](docs/android-developer-verification.md)：该账号免费、无需身份证件，最多可邀请 50 台设备；指南内含大肥鱼 v1.2.0 的包名、签名证书 SHA-256 与逐步操作说明。（中国大陆当前不在首批强制执行地区，ADB 安装不受影响。）

### 权限

- `INTERNET`、`ACCESS_NETWORK_STATE`：访问 DeepSeek API / 更新源。
- `REQUEST_INSTALL_PACKAGES`：应用内更新安装新版本。
- 不申请存储、相机、通讯录等权限；选图使用系统文件选择器，保存 PNG 用 MediaStore，导出对话用系统文件保存对话框（SAF）。

## 使用提示

- 输入框下方三个开关：**联网搜索**、**深度思考**、**绘图**；右侧图片按钮添加图片。
- 顶部模型胶囊点击可切换模型与思考强度。
- 设置页「余额与充值」可查看 DeepSeek API 余额，并通过「去充值」「用量 / 账单」进入官方网页。
- 欢迎页快捷入口：查热点（联网）、看懂图片（选图）、画一只肥鱼（开启绘图）、写代码。
- 「绘图」模式只影响系统提示词；任何时候模型输出 ```svg 代码块或 SVG 直接开头的代码块都会被渲染为图片。
- 联网搜索工具本身按官方计费规则（自 2026-11-18 起服务端搜索/抓取的调用不单独计费，搜索结果拼进上下文按 token 计费），详见 [DeepSeek 定价页](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)。
- API 文档：[联网工具](https://api-docs.deepseek.com/zh-cn/guides/web_tools/)、[图像理解](https://api-docs.deepseek.com/zh-cn/guides/vision/)、[Anthropic API 兼容](https://api-docs.deepseek.com/zh-cn/guides/anthropic_api/)。

## 应用内更新

默认更新源已写入：`https://raw.githubusercontent.com/zlk555/dafeiyu-updates/main/update.json`（[zlk555/dafeiyu-updates](https://github.com/zlk555/dafeiyu-updates)）。也可以在 设置 →「更新」中修改更新源（`update.json` 的 HTTPS 地址），点击「检查更新」。

`update.json` 格式：

```json
{
  "versionCode": 2,
  "versionName": "1.1.0",
  "apkUrl": "https://github.com/<owner>/<repo>/releases/download/v1.1.0/dafeiyu-1.1.0.apk",
  "sha256": "64位小写十六进制 SHA-256",
  "size": 592090,
  "changelog": ["新增：...", "修复：..."],
  "publishedAt": "2026-12-24"
}
```

校验流程：下载 APK 到缓存 → 比对 SHA-256 → 解析 APK 的包名/versionCode/签名证书 → 与当前安装包一致且版本更高 → 检查「安装未知应用」权限 → PackageInstaller 调起系统安装器 → 用户确认 → 覆盖安装（会话、设置、API Key 保留）。

### 发布新版本的步骤

1. 改版本号并重新打包（`versionCode` 必须严格递增；签名必须保持同一把密钥）：

   ```bash
   KS_PASS=你的口令 VERSION_CODE=2 VERSION_NAME=1.1.0 bash scripts/build.sh
   ```

2. 在更新仓库 `zlk555/dafeiyu-updates` 的 GitHub Releases 创建 tag `v1.1.0`，上传 `build/dafeiyu-1.1.0.apk`。
3. 生成新的 `update.json`：

   ```bash
   python scripts/make_update_json.py \
     --apk build/dafeiyu-1.1.0.apk \
     --version-code 2 --version-name 1.1.0 \
     --apk-url https://github.com/zlk555/dafeiyu-updates/releases/download/v1.1.0/dafeiyu-1.1.0.apk \
     --changelog "新增：..." --changelog "修复：..." \
     --out github/update.json
   ```

4. 把 `github/update.json` 提交到更新仓库 `zlk555/dafeiyu-updates` 的 `main` 分支（源码改动提交到 `zlk555/dafeiyu`）。
5. 更新源地址即 `https://raw.githubusercontent.com/zlk555/dafeiyu-updates/main/update.json`（已写入 `app/assets/js/app.js` 的 `DEFAULT_UPDATE_URL`）。

> GitHub 的 `raw.githubusercontent.com` / Release 下载在部分网络下可能不稳定；更新失败不会影响正常聊天，也可以随时在设置里更换更新源地址到自建 HTTPS 静态托管。

## 签名密钥（重要）

- 发布版本的 keystore 由维护者本地保存（`signing/dafeiyu-release.jks`，PKCS12，alias `dafeiyu`），**不随本仓库分发**。构建时用环境变量提供口令：`KS_PASS=你的口令 bash scripts/build.sh`（key 口令不同时用 `KEY_PASS` 单独指定）。
- 如果本机没有 keystore，构建脚本会在 `signing/` 下生成一把新的；请立即备份。**换密钥或卸载重装后，新包无法覆盖旧包，本地会话会丢失。**
- 所有版本必须使用同一把密钥；应用内更新会校验新 APK 的签名证书与当前安装包一致，拒绝任何签名不一致的更新包。
- 已发布版本的签名证书 SHA-256：`49fae2fd46a1b2a0693a85055118fcf1716fdf2fd7719da76da73a4fe31eedfe`（用 `apksigner verify --print-certs` 核对）。
- **不要提交 `signing/`、`toolchain/`、`build/` 和本机测试产物**（见 `.gitignore`）。

## 构建

本项目不使用 Gradle，构建脚本直接调用 Android SDK 工具：

```bash
KS_PASS=你的口令 bash scripts/build.sh
# 输出 build/dafeiyu-1.2.0.apk
```

需要：

- JDK 17
- Android SDK `platforms/android-36/android.jar`
- Android SDK build-tools 36.0.0（`aapt2`、`zipalign`、`apksigner`、`d8`）
- Python 3（打包 `classes.dex` 时调用；重新生成图标需 Pillow）

路径可用环境变量覆盖：`JAVA_HOME`、`ANDROID_JAR`、`BUILD_TOOLS`、`PYTHON`、`KEYSTORE`、`KEY_ALIAS`、`KS_PASS`、`KEY_PASS`。本机工具链放在 `toolchain/`（已被 `.gitignore` 排除，不随仓库分发）。

脚本流程：`aapt2 compile` → `aapt2 link`（包含 assets）→ `javac --release 8` → `d8` → 将 `classes.dex` 加入 APK → `zipalign` → `apksigner sign`（v3）→ 校验。

`scripts/make_icons.py` 从 `brand/icon-source.jpg` 生成各密度启动图标与自适应图标前景。

## 源码结构

```
app/
  AndroidManifest.xml
  res/                      图标、主题、字符串
  assets/                   本地 WebView 前端（不加载远程页面）
    index.html
    css/app.css
    js/app.js               全部 UI / 状态 / 流式解析 / 更新交互
    lib/marked.min.js       Markdown 解析（MIT）
    lib/purify.min.js       HTML 净化（Apache-2.0 / MPL-2.0）
    icon.png
  java/com/dafeiyu/app/
    MainActivity.java       WebView 容器、系统栏/输入法 insets、选图/导出/剪贴板/JS 回调
    Bridge.java             @JavascriptInterface 桥（仅本地页面可调用）
    ApiClient.java          DeepSeek Messages API SSE 客户端（图片转 Base64、错误处理）
    UpdateManager.java      update.json 检查、APK 下载/SHA-256/签名校验、PackageInstaller
    InstallResultReceiver.java  安装结果广播接收
    ImageStore.java         图片压缩/Exif 旋转/本地存储/相册保存
    SecureStore.java        Android Keystore AES-GCM 存储 API Key
    Util.java               文件/哈希/原子写入
brand/                      图标源图
build/                      本地构建产物（不提交）
scripts/                    build.sh、make_icons.py、make_update_json.py
signing/                    本地发布签名 keystore（不提交）
docs/screenshots/           界面截图
test/                       无头浏览器 UI 测试（mock 了 Android 桥，不进入 APK）
```

## 测试

- **真机验证（2026-12-24）**：在 ColorOS 17 / Android 17 设备（PJD110，`PJD110_17.0.0.100(CN01)`，SDK 37）上安装并运行成功。首启闪退原因：`MainActivity.setupWindow()` 在 `setContentView()` 之前调用了 `getWindow().getInsetsController()`，Android 17 此时 DecorView 尚未创建而抛 NPE；已改为 `setContentView()` 之后再设置窗口，并改用 `decorView.getWindowInsetsController()` + 空值/异常保护。修复后真机上配置 API Key 发送「测试」已收到 DeepSeek 真实流式回复（含思考过程），无崩溃。
- 前端用 `test/index.html` + `test/mock-nf.js`（模拟 Android 桥与 SSE 流）在桌面 Edge 手机视口下测试；`test/tools/flow.js`、`shot.js`、`errstop.js` 覆盖：引导页保存 Key、发送/流式渲染、历史回传 payload、绘图 SVG 渲染与 PNG 导出、图片附带自动切 flash、更新下载/安装、主题/设置切换、会话重命名、错误提示、停止生成。
- 端点可达性：用无效 Key 请求 `/models` 与 `/anthropic/v1/messages` 返回 401，错误格式与客户端处理一致。
- 真机上建议再逐项点一遍：设置 → 测试连接；开启联网搜索提问并检查来源/引用；发一张图片；开启绘图生成 SVG 并保存 PNG；设置 → 检查更新（需先填更新源）。

## 已知限制

- DeepSeek API 没有图像生成模型：图像创建仅支持 SVG 矢量图（图表/流程图/简笔画/卡片），无法生成照片级写实图像。
- `deepseek-v4-pro` 不支持图片；联网搜索/图片会自动使用 `deepseek-flash`。
- 图片输入：JPEG/PNG/GIF/WebP 经本地压缩统一转 JPEG；GIF 动图只保留首帧效果。
- 应用内更新依赖 GitHub 连通性；不解压/不静默安装，每次更新需用户确认。
- ColorOS 17 / Android 17 的开发者验证与外部来源安装限制可能影响首次侧载，详见「安装」一节。
- 会话历史保存在应用私有目录，卸载即清除；导出 JSON 不包含 API Key。
- `test/tools/node_modules`、`test/edge-profile*` 等本机测试产物不应提交到公开仓库。
