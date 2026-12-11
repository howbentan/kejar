import type { ReactNode } from 'react'
import lostPhoto from '../assets/lost.webp'
import Stamp from './Stamp'
import { Screen } from './ui'

/**
 * The brand pass (2026-12-11): the player screens' doodle look, shared by the screens that had none — the dead ends,
 * the organiser and marshal screens. A hand-drawn edge that jitters, a strip of tape, sparks, a stamp and small
 * doodles, all in the app's own colours.
 */

const EDGE = [
  'M7 5 Q70 2 130 4 T195 6 Q198 50 194 95 Q120 98 60 96 T5 95 Q2 50 7 5',
  'M-2 8 Q100 10 202 6 M196 -3 Q193 50 197 103 M204 92 Q100 90 -3 94 M4 -3 Q7 50 3 102',
]

/** A jittering, hand-drawn box edge in `currentColor`, laid over its parent (which must be `position: relative`). */
export function DoodleEdge() {
  return (
    <svg className="dedge" viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true">
      {EDGE.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}

/** A strip of lime tape, stuck on a card's top edge. */
export const Tape = ({ left = 24 }: { left?: number }) => <span className="dtape" style={{ left }} aria-hidden="true" />

/** A twinkling spark, placed absolutely. */
export function Spark({ x, y, size = 22, colour = 'var(--volt)', delay = 0 }: { x: number | string; y: number | string; size?: number; colour?: string; delay?: number }) {
  return (
    <svg className="dspark" width={size} height={size} viewBox="0 0 20 20" style={{ left: x, top: y, animationDelay: `${delay}s` }} aria-hidden="true">
      <path d="M10 1 V19 M1 10 H19 M4 4 L16 16 M16 4 L4 16" stroke={colour} />
    </svg>
  )
}

const art = (children: ReactNode, w: number, h: number, className = '') => (
  <svg className={`dart ${className}`} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
    {children}
  </svg>
)

/** A stick figure walking out a door (removed by a marshal). */
export const WalkOff = () =>
  art(
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 128 Q115 120 220 128" stroke="#3a3a3e" strokeWidth="4" />
      <path d="M150 40 h52 v86 h-52 Z" stroke="var(--white)" strokeWidth="4" fill="#121214" />
      <path d="M168 76 h10" stroke="var(--white)" strokeWidth="4" />
      <g stroke="var(--white)" strokeWidth="4">
        <circle cx="112" cy="52" r="10" fill="var(--black)" />
        <path d="M112 62 L114 96 M114 96 L102 124 M114 96 L128 122 M113 72 L132 84 M113 72 L96 86" />
      </g>
      <path d="M40 70 h40 M66 58 l14 12 l-14 12" stroke="var(--volt)" strokeWidth="4" />
    </g>,
    230,
    150,
    'dart-bob',
  )

/** A lime kejar ticket, torn in two (game cancelled). */
export const TornTicket = () =>
  art(
    <g strokeLinejoin="round" strokeLinecap="round" stroke="#141414" strokeWidth="4">
      <path d="M14 30 h92 l6 10 l-6 10 l6 10 l-6 10 l6 10 l-6 10 l6 10 l-6 10 v10 h-98 Z" fill="var(--volt)" />
      <path d="M226 30 h-92 l6 10 l-6 10 l6 10 l-6 10 l6 10 l-6 10 l6 10 l-6 10 v10 h98 Z" fill="var(--volt)" transform="rotate(9 180 80)" />
      <text x="58" y="88" fontSize="30" textAnchor="middle" fill="#141414" stroke="none">kej</text>
      <text x="184" y="96" fontSize="30" textAnchor="middle" fill="#141414" stroke="none" transform="rotate(9 180 80)">ar.</text>
    </g>,
    240,
    150,
    'dart-wob',
  )

/** A lime key on an envelope (invite only). */
export const InviteKey = () =>
  art(
    <g stroke="#141414" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
      <path d="M18 46 h150 v96 h-150 Z" fill="var(--white)" />
      <path d="M18 46 l75 56 l75 -56" fill="none" />
      <circle cx="146" cy="40" r="22" fill="var(--volt)" />
      <path d="M146 62 v40 M146 84 h12 M146 96 h10" fill="none" stroke="var(--volt)" />
      <circle cx="146" cy="36" r="6" fill="#141414" />
    </g>,
    200,
    160,
    'dart-wob',
  )

/** A confused figure by a signpost (a lost phone move). */
export const Signpost = () =>
  art(
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 150 Q110 142 200 150" stroke="#3a3a3e" strokeWidth="4" />
      <path d="M150 150 v-84" stroke="var(--white)" strokeWidth="4" />
      <path d="M118 70 h66 l12 10 l-12 10 h-66 Z M182 100 h-66 l-12 10 l12 10 h66 Z" stroke="var(--white)" strokeWidth="4" fill="#121214" />
      <g stroke="var(--volt)" strokeWidth="4">
        <circle cx="70" cy="64" r="10" fill="var(--black)" />
        <path d="M70 74 L70 108 M70 108 L58 140 M70 108 L82 140 M70 84 L56 100 M70 84 L84 72" />
      </g>
      <text x="62" y="36" fontSize="40" fill="var(--volt)" stroke="none">?</text>
      <text x="86" y="30" fontSize="26" fill="var(--volt)" stroke="none">?</text>
    </g>,
    220,
    170,
  )

/** The lost-face picture, taped on like a polaroid (page not found). */
export const LostPhoto = () => (
  <div className="dead-polaroid">
    <span className="dtape" style={{ left: 60 }} aria-hidden="true" />
    <img className="dead-photo" src={lostPhoto} alt="" width={180} height={230} />
  </div>
)

/** A figure stepping over the red dashed line (Luar Garisan). */
export const OverTheLine = () =>
  art(
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M150 10 Q160 85 150 160" stroke="var(--danger)" strokeWidth="5" strokeDasharray="14 12" />
      <g stroke="var(--white)" strokeWidth="4" className="dart-bob">
        <circle cx="210" cy="58" r="10" fill="var(--black)" />
        <path d="M210 68 L208 104 M208 104 L194 134 M208 104 L226 130 M209 80 L228 70 M209 80 L190 92" />
      </g>
      <path d="M60 90 h56 M100 76 l16 14 l-16 14" stroke="var(--dim)" strokeWidth="4" />
      <text x="70" y="128" fontSize="20" fill="var(--dim)" stroke="none">in</text>
      <text x="236" y="160" fontSize="20" fill="var(--danger)" stroke="none">out</text>
    </g>,
    320,
    170,
  )

/**
 * A dead-end screen: a doodle, a stamp that slams in, a short title and line, and the way out. Removed, cancelled,
 * invite only and lost all use it.
 */
export function DeadEnd({
  eyebrow,
  picture,
  stamp,
  stampColour,
  title,
  line,
  children,
}: {
  eyebrow: string
  picture: ReactNode
  stamp?: string
  stampColour?: string
  title: string
  line: ReactNode
  children: ReactNode
}) {
  return (
    <Screen eyebrow={eyebrow} centred>
      <div className="dead-end">
        <div className="dead-pic">{picture}</div>
        {stamp && (
          <div className="dead-stamp">
            <Stamp text={stamp} colour={stampColour} />
          </div>
        )}
        <h1 className="dead-title">{title}</h1>
        <div className="dead-line">{line}</div>
        <div className="dead-way">{children}</div>
      </div>
    </Screen>
  )
}

/** A doodle face for the 1 to 5 rating: frown to grin. */
const MOUTHS = ['M12 29 Q20 22 28 29', 'M13 27 Q20 25 27 27', 'M13 26 H27', 'M12 24 Q20 30 28 24', 'M11 23 Q20 34 29 23']
export function Face({ n }: { n: number }) {
  return (
    <svg className="face" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="16" />
      <circle cx="14" cy="16" r="1.8" className="eye" />
      <circle cx="26" cy="16" r="1.8" className="eye" />
      <path d={MOUTHS[n - 1]} />
    </svg>
  )
}

/** Small doodle icons for the kit and the park list. */
export function KitIcon({ kind }: { kind: 'band' | 'station' | 'penjara' | 'tree' | 'pin' | 'bin' | 'tick' }) {
  const box = (children: ReactNode, size = 44) => (
    <svg className={`kit-icon kit-${kind}`} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      {children}
    </svg>
  )
  switch (kind) {
    case 'band':
      return box(<><rect x="4" y="13" width="32" height="14" rx="7" fill="var(--white)" /><rect x="15" y="15" width="10" height="10" fill="#141414" /></>)
    case 'station':
      return box(<path d="M20 3 L37 20 L20 37 L3 20 Z" fill="var(--volt)" stroke="#141414" strokeWidth="3" strokeLinejoin="round" />)
    case 'penjara':
      return box(<><path d="M6 36 V14 Q20 2 34 14 V36 Z" fill="#B9B4A6" stroke="#141414" strokeWidth="3" strokeLinejoin="round" /><path d="M13 36 V16 M20 36 V12 M27 36 V16" stroke="#141414" strokeWidth="3" /></>)
    case 'tree':
      return box(<><path d="M14 25 v10 M26 21 v14" stroke="var(--white)" strokeWidth="3" strokeLinecap="round" /><circle cx="14" cy="16" r="9" fill="var(--volt)" stroke="#141414" strokeWidth="3" /><circle cx="26" cy="13" r="8" fill="var(--volt)" stroke="#141414" strokeWidth="3" /></>)
    case 'pin':
      return box(<><path d="M20 37 C10 24 7 19 7 14 a13 13 0 0 1 26 0 c0 5 -3 10 -13 23 Z" fill="var(--volt)" stroke="#141414" strokeWidth="3" /><circle cx="20" cy="14" r="5" fill="#141414" /></>, 52)
    case 'bin':
      return box(<path d="M9 12 h22 l-2 24 h-18 Z M6 12 h28 M16 12 v-5 h8 v5 M16 18 v12 M24 18 v12" fill="none" stroke="var(--white)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />, 36)
    case 'tick':
      return box(<path d="M7 21 L16 30 L34 10" fill="none" stroke="var(--volt)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />, 36)
  }
}
