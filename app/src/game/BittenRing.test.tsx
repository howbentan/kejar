import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import BittenRing, { bites } from './BittenRing'

afterEach(cleanup)

describe('bites (house arrest ring, design 2026-12-11)', () => {
  it('bites is empty at 0 and covers the whole ring at 1', () => {
    expect(bites(0)).toHaveLength(0)
    expect(bites(1)).toHaveLength(40)
  })

  it("bites start at 12 o'clock and go clockwise", () => {
    const [first, next] = bites(0.1)
    expect(first.cx).toBeCloseTo(150)
    expect(first.cy).toBeLessThan(150)
    expect(next.cx).toBeGreaterThan(first.cx)
    expect(first.r).toBe(30)
  })

  it('bites clamps outside 0..1', () => {
    expect(bites(-1)).toEqual([])
    expect(bites(2)).toHaveLength(40)
  })
})

describe('BittenRing', () => {
  it('carries how much is eaten, and glows red only with a bearing', () => {
    const { container, rerender } = render(<BittenRing eaten={0.25} nearAngle={null} />)
    expect(container.querySelector('.bitten-ring')).toHaveAttribute('data-eaten', '0.250')
    expect(container.querySelector('.bitten-near')).toBeNull()
    rerender(<BittenRing eaten={0.25} nearAngle={90} />)
    expect(container.querySelector('.bitten-near')).not.toBeNull()
  })
})
