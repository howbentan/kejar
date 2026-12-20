import type { CSSProperties } from 'react'
import sikePhoto from '../assets/sike.webp'
import { RARITY, type Rarity } from '../../shared/deck.js'
import type { PowerUpKind } from '../../shared/types.js'
import { INFO } from './powerInfo'
import Sticker from './Sticker'
import { CardFx, LEGEND_FX } from './LegendFx'

/** Mak Kau Hijau's card face words: the chasers' legendary that works on claim. */
const HIJAU_INFO = { name: 'Mak Kau Hijau', effect: 'Paint her green in 20 s or Penjara' }
/** Bomoh's card face words: the other chasers' legendary that works on claim. His card shows in the Tupperware unlock. */
const BOMOH_INFO = { name: 'Pontianak', effect: 'Every Dikejar shows at the next 2 pings' }

/** Each legendary's own colour, shown only in the circle behind its doodle and in setup's dot (the frame is yellow). */
export const LEGENDARY_OWN = { dato: '#FFD60A', ring: '#FFA94D', bomoh: '#D7192D', hijau: '#3FA86B' } as const

/**
 * A deck card, 96×150 (motion design §7). Face up: the same lime-framed layout for every power-up, no rarity
 * colours. Face down: the ornate brand back, identical for every card, so it gives nothing away.
 * The legendaries are the same dark card in their own colour (Dato Seri yellow, Super Ring cheese orange, Mak Kau Hijau
 * deep green, Pontianak red), framed by a hand-drawn border and floating doodles of their own (legendary redesign, 2026-12-11).
 * Mak Kau Hijau and Bomoh never sit in a hand, so INFO doesn't name them.
 * `big` (150×234) is the revealed card in the lucky dip: laid out bigger, never scaled, so the marker finds its edges.
 * A big back is the card rising out of the Tupperware before it flips.
 */
export default function PowerCard({ kind, faceDown = false, wiggle = false, big = false, rarity }: { kind?: PowerUpKind | 'hijau' | 'bomoh'; faceDown?: boolean; wiggle?: boolean; big?: boolean; rarity?: Rarity }) {
  if (faceDown || !kind) {
    return (
      <div className={`power-card back${big ? ' big' : ''}${rarity ? ` r-${rarity}` : ''}`} aria-label={rarity ? `Face-down ${rarity} card` : 'Face-down card'} role="img">
        <span className="pc-corner tl" />
        <span className="pc-corner tr" />
        <span className="pc-corner bl" />
        <span className="pc-corner br" />
        <span className="pc-seal">kejar.</span>
      </div>
    )
  }
  // Sike, the empty card: the meme picture is the joke (owner, 2026-12-20).
  if (kind === 'sike') {
    return (
      <div className={`power-card front sike${big ? ' big' : ''}`}>
        <span className="pc-eyebrow">EMPTY</span>
        <img className="sike-photo" src={sikePhoto} alt="Sike!" />
        <span className="pc-effect">nothing for your slot</span>
      </div>
    )
  }
  const legendary = kind === 'dato' || kind === 'ring' || kind === 'hijau' || kind === 'bomoh'
  const info = kind === 'hijau' ? HIJAU_INFO : kind === 'bomoh' ? BOMOH_INFO : INFO[kind]
  const tone = kind === 'ring' || kind === 'hijau' || kind === 'bomoh' ? ` ${kind}` : ''
  const style = legendary ? ({ '--leg': LEGEND_FX[kind as keyof typeof LEGEND_FX].colour } as CSSProperties) : undefined
  return (
    <div className={`power-card front${big ? ' big' : ''}${legendary ? ' legendary' : ` r-${RARITY[kind as keyof typeof RARITY] ?? 'common'}`}${tone}`} style={style}>
      {legendary && <CardFx kind={kind as keyof typeof LEGEND_FX} width={big ? 150 : 96} />}
      <span className="pc-eyebrow">{legendary ? '★ LEGENDARY · ONE PER GAME' : 'POWER-UP'}</span>
      <span className="pc-art">
        <Sticker kind={kind} size={big ? 104 : 64} tilt={-4} wiggle={wiggle} />
      </span>
      <b className="pc-name">{info.name}</b>
      <span className="pc-effect">{info.effect}</span>
    </div>
  )
}
