import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { secretSeed, sha256Hex } from './seed.js'

describe('sha256Hex', () => {
  it('matches the standard vectors and node crypto across block boundaries', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    for (const n of [55, 56, 63, 64, 65, 119, 200]) {
      const s = 'x'.repeat(n) + 'é'
      expect(sha256Hex(s)).toBe(createHash('sha256').update(s).digest('hex'))
    }
  })
})

describe('secretSeed', () => {
  it('depends on the secret, so the public part alone predicts nothing', () => {
    expect(secretSeed('a', 'r1:3')).not.toBe(secretSeed('b', 'r1:3'))
    expect(secretSeed('a', 'r1:3')).toBe(secretSeed('a', 'r1:3'))
  })
})
