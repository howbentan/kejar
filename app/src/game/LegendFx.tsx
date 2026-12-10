import type { CSSProperties } from 'react'
import type { LegendaryKind } from '../../shared/types.js'

/**
 * Each legendary's own colour and its three doodles (legendary redesign, 2026-12-11): Dato Seri's RM note, coin and
 * kopi; Super Ring's cheese ring, house and crumbs; Pontianak's bunga kemboja, moon and hair; Mak Kau Hijau's leaf,
 * splat and grass. Drawn in a 40×40 box. No stars: each legendary draws its own things.
 */
export const LEGEND_FX: Record<LegendaryKind, { colour: string; doodles: readonly [string, string, string] }> = {
  dato: {
    colour: '#FFD60A',
    doodles: [
      'M4 11 h32 v18 h-32 Z M15 20 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0 M8 15 v3 M32 22 v3',
      'M20 6 a14 14 0 1 0 .1 0 Z M20 12 a8 8 0 1 0 .1 0 Z',
      'M8 16 h20 v10 q0 8 -10 8 q-10 0 -10 -8 Z M28 19 q7 0 7 5 t-7 5 M14 3 q-3 4 0 8 M21 3 q-3 4 0 8',
    ],
  },
  ring: {
    colour: '#FFA94D',
    doodles: [
      'M20 5 a15 15 0 1 0 .1 0 Z M20 13 a7 7 0 1 0 .1 0 Z',
      'M6 20 L20 7 L34 20 M10 17 v17 h20 v-17 M17 34 v-9 h6 v9',
      'M8 10 l3 1 M28 7 l1 3 M17 21 l3 -1 M31 28 l3 1 M9 30 l1 3',
    ],
  },
  bomoh: {
    colour: '#E63946',
    doodles: [
      'M20 20 q-12 -6 -6 -16 q8 4 6 16 q4 -12 15 -9 q-2 9 -15 9 q12 4 9 15 q-9 -1 -9 -15 q-3 12 -14 10 q1 -9 14 -10',
      'M26 5 a15 15 0 1 0 9 26 a12 12 0 1 1 -9 -26 Z',
      'M8 4 q8 10 0 18 t4 16 M18 4 q8 10 0 18 t4 16 M28 4 q8 10 0 18 t4 16',
    ],
  },
  hijau: {
    colour: '#3FA86B',
    doodles: [
      'M6 34 Q6 8 34 6 Q34 32 6 34 Z M6 34 L24 16',
      'M20 8 q4 6 9 2 q-1 6 5 8 q-6 3 -3 9 q-6 -2 -8 4 q-3 -6 -9 -3 q2 -6 -4 -9 q6 -2 4 -8 q5 3 6 -3 Z',
      'M4 36 q4 -14 2 -28 M14 36 q2 -12 8 -24 M24 36 q0 -10 -4 -20 M32 36 q2 -12 6 -22',
    ],
  },
}

/** Three strokes over each other, overshooting the corners like a line gone over by hand. Card is 200×260, slot 200×72. */
const BORDER = {
  card: {
    box: '0 0 200 260',
    paths: [
      'M12 3 Q100 0 189 4 Q198 5 197 15 Q200 130 196 247 Q195 257 185 257 Q100 260 13 256 Q3 255 3 246 Q0 130 4 13 Q5 3 16 2',
      'M-2 12 Q1 130 7 251 M0 8 Q100 9 202 6 M193 -3 Q190 130 194 263 M206 252 Q100 249 -4 253',
      'M8 9 Q60 6 120 10 T194 9 Q199 70 193 140 T197 250 Q120 250 60 253 T9 249 Q11 180 6 120 T8 9',
    ],
  },
  slot: {
    box: '0 0 200 72',
    paths: [
      'M8 6 Q60 2 110 5 T194 7 Q198 36 193 66 Q120 70 60 67 T6 65 Q3 36 10 5',
      'M-3 9 Q100 11 203 7 M197 -4 Q194 36 198 77 M205 64 Q100 62 -4 66 M4 -3 Q7 36 3 76',
      'M11 10 Q70 7 120 11 T190 10 Q193 36 190 62 Q130 63 70 60 T12 63 Q9 36 11 10 Z',
    ],
  },
} as const

/** The layered, jittering sketch border, in `--leg`. */
export function SketchBorder({ variant }: { variant: 'card' | 'slot' }) {
  const b = BORDER[variant]
  return (
    <svg className={`sketch sketch-${variant}`} viewBox={b.box} preserveAspectRatio="none" aria-hidden="true">
      {b.paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}

/** One of a legendary's doodles, floating and jittering, in `--leg`. */
export function LegendDoodle({ kind, i, size, style, delay }: { kind: LegendaryKind; i: number; size: number; style: CSSProperties; delay: number }) {
  return (
    <span className="ldd" style={{ ...style, animationDelay: `${delay}s` }} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 40 40" style={{ animationDelay: `${(delay / 3).toFixed(2)}s` }}>
        <path d={LEGEND_FX[kind].doodles[i % 3]} />
      </svg>
    </span>
  )
}

const CARD_SPOTS: [CSSProperties, number, number, number][] = [
  [{ left: '-26%', top: '8%' }, 0.22, 0, 0],
  [{ right: '-27%', top: '16%' }, 0.2, 1, -0.7],
  [{ left: '-24%', top: '52%' }, 0.19, 2, -1.3],
  [{ right: '-25%', top: '58%' }, 0.24, 0, -1.9],
  [{ left: '12%', bottom: '-17%' }, 0.17, 1, -0.4],
  [{ right: '14%', bottom: '-18%' }, 0.2, 2, -1.1],
]

/** Round a legendary card: the sketch border and six of its doodles. Sized off the card's width (96 or 150). */
export function CardFx({ kind, width }: { kind: LegendaryKind; width: number }) {
  return (
    <span className="legend-fx" data-testid="scribbles" data-kind={kind} aria-hidden="true">
      <SketchBorder variant="card" />
      {CARD_SPOTS.map(([pos, s, i, d], n) => (
        <LegendDoodle key={n} kind={kind} i={i} size={Math.round(width * s)} style={pos} delay={d} />
      ))}
    </span>
  )
}

/** Round a legendary hand slot: the sketch border and three of its doodles. */
export function SlotFx({ kind }: { kind: LegendaryKind }) {
  return (
    <span className="legend-fx slot-fx" data-kind={kind} aria-hidden="true">
      <SketchBorder variant="slot" />
      <LegendDoodle kind={kind} i={0} size={20} style={{ right: -11, top: -15 }} delay={0} />
      <LegendDoodle kind={kind} i={1} size={16} style={{ left: -9, bottom: -12 }} delay={-0.8} />
      <LegendDoodle kind={kind} i={2} size={15} style={{ right: '32%', bottom: -14 }} delay={-1.5} />
    </span>
  )
}
