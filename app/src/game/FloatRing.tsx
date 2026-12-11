import { useId } from 'react'
import { ARREST_RADIUS_M } from '../../shared/arrest.js'
import type { LatLng } from '../../shared/types.js'
import type { MapProjector } from './Map'

/** How wide the float's tube looks across the ground, in pixels (beside the map's 26 m line). */
const TUBE_PX = 38
/** How much of the tube's height shows at the map's 3D tilt. */
const LIFT = 0.8
const STEP_THETA = 9
const STEP_BEARING = 4
const M_PER_DEG = 111_320
/** The flat stand-in's tilt (the map's 58° pitch): how much a north–south distance shrinks on screen. */
const FALLBACK_TILT = Math.cos((58 * Math.PI) / 180)
/** Where the stand-in puts the 26 m line across the box, matching the map's zoom. */
export const ARREST_RING_PX = 100

const ORANGE = '#F5A524'
const ORANGE_DARK = '#D9790F'
const SHINE = '#FFD166'
const INK = '#141414'

/** A point `r` metres from `c` on bearing `deg` (clockwise from north). Flat-earth: fine inside a few dozen metres. */
function offset(c: LatLng, r: number, deg: number): LatLng {
  const a = (deg * Math.PI) / 180
  return { lat: c.lat + (r * Math.cos(a)) / M_PER_DEG, lng: c.lng + (r * Math.sin(a)) / (M_PER_DEG * Math.cos((c.lat * Math.PI) / 180)) }
}

/** Before the map loads (and in tests): an even tilt, centred in the box, at the map's zoom for the 26 m line. */
export function fallbackProjector(c: LatLng, width: number, height: number): MapProjector {
  const pxPerM = ARREST_RING_PX / ARREST_RADIUS_M
  return (p) => ({
    x: width / 2 + (p.lng - c.lng) * M_PER_DEG * Math.cos((c.lat * Math.PI) / 180) * pxPerM,
    y: height / 2 - (p.lat - c.lat) * M_PER_DEG * pxPerM * FALLBACK_TILT,
  })
}

/** The bearings the ring still has, every 4°: eaten clockwise from north, so `eaten` 0.5 keeps 180° to 360°. */
export function keptBearings(eaten: number): number[] {
  const from = Math.min(1, Math.max(0, eaten)) * 360
  if (from >= 360) return []
  const out: number[] = []
  for (let b = from; b < 360; b += STEP_BEARING) out.push(b)
  out.push(360)
  return out
}

type Band = { theta: number; radiusM: number; lift: number; colour: string }

/** Pixels per metre across the ground at the circle's centre, as the camera stands. */
function pxPerMetre(project: MapProjector, c: LatLng) {
  const a = project(c)
  const b = project(offset(c, ARREST_RADIUS_M, 90))
  return Math.max(0.5, Math.hypot(b.x - a.x, b.y - a.y) / ARREST_RADIUS_M)
}

/**
 * The float's tube as thin rings round it, from the outer bottom (theta 0) over the top (90) to the inner bottom
 * (180): each a ground circle `radiusM` from the centre, lifted `lift` pixels. The inner bottom sits on the 26 m line.
 */
export function floatBands(project: MapProjector, c: LatLng): Band[] {
  const tubeM = TUBE_PX / pxPerMetre(project, c)
  const half = tubeM / 2
  const mid = ARREST_RADIUS_M + half
  const out: Band[] = []
  for (let theta = 0; theta <= 180; theta += STEP_THETA) {
    const a = (theta * Math.PI) / 180
    out.push({ theta, radiusM: mid + half * Math.cos(a), lift: (TUBE_PX / 2) * Math.sin(a) * LIFT, colour: theta > 38 && theta < 146 ? ORANGE : ORANGE_DARK })
  }
  return out
}

/** CSS clip-path for the map: the inside of the ring, the projected 26 m line. */
export function insideEdge(project: MapProjector, c: LatLng): string {
  const pts: string[] = []
  for (let b = 0; b < 360; b += 5) {
    const p = project(offset(c, ARREST_RADIUS_M, b))
    pts.push(`${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`)
  }
  return `polygon(${pts.join(', ')})`
}

/** One band's kept arc, split into the far half (behind the map's centre) and the near half, as path data. */
function halves(project: MapProjector, c: LatLng, radiusM: number, lift: number, bearings: number[], centreY: number) {
  let back = ''
  let front = ''
  let prev: 'b' | 'f' | null = null
  for (const deg of bearings) {
    const g = project(offset(c, radiusM, deg))
    const side = g.y < centreY ? 'b' : 'f'
    const xy = `${g.x.toFixed(1)} ${(g.y - lift).toFixed(1)}`
    if (side === 'b') back += prev === 'b' ? ` L${xy}` : ` M${xy}`
    else front += prev === 'f' ? ` L${xy}` : ` M${xy}`
    prev = side
  }
  return { back: back.trim(), front: front.trim() }
}

/**
 * Super Ring's float round the house arrest map (design G4): a puffy tube in the sticker's flat oranges with a black
 * outline, drawn on the map's own projection so its inner edge is the 26 m line in 3D. Bitten clockwise from north as
 * the time runs down, crumbs in the gap, and the stretch nearest the player glows red (`nearBearing`).
 */
export default function FloatRing({ project, centre, eaten, nearBearing }: { project: MapProjector; centre: LatLng; eaten: number; nearBearing: number | null }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const gone = Math.min(1, Math.max(0, eaten))
  const kept = keptBearings(gone)
  const bands = floatBands(project, centre)
  const centreY = project(centre).y
  const width = TUBE_PX * 0.6
  const drawn = bands.map((b) => ({ ...b, ...halves(project, centre, b.radiusM, b.lift, kept, centreY) }))
  const top = drawn.find((b) => b.theta === 90)!
  const topAt = (r: number, deg: number) => {
    const p = project(offset(centre, r, deg))
    return { x: p.x, y: p.y - top.lift }
  }
  const line = (pts: { x: number; y: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const arcOn = (r: number, from: number, to: number) => {
    const pts = []
    for (let d = from; d <= to; d += 3) if (kept.length && d >= kept[0] && d <= 360) pts.push(topAt(r, d))
    return pts.length > 1 ? line(pts) : ''
  }
  // Each half: every slice's black outline first, then every slice's orange, so the outline only shows at the tube's edge.
  const half = (list: typeof drawn, which: 'back' | 'front') => (
    <g>
      {list.map((b) => b[which] && <path key={`o${b.theta}`} className="float-band" d={b[which]} fill="none" stroke={INK} strokeWidth={width + 7} strokeLinejoin="round" />)}
      {list.map((b) => b[which] && <path key={`f${b.theta}`} d={b[which]} fill="none" stroke={b.colour} strokeWidth={width} strokeLinejoin="round" />)}
    </g>
  )
  // Two bites out of each end of what's left (none while it's whole).
  const ends = gone > 0 && kept.length ? [kept[0], 360] : []
  const bitesAt = ends.flatMap((deg, k) => [-5, 3].map((d) => topAt(top.radiusM + (k ? -4 : 4), deg + (k ? -d : d))))
  const crumbs = gone > 0 ? Array.from({ length: 8 }, (_, k) => project(offset(centre, top.radiusM + ((k * 37) % 9) - 4, gone * 360 * ((k * 0.37 + 0.1) % 1)))) : []
  const dust = kept.length ? Array.from({ length: 26 }, (_, k) => ({ deg: (k * 13.7) % 360, dr: ((k * 53) % 7) - 3.5 })).filter((d) => d.deg >= kept[0]) : []
  const shine = arcOn(top.radiusM - 1.5, 250, 320)
  const near = nearBearing === null ? '' : arcOn(top.radiusM, nearBearing - 22, nearBearing + 22)
  return (
    <svg className="float-ring" overflow="visible" data-eaten={gone.toFixed(3)} aria-hidden="true">
      <defs>
        <mask id={`fr-${id}`} maskUnits="userSpaceOnUse" x={-400} y={-400} width={1200} height={1200}>
          <rect x={-400} y={-400} width={1200} height={1200} fill="#fff" />
          {bitesAt.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={TUBE_PX * 0.32} fill="#000" />
          ))}
        </mask>
      </defs>
      <g mask={`url(#fr-${id})`}>
        {half(drawn, 'back')}
        {half([...drawn].reverse(), 'front')}
        <g fill={ORANGE_DARK}>
          {dust.map((d, i) => {
            const p = topAt(top.radiusM + d.dr * 0.4, d.deg)
            return <circle key={i} cx={p.x} cy={p.y} r={1.6 + (i % 3) * 0.6} />
          })}
        </g>
        {shine && <path d={shine} fill="none" stroke={SHINE} strokeWidth={5} strokeLinecap="round" />}
        {near && <path className="float-near" d={near} fill="none" stroke="#FF4D3D" strokeWidth={TUBE_PX * 0.55} strokeLinecap="round" opacity={0.85} />}
      </g>
      {crumbs.map((c, k) => (
        <circle key={k} className="bitten-crumb" cx={c.x} cy={c.y} r={2.6 + (k % 3)} fill={ORANGE} stroke={INK} strokeWidth={1.4} />
      ))}
    </svg>
  )
}
