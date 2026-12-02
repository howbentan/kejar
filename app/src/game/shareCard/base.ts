import maplibregl from 'maplibre-gl'
import type { ShareCardData } from '../../../shared/shareCard.js'
import { pointInPolygon } from '../../../shared/geo.js'
import type { LatLng } from '../../../shared/types.js'
import { addBoardDoodles } from '../boardDoodles'
import { boardFeatures } from '../boardMap'
import { mapTiles, styleFor } from '../mapTiles'
import { BUILDINGS_3D, FLAT_BUILDING_LAYERS } from '../mapStyle'

/**
 * The share card's 3D park (share card design, 2026-11-30): a picture of the park tilted back, and where any spot on
 * it lands on the card. The real map in the game's board style when it loads in time, else a hand-drawn park.
 */
export interface CardBase {
  /** The map's picture, full card size; null for the hand-drawn park, which the drawing paints itself. */
  image: CanvasImageSource | null
  project: (p: LatLng) => { x: number; y: number }
}
export type CardArena = Pick<ShareCardData['arena'], 'boundary' | 'jail'> & Partial<Pick<ShareCardData['arena'], 'holes' | 'stations'>>

/** How long the real map gets before the card uses the hand-drawn park. */
export const MAP_WAIT_MS = 6000
const PITCH = 55
const BEARING = -22

/** The part of a MapLibre map the card needs (a seam for tests). */
export interface MapLike {
  once: (ev: 'idle' | 'error', cb: () => void) => void
  getCanvas: () => HTMLCanvasElement
  project: (lngLat: [number, number]) => { x: number; y: number }
  remove: () => void
}

/** Where the park sits on the card (share card v2): below the score, above the endgame line and power-ups, the full width. */
const AREA = (w: number, h: number) => ({ left: w * 0.02, right: w * 0.98, top: h * 0.47, bottom: h * 0.78 })

/**
 * The hand-drawn park's projection: the park and route fitted to the card's map area, turned 22 degrees and tilted
 * back 56 degrees with perspective, like the mockup's board.
 */
export function fallbackBase(arena: CardArena, route: LatLng[], w: number, h: number): CardBase {
  const pts = [...arena.boundary, ...route]
  const lat0 = pts.reduce((s, p) => s + p.lat, 0) / pts.length
  const lng0 = pts.reduce((s, p) => s + p.lng, 0) / pts.length
  const cos = Math.cos((lat0 * Math.PI) / 180)
  const metres = (p: LatLng) => ({ x: (p.lng - lng0) * 111_320 * cos, y: (p.lat - lat0) * 111_320 })
  const extent = Math.max(1, ...pts.map((p) => Math.max(Math.abs(metres(p).x), Math.abs(metres(p).y))))
  const turn = (BEARING * Math.PI) / 180
  const tilt = (56 * Math.PI) / 180
  const P = 2400
  const raw = (p: LatLng) => {
    const m = metres(p)
    const x0 = (m.x / extent) * 1000
    const y0 = (m.y / extent) * 1000
    const x = x0 * Math.cos(turn) - y0 * Math.sin(turn)
    const y = x0 * Math.sin(turn) + y0 * Math.cos(turn)
    const f = P / (P + y * Math.sin(tilt))
    return { x: x * f, y: -y * Math.cos(tilt) * f }
  }
  const proj = pts.map(raw)
  const minX = Math.min(...proj.map((p) => p.x))
  const maxX = Math.max(...proj.map((p) => p.x))
  const minY = Math.min(...proj.map((p) => p.y))
  const maxY = Math.max(...proj.map((p) => p.y))
  const a = AREA(w, h)
  const scale = Math.min((a.right - a.left) / Math.max(1, maxX - minX), (a.bottom - a.top) / Math.max(1, maxY - minY))
  const cx = (a.left + a.right) / 2 - ((minX + maxX) / 2) * scale
  const cy = (a.top + a.bottom) / 2 - ((minY + maxY) / 2) * scale
  return {
    image: null,
    project: (p) => {
      const r = raw(p)
      return { x: cx + r.x * scale, y: cy + r.y * scale }
    },
  }
}

/** A block the hand-drawn park stands up around the play area: its footprint (4 corners) and height in metres. */
export interface CardBuilding {
  ring: LatLng[]
  heightM: number
}

/**
 * Blocks for the hand-drawn park (owner, 2026-12-02: buildings stand up on every card, not only when the real map
 * loads). A street grid of blocks in a band round the park, none inside the play area, sized and heighted from a
 * seed taken from the park, so the same game always gets the same skyline.
 */
export function fallbackBuildings(arena: CardArena, max = 90): CardBuilding[] {
  const b = arena.boundary
  if (b.length < 3) return []
  const lats = b.map((p) => p.lat)
  const lngs = b.map((p) => p.lng)
  const [s, n, w, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)]
  const lat0 = (s + n) / 2
  const mLat = 1 / 111_320
  const mLng = 1 / (111_320 * Math.cos((lat0 * Math.PI) / 180))
  const span = Math.max((n - s) / mLat, (e - w) / mLng)
  const band = Math.max(60, span * 0.45)
  const step = Math.max(28, span / 9)
  let seed = Math.abs(Math.round((b[0].lat * 1e5 + b[0].lng * 1e5) % 2147483647)) || 7
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const out: CardBuilding[] = []
  for (let y = -band; y <= (n - s) / mLat + band; y += step) {
    for (let x = -band; x <= (e - w) / mLng + band; x += step) {
      const fw = step * (0.45 + rnd() * 0.3)
      const fd = step * (0.45 + rnd() * 0.3)
      const heightM = 12 + rnd() * rnd() * 70
      const skip = rnd() < 0.18
      const cx = w + (x + step / 2) * mLng
      const cy = s + (y + step / 2) * mLat
      const ring = [
        { lat: cy - (fd / 2) * mLat, lng: cx - (fw / 2) * mLng },
        { lat: cy - (fd / 2) * mLat, lng: cx + (fw / 2) * mLng },
        { lat: cy + (fd / 2) * mLat, lng: cx + (fw / 2) * mLng },
        { lat: cy + (fd / 2) * mLat, lng: cx - (fw / 2) * mLng },
      ]
      if (skip || ring.some((p) => pointInPolygon(p, b)) || pointInPolygon({ lat: cy, lng: cx }, b)) continue
      out.push({ ring, heightM })
    }
  }
  // Keep the nearest blocks when a huge park would make too many.
  const mid = { lat: lat0, lng: (w + e) / 2 }
  const d = (q: CardBuilding) => (q.ring[0].lat - mid.lat) ** 2 + ((q.ring[0].lng - mid.lng) * (mLat / mLng)) ** 2
  return out.sort((a, c) => d(a) - d(c)).slice(0, max)
}

const key = (p: LatLng) => `${p.lat},${p.lng}`

/** The real map, made offscreen at card size; any failure (no WebGL, tiles erroring) gives null. */
function defaultMake(el: HTMLElement, arena: CardArena): MapLike {
  if (typeof window.WebGLRenderingContext === 'undefined') throw new Error('no WebGL')
  const lats = arena.boundary.map((p) => p.lat)
  const lngs = arena.boundary.map((p) => p.lng)
  const bounds: [[number, number], [number, number]] = [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ]
  const m = new maplibregl.Map({
    container: el,
    style: styleFor(mapTiles()),
    bounds,
    fitBoundsOptions: { padding: { top: el.clientHeight * 0.47, bottom: el.clientHeight * 0.22, left: el.clientWidth * 0.02, right: el.clientWidth * 0.02 } },
    pitch: PITCH,
    bearing: BEARING,
    interactive: false,
    attributionControl: false,
    canvasContextAttributes: { preserveDrawingBuffer: true },
    pixelRatio: 1,
  })
  m.on('load', () => {
    m.setZoom(m.getZoom() + CARD_ZOOM_IN)
    cardLayers(m, arena)
  })
  return m as unknown as MapLike
}

/** The card zooms in past the fitted view, so the park fills the frame and less of the dark outside shows. */
export const CARD_ZOOM_IN = 0.35
const WALL = 'card-wall'

/** A comic wall texture for the 3D buildings: a lit concrete face, a grid of windows and a few hatch strokes. */
function wallTexture(): { width: number; height: number; data: Uint8ClampedArray } | null {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const t = c.getContext('2d')
  if (!t) return null
  t.fillStyle = '#4A4A52'
  t.fillRect(0, 0, 32, 32)
  t.fillStyle = '#6A6A74'
  t.fillRect(0, 0, 32, 2)
  t.fillStyle = '#1A1A1E'
  for (const x of [4, 18]) for (const y of [6, 19]) t.fillRect(x, y, 9, 8)
  t.fillStyle = 'rgba(198,255,61,0.55)'
  t.fillRect(18, 6, 9, 8)
  t.strokeStyle = 'rgba(10,10,11,0.5)'
  t.lineWidth = 1
  t.beginPath()
  t.moveTo(2, 30)
  t.lineTo(8, 24)
  t.moveTo(24, 31)
  t.lineTo(30, 25)
  t.stroke()
  return { width: 32, height: 32, data: t.getImageData(0, 0, 32, 32).data }
}

/** What the card's map adds once loaded: the buildings stood up in 3D and textured, the dimmed outside, and the chalk boundary. */
export function cardLayers(m: maplibregl.Map, arena: CardArena): void {
  for (const id of FLAT_BUILDING_LAYERS) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'none')
  if (m.getLayer(BUILDINGS_3D)) {
    m.setLayoutProperty(BUILDINGS_3D, 'visibility', 'visible')
    // A big park fits the card below zoom 14, where the game's map hides buildings; the card always shows them.
    m.setLayerZoomRange?.(BUILDINGS_3D, 13, 24)
    // Every building around the park stands up; none inside or across the play area, so the route stays clear.
    // `distance` (metres, 0 inside or touching) because `within` only judges points and lines: for a building's
    // polygon it is always false, so a `within` filter shows none of them, or all of them when negated.
    const ring = [...arena.boundary, arena.boundary[0]].map((p) => [p.lng, p.lat])
    m.setFilter(BUILDINGS_3D, ['>', ['distance', { type: 'Polygon', coordinates: [ring] }], 0])
    const wall = m.hasImage?.(WALL) ? null : wallTexture()
    if (wall) m.addImage(WALL, wall)
    if (wall || m.hasImage?.(WALL)) m.setPaintProperty?.(BUILDINGS_3D, 'fill-extrusion-pattern', WALL)
    m.setPaintProperty?.(BUILDINGS_3D, 'fill-extrusion-opacity', 1)
    // Taller than life, so even a row of shophouses reads as standing up at the card's small size.
    const h = m.getPaintProperty?.(BUILDINGS_3D, 'fill-extrusion-height')
    if (h !== undefined) m.setPaintProperty?.(BUILDINGS_3D, 'fill-extrusion-height', ['*', h, 2.2])
  }
  m.addSource('arena', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...arena.boundary, arena.boundary[0]].map((p) => [p.lng, p.lat]) } } })
  addBoardDoodles(m)
  const board = boardFeatures({ boundary: arena.boundary, jail: arena.jail, start: arena.jail, holes: arena.holes })
  m.addSource('board-outside', { type: 'geojson', data: board.outside })
  // A light dim only: the streets and buildings round the park should pop, not sink into black.
  m.addLayer({ id: 'board-dim', type: 'fill', source: 'board-outside', paint: { 'fill-color': '#000', 'fill-opacity': 0.22 } }, m.getLayer(BUILDINGS_3D) ? BUILDINGS_3D : undefined)
  m.addLayer({ id: 'board-hatch', type: 'fill', source: 'board-outside', paint: { 'fill-pattern': 'board-hatch', 'fill-opacity': 0.18 } }, m.getLayer(BUILDINGS_3D) ? BUILDINGS_3D : undefined)
  m.addLayer({ id: 'arena', type: 'line', source: 'arena', paint: { 'line-pattern': 'board-chalk', 'line-width': 7 } })
}

/**
 * The real map's picture, once it settles, with each of `points` projected while the map still exists (stations,
 * route, Penjara). Anything else is placed by the park's corners. Null if it doesn't settle within MAP_WAIT_MS.
 */
export function mapBase(arena: CardArena, points: LatLng[], w: number, h: number, make: (el: HTMLElement) => MapLike = (el) => defaultMake(el, arena)): Promise<CardBase | null> {
  const el = document.createElement('div')
  el.style.cssText = `position:fixed;left:-${w + 100}px;top:0;width:${w}px;height:${h}px;pointer-events:none;`
  document.body.appendChild(el)
  let m: MapLike
  try {
    m = make(el)
  } catch {
    el.remove()
    return Promise.resolve(null)
  }
  const done = () => {
    m.remove()
    el.remove()
  }
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      done()
      resolve(null)
    }, MAP_WAIT_MS)
    m.once('error', () => {
      window.clearTimeout(timer)
      done()
      resolve(null)
    })
    m.once('idle', () => {
      window.clearTimeout(timer)
      try {
        resolve(settled())
      } catch {
        resolve(null)
      } finally {
        done()
      }
    })
    const settled = (): CardBase => {
      const copy = document.createElement('canvas')
      copy.width = w
      copy.height = h
      copy.getContext('2d')?.drawImage(m.getCanvas(), 0, 0, w, h)
      const at = new Map(points.map((p) => [key(p), m.project([p.lng, p.lat])]))
      // A spot not asked for: placed by the projected corners of the park's box (good enough near the park).
      const lats = arena.boundary.map((p) => p.lat)
      const lngs = arena.boundary.map((p) => p.lng)
      const [s, n, wst, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)]
      const c = { sw: m.project([wst, s]), se: m.project([e, s]), nw: m.project([wst, n]), ne: m.project([e, n]) }
      const lerp = (a: number, b: number, t: number) => a + (b - a) * t
      return {
        image: copy,
        project: (p) => {
          const hit = at.get(key(p))
          if (hit) return hit
          const u = e === wst ? 0.5 : (p.lng - wst) / (e - wst)
          const v = n === s ? 0.5 : (p.lat - s) / (n - s)
          const top = { x: lerp(c.nw.x, c.ne.x, u), y: lerp(c.nw.y, c.ne.y, u) }
          const bot = { x: lerp(c.sw.x, c.se.x, u), y: lerp(c.sw.y, c.se.y, u) }
          return { x: lerp(bot.x, top.x, v), y: lerp(bot.y, top.y, v) }
        },
      }
    }
  })
}

/** The card's park: the real map if it settles in time, else the hand-drawn one. */
export async function cardBase(
  arena: CardArena,
  points: LatLng[],
  w: number,
  h: number,
  real: (a: CardArena, p: LatLng[], w: number, h: number) => Promise<CardBase | null> = mapBase,
): Promise<CardBase> {
  return (await real(arena, points, w, h)) ?? fallbackBase(arena, points, w, h)
}
