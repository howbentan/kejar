import { afterEach, describe, expect, it, vi } from 'vitest'
import { cardBase, cardLayers, fallbackBase, fallbackBuildings, mapBase, MAP_WAIT_MS, type MapLike } from './base'
import { featureFilter } from '@maplibre/maplibre-gl-style-spec'
import { pointInPolygon } from '../../../shared/geo.js'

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

  it('the park sits between the score and the power-ups, as wide as the card', () => {
    const ring = Array.from({ length: 24 }, (_, i) => ({ lat: 3.005 + 0.004 * Math.sin((i / 24) * Math.PI * 2), lng: 101.005 + 0.004 * Math.cos((i / 24) * Math.PI * 2) }))
    const b = fallbackBase({ boundary: ring, jail: { lat: 3.005, lng: 101.005 } }, [], W, H)
    const pts = ring.map(b.project)
    const xs = pts.map((p) => p.x)
    const ys = pts.map((p) => p.y)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(W * 0.9)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(H * 0.4)
    expect(Math.max(...ys)).toBeLessThanOrEqual(H * 0.82)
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
      setFilter: () => {},
      addSource: () => {},
      addLayer: () => {},
      addImage: () => {},
      hasImage: () => false,
    }
    cardLayers(m as never, { boundary: [{ lat: 3, lng: 101 }, { lat: 3.01, lng: 101 }, { lat: 3.01, lng: 101.01 }], jail: { lat: 3.005, lng: 101.005 } })
    expect(vis).toEqual(expect.arrayContaining(['buildings-3d:visible', 'buildings:none', 'buildings-line:none']))
  })

  it('stands up every building round the park, none inside it, as plain blocks (playtest 2026-12-13)', () => {
    const filters: [string, unknown][] = []
    const paint: [string, string, unknown][] = []
    const m = {
      getLayer: (id: string) => ({ id }),
      setLayoutProperty: () => {},
      setFilter: (id: string, f: unknown) => void filters.push([id, f]),
      setPaintProperty: (id: string, k: string, v: unknown) => void paint.push([id, k, v]),
      addSource: () => {},
      addLayer: () => {},
      addImage: () => {},
      hasImage: () => true,
    }
    cardLayers(m as never, arena)
    const [, f] = filters.find(([k]) => k === 'buildings-3d')!
    // Judged by MapLibre's own filter engine on building footprints in a z14 tile: `within` can't judge polygons.
    const keep = featureFilter(f as never)
    const z = 14
    const tx = (lng: number) => ((lng + 180) / 360) * 2 ** z
    const ty = (lat: number) => ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z
    const canonical = { z, x: Math.floor(tx(101.005)), y: Math.floor(ty(3.005)) }
    const pt = (lat: number, lng: number) => ({ x: Math.round((tx(lng) - canonical.x) * 8192), y: Math.round((ty(lat) - canonical.y) * 8192) })
    const building = (lat: number, lng: number, d = 0.0002) => {
      const rings = [[pt(lat, lng), pt(lat, lng + d), pt(lat + d, lng + d), pt(lat + d, lng), pt(lat, lng)]]
      return { type: 3, properties: {}, id: 1, geometry: rings, loadGeometry: () => rings } as never
    }
    expect(keep.filter({ zoom: z }, building(3.005, 101.005), canonical as never)).toBe(false)
    expect(keep.filter({ zoom: z }, building(3.0099, 101.005), canonical as never)).toBe(false)
    expect(keep.filter({ zoom: z }, building(3.012, 101.005), canonical as never)).toBe(true)
    expect(paint.some(([, k]) => k === 'fill-extrusion-pattern')).toBe(false)
  })
})

describe('fallbackBuildings', () => {
  it('stands blocks up round the park, none inside the play area', () => {
    const blocks = fallbackBuildings(arena)
    expect(blocks.length).toBeGreaterThan(20)
    for (const b of blocks) {
      expect(b.heightM).toBeGreaterThan(10)
      for (const p of b.ring) expect(pointInPolygon(p, arena.boundary)).toBe(false)
    }
  })

  it('gives the same skyline for the same park', () => {
    expect(fallbackBuildings(arena)).toEqual(fallbackBuildings(arena))
  })
})
