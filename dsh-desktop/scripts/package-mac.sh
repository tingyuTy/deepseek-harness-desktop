#!/usr/bin/env bash
#
# Package dsh-desktop for macOS as a portable zip (绿色包: the .app inside,
# unzip and run — no installer) with electron-egg (ee-bin + electron-builder).
#
# Usage:
#   bash scripts/package-mac.sh            # current architecture
#   bash scripts/package-mac.sh --arm64    # force Apple Silicon
#
# Prerequisites: node + npm on PATH. The deepseek-harness checkout is NOT
# required here — this shell is built from this repo alone; the harness is only
# needed at runtime by the app.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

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
