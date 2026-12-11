import { useId } from 'react'

const C = 150
/** The cheese band's middle, on the 300×300 box; its inner edge (120) is the 26 m line the map is clipped to. */
const BAND_R = 142.5
const BAND_W = 45
const BITE_R = 30
const STEP_DEG = 9
const FULL = 360 / STEP_DEG
const ORANGE = '#F5A524'

const at = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180
  return { x: C + r * Math.sin(a), y: C - r * Math.cos(a) }
}

/** The bite circles for an eaten fraction (0..1), clockwise from 12 o'clock, one every 9° (40 for the whole ring). */
export function bites(eaten: number): { cx: number; cy: number; r: number }[] {
  const n = Math.round(Math.min(1, Math.max(0, eaten)) * FULL)
  return Array.from({ length: n }, (_, i) => {
    const p = at(i * STEP_DEG, BAND_R + 7.5)
    return { cx: p.x, cy: p.y, r: BITE_R }
  })
}

function arc(from: number, to: number, r: number) {
  const a = at(from, r)
  const b = at(to, r)
  return `M${a.x.toFixed(1)} ${a.y.toFixed(1)} A${r} ${r} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
}

/**
 * Super Ring's cheese ring round the house arrest map (design 2026-12-11, G3): eaten clockwise from the top as the
 * time runs down, crumbs in the gap, and a red glow on the stretch nearest the player (`nearAngle`, a bearing).
 */
export default function BittenRing({ eaten, nearAngle }: { eaten: number; nearAngle: number | null }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const gone = Math.min(1, Math.max(0, eaten))
  const end = gone * 360
  const crumbs = gone > 0 ? Array.from({ length: 7 }, (_, k) => ({ ...at(end * ((k * 0.37 + 0.1) % 1), BAND_R + ((k * 37) % 30) - 15), r: 2.6 + (k % 3) })) : []
  return (
    <svg className="bitten-ring" viewBox="0 0 300 300" overflow="visible" data-eaten={gone.toFixed(3)} aria-hidden="true">
      <defs>
        <mask id={`bite-${id}`} maskUnits="userSpaceOnUse" x={-40} y={-40} width={380} height={380}>
          <rect x={-40} y={-40} width={380} height={380} fill="#fff" />
          {bites(gone).map((b, i) => (
            <circle key={i} cx={b.cx} cy={b.cy} r={b.r} fill="#000" />
          ))}
        </mask>
      </defs>
      <g mask={`url(#bite-${id})`}>
        <circle cx={C} cy={C} r={BAND_R} fill="none" stroke="#141414" strokeWidth={BAND_W + 8} />
        <circle cx={C} cy={C} r={BAND_R} fill="none" stroke={ORANGE} strokeWidth={BAND_W} />
        <circle className="bitten-band" cx={C} cy={C} r={BAND_R - 10} fill="none" stroke="#FFD27A" strokeWidth={4} strokeDasharray="14 22" opacity={0.7} />
        {nearAngle !== null && <path className="bitten-near" d={arc(nearAngle - 20, nearAngle + 20, BAND_R)} fill="none" stroke="#FF4D4D" strokeWidth={BAND_W - 6} strokeLinecap="round" />}
      </g>
      {crumbs.map((c, k) => (
        <circle key={k} className="bitten-crumb" cx={c.x} cy={c.y} r={c.r} fill={ORANGE} stroke="#141414" strokeWidth={1.4} />
      ))}
    </svg>
  )
}
