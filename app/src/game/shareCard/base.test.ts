import { afterEach, describe, expect, it, vi } from 'vitest'
import { cardBase, cardLayers, fallbackBase, mapBase, MAP_WAIT_MS, type MapLike } from './base'

const arena = {
  boundary: [
    { lat: 3.0, lng: 101.0 },
    { lat: 3.0, lng: 101.01 },
    { lat: 3.01, lng: 101.01 },
    { lat: 3.01, lng: 101.0 },
  ],
  jail: { lat: 3.005, lng: 101.005 },
}
const W = 1080
const H = 1920

afterEach(() => vi.useRealTimers())

/** A pretend map: fires `idle` when told, projects lng/lat to a simple grid, and remembers remove(). */
function fakeMap(idle: boolean) {
  const handlers: Record<string, () => void> = {}
  const canvas = document.createElement('canvas')
  const m: MapLike & { removed: boolean } = {
    removed: false,
    once: (ev, cb) => {
      handlers[ev] = cb
      if (ev === 'idle' && idle) queueMicrotask(cb)
    },
    getCanvas: () => canvas,
    project: ([lng, lat]) => ({ x: (lng - 101) * 100000, y: (3.01 - lat) * 100000 }),
    remove: () => {
      m.removed = true
    },
  }
  return m
}

describe('fallbackBase', () => {
  it('fits the park inside the card, further north higher up and drawn narrower (perspective)', () => {
    const b = fallbackBase(arena, [], W, H)
    expect(b.image).toBeNull()
    const pts = arena.boundary.map(b.project)
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(W)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(H)
    }
    const south = b.project({ lat: 3.0, lng: 101.005 })
    const north = b.project({ lat: 3.01, lng: 101.005 })
    expect(north.y).toBeLessThan(south.y)
    const width = (lat: number) => Math.hypot(b.project({ lat, lng: 101.0 }).x - b.project({ lat, lng: 101.01 }).x, b.project({ lat, lng: 101.0 }).y - b.project({ lat, lng: 101.01 }).y)
    expect(width(3.01)).toBeLessThan(width(3.0))
  })

  it('never gives NaN, even for a park that is a single point', () => {
    const b = fallbackBase({ boundary: [{ lat: 3, lng: 101 }, { lat: 3, lng: 101 }, { lat: 3, lng: 101 }], jail: { lat: 3, lng: 101 } }, [], W, H)
    const p = b.project({ lat: 3, lng: 101 })
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
  })
})

describe('mapBase', () => {
  it(`gives up (null) after ${MAP_WAIT_MS} ms when the map never settles, and removes it`, async () => {
    vi.useFakeTimers()
    const m = fakeMap(false)
    const out = mapBase(arena, [], W, H, () => m)
    await vi.advanceTimersByTimeAsync(MAP_WAIT_MS + 10)
    await expect(out).resolves.toBeNull()
    expect(m.removed).toBe(true)
  })

  it('once the map settles: its picture, map projections for the points asked for, then the map removed', async () => {
    const m = fakeMap(true)
    const station = { lat: 3.004, lng: 101.006 }
    const b = await mapBase(arena, [station], W, H, () => m)
    expect(b).not.toBeNull()
    expect(b!.image).toBeInstanceOf(HTMLCanvasElement)
    expect(b!.project(station)).toEqual({ x: expect.closeTo(600, 1), y: expect.closeTo(600, 1) })
    expect(m.removed).toBe(true)
  })
})

describe('cardBase', () => {
  it('uses the hand-drawn park when the map gives up', async () => {
    const b = await cardBase(arena, [], W, H, async () => null)
    expect(b.image).toBeNull()
  })
})

describe('mapBase when settling goes wrong', () => {
  it('gives null and removes the map if reading the settled map throws (lost WebGL context, a bad projection)', async () => {
    const m = fakeMap(true)
    m.project = () => {
      throw new Error('lost context')
    }
    await expect(mapBase(arena, [], W, H, () => m)).resolves.toBeNull()
    expect(m.removed).toBe(true)
  })
})

describe('the real map on the card', () => {
  it('stands the buildings up in 3D and hides the flat ones', () => {
    const vis: string[] = []
    const layers = new Set(['buildings', 'buildings-line', 'buildings-3d'])
    const m = {
      getLayer: (id: string) => (layers.has(id) ? { id } : undefined),
      setLayoutProperty: (id: string, _k: string, v: string) => void vis.push(`${id}:${v}`),
      addSource: () => {},
      addLayer: () => {},
      addImage: () => {},
      hasImage: () => false,
    }
    cardLayers(m as never, { boundary: [{ lat: 3, lng: 101 }, { lat: 3.01, lng: 101 }, { lat: 3.01, lng: 101.01 }], jail: { lat: 3.005, lng: 101.005 } })
    expect(vis).toEqual(expect.arrayContaining(['buildings-3d:visible', 'buildings:none', 'buildings-line:none']))
  })
})
