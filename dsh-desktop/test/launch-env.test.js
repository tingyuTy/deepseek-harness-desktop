'use strict'

const { test } = require('node:test')
const assert = require('node:assert')
const { probeLoginShell, resolveArgv0 } = require('../electron/service/launch-env.js')

test('probeLoginShell parses PATH/node/pnpm/dsh from a login shell', () => {
  const fakeSpawn = () => ({
    error: null,
    stdout:
      '___DSH_PROBE_PATH/opt/homebrew/bin:/usr/bin\n' +
      '___DSH_PROBE_NODE/opt/homebrew/bin/node\n' +
      '___DSH_PROBE_PNPM/opt/homebrew/bin/pnpm\n' +
      '___DSH_PROBE_DSH/usr/local/bin/dsh\n',
    stderr: '',
  })
  const probe = probeLoginShell(['/bin/zsh'], fakeSpawn)
  assert.strictEqual(probe.path, '/opt/homebrew/bin:/usr/bin')
  assert.strictEqual(probe.node, '/opt/homebrew/bin/node')
  assert.strictEqual(probe.pnpm, '/opt/homebrew/bin/pnpm')
  assert.strictEqual(probe.dsh, '/usr/local/bin/dsh')
})

test('probeLoginShell ignores interactive startup noise', () => {
  const fakeSpawn = () => ({
    error: null,
    stdout:
      'welcome banner from .zshrc\n' +
      '___DSH_PROBE_PATH/usr/bin\n' +
      '___DSH_PROBE_NODE/usr/bin/node\n',
  })
  const probe = probeLoginShell(['/bin/zsh'], fakeSpawn)
  assert.strictEqual(probe.node, '/usr/bin/node')
})

test('probeLoginShell skips a failing shell and tries the next', () => {
  const calls = []
  const fakeSpawn = shell => {
    calls.push(shell)
    if (shell === '/bin/zsh') return { error: new Error('ENOENT'), stdout: null }
    return { error: null, stdout: '___DSH_PROBE_PATH/usr/bin\n___DSH_PROBE_NODE/usr/bin/node\n' }
  }
  const probe = probeLoginShell(['/bin/zsh', '/bin/bash'], fakeSpawn)
  assert.deepStrictEqual(calls, ['/bin/zsh', '/bin/bash'])
  assert.strictEqual(probe.node, '/usr/bin/node')
})

test('probeLoginShell returns null when every shell fails', () => {
  const probe = probeLoginShell(['/bin/zsh'], () => ({ error: new Error('no'), stdout: null }))
  assert.strictEqual(probe, null)
})

test('resolveArgv0 leaves explicit paths unchanged', () => {
  assert.strictEqual(resolveArgv0('/usr/local/bin/node', null), '/usr/local/bin/node')
  assert.strictEqual(resolveArgv0('node', { node: null }), 'node')
})

test('resolveArgv0 maps bare names through the probe and falls back when unresolved', () => {
  const probe = { node: '/opt/homebrew/bin/node', pnpm: '/opt/homebrew/bin/pnpm', dsh: null }
  assert.strictEqual(resolveArgv0('node', probe), '/opt/homebrew/bin/node')
  assert.strictEqual(resolveArgv0('pnpm', probe), '/opt/homebrew/bin/pnpm')
  assert.strictEqual(resolveArgv0('dsh', probe), 'dsh') // not resolved → bare fallback
})
