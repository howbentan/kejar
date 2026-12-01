import { checkedIn } from './checkins.js'
import { chaseStartOf, phaseAt, pingTimes } from './clock.js'
import { RARITY } from './deck.js'
import { distanceM } from './geo.js'
import { computeResults } from './results.js'
import { placedStash, type Arena, type EndgameKind, type Game, type GameEvent, type LatLng, type Player, type Position, type PowerUp, type PowerUpKind } from './types.js'

/**
 * The share card's data (share card design, 2026-11-30): what one player's own card shows, worked out from a finished
 * game. Only the requester's own route and power-ups; the rest (winner, endgame, catches, jailbreaks) is already public.
 */
export type CardTier = 'common' | 'rare' | 'epic' | 'legendary'
export type CardKind = PowerUpKind | 'bomoh' | 'hijau'
export interface CardPower {
  kind: CardKind
  tier: CardTier
  at: LatLng | null
}
/** The badge a player earned (share card v2): at most one, the first on their side's list that fits. */
export type BadgeId = 'hebat' | 'kawkaw' | 'untouchable' | 'adnan' | 'hero' | 'lokap' | 'paus' | 'skill' | 'bounty' | 'raja' | 'hihihi' | 'makaku' | 'opener' | 'shade'

export interface ShareCardData {
  side: 'runner' | 'chaser'
  tag: string | null
  name: string
  park: string
  lengthMs: number
  winner: 'runners' | 'chasers'
  endgame: EndgameKind | null
  caughtAtMs: number | null
  freed: number
  checkins: { made: number; due: number } | null
  catches: number
  walkedM: number
  route: LatLng[]
  powers: CardPower[]
  arena: Pick<Arena, 'boundary' | 'holes' | 'jail' | 'stations'>
  /** Earned, never handed out: null when nothing fits, and always for a disqualified player. */
  badge: { id: BadgeId; detail: string } | null
  /** Power-ups used: the count `powers` shows. */
  cards: number
  /** A disqualified player's time out from the chase start, else null. */
  outAtMs: number | null
}

const LEGENDARY = new Set<CardKind>(['dato', 'ring', 'bomoh', 'hijau'])
export const tierOf = (kind: CardKind): CardTier => (LEGENDARY.has(kind) ? 'legendary' : ((RARITY as Record<string, CardTier>)[kind] ?? 'common'))

/** A fix this unsure is left out of the walked distance. */
const MAX_ACCURACY_M = 50
/** Faster than this between two fixes is a GPS jump, not walking or running. */
const MAX_SPEED_MPS = 7
/** A hop shorter than this (or than either fix's accuracy) is drift. */
const MIN_HOP_M = 10

/** Metres walked along the fixes, leaving out poor fixes and jumps nobody could make on foot. */
export function walkedMetres(track: Position[]): number {
  let total = 0
  let last: Position | null = null
  for (const p of track) {
    if (p.accuracy_m > MAX_ACCURACY_M) continue
    if (last) {
      const d = distanceM(last, p)
      // Shorter than the fixes can tell apart is GPS drift, not a step: wait for a real move.
      if (d < Math.max(MIN_HOP_M, last.accuracy_m, p.accuracy_m)) continue
      const s = (Date.parse(p.at) - Date.parse(last.at)) / 1000
      if (s > 0 && d / s <= MAX_SPEED_MPS) total += d
      else if (s > 0) continue // a jump: keep measuring from the last good fix
    }
    last = p
  }
  return total
}

/** Catches that ended in Super Ring house arrest (not undone by a marshal). */
function ringCatches(events: GameEvent[], chaserId: string): number {
  const undone = new Set(events.filter((e) => e.type === 'arrest-ended' && e.data.outcome === 'undone').map((e) => `${e.target_id}|${String(e.data.firedAt)}`))
  return events.filter((e) => e.type === 'ring-locked' && e.actor_id === chaserId && !undone.has(`${e.target_id}|${String(e.data.firedAt)}`)).length
}

/** At most `max` points, evenly picked, always keeping the first and last. */
export function thinRoute(points: LatLng[], max: number): LatLng[] {
  if (points.length <= max) return points
  const step = (points.length - 1) / (max - 1)
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)])
}

export function shareCardData(i: {
  game: Game
  players: Player[]
  events: GameEvent[]
  powerUps: PowerUp[]
  track: Position[]
  /** Every Kejar's fixes over the chase (for shade sedih only; no one else's route ever leaves the server). */
  chaserTracks: Record<string, Position[]>
  meId: string
}): ShareCardData {
  const { game, events, track } = i
  const me = i.players.find((p) => p.id === i.meId)!
  const side = me.role === 'chaser' ? 'chaser' : 'runner'
  const chaseStart = chaseStartOf(game) ?? Date.parse(game.started_at ?? new Date(0).toISOString())
  const end = phaseAt(game, Number.MAX_SAFE_INTEGER).endsAt ?? chaseStart
  const undone = (e: GameEvent) => events.some((u) => u.type === 'kejar-undone' && u.data.eventId === e.id)
  const catches = events.filter((e) => e.type === 'caught' && !undone(e))

  // Out: caught, or sent to Penjara automatically (missed check-ins, banjir, a revoked Ring), as the results count it.
  const jailUndone = (e: GameEvent) => events.some((u) => u.type === 'auto-jail-undone' && u.data.eventId === e.id)
  const outs = [...catches, ...events.filter((e) => e.type === 'auto-jailed' && !jailUndone(e))]
  const firstCatch = side === 'runner' ? outs.filter((e) => e.target_id === me.id).map((e) => Date.parse(e.at)).sort((a, b) => a - b)[0] : undefined
  const caughtAt = firstCatch ?? null
  let checkins: ShareCardData['checkins'] = null
  if (side === 'runner') {
    // Due: every scheduled window that closed while they were still free (before their first catch, or the end).
    const freeUntil = caughtAt ?? end
    const due = pingTimes(game).filter((w) => w.revealAt <= freeUntil && w.revealAt <= end)
    const fixes = track.map((p) => Date.parse(p.at))
    const made = due.filter((w) => {
      const before = fixes.filter((t) => t <= w.revealAt)
      return checkedIn(w.alertAt, w.revealAt, before.length ? Math.max(...before) : null)
    }).length
    checkins = { made, due: due.length }
  }

  const stations = game.arena.stations ?? []
  const powers = i.powerUps
    // Not a card still waiting for its pick (its kind is only a placeholder), and a doubled card once.
    .filter((u) => u.player_id === me.id && u.kind !== 'sike' && !u.deal && !u.twin_of)
    .sort((a, b) => a.claimed_at.localeCompare(b.claimed_at))
    .map((u): CardPower => ({ kind: u.kind, tier: tierOf(u.kind), at: u.station !== null ? (stations[u.station - 1] ?? null) : null }))

  const results = computeResults(game, i.players, events)
  const winner = results.winner
  const badge = me.disqualified_at ? null : badgeFor({ game, players: i.players, events, outs, catches, me, side, winner, survivors: results.survivors, chaserTracks: i.chaserTracks })
  return {
    badge,
    cards: powers.length,
    outAtMs: me.disqualified_at ? Math.max(0, Date.parse(me.disqualified_at) - chaseStart) : null,
    side,
    tag: side === 'runner' && me.tag_id !== null ? `#${String(me.tag_id).padStart(2, '0')}` : null,
    name: me.name,
    park: game.arena.name,
    lengthMs: Math.max(0, end - chaseStart),
    winner,
    endgame: game.endgame?.revealedAt ? game.endgame.kind : null,
    caughtAtMs: caughtAt === null ? null : caughtAt - chaseStart,
    freed: side === 'runner' ? events.filter((e) => e.type === 'jailbreak' && e.actor_id === me.id).reduce((n, e) => n + (Number(e.data.freed) || 0), 0) : 0,
    checkins,
    catches: side === 'chaser' ? catches.filter((e) => e.actor_id === me.id).length + ringCatches(events, me.id) : 0,
    walkedM: side === 'chaser' ? walkedMetres(track) : 0,
    route: thinRoute(track.map((p) => ({ lat: p.lat, lng: p.lng })), 300),
    powers,
    arena: { boundary: game.arena.boundary, holes: game.arena.holes, jail: game.arena.jail, stations: game.arena.stations },
  }
}

/** In time order, then by id, so two at the same moment always sort the same way. */
const byTime = (a: GameEvent, b: GameEvent) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)

/**
 * The one badge this player earned (share card v2 design, "The badges"): each side's list in order, the first that
 * fits. "Out" is the results' out (catches and auto-jails a marshal didn't undo). Disqualified players are left out
 * of every "first" and "most".
 */
function badgeFor(i: {
  game: Game
  players: Player[]
  events: GameEvent[]
  outs: GameEvent[]
  catches: GameEvent[]
  me: Player
  side: 'runner' | 'chaser'
  winner: 'runners' | 'chasers'
  /** Dikejar still free at the whistle (the results'), so a Hang Hebat bounty win alone never makes a "last standing". */
  survivors: string[]
  chaserTracks: Record<string, Position[]>
}): ShareCardData['badge'] {
  const { game, events, me } = i
  const playing = i.players.filter((p) => !p.disqualified_at)
  const runnerIds = new Set(playing.filter((p) => p.role === 'runner').map((p) => p.id))
  const outs = i.outs.filter((e) => e.target_id !== null && runnerIds.has(e.target_id)).sort(byTime)
  const claimed = (s: Game['bomoh_stash']) => placedStash(s)?.claimedBy === me.id
  const e = game.endgame
  const hebat = e?.kind === 'hebat' && !!e.revealedAt

  if (i.side === 'runner') {
    const mine = outs.filter((o) => o.target_id === me.id)
    if (hebat && e!.wanted === me.id && !e!.bountyAt) return { id: 'hebat', detail: 'wanted, never caught' }
    if (events.some((ev) => ev.type === 'settled' && ev.actor_id === me.id)) return { id: 'kawkaw', detail: 'settled with dato seri' }
    if (mine.length === 0) return { id: 'untouchable', detail: 'never caught, whole game' }
    const allOut = i.survivors.length === 0
    if (i.winner === 'chasers' && allOut && outs.at(-1)?.target_id === me.id) return { id: 'adnan', detail: 'last dikejar standing' }
    const freed = events.filter((ev) => ev.type === 'jailbreak' && ev.actor_id === me.id).reduce((n, ev) => n + (Number(ev.data.freed) || 0), 0)
    if (freed > 0) return { id: 'hero', detail: `freed everyone in penjara · ${freed}` }
    if (me.freed_once && me.freed_at && !mine.some((o) => o.at > me.freed_at!)) return { id: 'lokap', detail: 'caught, freed, survived' }
    if (claimed(game.ring_stash)) return { id: 'paus', detail: 'found super ring' }
    if (outs[0]?.target_id === me.id) return { id: 'skill', detail: 'first one caught' }
    return null
  }

  // Kejar. A catch: a "caught" not undone, or a Super Ring lock not undone.
  const undoneArrest = new Set(events.filter((ev) => ev.type === 'arrest-ended' && ev.data.outcome === 'undone').map((ev) => `${ev.target_id}|${String(ev.data.firedAt)}`))
  const rings = events.filter((ev) => ev.type === 'ring-locked' && !undoneArrest.has(`${ev.target_id}|${String(ev.data.firedAt)}`))
  const chaserIds = playing.filter((p) => p.role === 'chaser').map((p) => p.id)
  const allCatches = [...i.catches, ...rings].filter((c) => c.actor_id !== null && chaserIds.includes(c.actor_id)).sort(byTime)
  if (hebat && e!.bountyAt && e!.wanted) {
    const claim = [...i.outs, ...rings].filter((c) => c.target_id === e!.wanted && c.at <= e!.bountyAt!).sort(byTime).at(-1)
    if (claim && claim.type !== 'auto-jailed' && claim.actor_id === me.id) return { id: 'bounty', detail: 'caught hang hebat' }
  }
  const count = (id: string) => allCatches.filter((c) => c.actor_id === id).length
  const most = Math.max(0, ...chaserIds.map(count))
  if (most > 0 && count(me.id) === most) return { id: 'raja', detail: `most catches · ${most}` }
  if (claimed(game.bomoh_stash)) return { id: 'hihihi', detail: 'found pontianak' }
  if (claimed(game.hijau_stash)) return { id: 'makaku', detail: 'found mak kau hijau' }
  if (allCatches[0]?.actor_id === me.id) return { id: 'opener', detail: 'first catch of the game' }
  const walked = (id: string) => walkedMetres(i.chaserTracks[id] ?? [])
  const mineM = walked(me.id)
  if (mineM >= 1000 && chaserIds.every((id) => walked(id) <= mineM)) return { id: 'shade', detail: `furthest walked · ${(mineM / 1000).toFixed(1)} km` }
  return null
}
