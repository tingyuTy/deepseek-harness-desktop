# dsh-desktop — DeepSeek Harness 桌面壳

基于 [electron-egg](https://github.com/dromara/electron-egg) 的 DeepSeek Harness 桌面外壳。
它不修改 `deepseek-harness` 的代码：启动时把 `dsh web` 当**子进程**拉起，再用原生窗口打开 `http://127.0.0.1:<port>`。

```
<parent>/
├── deepseek-harness/   ← 原仓库（可随时 git pull 独立更新，与本壳零代码耦合）
└── dsh-desktop/        ← 本目录（桌面壳）
```

---

## 📦 打包命令（重点）

绿色包 = 免安装，解压/双击即用。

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

> 打包脚本内部依次做：`npm install`（缺依赖时）→ `ee-bin build --cmds=electron`（打包主进程）→
> `electron-builder` 出绿色包。所以直接跑 `package:mac` / `package:win` 即可，无需先手动 build。

---

## 🚀 日常运行

| 命令 | 作用 |
|---|---|
| `npm install` | 装依赖（首次，或依赖变化后） |
| `npm run dev` | 开发模式启动（热重载） |
| `npm start` | 生产模式启动 |
| `npm run build-electron` | 只把 `electron/` 打包成 `public/electron/main.js` |
| `npm test` | 跑单测 |

---

## 🛠 首次准备（只做一次）

**harness 侧**（让 `dsh web` 能跑起来，Node 需 ≥ 22.19）：

```sh
cd ../deepseek-harness
corepack enable      # 启用 pnpm
pnpm install
pnpm run build       # 产出 apps/cli/lib 与 apps/web/dist
```

**桌面壳侧**：

```sh
cd dsh-desktop
npm install          # 或 pnpm install
npm run dev          # 或 npm start
```

### 国内网络：Electron 二进制下载失败

`.npmrc` 已配好 npmmirror 镜像。若仍报 `Electron failed to install correctly`：

```sh
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js
# 或删掉重装：
rm -rf node_modules/electron node_modules/.pnpm/electron* && npm install
```

---

## ⚙️ 配置 harness 路径

**打包后的 App** 里，同级 `../deepseek-harness` 的自动探测失效，需要指定（任选其一）：

1. 配置文件（推荐，一劳永逸）：

   - macOS：`~/Library/Application Support/dsh-desktop/config.json`
   - Linux：`~/.config/dsh-desktop/config.json`
   - Windows：`%APPDATA%\dsh-desktop\config.json`

   ```jsonc
   { "harnessDir": "/绝对路径/deepseek-harness" }
   ```

2. 环境变量：`DSH_DESKTOP_HARNESS_DIR`。
3. 把 `dsh` 装到 PATH（走 system 模式）。

开发模式（`npm run dev`/`start`）不受影响，同级探测仍然有效。

---

## 🎨 应用图标

已内置 DeepSeek 标志（源文件 `build/icons/icon.svg`，取自 `https://www.deepseek.com/harness/favicon.svg`），
并生成好 `icon.icns`（mac）/ `icon.ico`（win）/ `icon.png`（linux）。

换图标的话，改 `build/icons/icon.svg` 后重新生成：

```sh
# 需要 ImageMagick(magick) 和 macOS 的 iconutil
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

- **`Electron failed to install correctly`** → 见上「国内网络」。
- **`command not found "node"`** → 打包版从 Finder/Dock 启动 PATH 极简，壳会通过登录 shell 探测 node/pnpm/dsh，
  确保它们在 homebrew/nvm 里、终端里能 `node -v` 即可。
- **harness 未构建** → 会自动回退到 `pnpm` 源码模式；仍不行会弹错误框，按提示检查 harness 是否 `pnpm run build`。
- **Node 版本**：ee-core 要求 ≥ 20.19，harness 要求 ≥ 22.19。

---

## 📁 目录结构（简略）

```
dsh-desktop/
├── cmd/             ee-bin 配置 + electron-builder 配置（打包入口）
├── electron/        主进程（main.ts / config / lifecycle / service）
├── public/          启动占位页 + 窗口图标
├── build/icons/     应用图标源文件与产物
├── scripts/         package-mac.sh / package-win.bat（一键打包）
└── test/            单测
```
