import { useEffect, useId, useRef, useState } from 'react'
import { coverage, makeGrid, paintSegment, SAFE_COVERAGE, type PaintGrid } from '../../shared/paint.js'
import { ART } from './stickerArt'

/** Her box, in the sticker's own units (the leaf pokes out to x 104). */
const BOX = 106
const GRID = 24
/** A finger stroke's reach, as a share of the box: about a fingertip on a phone. */
const RADIUS = 0.09
const HOLD_MS = 1_500
const PALE = '#ECE8DF'
const GREEN = '#2E9E5B'

const FINGER = '<path d="M89 41 L91 30" stroke="#141414" stroke-width="7" stroke-linecap="round"/><path d="M89 41 L91 30" stroke="#C68B59" stroke-width="3.5" stroke-linecap="round"/>'
const ARM_OUT = '<path d="M78 80 Q92 70 89 50" fill="none" stroke="#141414" stroke-width="14" stroke-linecap="round"/>'
const ARM_IN = '<path d="M78 80 Q92 70 89 50" fill="none" stroke="#2E9E5B" stroke-width="9" stroke-linecap="round"/>'
/** The mak cik with no finger and no blush (owner, 2026-12-11). */
const MAK = ART.hijau.replace(FINGER, '').replace(/<circle cx="(41|59)" cy="57" r="3" fill="#F28B82" opacity="0.8"\/>/g, '')
/** Under the paint: all white, outlines kept. */
const BASE = MAK.replace(/fill="#(?!141414)[0-9A-Fa-f]{6}"/g, `fill="${PALE}"`)
  .replace('stroke="#2E9E5B" stroke-width="9"', `stroke="${PALE}" stroke-width="9"`)
  .replace('stroke="#2E9E5B" stroke-width="2.5"', 'stroke="#B9B4AA" stroke-width="2.5"')
/** Over the paint: only the outlines and face lines, so painting never hides her face. */
const TOP = MAK.replace(/fill="#(?!141414)[0-9A-Fa-f]{6}"/g, 'fill="none"')
  .replace(ARM_IN, '')
  .replace(ARM_OUT, '')
  .replace('stroke="#2E9E5B" stroke-width="2.5"', 'stroke="#1F6E40" stroke-width="2.5"')

/** Her shape, for clipping the paint and for counting it: body, tudung, leaf, arm, hand. */
const SHAPES = ['M12 99 Q14 72 50 68 Q86 72 88 99 Z', 'M22 74 Q16 28 50 20 Q84 28 78 74 Q66 84 50 82 Q34 84 22 74 Z', 'M94 22 Q104 14 100 4 Q88 8 94 22 Z', 'M73 77 Q86 70 84 50 L94 50 Q97 74 82 84 Z']
const HAND = { cx: 89, cy: 46, r: 7.5 }

type Pt = { x: number; y: number }

/** Flattens the M/Q/L/Z paths above into polygons. */
function polygon(d: string): Pt[] {
  const n = d.match(/[MQLZ]|-?\d+(\.\d+)?/g) ?? []
  const pts: Pt[] = []
  let i = 0
  let cur: Pt = { x: 0, y: 0 }
  while (i < n.length) {
    const c = n[i++]
    if (c === 'M' || c === 'L') {
      cur = { x: +n[i++], y: +n[i++] }
      pts.push(cur)
    } else if (c === 'Q') {
      const q = { x: +n[i++], y: +n[i++] }
      const e = { x: +n[i++], y: +n[i++] }
      for (let s = 1; s <= 8; s++) {
        const t = s / 8
        pts.push({ x: (1 - t) ** 2 * cur.x + 2 * (1 - t) * t * q.x + t * t * e.x, y: (1 - t) ** 2 * cur.y + 2 * (1 - t) * t * q.y + t * t * e.y })
      }
      cur = e
    }
  }
  return pts
}
const POLYS = SHAPES.map(polygon)

function inPoly(p: Pt, poly: Pt[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

const insideHer = (x: number, y: number) => {
  const p = { x: x * BOX, y: y * BOX }
  return POLYS.some((poly) => inPoly(p, poly)) || Math.hypot(p.x - HAND.cx, p.y - HAND.cy) <= HAND.r
}

/**
 * Paint your mum green (Mak Kau Hijau, design 2026-12-11): the all-white mak cik; finger strokes paint her green,
 * clipped to her shape. The bar fills with how much of her is green; at the line (75%) `onSafe` is called, once. A
 * hint hand shows how until the first touch. Screen-reader users get a hidden button held for 1.5 s instead.
 */
export default function PaintMakCik({ disabled, onSafe }: { disabled: boolean; onSafe: () => void }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const grid = useRef<PaintGrid | null>(null)
  grid.current ??= makeGrid(GRID, insideHer)
  const [strokes, setStrokes] = useState<Pt[][]>([])
  const [done, setDone] = useState(0)
  const [touched, setTouched] = useState(false)
  const drawing = useRef(false)
  const last = useRef<Pt | null>(null)
  const fired = useRef(false)
  const hold = useRef<number | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  useEffect(() => () => void (hold.current !== null && window.clearTimeout(hold.current)), [])

  function safe() {
    if (fired.current) return
    fired.current = true
    onSafe()
  }

  function at(e: { clientX: number; clientY: number }): Pt {
    const r = svg.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / (r.width || 1), y: (e.clientY - r.top) / (r.height || 1) }
  }

  function paint(a: Pt, b: Pt) {
    const g = grid.current!
    paintSegment(g, a, b, RADIUS)
    const c = coverage(g)
    setDone(c)
    if (c >= SAFE_COVERAGE) safe()
  }

  function down(e: React.PointerEvent<SVGSVGElement>) {
    setTouched(true)
    if (disabled) return
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    drawing.current = true
    const p = at(e)
    last.current = p
    setStrokes((s) => [...s, [p]])
    paint(p, p)
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    if (!drawing.current || disabled || !last.current) return
    const p = at(e)
    paint(last.current, p)
    last.current = p
    setStrokes((s) => (s.length ? [...s.slice(0, -1), [...s[s.length - 1], p]] : s))
  }
  function up() {
    drawing.current = false
    last.current = null
  }

  function holdStart() {
    if (disabled || hold.current !== null) return
    hold.current = window.setTimeout(() => {
      hold.current = null
      safe()
    }, HOLD_MS)
  }
  function holdEnd() {
    if (hold.current !== null) window.clearTimeout(hold.current)
    hold.current = null
  }

  const pct = Math.round(done * 100)
  return (
    <div className="paint">
      <svg
        ref={svg}
        className="paint-mak"
        viewBox={`0 0 ${BOX} ${BOX}`}
        aria-hidden="true"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={up}
      >
        <defs>
          <clipPath id={`mak-${id}`}>
            {SHAPES.map((d) => (
              <path key={d} d={d} />
            ))}
            <circle cx={HAND.cx} cy={HAND.cy} r={HAND.r} />
          </clipPath>
        </defs>
        <g dangerouslySetInnerHTML={{ __html: BASE }} />
        <g clipPath={`url(#mak-${id})`}>
          {strokes.map((s, i) => {
            const d = s.map((p, k) => `${k ? 'L' : 'M'}${(p.x * BOX).toFixed(1)} ${(p.y * BOX).toFixed(1)}`).join(' ')
            return (
              <g key={i}>
                <path d={d} fill="none" stroke={GREEN} strokeWidth={RADIUS * 2 * BOX} strokeLinecap="round" strokeLinejoin="round" />
                <path d={d} fill="none" stroke="#5FD08A" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" opacity={0.6} />
              </g>
            )
          })}
        </g>
        <g dangerouslySetInnerHTML={{ __html: TOP }} />
      </svg>
      {!touched && (
        <svg className="paint-hint" viewBox="0 0 40 56" aria-hidden="true">
          <path d="M6 6 q-6 22 4 40 l22 12 q14 -2 12 -18 l-6 -22 q-2 -8 -9 -6 l-2 6 l-2 -16 q-2 -8 -9 -6 l-1 14 l-3 -24 q-2 -9 -9 -6 Z" fill="#F5F5F3" stroke="#141414" strokeWidth={3.5} strokeLinejoin="round" />
        </svg>
      )}
      <div className="paint-bar" role="progressbar" aria-label="How green she is" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ width: `${pct}%` }} />
        <i style={{ left: `${SAFE_COVERAGE * 100}%` }} />
      </div>
      <button
        type="button"
        className="sr-only"
        disabled={disabled}
        onPointerDown={holdStart}
        onPointerUp={holdEnd}
        onPointerLeave={holdEnd}
        onPointerCancel={holdEnd}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && holdStart()}
        onKeyUp={holdEnd}
      >
        Paint her green (hold for 1.5 seconds)
      </button>
    </div>
  )
}
