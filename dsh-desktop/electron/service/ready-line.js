'use strict'

// The `dsh web` host prints exactly one readiness line once its whole Loader
// tree has settled (see @deepseek-ai/dsh-web-app's web-runtime plugin):
//
//   dsh web: http://127.0.0.1:<port>
//
// with an optional ` (LAN: http://<lan>:<port>)` suffix when the server binds
// all interfaces. The canonical URL is always loopback (the web app pins
// LOOPBACK_HOST to 127.0.0.1 and rejects `--host 0.0.0.0`), so we parse that
// URL and treat it as both the readiness signal and the address to load.

const READY_LINE = /dsh web:\s+(http:\/\/127\.0\.0\.1:\d+)/

/**
 * Parse a single line of host stdout for the canonical loopback URL.
 * @param {unknown} line - one line of output, without its trailing newline.
 * @returns {{ url: string, port: number } | null} the URL and its port, or null when the line is not the readiness line.
 */
function parseReadyLine(line) {
  if (typeof line !== 'string') return null
  const match = READY_LINE.exec(line)
  if (match === null) return null
  const url = match[1]
  const port = Number(new URL(url).port)
  return { url, port }
}

module.exports = { parseReadyLine }
