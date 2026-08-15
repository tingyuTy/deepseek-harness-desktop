'use strict'

const { test } = require('node:test')
const assert = require('node:assert')
const { loadConfig, resolveLaunch, bundledDshCommand } = require('../electron/service/dsh-config.js')

test('resolveLaunch prefers the built binary (with --expose-internals)', () => {
  const exists = p => p.endsWith('apps/cli/lib/bin.js') || p.endsWith('package.json')
  const result = resolveLaunch({ harnessDir: '/h', exists })
  assert.strictEqual(result.kind, 'built')
  assert.deepStrictEqual(result.command, ['node', '--expose-internals', '/h/apps/cli/lib/bin.js', 'web'])
})

test('resolveLaunch falls back to source via tsx when only package.json exists', () => {
  const exists = p => p.endsWith('package.json')
  const result = resolveLaunch({ harnessDir: '/h', exists })
  assert.strictEqual(result.kind, 'source')
  assert.deepStrictEqual(result.command, ['node', '--expose-internals', '--import', 'tsx/esm', '/h/apps/cli/src/bin.ts', 'web'])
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

test('bundledDshCommand finds the bundled CLI under resourcesPath', () => {
  const saved = process.resourcesPath
  try {
    process.resourcesPath = '/App/DeepSeek Harness.app/Contents/Resources'
    const exists = p => p.endsWith('extraResources/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js')
    const bundled = bundledDshCommand(exists)
    assert.strictEqual(bundled.kind, 'bundled')
    assert.deepStrictEqual(bundled.command, [
      'node',
      '--expose-internals',
      '/App/DeepSeek Harness.app/Contents/Resources/extraResources/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js',
      'web',
    ])
  } finally {
    if (saved === undefined) delete process.resourcesPath
    else process.resourcesPath = saved
  }
})

test('loadConfig prefers the bundled CLI when present over the sibling harness', () => {
  const saved = process.resourcesPath
  try {
    process.resourcesPath = '/App/Resources'
    const exists = p => p.endsWith('extraResources/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js')
    const cfg = loadConfig({
      env: {},
      homeDir: '/Users/t',
      platform: 'darwin',
      appRoot: '/a',
      exists,
      readFile: () => '',
    })
    assert.strictEqual(cfg.launchKind, 'bundled')
    assert.strictEqual(cfg.command[0], 'node')
    assert.strictEqual(cfg.command[1], '--expose-internals')
    assert.ok(cfg.command[2].endsWith('lib/bin.js'))
  } finally {
    if (saved === undefined) delete process.resourcesPath
    else process.resourcesPath = saved
  }
})
