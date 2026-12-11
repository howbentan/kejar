import { describe, expect, it } from 'vitest'
import { coverage, makeGrid, paintSegment, SAFE_COVERAGE } from './paint.js'

describe('paint your mum green: the coverage grid (design 2026-12-11)', () => {
  it('a fresh grid has no coverage', () => {
    expect(coverage(makeGrid(24, () => true))).toBe(0)
  })

  it('painting outside the shape counts for nothing', () => {
    const g = makeGrid(24, (x) => x < 0.5)
    paintSegment(g, { x: 0.9, y: 0 }, { x: 0.9, y: 1 }, 0.05)
    expect(coverage(g)).toBe(0)
  })

  it('a stroke across the middle covers a band', () => {
    const g = makeGrid(24, () => true)
    paintSegment(g, { x: 0, y: 0.5 }, { x: 1, y: 0.5 }, 0.1)
    expect(coverage(g)).toBeGreaterThan(0.15)
    expect(coverage(g)).toBeLessThan(0.25)
  })

  it('zig-zags reach 75%', () => {
    const g = makeGrid(24, () => true)
    for (let i = 0; i < 6; i++) {
      const y = (i + 0.5) / 6
      paintSegment(g, { x: 0, y }, { x: 1, y }, 0.1)
    }
    expect(coverage(g)).toBeGreaterThanOrEqual(SAFE_COVERAGE)
  })

  it('painting the same place twice adds nothing', () => {
    const g = makeGrid(24, () => true)
    paintSegment(g, { x: 0, y: 0.5 }, { x: 1, y: 0.5 }, 0.1)
    const once = coverage(g)
    paintSegment(g, { x: 0, y: 0.5 }, { x: 1, y: 0.5 }, 0.1)
    expect(coverage(g)).toBe(once)
  })
})
