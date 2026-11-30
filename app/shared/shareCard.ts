import { checkedIn } from './checkins.js'
import { chaseStartOf, phaseAt, pingTimes } from './clock.js'
import { RARITY } from './deck.js'
import { distanceM } from './geo.js'
import { computeResults } from './results.js'
import type { Arena, EndgameKind, Game, GameEvent, LatLng, Player, Position, PowerUp, PowerUpKind } from './types.js'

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

export function shareCardData(i: { game: Game; players: Player[]; events: GameEvent[]; powerUps: PowerUp[]; track: Position[]; meId: string }): ShareCardData {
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

  return {
    side,
    tag: side === 'runner' && me.tag_id !== null ? `#${String(me.tag_id).padStart(2, '0')}` : null,
    name: me.name,
    park: game.arena.name,
    lengthMs: Math.max(0, end - chaseStart),
    winner: computeResults(game, i.players, events).winner,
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
