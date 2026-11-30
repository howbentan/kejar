// Tests for the map Worker's byte-range rules. Run: node --test map/worker.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRange, MAX_RANGE_BYTES } from './worker.js'

test('a normal PMTiles read is accepted as start and length', () => {
  assert.deepEqual(parseRange('bytes=0-16383'), { offset: 0, length: 16384, key: '0-16383' })
  assert.deepEqual(parseRange('bytes=100-199'), { offset: 100, length: 100, key: '100-199' })
})

test('no range, an open-ended range, a backwards range or one too big is refused', () => {
  assert.equal(parseRange(''), null)
  assert.equal(parseRange('bytes=100-'), null)
  assert.equal(parseRange('bytes=200-100'), null)
  assert.equal(parseRange(`bytes=0-${MAX_RANGE_BYTES}`), null)
  assert.equal(parseRange('bytes=0-1, 5-9'), null)
  assert.equal(parseRange('bytes=x-y'), null)
})
