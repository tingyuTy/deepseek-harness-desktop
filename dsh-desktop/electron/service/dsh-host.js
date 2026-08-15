'use strict'

const { spawn } = require('node:child_process')
const { EventEmitter } = require('node:events')
const path = require('node:path')
const { parseReadyLine } = require('./ready-line.js')
const { probeLoginShell, resolveArgv0 } = require('./launch-env.js')

// The host prints its readiness line after the whole Loader tree has settled,
// so the line implies "/" is serving and "/api" is mounted. The HTTP probe
// below is belt-and-suspenders insurance against a half-dead server.
const READY_TIMEOUT_MS = 120_000
const STOP_GRACE_MS = 3_000
const HTTP_BUDGET_MS = 5_000
const STDERR_TAIL_LINES = 20

/**
 * Manages the `dsh web` child process: launch, readiness detection, log
 * passthrough, and graceful shutdown. This is the entire boundary between the
 * desktop shell and the DeepSeek Harness checkout — the two never share code,
 * only a loopback HTTP port.
 *
 * Events:
 * - `ready` (url)   — the host is serving and the window should load `url`.
 * - `exit`  (code, signal) — the host exited after becoming ready.
 */
class DshHost extends EventEmitter {
  /**
   * @param {{ command: string[], cwd: string, port: number }} config
   * @param {{ log?: (...args: unknown[]) => void }} [options]
   */
  constructor(config, options = {}) {
    super()
    this.config = config
    this.log = options.log ?? ((...args) => console.log(...args))
    this.child = null
    this.url = null
    this._stdoutBuf = ''
    this._stderrBuf = ''
    this._stderrTail = []
    this._settled = false
    this._readyTimer = null
    this._killTimer = null
    this._settle = null
    this._probe = null
  }

  /**
   * Spawn the host and resolve with its loopback URL once ready.
   * @returns {Promise<string>}
   */
  start() {
    if (this.child) return Promise.reject(new Error('DshHost already started'))
    const command = this.config.command

    // A Finder/Dock-launched macOS app gets a minimal PATH, so bare `node` /
    // `pnpm` / `dsh` are not on it. Recover the user's real environment from a
    // login shell once, then hand the full PATH to the child (so the harness's
    // own bash subprocesses also resolve tools).
    const probe = this._probe ?? (this._probe = probeLoginShell([
      process.env.SHELL, '/bin/zsh', '/bin/bash',
    ]))
    if (probe) {
      this.log(`[dsh-desktop] login shell ${probe.shell} → node=${probe.node ?? '(not found)'}`)
    }
    // The bundled harness (方案②) runs on Electron's own Node via
    // ELECTRON_RUN_AS_NODE=1, so NO system Node is required — true 开箱即用.
    // Electron 39 bundles Node 22.22.1, which satisfies the harness's ^22.19.
    const isBundled = this.config.launchKind === 'bundled'
    const argv0 = isBundled ? process.execPath : resolveArgv0(command[0], probe)
    const args = [...command.slice(1), '--port', String(this.config.port)]
    const childEnv = { ...process.env }
    if (isBundled) childEnv.ELECTRON_RUN_AS_NODE = '1'
    if (probe && probe.path) {
      childEnv.PATH = probe.path + (process.env.PATH ? path.delimiter + process.env.PATH : '')
    }
    this.log(`[dsh-desktop] launching ${JSON.stringify([argv0, ...args])} (cwd: ${this.config.cwd})`)

    return new Promise((resolve, reject) => {
      this._settle = (kind, value) => {
        if (this._settled) return
        this._settled = true
        if (this._readyTimer) {
          clearTimeout(this._readyTimer)
          this._readyTimer = null
        }
        if (kind === 'ok') resolve(value)
        else reject(value)
      }

      let child
      try {
        child = spawn(argv0, args, {
          cwd: this.config.cwd,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: childEnv,
        })
      } catch (error) {
        this._settle('err', this._startError(command, error))
        return
      }
      this.child = child

      child.stdout.on('data', chunk => this._onStdout(chunk.toString('utf8')))
      child.stderr.on('data', chunk => this._onStderr(chunk.toString('utf8')))
      child.on('error', error => this._settle('err', this._startError(command, error)))
      child.on('exit', (code, signal) => this._onExit(code, signal))

      this._readyTimer = setTimeout(() => {
        this._settle('err', new Error(
          `Timed out after ${READY_TIMEOUT_MS} ms waiting for the dsh web readiness line ` +
          '("dsh web: http://127.0.0.1:<port>").' + this._diag(),
        ))
        this.stop()
      }, READY_TIMEOUT_MS)
      this._readyTimer.unref?.()
    })
  }

  /**
   * Ask the child to shut down. SIGTERM is delivered synchronously (the host
   * handles it and exits 0), with a SIGKILL fallback for a stuck process.
   */
  stop() {
    const child = this.child
    if (!child) return
    if (child.exitCode !== null || child.signalCode !== null) return
    try {
      child.kill('SIGTERM')
    } catch {
      // Already reaped; nothing left to signal.
    }
    this._killTimer = setTimeout(() => {
      if (this.child && this.child.exitCode === null && this.child.signalCode === null) {
        try {
          this.child.kill('SIGKILL')
        } catch {
          // Already gone.
        }
      }
    }, STOP_GRACE_MS)
    this._killTimer.unref?.()
  }

  _onStdout(chunk) {
    const { lines, rest } = splitLines(this._stdoutBuf, chunk)
    this._stdoutBuf = rest
    for (const line of lines) {
      this.log(`[dsh] ${line}`)
      if (!this._settled) {
        const ready = parseReadyLine(line)
        if (ready) void this._verifyAndReady(ready)
      }
    }
  }

  _onStderr(chunk) {
    const { lines, rest } = splitLines(this._stderrBuf, chunk)
    this._stderrBuf = rest
    for (const line of lines) {
      this._stderrTail.push(line)
      if (this._stderrTail.length > STDERR_TAIL_LINES) this._stderrTail.shift()
      this.log(`[dsh:err] ${line}`)
    }
  }

  async _verifyAndReady(ready) {
    try {
      await waitForHttp(ready.url, HTTP_BUDGET_MS)
    } catch (error) {
      this._settle('err', new Error(`dsh web reported ready at ${ready.url} but did not answer HTTP: ${error.message}`))
      this.stop()
      return
    }
    this.url = ready.url
    this._settle('ok', ready.url)
    this.emit('ready', ready.url)
  }

  _onExit(code, signal) {
    if (this._killTimer) {
      clearTimeout(this._killTimer)
      this._killTimer = null
    }
    if (!this._settled) {
      this._settle('err', new Error(
        `dsh web exited before becoming ready (code ${code}, signal ${signal ?? 'none'}).` + this._diag(),
      ))
      return
    }
    this.emit('exit', code, signal)
  }

  _startError(command, error) {
    if (error.code === 'ENOTDIR') {
      return new Error(
        `Could not start dsh web: the child process working directory is not a real folder (${JSON.stringify(this.config.cwd)}).\n` +
        'The packaged app runs its code from inside app.asar (a file), which cannot be a working directory. ' +
        'Fix: set DSH_DESKTOP_HARNESS_DIR (or "harnessDir" in the config file) to your deepseek-harness checkout, or install `dsh` on PATH.',
      )
    }
    if (error.code === 'ENOENT') {
      return new Error(
        `Could not start dsh web: command not found ${JSON.stringify(command[0])}.\n` +
        'On macOS, apps launched from Finder/Dock get a minimal PATH, so this shell resolves node/pnpm/dsh ' +
        'through your login shell. Make sure they are installed (homebrew/nvm) and reachable from a normal ' +
        'terminal, or set a custom "command" (absolute paths) in the config file.\n' +
        `  Resolved launch command: ${JSON.stringify(command)}\n` +
        `  Working directory: ${this.config.cwd}`,
      )
    }
    return new Error(`Could not start dsh web: ${error.message}`)
  }

  _diag() {
    if (this._stderrTail.length === 0) return ''
    return '\n  Recent stderr:\n' + this._stderrTail.map(line => `    ${line}`).join('\n')
  }
}

/**
 * Split an incoming chunk against a partial-line buffer, returning complete
 * lines and the remaining partial tail.
 * @param {string} buffer - previous partial tail.
 * @param {string} chunk - new bytes.
 */
function splitLines(buffer, chunk) {
  let buf = buffer + chunk
  const lines = []
  let index
  while ((index = buf.indexOf('\n')) !== -1) {
    lines.push(buf.slice(0, index).replace(/\r$/, ''))
    buf = buf.slice(index + 1)
  }
  return { lines, rest: buf }
}

/**
 * Poll a URL until it answers 200, or the budget expires.
 * @param {string} url
 * @param {number} budgetMs
 */
async function waitForHttp(url, budgetMs) {
  const deadline = Date.now() + budgetMs
  let last
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) })
      if (response.ok) return
      last = new Error(`HTTP ${response.status}`)
    } catch (error) {
      last = error
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw last ?? new Error('timeout')
}

module.exports = { DshHost, splitLines, waitForHttp }
