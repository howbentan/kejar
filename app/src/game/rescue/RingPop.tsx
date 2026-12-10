import { useReducedMotion } from 'motion/react'
import type { CSSProperties } from 'react'
import photo from '../../assets/ring-photo.webp'
import Sticker from '../Sticker'

/** How long the release screen holds the pop before the chase comes back. */
export const RING_POP_MS = 4_500

/** Cheese rings, orange stars-free crumbs and white sticks, thrown out round and round at the pop. */
const SHAPES = [
  { d: 'M14 4 a10 10 0 1 0 .1 0 Z M14 10 a4 4 0 1 0 .1 0 Z', fill: '#FFA94D', stroke: '#141414', w: 1.6 },
  { d: 'M4 24 L24 4', fill: 'none', stroke: '#F5F5F3', w: 4 },
  { d: 'M6 8 l3 1 M20 6 l1 3 M12 18 l3 -1 M22 22 l3 1', fill: 'none', stroke: '#FFA94D', w: 3 },
]
const BITS = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2 + (i % 2 ? 0.15 : -0.1)
  const dist = 120 + ((i * 41) % 70)
  return {
    ...SHAPES[i % SHAPES.length],
    style: { '--dx': `${Math.round(Math.cos(a) * dist)}px`, '--dy': `${Math.round(Math.sin(a) * dist - 30)}px`, '--r': `${(i % 2 ? 1 : -1) * (180 + i * 23)}deg` } as CSSProperties,
  }
})
/** The 26 m circle's dashes, each flying outward at the pop. */
const ARCS = Array.from({ length: 12 }, (_, i) => {
  const a0 = (i / 12) * Math.PI * 2
  const a1 = a0 + Math.PI / 9
  const p = (a: number) => `${(110 + 92 * Math.cos(a)).toFixed(1)} ${(110 + 92 * Math.sin(a)).toFixed(1)}`
  const mid = a0 + Math.PI / 18
  return { d: `M${p(a0)} A92 92 0 0 1 ${p(a1)}`, style: { '--dx': `${Math.round(Math.cos(mid) * 90)}px`, '--dy': `${Math.round(Math.sin(mid) * 90)}px` } as CSSProperties }
})

/**
 * Super Ring's house arrest ended free (legendary redesign J): the orange circle spins tight, the Super Ring packet
 * twists up into it, and at the pop the circle breaks apart, crumbs fly and the photo bursts out as a taped polaroid,
 * then bebas! stamps in. Reduced motion: the end state at once.
 */
export default function RingPop() {
  const reduce = !!useReducedMotion()
  return (
    <div className={`rp-pop${reduce ? ' rp-still' : ''}`}>
      <div className="rp-stage">
        <svg className="rp-circle" viewBox="0 0 220 220" aria-hidden="true">
          {ARCS.map((a, i) => (
            <path key={i} className="rp-arc" d={a.d} style={a.style} />
          ))}
        </svg>
        <div className="rp-flash" />
        <div className="rp-bits" aria-hidden="true">
          {BITS.map((b, i) => (
            <svg key={i} className="rp-bit" width={28} height={28} viewBox="0 0 28 28" style={b.style}>
              <path d={b.d} fill={b.fill} stroke={b.stroke} strokeWidth={b.w} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ))}
        </div>
        <div className="rp-token">
          <Sticker kind="ring" size={150} />
        </div>
        <div className="rp-photo">
          <span className="rp-tape" aria-hidden="true" />
          <img src={photo} alt="" />
          <svg className="rp-rings" viewBox="0 0 200 40" aria-hidden="true">
            <path d="M24 20 a10 10 0 1 0 .1 0 Z M24 26 a4 4 0 1 0 .1 0 Z M100 18 a10 10 0 1 0 .1 0 Z M100 24 a4 4 0 1 0 .1 0 Z M176 20 a10 10 0 1 0 .1 0 Z M176 26 a4 4 0 1 0 .1 0 Z" />
          </svg>
        </div>
      </div>
      <p className="jb-stamp rp-stamp">bebas!</p>
      <p className="rp-line">house arrest over. lari!</p>
      <p className="rp-small">super ring spent.</p>
    </div>
  )
}
