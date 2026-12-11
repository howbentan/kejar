import { useEffect, useState, type CSSProperties } from 'react'
import { useReducedMotion } from 'motion/react'
import SettleDoodle from '../doodles/SettleDoodle'
import PenjaraGate from './PenjaraGate'
import Sticker from '../Sticker'

/** When the token reaches the padlock and pops: the gate starts opening (its own swing waits 0.35 s more). */
export const POP_AT_MS = 1_300

/** The bits thrown out at the pop: a stick, a star, an armband, a squiggle, round and round. */
const SHAPES = [
  { d: 'M4 24 L24 4', fill: 'none', stroke: '#C6FF3D', w: 4 },
  { d: 'M14 2 L17 11 L26 11 L19 17 L22 26 L14 20 L6 26 L9 17 L2 11 L11 11 Z', fill: '#C6FF3D', stroke: '#0A0A0B', w: 1.5 },
  { d: 'M5 9 L23 6 M5 19 L23 16', fill: 'none', stroke: '#F5F5F3', w: 4 },
  { d: 'M14 3 V20 Q14 26 8 25', fill: 'none', stroke: '#C6FF3D', w: 4 },
]
const BITS = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2 + (i % 2 ? 0.17 : -0.09)
  const dist = 120 + ((i * 37) % 70)
  return {
    ...SHAPES[i % SHAPES.length],
    style: {
      '--dx': `${Math.round(Math.cos(a) * dist)}px`,
      '--dy': `${Math.round(Math.sin(a) * dist - 30)}px`,
      '--r': `${(i % 2 ? 1 : -1) * (180 + i * 23)}deg`,
    } as CSSProperties,
  }
})

/** The Penjara key: lime, a white armband round its shaft, a little face in the bow. */
function Key() {
  return (
    <svg className="jb-key" width={120} height={184} viewBox="0 0 150 230" aria-hidden="true" overflow="visible">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <circle cx={75} cy={58} r={44} stroke="#C6FF3D" strokeWidth={9} />
        <circle cx={75} cy={58} r={18} stroke="#C6FF3D" strokeWidth={5} />
        <path d="M75 102 V206" stroke="#C6FF3D" strokeWidth={10} />
        <path d="M75 168 H104 M75 192 H96" stroke="#C6FF3D" strokeWidth={9} />
        <path d="M58 122 L94 116 M57 136 L93 130" stroke="#F5F5F3" strokeWidth={8} />
      </g>
    </svg>
  )
}

/**
 * A jailbreak, the big way (design 2026-12-11): a token twists up to Penjara's padlock and pops toward you, the gate
 * opens, bits fly and a filled stamp slams in. `rescue` flies the Penjara key with a lime stamp; `settle` flies Dato
 * Seri's card (thrown down by her sticker), its RM100 note flutters off, the stamp is legendary yellow and her sticker
 * seals it. Reduced motion: the gate opens at once and the sticker sits on the stamp.
 */
export default function JailbreakPop({ kind, word }: { kind: 'rescue' | 'settle'; word: string }) {
  const reduce = !!useReducedMotion()
  const [open, setOpen] = useState(reduce)
  useEffect(() => {
    if (reduce) return
    const t = window.setTimeout(() => setOpen(true), POP_AT_MS)
    return () => window.clearTimeout(t)
  }, [reduce])

  return (
    <div className={`jb-pop jb-${kind}${reduce ? ' jb-still' : ''}`}>
      <div className="jb-stage">
        <PenjaraGate state={open ? 'open' : 'closed'} size={230} />
        <div className="jb-flash" />
        <div className="jb-bits" aria-hidden="true">
          {BITS.map((b, i) => (
            <svg key={i} className="jb-bit" width={28} height={28} viewBox="0 0 28 28" style={b.style}>
              <path d={b.d} fill={b.fill} stroke={b.stroke} strokeWidth={b.w} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ))}
        </div>
        <div className={kind === 'settle' ? 'jb-token jb-token-down' : 'jb-token'}>{kind === 'rescue' ? <Key /> : <SettleDoodle size={170} className="jb-card" />}</div>
        {kind === 'settle' && <SettleDoodle size={130} className="jb-note" />}
      </div>
      {kind === 'settle' && (
        <>
          {/* Dato Seri herself (design 2026-12-11): she drops in, throws the card down, then seals the stamp. */}
          <div className="jb-rays" aria-hidden="true" />
          <div className={`jb-dato${reduce ? ' jb-dato-seal' : ''}`} aria-hidden="true">
            <Sticker kind="dato" size={120} />
          </div>
        </>
      )}
      <p className={`jb-stamp${kind === 'settle' ? ' jb-stamp-settle' : ''}`}>{word}</p>
    </div>
  )
}
