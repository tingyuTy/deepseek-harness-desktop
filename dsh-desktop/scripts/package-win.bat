@echo off
setlocal

rem Package dsh-desktop for Windows as a portable exe (绿色包: single
rem self-contained exe, no installer) with electron-egg (ee-bin + electron-builder).
rem
rem 方案②：打包时把自包含的 dsh CLI（npm 安装 @deepseek-ai/dsh）打进 App 的
rem extraResources，运行时自动使用内置 harness —— 解压即用，无需配置 harnessDir。
rem
rem Usage: package-win.bat
rem
rem Prerequisites: node + npm on PATH。可设 DSH_DESKTOP_DSH_PACKAGE 覆盖内置版本。

cd /d "%~dp0.."

rem 打进 App 的自包含 dsh CLI 版本（可用环境变量覆盖）。
if "%DSH_DESKTOP_DSH_PACKAGE%"=="" set "DSH_DESKTOP_DSH_PACKAGE=@deepseek-ai/dsh@0.1.0-rc.6"

where node >nul 2>nul
if errorlevel 1 (
  echo error: node is required but not found on PATH
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo error: npm is required but not found on PATH
  exit /b 1
)

if not exist node_modules (
  echo ==^> installing dependencies ^(npm install^)
  call npm install
  if errorlevel 1 exit /b 1
) else (
  echo ==^> node_modules present; skipping install
)

echo ==^> bundling self-contained dsh CLI ^(%DSH_DESKTOP_DSH_PACKAGE%^)
if exist build\extraResources\dsh rmdir /s /q build\extraResources\dsh
mkdir build\extraResources\dsh
call npm install --prefix build\extraResources\dsh --no-audit --no-fund %DSH_DESKTOP_DSH_PACKAGE%
if errorlevel 1 exit /b 1

echo ==^> bundling electron/ -^> public/electron/main.js
call npx ee-bin build --cmds=electron
if errorlevel 1 exit /b 1

echo ==^> packaging Windows ^(portable 绿色包^)
call npx ee-bin build --cmds=win
if errorlevel 1 exit /b 1

echo.
echo Done. Artifacts in out\
dir /b out 2>nul

endlocal
