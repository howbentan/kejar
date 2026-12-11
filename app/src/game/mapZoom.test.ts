import { describe, expect, it } from 'vitest'
import { metresPerPixel, zoomForRadius } from './mapZoom'

describe('zoomForRadius (house arrest: the ring is the 26 m line, review fix)', () => {
  it('puts the radius at exactly that many pixels', () => {
    const z = zoomForRadius(26, 3.1, 120)
    expect(metresPerPixel(z, 3.1) * 120).toBeCloseTo(26, 6)
  })
  it('zooms in for more pixels, out for a bigger radius', () => {
    expect(zoomForRadius(26, 3.1, 240)).toBeCloseTo(zoomForRadius(26, 3.1, 120) + 1, 6)
    expect(zoomForRadius(52, 3.1, 120)).toBeCloseTo(zoomForRadius(26, 3.1, 120) - 1, 6)
  })
})
