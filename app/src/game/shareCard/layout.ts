import { thinRoute, type CardKind, type CardTier, type ShareCardData } from '../../../shared/shareCard.js'
import type { EndgameKind, LatLng, PowerUpKind } from '../../../shared/types.js'
import { ENDGAME_COPY } from '../EndgameLogo'
import { INFO } from '../powerInfo'
import { EXTRA_NAME } from '../stickerArt'
import { clock } from '../time'

/** The share card is an Instagram story: 1080 x 1920 (share card design, 2026-11-30). */
export const CARD_W = 1080
export const CARD_H = 1920
export const HANDLE = '@play.kejar'
const RUNNER_DOTS = 40

export const TIER_COLOUR: Record<CardTier, string> = { common: '#F5F5F3', rare: '#3D9BFF', epic: '#B47CFF', legendary: '#FFD60A' }

export interface CardLayout {
  caption: string
  big: string
  line: string
  panel: { fill: string; ink: string }
  endgame: { kind: EndgameKind | null; text: string }
  chips: { text: string; colour: string }[]
  stickers: { kind: CardKind; tier: CardTier; at: LatLng }[]
  route: { points: LatLng[]; style: 'solid' | 'dots' }
  handle: typeof HANDLE
}

const nameOf = (k: CardKind) => (k === 'bomoh' || k === 'hijau' ? EXTRA_NAME[k] : INFO[k as PowerUpKind].name)
const km = (m: number) => `${(m / 1000).toFixed(1)} km`

/** What the card says and shows, decided from the data alone (no canvas), so it can be tested. */
export function cardLayout(d: ShareCardData): CardLayout {
  const runner = d.side === 'runner'
  let big: string
  let line: string
  if (runner && d.caughtAtMs === null) {
    big = 'survived'
    line = `${clock(d.lengthMs)} · never caught`
  } else if (runner) {
    big = `caught at ${clock(d.caughtAtMs!)}`
    line = [d.freed > 0 ? `freed ${d.freed}` : null, d.checkins?.due ? `${d.checkins.made}/${d.checkins.due} check-ins` : null].filter(Boolean).join(' · ')
  } else {
    big = d.catches === 0 ? 'no catches' : `caught ${d.catches}`
    line = km(d.walkedM)
  }
  const win = d.winner === 'runners' ? 'Dikejar win' : 'Kejar win'
  return {
    // Every word lowercase: Kejar Hand has no capitals, and a capital would fall back to another font.
    caption: (runner ? `dikejar${d.tag ? ` ${d.tag}` : ''} · ${d.name}` : `kejar · ${d.name}`).toLowerCase(),
    big,
    line: line.toLowerCase(),
    panel: runner ? { fill: '#C6FF3D', ink: '#0A0A0B' } : { fill: '#F5F5F3', ink: '#0A0A0B' },
    endgame: { kind: d.endgame, text: (d.endgame ? `endgame: ${ENDGAME_COPY[d.endgame].name} · ${win}` : win).toLowerCase() },
    chips: d.powers.map((u) => ({ text: nameOf(u.kind).toLowerCase(), colour: TIER_COLOUR[u.tier] })),
    stickers: d.powers.flatMap((u) => (u.at ? [{ kind: u.kind, tier: u.tier, at: u.at }] : [])),
    // A Dikejar's fixes are dots: a few dozen read as a route, hundreds as a solid strip.
    route: { points: runner ? thinRoute(d.route, RUNNER_DOTS) : d.route, style: runner ? 'dots' : 'solid' },
    handle: HANDLE,
  }
}
