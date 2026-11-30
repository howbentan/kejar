import { distanceM, offset, hash } from './geo.js'
import { SIDE_PAIRS } from './legendaries.js'
import { inPlayArea } from './playArea.js'
import {
  DEFAULT_SETTINGS,
  placedStash,
  type Arena,
  type Game,
  type LatLng,
  type LegendaryKind,
  type PlacedStash,
  type Player,
  type Slip,
  type TupperSide,
} from './types.js'

/** How close a player must be for the Tupperware side quest to wake up. */
export const SIDE_QUEST_RADIUS_M = 50

/** Runners are Dikejar and chasers are Kejar; marshals (and players with no role yet) have no side. */
export function sideOf(role: Player['role']): TupperSide | null {
  return role === 'runner' ? 'dikejar' : role === 'chaser' ? 'kejar' : null
}

/** Both sides, Dikejar first: the order every list of boxes, steps and notices uses. */
export const TUPPER_SIDES: readonly TupperSide[] = ['dikejar', 'kejar']

/** A side as players say it, for copy: `Kejar Tupperware not dropped yet`. */
export const sideName = (side: TupperSide): 'Dikejar' | 'Kejar' => (side === 'kejar' ? 'Kejar' : 'Dikejar')

const stashOf = (game: Game, kind: LegendaryKind) =>
  ({ dato: game.dato_stash, ring: game.ring_stash, bomoh: game.bomoh_stash, hijau: game.hijau_stash })[kind]

/**
 * The legendaries in play on a side, Dikejar's pair or Kejar's, in the pair's order: each one switched on has its
 * own Tupperware (Full mode only). Older games may lack legendary keys, so they're read with the defaults.
 */
export function legendariesOn(game: Game, side: TupperSide): LegendaryKind[] {
  if (game.settings.mode !== 'full') return []
  const legendaries = { ...DEFAULT_SETTINGS.legendaries, ...game.settings.legendaries }
  const pair = side === 'dikejar' ? SIDE_PAIRS.runner : SIDE_PAIRS.chaser
  return pair.filter((k) => legendaries[k] === 'stash')
}

/** Every legendary in play, Dikejar's first: one Tupperware each. */
export const boxLegendaries = (game: Game): LegendaryKind[] => TUPPER_SIDES.flatMap((side) => legendariesOn(game, side))

/** The side a legendary's Tupperware belongs to. */
export const sideOfLegendary = (kind: LegendaryKind): TupperSide => ((SIDE_PAIRS.runner as readonly string[]).includes(kind) ? 'dikejar' : 'kejar')

export type Box = { legendary: LegendaryKind; spot: PlacedStash }

/**
 * One legendary's Tupperware, with the spot it was dropped at. Null when it is off or not dropped yet. A stash with
 * a `code` is a printed colour card dropped before the Tupperware (spec §6, release ruling), never a box: no side
 * quest or slip claim goes to it, and it still claims by its own KEJAR:* card.
 */
export function boxOf(game: Game, kind: LegendaryKind): Box | null {
  if (game.settings.mode !== 'full' || ({ ...DEFAULT_SETTINGS.legendaries, ...game.settings.legendaries })[kind] !== 'stash') return null
  const stash = stashOf(game, kind)
  if (stash?.code) return null
  const spot = placedStash(stash)
  return spot ? { legendary: kind, spot } : null
}

/** A side's dropped Tupperwares. */
export const boxesFor = (game: Game, side: TupperSide): Box[] => legendariesOn(game, side).flatMap((k) => boxOf(game, k) ?? [])

/**
 * The side's box a player means: one still unclaimed first, then the nearest to them (or the pair's first when
 * their spot is unknown). A slip says only its side, so with two boxes on a side it claims the one they stand at.
 */
export function boxFor(game: Game, side: TupperSide, near: LatLng | null = null): Box | null {
  const boxes = boxesFor(game, side)
  if (!boxes.length) return null
  const open = boxes.filter((b) => b.spot.claimedBy === null)
  const pool = open.length ? open : boxes
  if (!near) return pool[0]
  return pool.reduce((best, b) => (distanceM(near, b.spot) < distanceM(near, best.spot) ? b : best))
}

const STEP_M = 10
const MAX_REACH_M = 300
const MIN_R_M = 20
const DIRECTIONS = 12

/** How far you can walk from `start` along `bearing` in 10 m steps and still be in the play area, up to 300 m. */
function reach(start: LatLng, bearing: number, area: Pick<Arena, 'boundary' | 'holes'>): number {
  let d = 0
  while (d + STEP_M <= MAX_REACH_M && inPlayArea(offset(start, d + STEP_M, bearing), area)) d += STEP_M
  return d
}

/**
 * Where the two Tupperwares go: one for each side, the same distance from the start on opposite sides of it, so
 * neither team gets the shorter walk. The direction is picked from the seed, then turned in 30 degree steps until
 * both spots have room (at least 20 m, at most 60% of the shorter reach). With no room anywhere, both are the start.
 */
export function mirroredSpots(arena: Pick<Arena, 'start' | 'boundary' | 'holes'>, seed: string): Record<TupperSide, LatLng> {
  const theta = ((hash(seed) % 36000) / 36000) * 2 * Math.PI
  for (let k = 0; k < DIRECTIONS; k++) {
    const dir = theta + (k * Math.PI) / 6
    const r = 0.6 * Math.min(reach(arena.start, dir, arena), reach(arena.start, dir + Math.PI, arena))
    if (r >= MIN_R_M) return { dikejar: offset(arena.start, r, dir), kejar: offset(arena.start, r, dir + Math.PI) }
  }
  return { dikejar: arena.start, kejar: arena.start }
}

/**
 * Where each legendary's Tupperware goes: the pair's first legendaries (Dato Seri, Bomoh) on the mirrored spots, and
 * the second ones (Super Ring, Mak Kau Hijau) on a second mirrored pair, so each side's walks still match.
 */
export function suggestedSpots(arena: Pick<Arena, 'start' | 'boundary' | 'holes'>, seed: string): Record<LegendaryKind, LatLng> {
  const a = mirroredSpots(arena, seed)
  const b = mirroredSpots(arena, `${seed}:2`)
  return { dato: a.dikejar, bomoh: a.kejar, ring: b.dikejar, hijau: b.kejar }
}

export type SlipVerdict = { ok: true } | { ok: false; reason: 'wrong' | 'no-try' | 'not-yours' | 'taken' | 'no-box' }

/**
 * What a scanned slip means, in the order the spec fixes: a player's one try comes first, then whether it's a real,
 * unused slip from this organisation, then the right side, then whether the box exists and is still there.
 * Distance, phase and the rest stay with the legendary claim checks.
 */
export function judgeSlip(i: {
  slip: Slip | null
  organisationId: string
  gameId: string
  side: TupperSide
  triedBefore: boolean
  box: ReturnType<typeof boxFor>
}): SlipVerdict {
  const { slip } = i
  if (i.triedBefore) return { ok: false, reason: 'no-try' }
  // The slip that claimed this game's box is burnt, but a teammate scanning it at the claimed box hears "taken".
  const burntAtClaimedBox = !!slip && slip.organisation_id === i.organisationId && slip.bound_game_id === i.gameId && !!slip.used_at && i.box?.spot.claimedBy != null
  if (burntAtClaimedBox) return { ok: false, reason: 'taken' }
  if (!slip || slip.organisation_id !== i.organisationId || slip.used_at || (slip.bound_game_id && slip.bound_game_id !== i.gameId)) {
    return { ok: false, reason: 'wrong' }
  }
  if (slip.side !== i.side) return { ok: false, reason: 'not-yours' }
  if (!i.box) return { ok: false, reason: 'no-box' }
  if (i.box.spot.claimedBy !== null) return { ok: false, reason: 'taken' }
  return { ok: true }
}
