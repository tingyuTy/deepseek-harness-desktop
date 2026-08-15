'use strict'

const { spawnSync } = require('node:child_process')
const path = require('node:path')

// macOS apps launched from Finder/Dock inherit a minimal PATH
// (/usr/bin:/bin:...) that lacks homebrew/nvm bins, so `spawn('node')` fails
// with ENOENT even though the user can run `node` in a terminal. We recover the
// user's real environment by asking a login+interactive shell, which sources
// the profile files that put node/pnpm on PATH.
const MARK = '___DSH_PROBE_'
const PROBE_TIMEOUT_MS = 8000

/**
 * Ask one shell for its PATH and the resolved paths of node/pnpm/dsh.
 * Values are delimited with {@link MARK} so interactive startup noise (banners,
 * prompt themes) cannot corrupt parsing.
 *
 * @param {string} shell - the shell binary to probe.
 * @param {typeof spawnSync} spawnFn - test seam.
 * @returns {{ shell: string, path: string|null, node: string|null, pnpm: string|null, dsh: string|null } | null}
 */
function probeOneShell(shell, spawnFn) {
  const script =
    `echo "${MARK}PATH$(printf '%s' "$PATH")";` +
    `echo "${MARK}NODE$(command -v node 2>/dev/null)";` +
    `echo "${MARK}PNPM$(command -v pnpm 2>/dev/null)";` +
    `echo "${MARK}DSH$(command -v dsh 2>/dev/null)"`

  let result
  try {
    result = spawnFn(shell, ['-lic', script], { encoding: 'utf8', timeout: PROBE_TIMEOUT_MS })
  } catch {
    return null
  }
  if (!result || result.error || result.stdout == null) return null

  const out = String(result.stdout)
  const pick = key => {
    const match = out.match(new RegExp(MARK + key + '([^\\n]*)'))
    const value = match ? match[1].trim() : ''
    return value === '' ? null : value
  }
  return { shell, path: pick('PATH'), node: pick('NODE'), pnpm: pick('PNPM'), dsh: pick('DSH') }
}

/**
 * Probe the user's login shells (in order) until one yields an environment.
 * @param {string[]} shells - shell binaries to try, in order.
 * @param {typeof spawnSync} [spawnFn] - test seam.
 * @returns {ReturnType<typeof probeOneShell>}
 */
function probeLoginShell(shells, spawnFn = spawnSync) {
  for (const shell of shells) {
    if (!shell) continue
    const probe = probeOneShell(shell, spawnFn)
    if (probe) return probe
  }
  return null
}

/**
 * Resolve a bare command name (node/pnpm/dsh) to its absolute path using a
 * probe, leaving already-qualified paths untouched.
 * @param {string} name - argv[0] of the launch command.
 * @param {ReturnType<typeof probeLoginShell>} probe
 * @returns {string}
 */
function resolveArgv0(name, probe) {
  if (name.includes('/') || name.includes(path.sep)) return name
  if (probe) {
    const map = { node: probe.node, pnpm: probe.pnpm, dsh: probe.dsh }
    if (map[name]) return map[name]
  }
  return name
}

module.exports = { probeLoginShell, resolveArgv0, MARK }
