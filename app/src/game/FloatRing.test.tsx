import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ARREST_RADIUS_M } from '../../shared/arrest.js'
import FloatRing, { fallbackProjector, floatBands, keptBearings, insideEdge } from './FloatRing'

afterEach(cleanup)

const centre = { lat: 3.1, lng: 101.1 }
const project = fallbackProjector(centre, 340, 260)

describe('FloatRing (house arrest seen from the top, playtest 2026-12-13)', () => {
  it("the tube's inner edge is the 26 m line", () => {
    const inner = floatBands(project, centre).find((b) => b.theta === 180)!
    expect(inner.radiusM).toBeCloseTo(ARREST_RADIUS_M, 6)
  })

  it('the stand-in looks straight down: 26 m north is as far from the centre as 26 m east', () => {
    const c = project(centre)
    const north = project({ lat: centre.lat + ARREST_RADIUS_M / 111_320, lng: centre.lng })
    const east = project({ lat: centre.lat, lng: centre.lng + ARREST_RADIUS_M / (111_320 * Math.cos((centre.lat * Math.PI) / 180)) })
    expect(c.y - north.y).toBeCloseTo(east.x - c.x, 6)
  })

  it('draws each slice of the tube as one unbroken arc, so no seam shows at the sides', () => {
    const { container } = render(<FloatRing project={project} centre={centre} eaten={0} nearBearing={null} />)
    expect(container.querySelectorAll('.float-band')).toHaveLength(floatBands(project, centre).length)
  })

  it('sticker shading: the orange top, the darker orange sides', () => {
    const bands = floatBands(project, centre)
    expect(bands.find((b) => b.theta === 90)!.colour).toBe('#F5A524')
    expect(bands.find((b) => b.theta === 0)!.colour).toBe('#D9790F')
    expect(bands.find((b) => b.theta === 180)!.colour).toBe('#D9790F')
  })

  it('is eaten clockwise from north: half eaten keeps 180° to 360°', () => {
    const kept = keptBearings(0.5)
    expect(kept[0]).toBeCloseTo(180, 6)
    expect(kept.at(-1)).toBeCloseTo(360, 6)
    expect(keptBearings(1)).toEqual([])
    expect(keptBearings(0)[0]).toBe(0)
  })

  it('the map is clipped to the projected 26 m line', () => {
    const edge = insideEdge(project, centre)
    expect(edge.startsWith('polygon(')).toBe(true)
    const north = project({ lat: centre.lat + ARREST_RADIUS_M / 111_320, lng: centre.lng })
    expect(edge).toContain(`${north.x.toFixed(1)}px ${north.y.toFixed(1)}px`)
  })

  it('glows red nearest the player only when asked', () => {
    const { container, rerender } = render(<FloatRing project={project} centre={centre} eaten={0.2} nearBearing={null} />)
    expect(container.querySelector('.float-ring')).toHaveAttribute('data-eaten', '0.200')
    expect(container.querySelector('.float-near')).toBeNull()
    rerender(<FloatRing project={project} centre={centre} eaten={0.2} nearBearing={250} />)
    expect(container.querySelector('.float-near')).not.toBeNull()
  })

  it('a fully eaten ring draws no tube', () => {
    const { container } = render(<FloatRing project={project} centre={centre} eaten={1} nearBearing={null} />)
    expect(container.querySelectorAll('.float-band')).toHaveLength(0)
  })
})
