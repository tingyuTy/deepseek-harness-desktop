'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const APP_NAME = 'dsh-desktop'

/** This project's root directory (the folder that holds package.json). */
function appRoot() {
  // electron/service/ (source) and public/electron/ (bundled main.js) are both
  // two levels below the project root.
  return path.resolve(__dirname, '..', '..')
}

/**
 * Default harness location: a `deepseek-harness` checkout kept as a sibling of
 * this app's directory. The user updates it in place with `git pull`; the
 * desktop shell never writes into it.
 * @param {string} root - this app's root directory.
 */
function defaultHarnessDir(root) {
  return path.resolve(root, '..', 'deepseek-harness')
}

/**
 * Whether a path lives inside an electron-builder `app.asar` archive. Such a
 * path names a file on disk, not a directory, so it is never a valid child
 * process `cwd` (spawn rejects it with ENOTDIR).
 * @param {string} p
 */
function isInsideAsar(p) {
  return p.split(path.sep).some(segment => segment === 'app.asar')
}

/**
 * Per-user config directory (where `config.json` lives).
 * @param {{ env: Record<string, string|undefined>, homeDir: string, platform: string }} deps
 */
function configDir({ env, homeDir, platform }) {
  if (env.DSH_DESKTOP_CONFIG_DIR) return path.resolve(env.DSH_DESKTOP_CONFIG_DIR)
  if (platform === 'darwin') return path.join(homeDir, 'Library', 'Application Support', APP_NAME)
  if (platform === 'win32') return path.join(env.APPDATA || path.join(homeDir, 'AppData', 'Roaming'), APP_NAME)
  return path.join(env.XDG_CONFIG_HOME || path.join(homeDir, '.config'), APP_NAME)
}

/**
 * Choose how to launch `dsh web`, in preference order:
 *
 * 1. `built`  — the checkout's built CLI (`apps/cli/lib/bin.js`): a single node
 *    process whose SIGTERM relays cleanly. Requires `pnpm run build` first.
 * 2. `source` — `pnpm -C <harnessDir> dsh web` (the repo's own script over tsx).
 * 3. `system` — a `dsh` executable on PATH (e.g. an npm-installed package).
 *
 * @param {{ harnessDir: string, exists: (p: string) => boolean, node?: string, pnpm?: string, dsh?: string }} deps
 * @returns {{ kind: 'built'|'source'|'system', command: string[] }}
 */
function resolveLaunch({ harnessDir, exists, node = 'node', pnpm = 'pnpm', dsh = 'dsh' }) {
  const builtBin = path.join(harnessDir, 'apps', 'cli', 'lib', 'bin.js')
  if (exists(builtBin)) {
    return { kind: 'built', command: [node, '--expose-internals', builtBin, 'web'] }
  }
  const packageJson = path.join(harnessDir, 'package.json')
  if (exists(packageJson)) {
    // Source launch: run bin.ts directly with tsx + the flag. `pnpm dsh web`
    // cannot inject `--expose-internals`, which the harness's HMR service needs.
    const srcBin = path.join(harnessDir, 'apps', 'cli', 'src', 'bin.ts')
    return { kind: 'source', command: [node, '--expose-internals', '--import', 'tsx/esm', srcBin, 'web'] }
  }
  return { kind: 'system', command: [dsh, 'web'] }
}

/**
 * The self-contained `dsh` CLI bundled into the packaged app (方案②).
 *
 * The packaging step runs `npm install --prefix build/extraResources/dsh
 * @deepseek-ai/dsh`, and electron-builder copies that into the app's
 * `Resources/extraResources/dsh`. The `node` argv0 below is a placeholder:
 * dsh-host runs the CLI's real `bin.js` on Electron's own Node
 * (`ELECTRON_RUN_AS_NODE=1`) — not the `.bin/dsh` shebang and not system node —
 * so the packaged app needs nothing installed on the host machine.
 *
 * `process.resourcesPath` only points at the app bundle in a packaged app; in
 * dev (and under plain node tests) it is absent or foreign, so this returns
 * null and the harness-dir resolution below takes over.
 * @param {(p: string) => boolean} exists
 * @returns {{ kind: 'bundled', command: string[], cwd: string } | null}
 */
function bundledDshCommand(exists) {
  const resources = process.resourcesPath
  if (typeof resources !== 'string' || resources === '') return null
  const dshRoot = path.join(resources, 'extraResources', 'dsh')
  const bin = path.join(dshRoot, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  if (!exists(bin)) return null
  return { kind: 'bundled', command: ['node', '--expose-internals', bin, 'web'], cwd: dshRoot }
}

/**
 * Resolve the effective configuration from (lowest to highest priority):
 * defaults → `config.json` → `DSH_DESKTOP_*` environment variables.
 *
 * Recognized `config.json` fields:
 * - `harnessDir` (string)  — absolute path to a deepseek-harness checkout.
 * - `command`   (string[]) — full launch argv override, excluding `--port`
 *                            (which is always appended).
 * - `port`      (number)   — listen port; `0` lets the OS pick a free one.
 *
 * Environment overrides: `DSH_DESKTOP_HARNESS_DIR`, `DSH_DESKTOP_PORT`,
 * `DSH_DESKTOP_CONFIG_DIR`.
 *
 * @param {object} [options] - test seam.
 * @param {Record<string, string|undefined>} [options.env]
 * @param {string} [options.homeDir]
 * @param {string} [options.platform]
 * @param {string} [options.appRoot]
 * @param {(p: string) => boolean} [options.exists]
 * @param {(p: string) => string} [options.readFile]
 * @param {string} [options.node]
 * @param {string} [options.pnpm]
 * @param {string} [options.dsh]
 */
function loadConfig(options = {}) {
  const env = options.env ?? process.env
  const homeDir = options.homeDir ?? os.homedir()
  const platform = options.platform ?? process.platform
  const root = options.appRoot ?? appRoot()
  const exists = options.exists ?? fs.existsSync
  const readFile = options.readFile ?? (p => fs.readFileSync(p, 'utf8'))
  const node = options.node ?? 'node'
  const pnpm = options.pnpm ?? 'pnpm'
  const dsh = options.dsh ?? 'dsh'

  const dir = configDir({ env, homeDir, platform })
  const filePath = path.join(dir, 'config.json')

  let file = {}
  if (exists(filePath)) {
    const text = readFile(filePath)
    if (text.trim() !== '') {
      try {
        file = JSON.parse(text)
      } catch (error) {
        throw new Error(`dsh-desktop: ${filePath} is not valid JSON: ${error.message}`)
      }
    }
  }

  const harnessDir = path.resolve(env.DSH_DESKTOP_HARNESS_DIR ?? file.harnessDir ?? defaultHarnessDir(root))

  const portRaw = env.DSH_DESKTOP_PORT ?? file.port ?? 0
  const port = Number(portRaw)
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`dsh-desktop: invalid port ${JSON.stringify(portRaw)} (expected an integer 0–65535)`)
  }

  const bundled = bundledDshCommand(exists)
  const launch = Array.isArray(file.command) && file.command.length > 0
    ? { kind: 'custom', command: file.command.map(String) }
    : bundled ?? resolveLaunch({ harnessDir, exists, node, pnpm, dsh })

  // The child must run in a real directory. The bundled CLI runs in its own
  // directory inside Resources (outside asar); otherwise use the harness dir,
  // or fall back to home when `root` lives inside app.asar (which spawn
  // rejects with ENOTDIR).
  const cwd = launch.kind === 'bundled'
    ? bundled.cwd
    : exists(harnessDir) && !isInsideAsar(harnessDir)
      ? harnessDir
      : isInsideAsar(root) ? homeDir : root

  return {
    harnessDir,
    command: launch.command,
    launchKind: launch.kind,
    cwd,
    port,
    configDir: dir,
    configFile: filePath,
  }
}

module.exports = { loadConfig, resolveLaunch, bundledDshCommand, appRoot, defaultHarnessDir, configDir, isInsideAsar }
