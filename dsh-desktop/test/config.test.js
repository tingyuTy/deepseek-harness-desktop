'use strict'

const { test } = require('node:test')
const assert = require('node:assert')
const { loadConfig, resolveLaunch } = require('../electron/service/dsh-config.js')

test('resolveLaunch prefers the built binary', () => {
  const exists = p => p.endsWith('apps/cli/lib/bin.js') || p.endsWith('package.json')
  const result = resolveLaunch({ harnessDir: '/h', exists })
  assert.strictEqual(result.kind, 'built')
  assert.deepStrictEqual(result.command, ['node', '/h/apps/cli/lib/bin.js', 'web'])
})

test('resolveLaunch falls back to source via pnpm when only package.json exists', () => {
  const exists = p => p.endsWith('package.json')
  const result = resolveLaunch({ harnessDir: '/h', exists })
  assert.strictEqual(result.kind, 'source')
  assert.deepStrictEqual(result.command, ['pnpm', '-C', '/h', 'dsh', 'web'])
})

test('resolveLaunch falls back to a PATH dsh when no harness dir is present', () => {
  const result = resolveLaunch({ harnessDir: '/h', exists: () => false })
  assert.strictEqual(result.kind, 'system')
  assert.deepStrictEqual(result.command, ['dsh', 'web'])
})

test('loadConfig reads config.json', () => {
  const exists = p => p.endsWith('config.json')
  const readFile = () => JSON.stringify({ port: 43182 })
  const cfg = loadConfig({
    env: {},
    homeDir: '/Users/test',
    platform: 'darwin',
    appRoot: '/app/dsh-desktop',
    exists,
    readFile,
  })
  assert.strictEqual(cfg.port, 43182)
  assert.strictEqual(cfg.launchKind, 'system') // no harness files present
  assert.deepStrictEqual(cfg.command, ['dsh', 'web'])
})

test('loadConfig honors DSH_DESKTOP_HARNESS_DIR and DSH_DESKTOP_PORT env overrides', () => {
  const cfg = loadConfig({
    env: { DSH_DESKTOP_HARNESS_DIR: '/custom/harness', DSH_DESKTOP_PORT: '8080' },
    homeDir: '/Users/test',
    platform: 'linux',
    appRoot: '/app/dsh-desktop',
    exists: () => false,
    readFile: () => '',
  })
  assert.strictEqual(cfg.harnessDir, '/custom/harness')
  assert.strictEqual(cfg.port, 8080)
})

test('loadConfig rejects an invalid port', () => {
  assert.throws(
    () => loadConfig({ env: { DSH_DESKTOP_PORT: 'nope' }, homeDir: '/h', platform: 'linux', appRoot: '/a', exists: () => false, readFile: () => '' }),
    /invalid port/,
  )
})

test('loadConfig falls back to the home directory for cwd when running inside app.asar', () => {
  const cfg = loadConfig({
    env: {},
    homeDir: '/Users/test',
    platform: 'darwin',
    appRoot: '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar',
    exists: () => false,
    readFile: () => '',
  })
  assert.strictEqual(cfg.cwd, '/Users/test')
  assert.strictEqual(cfg.launchKind, 'system')
})
