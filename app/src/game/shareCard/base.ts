import maplibregl from 'maplibre-gl'
import type { ShareCardData } from '../../../shared/shareCard.js'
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
  m.on('load', () => cardLayers(m, arena))
  return m as unknown as MapLike
}

/** What the card's map adds once loaded: the buildings stood up in 3D, the dimmed outside, and the chalk boundary. */
export function cardLayers(m: maplibregl.Map, arena: CardArena): void {
  for (const id of FLAT_BUILDING_LAYERS) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'none')
  if (m.getLayer(BUILDINGS_3D)) {
    m.setLayoutProperty(BUILDINGS_3D, 'visibility', 'visible')
    // Nothing extruded stands above the circle: only buildings up to the park's far (north) edge, beside or before it.
    const lats = arena.boundary.map((p) => p.lat)
    const lngs = arena.boundary.map((p) => p.lng)
    const [s, n, w, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)]
    const d = Math.max(n - s, e - w)
    const ring = [[w - d, s - 3 * d], [e + d, s - 3 * d], [e + d, n], [w - d, n], [w - d, s - 3 * d]]
    m.setFilter(BUILDINGS_3D, ['within', { type: 'Polygon', coordinates: [ring] }])
  }
  m.addSource('arena', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...arena.boundary, arena.boundary[0]].map((p) => [p.lng, p.lat]) } } })
  addBoardDoodles(m)
  const board = boardFeatures({ boundary: arena.boundary, jail: arena.jail, start: arena.jail, holes: arena.holes })
  m.addSource('board-outside', { type: 'geojson', data: board.outside })
  m.addLayer({ id: 'board-dim', type: 'fill', source: 'board-outside', paint: { 'fill-color': '#000', 'fill-opacity': 0.68 } })
  m.addLayer({ id: 'board-hatch', type: 'fill', source: 'board-outside', paint: { 'fill-pattern': 'board-hatch', 'fill-opacity': 0.35 } })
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
