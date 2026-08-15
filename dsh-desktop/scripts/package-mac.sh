#!/usr/bin/env bash
#
# Package dsh-desktop for macOS as a portable zip (绿色包: the .app inside,
# unzip and run — no installer) with electron-egg (ee-bin + electron-builder).
#
# 方案②：打包时把自包含的 dsh CLI（npm 安装 @deepseek-ai/dsh）打进 App 的
# extraResources，运行时自动使用内置 harness —— 解压即用，无需配置 harnessDir。
#
# Usage:
#   bash scripts/package-mac.sh            # current architecture
#   bash scripts/package-mac.sh --arm64    # force Apple Silicon
#
# Prerequisites: node + npm on PATH。可设 DSH_DESKTOP_DSH_PACKAGE 覆盖内置版本。

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# 打进 App 的自包含 dsh CLI 版本（可用环境变量覆盖）。
DSH_PKG="${DSH_DESKTOP_DSH_PACKAGE:-@deepseek-ai/dsh@0.1.0-rc.6}"

ARM64=0
for arg in "$@"; do
  case "$arg" in
    --arm64) ARM64=1 ;;
    *) echo "error: unknown argument: $arg" >&2; exit 1 ;;
  esac
done

command -v node >/dev/null 2>&1 || { echo "error: node is required but not found on PATH" >&2; exit 1; }
command -v npm  >/dev/null 2>&1 || { echo "error: npm is required but not found on PATH" >&2; exit 1; }

if [ ! -d node_modules ]; then
  echo "==> installing dependencies (npm install)"
  npm install
else
  echo "==> node_modules present; skipping install"
fi

echo "==> bundling self-contained dsh CLI ($DSH_PKG)"
rm -rf build/extraResources/dsh
mkdir -p build/extraResources/dsh
npm install --prefix build/extraResources/dsh --no-audit --no-fund "$DSH_PKG"

echo "==> bundling electron/ -> public/electron/main.js"
npx ee-bin build --cmds=electron

echo "==> packaging macOS (zip 绿色包)"
if [ "$ARM64" = "1" ]; then
  npx ee-bin build --cmds=mac_arm64
else
  npx ee-bin build --cmds=mac
fi

echo
echo "Done. Artifacts in out/:"
ls -1 out 2>/dev/null | sed 's/^/  /' || true
