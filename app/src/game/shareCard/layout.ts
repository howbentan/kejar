import { thinRoute, type BadgeId, type CardKind, type CardTier, type ShareCardData } from '../../../shared/shareCard.js'
import type { EndgameKind, LatLng } from '../../../shared/types.js'
import { ENDGAME_COPY } from '../EndgameLogo'
import { clock } from '../time'

/** The share card is an Instagram story: 1080 x 1920 (share card design, 2026-11-30). */
export const CARD_W = 1080
export const CARD_H = 1920
const RUNNER_DOTS = 40

export const TIER_COLOUR: Record<CardTier, string> = { common: '#F5F5F3', rare: '#3D9BFF', epic: '#B47CFF', legendary: '#FFD60A' }

export interface CardLayout {
  /** Who you played as: the big comic panel at the top. */
  who: { side: 'runner' | 'chaser'; tag: string | null; name: string }
  /** The badge earned, if any: its logo id, its title and one line. */
  badge: { id: BadgeId; title: string; detail: string } | null
  /** The three numbers: the big one in the burst, the other two as tags. */
  score: { hero: [value: string, label: string]; tags: [string, string][] }
  /** Only drawn on the saved or shared image, never on screen. */
  footer: { park: string; handle: { lead: '@play.'; brand: 'kejar' } }
  endgame: { kind: EndgameKind | null; text: string }
  /** Each power-up used, shown as its logo with its rarity's colour under it. */
  chips: { kind: CardKind; colour: string }[]
  stickers: { kind: CardKind; tier: CardTier; at: LatLng }[]
  route: { points: LatLng[]; style: 'solid' | 'dots' }
}

/** Each badge's title (share card v2 design, "The badges"). */
export const BADGE_TITLE: Record<BadgeId, string> = {
  hebat: 'hang hebat',
  kawkaw: 'power kaw kaw',
  untouchable: 'tak kena langsung',
  adnan: 'general adnan',
  hero: 'hero penjara',
  lokap: 'lepas lokap',
  paus: 'paus juta ringgit',
  skill: 'skill issue',
  bounty: 'pemburu hebat',
  raja: 'raja kejar',
  hihihi: 'hihihi',
  makaku: 'mak aku hijau',
  opener: 'tangkap pertama',
  shade: 'shade sedih',
}

const km = (m: number) => `${(m / 1000).toFixed(1)} km`

/** What the card says and shows, decided from the data alone (no canvas), so it can be tested. Every word lowercase: Kejar Hand has no capitals. */
export function cardLayout(d: ShareCardData): CardLayout {
  const runner = d.side === 'runner'
  const checkins: [string, string] = [`${d.checkins?.made ?? 0}/${d.checkins?.due ?? 0}`, 'check-ins']
  let score: CardLayout['score']
  if (!runner) score = { hero: [String(d.catches), 'catches'], tags: [[km(d.walkedM), 'walked'], [String(d.cards), 'cards']] }
  else if (d.outAtMs !== null) score = { hero: [clock(d.outAtMs), 'out at'], tags: [[String(d.freed), 'freed'], checkins] }
  else if (d.caughtAtMs !== null) score = { hero: [clock(d.caughtAtMs), 'caught at'], tags: [[String(d.freed), 'freed'], checkins] }
  else score = { hero: [clock(d.lengthMs), 'survived'], tags: [checkins, [String(d.cards), 'cards']] }
  const win = d.winner === 'runners' ? 'dikejar win' : 'kejar win'
  return {
    who: { side: d.side, tag: d.tag, name: d.name.toLowerCase() },
    badge: d.badge ? { id: d.badge.id, title: BADGE_TITLE[d.badge.id], detail: d.badge.detail.toLowerCase() } : null,
    score,
    footer: { park: d.park.toLowerCase(), handle: { lead: '@play.', brand: 'kejar' } },
    endgame: { kind: d.endgame, text: (d.endgame ? `endgame: ${ENDGAME_COPY[d.endgame].name} · ${win}` : win).toLowerCase() },
    chips: d.powers.map((u) => ({ kind: u.kind, colour: TIER_COLOUR[u.tier] })),
    stickers: d.powers.flatMap((u) => (u.at ? [{ kind: u.kind, tier: u.tier, at: u.at }] : [])),
    // A Dikejar's fixes are dots: a few dozen read as a route, hundreds as a solid strip.
    route: { points: runner ? thinRoute(d.route, RUNNER_DOTS) : d.route, style: runner ? 'dots' : 'solid' },
  }
}
