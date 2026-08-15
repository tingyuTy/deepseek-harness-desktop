@echo off
setlocal

rem Package dsh-desktop for Windows as a portable exe (绿色包: single
rem self-contained exe, no installer) with electron-egg (ee-bin + electron-builder).
rem
rem Usage: package-win.bat
rem
rem Prerequisites: node + npm on PATH. The deepseek-harness checkout is NOT
rem required here — this shell is built from this repo alone; the harness is only
rem needed at runtime by the app.

cd /d "%~dp0.."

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
