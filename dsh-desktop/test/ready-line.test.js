'use strict'

const { test } = require('node:test')
const assert = require('node:assert')
const { parseReadyLine } = require('../electron/service/ready-line.js')

test('parses the canonical readiness line', () => {
  assert.deepStrictEqual(
    parseReadyLine('dsh web: http://127.0.0.1:43182'),
    { url: 'http://127.0.0.1:43182', port: 43182 },
  )
})

test('parses the readiness line with a LAN suffix', () => {
  assert.deepStrictEqual(
    parseReadyLine('dsh web: http://127.0.0.1:43182 (LAN: http://192.168.1.5:43182)'),
    { url: 'http://127.0.0.1:43182', port: 43182 },
  )
})

test('ignores unrelated output', () => {
  assert.strictEqual(parseReadyLine('some ordinary log line'), null)
  assert.strictEqual(parseReadyLine(''), null)
  assert.strictEqual(parseReadyLine(undefined), null)
  assert.strictEqual(parseReadyLine(null), null)
})

test('rejects a non-loopback URL (safety: the window must stay loopback)', () => {
  assert.strictEqual(parseReadyLine('dsh web: http://0.0.0.0:80'), null)
  assert.strictEqual(parseReadyLine('dsh web: http://example.com:43182'), null)
})
