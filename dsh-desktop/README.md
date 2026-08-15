# dsh-desktop — DeepSeek Harness 桌面壳

基于 [electron-egg](https://github.com/dromara/electron-egg) 的 DeepSeek Harness 桌面外壳。
启动时把 `dsh web` 当**子进程**拉起，再用原生窗口打开 `http://127.0.0.1:<port>`。

**方案②：打包时把自包含的 `dsh` CLI 内置进 App**（npm 安装 `@deepseek-ai/dsh`），
并让它跑在 Electron 自带的 Node 上（22.22.1）。绿色包**开箱即用**：双击 → 跑起来，
**无需装 Node、无需任何配置**。

```
<parent>/
├── deepseek-harness/   ← 开发时才用到的源码仓库（可随时 git pull 独立更新）
└── dsh-desktop/        ← 本目录（桌面壳，打包后内置 dsh）
```

---

## 📦 打包命令（重点）

绿色包 = 免安装，解压/双击即用，**内置了 harness 引擎**。

### macOS → zip（内含 .app）

```sh
npm run package:mac                  # 当前架构
bash scripts/package-mac.sh --arm64  # 强制 Apple Silicon
```

### Windows → portable exe（单个文件，免安装）

> 在 **Windows 机器**上执行：

```sh
npm run package:win
```

### 产物位置

都在 **`out/`** 目录：

- macOS：`out/*.zip`（解压出 `DeepSeek Harness.app`）
- Windows：`out/*.exe`（portable）

### 打包脚本内部做的事

1. `npm install`（缺依赖时）；
2. `npm install @deepseek-ai/dsh` 到 `build/extraResources/dsh`（**内置 harness，约 344MB**）；
3. `ee-bin build --cmds=electron`（打包主进程）；
4. `electron-builder` 出绿色包。

> 内置的 dsh 版本默认 `@deepseek-ai/dsh@0.1.0-rc.6`，可用环境变量
> `DSH_DESKTOP_DSH_PACKAGE` 覆盖。

---

## 🚀 日常运行（开发模式）

开发模式**不打内置包**，直接复用同级 `../deepseek-harness` 源码（要求已构建）：

| 命令 | 作用 |
|---|---|
| `npm install` | 装桌面壳依赖（首次） |
| `npm run dev` | 开发模式启动（热重载） |
| `npm start` | 生产模式启动 |
| `npm run build-electron` | 只打包 `electron/` → `public/electron/main.js` |
| `npm test` | 跑单测 |

开发模式需要 harness 已构建：

```sh
cd ../deepseek-harness
corepack enable && pnpm install && pnpm run build
```

---

## ⚙️ 配置 harness 路径（一般用不到）

**方案②之后，打包版默认用内置 dsh，无需任何配置。**

以下仅在你想**覆盖内置引擎、改用别的 harness** 时才需要（优先级从高到低）：

1. `config.json` 的 `command`（完整启动命令）；
2. `config.json` 的 `harnessDir` 或环境变量 `DSH_DESKTOP_HARNESS_DIR`；
3. 内置 dsh（`Resources/extraResources/dsh`，打包版默认）；
4. 同级 `../deepseek-harness`（开发模式）。

配置文件位置：

- macOS：`~/Library/Application Support/dsh-desktop/config.json`
- Linux：`~/.config/dsh-desktop/config.json`
- Windows：`%APPDATA%\dsh-desktop\config.json`

```jsonc
{ "harnessDir": "/绝对路径/deepseek-harness" }
```

---

## 🎨 应用图标

已内置 DeepSeek 标志（源文件 `build/icons/icon.svg`，取自 `https://www.deepseek.com/harness/favicon.svg`），
并生成好 `icon.icns`（mac）/ `icon.ico`（win）/ `icon.png`（linux）。

换图标：改 `build/icons/icon.svg` 后重新生成（需 ImageMagick 和 macOS `iconutil`）：

```sh
magick -background none -density 2048 build/icons/icon.svg -resize 1024x1024 build/icons/icon-1024.png
rm -rf /tmp/icon.iconset && mkdir /tmp/icon.iconset
for s in 16 32 128 256 512; do
  magick build/icons/icon-1024.png -resize ${s}x${s} /tmp/icon.iconset/icon_${s}x${s}.png
  d=$((s*2)); magick build/icons/icon-1024.png -resize ${d}x${d} /tmp/icon.iconset/icon_${s}x${s}@2x.png
done
iconutil -c icns /tmp/icon.iconset -o build/icons/icon.icns
magick build/icons/icon-1024.png -define icon:auto-resize=256,128,64,48,32,16 build/icons/icon.ico
magick build/icons/icon-1024.png -resize 512x512 build/icons/icon.png
```

---

## ❓ 常见问题

- **`Electron failed to install correctly`** → Electron 二进制没下载成功，跑：
  `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js`
- **`command not found "node"`** → 只在**开发模式**才需要系统 node/pnpm/dsh（壳会通过登录 shell 探测）。
  **打包版无需系统 Node**：内置 dsh 跑在 Electron 自带的 Node 上。
- **`npm error EPERM ... Your cache folder contains root-owned files`** → npm 缓存损坏，跑一次：
  `sudo chown -R $(id -u):$(id -g) ~/.npm`
- **Node 版本**：打包版不依赖系统 Node（Electron 39 自带 Node 22.22.1，满足 harness 要求）。
  只有开发模式需要系统 Node ≥ 22.19。

> ✅ **开箱即用**：打包版内置了 harness（dsh）+ 运行时（Electron 的 Node），
> 目标机器**无需安装任何东西**。唯一的打包前置是「打包机上」能 `npm install`
> （修好 npm 缓存即可），与最终用户无关。

---

## 📁 目录结构（简略）

```
dsh-desktop/
├── cmd/             ee-bin 配置 + electron-builder 配置（打包入口）
├── electron/        主进程（main.ts / config / lifecycle / service）
├── public/          启动占位页 + 窗口图标
├── build/
│   ├── icons/       应用图标源文件与产物
│   └── extraResources/  打包时生成的「内置 dsh」（npm 安装，不提交 git）
├── scripts/         package-mac.sh / package-win.bat（一键打包）
└── test/            单测
```
