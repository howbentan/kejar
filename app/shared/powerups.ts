import { distanceM, hash, offset } from './geo.js'
import { WOKI_MS } from './woki.js'
import { inPlayArea } from './playArea.js'
import { BONUS_SEQ_BASE } from './clock.js'
import { placedStash, type Arena, type BomohStash, type DatoStash, type HijauStash, type LatLng, type Phase, type Ping, type Player, type Position, type PowerUp, type PowerUpKind, type RingStash } from './types.js'

/** Spec §4.8.1. */
export const CLAIM_RADIUS_M = 30
export const CLAIM_FRESH_MS = 30_000
export const STATION_LOCK_MS = 60_000
export const SHIELD_MS = 10 * 60_000
/** Power-ups §5a: after each surprise ping is revealed, the chasers wait this long for the next. */
export const FLARE_COOLDOWN_MS = 3 * 60_000
/** Cheese Ais: how long a chaser's power-up slot stays frozen. */
export const FREEZE_MS = 3 * 60_000
/** Tee And Gee: how close a runner must be to the toll point, and how fresh their fix must be. */
export const TOLL_RADIUS_M = 40
export const TOLL_FRESH_MS = 60_000
/** Cards Nasi Lemak KFC can't double. */
export const COMBO_EXCLUDED: readonly PowerUpKind[] = ['grab', 'combo', 'dato', 'ring']
const MAX_ACCURACY_M = 20
const DECOY_MIN_M = 120
const DECOY_MAX_M = 180

export type ClaimJudgement =
  | { ok: true }
  | {
      ok: false
      reason: 'not-chasing' | 'cannot-claim' | 'unknown-station' | 'too-far' | 'already-claimed' | 'locked' | 'hand-full' | 'frozen' | 'flooded'
      lockedForMs?: number
      /** For frozen: how long the chaser's slot stays frozen. */
      frozenForMs?: number
      /** For hand-full: what's in the slot, and whether its effect is still running. */
      busyKind?: PowerUpKind
      busyRunning?: boolean
    }

export function judgeClaim(i: {
  phase: Phase
  me: Player
  station: number | null
  arena: Arena
  myPos: Position | null
  powerUps: PowerUp[]
  pings: Ping[]
  now: number
  /** Slots this game gives (slotCapacity): 2 in Full, 1 in Core. */
  slots?: number
}): ClaimJudgement {
  if (i.phase !== 'chasing') return { ok: false, reason: 'not-chasing' }
  if (i.me.role === null || i.me.role === 'marshal' || i.me.jailed) return { ok: false, reason: 'cannot-claim' }
  const frozen = frozenForMs(i.me, i.now)
  if (frozen > 0) return { ok: false, reason: 'frozen', frozenForMs: frozen }
  const spot = i.station === null ? undefined : i.arena.stations?.[i.station - 1]
  if (!spot) return { ok: false, reason: 'unknown-station' }

  if (!withinClaimReach(i.myPos, spot, i.now)) return { ok: false, reason: 'too-far' }

  const here = i.powerUps.filter((u) => u.station === i.station)
  if (here.some((u) => u.player_id === i.me.id)) return { ok: false, reason: 'already-claimed' }
  const until = stationLockedUntil(i.powerUps, i.station, i.now)
  const lockedForMs = until === null ? 0 : until - i.now
  if (lockedForMs > 0) return { ok: false, reason: 'locked', lockedForMs }

  const busy = slotBusy(i.powerUps, i.me.id, i.pings, i.now, i.me, i.slots)
  if (busy) return { ok: false, reason: 'hand-full', busyKind: busy.kind, busyRunning: busy.running }
  return { ok: true }
}

/** When a station's lock ends (ms): its latest claim plus `STATION_LOCK_MS`, or null if it is free at `now`. */
export function stationLockedUntil(powerUps: PowerUp[], station: number | null, now: number): number | null {
  const claims = powerUps.filter((u) => u.station === station).map((u) => Date.parse(u.claimed_at))
  const until = Math.max(...claims, -Infinity) + STATION_LOCK_MS
  return until > now ? until : null
}

/** A fresh enough fix within `CLAIM_RADIUS_M` of the spot, forgiving GPS error up to 20 m (spec §4.8.1). */
function withinClaimReach(p: Position | null, spot: LatLng, now: number): boolean {
  const slack = p ? Math.min(Math.max(p.accuracy_m, 0), MAX_ACCURACY_M) : 0
  return !!p && now - Date.parse(p.at) <= CLAIM_FRESH_MS && distanceM(p, spot) <= CLAIM_RADIUS_M + slack
}

export type DatoClaimJudgement =
  | { ok: true }
  | { ok: false; reason: 'not-chasing' | 'cannot-claim' | 'no-stash' | 'too-far' | 'hand-full' }

/**
 * Scanning Dato Seri's hidden stash (jail design §4b): the first free runner within reach, with an empty slot.
 * The same reach as a station. A full slot doesn't say what's in it (rules doc §9: `Use or lose your
 * power-up first`), and nothing is changed by a refusal, so the stash stays claimable.
 */
export function judgeDatoClaim(i: {
  phase: Phase
  me: Player
  stash: DatoStash | null | undefined
  myPos: Position | null
  powerUps: PowerUp[]
  pings: Ping[]
  now: number
  slots?: number
  /** Slots the legendary takes: Dato Seri both, Super Ring one. */
  need?: number
}): DatoClaimJudgement {
  if (i.phase !== 'chasing') return { ok: false, reason: 'not-chasing' }
  if (i.me.role !== 'runner' || i.me.jailed) return { ok: false, reason: 'cannot-claim' }
  const stash = placedStash(i.stash) // made with the game, but not dropped yet: nothing to find
  if (!stash || stash.claimedBy !== null) return { ok: false, reason: 'no-stash' }
  if (!withinClaimReach(i.myPos, stash, i.now)) return { ok: false, reason: 'too-far' }
  const slots = i.slots ?? 1
  if (slotBusy(i.powerUps, i.me.id, i.pings, i.now, i.me, slots, Math.min(i.need ?? 2, slots))) return { ok: false, reason: 'hand-full' }
  return { ok: true }
}

/**
 * Scanning Super Ring's hidden stash: exactly Dato Seri's rules (a free runner in reach with an empty slot). The
 * ring then sits unused in the slot until it is needed.
 */
export function judgeRingClaim(i: {
  phase: Phase
  me: Player
  stash: RingStash | null | undefined
  myPos: Position | null
  powerUps: PowerUp[]
  pings: Ping[]
  now: number
  slots?: number
}): DatoClaimJudgement {
  // Super Ring runs in the background in one slot, so it needs only one free.
  return judgeDatoClaim({ ...i, need: 1 })
}

export type BomohClaimJudgement =
  | { ok: true }
  | { ok: false; reason: 'not-chasing' | 'cannot-claim' | 'no-stash' | 'too-far' }
  | { ok: false; reason: 'frozen'; frozenForMs: number }

/**
 * Scanning Bomoh's hidden stash: a chaser within reach of the dropped purple card, first come first served.
 * Bomoh never occupies a hand slot, so a held power-up doesn't block it, and there's no jail check (chasers
 * are never jailed).
 */
export function judgeBomohClaim(i: {
  phase: Phase
  me: Player
  stash: BomohStash | null | undefined
  myPos: Position | null
  now: number
}): BomohClaimJudgement {
  if (i.phase !== 'chasing') return { ok: false, reason: 'not-chasing' }
  if (i.me.role !== 'chaser') return { ok: false, reason: 'cannot-claim' }
  const frozen = frozenForMs(i.me, i.now)
  if (frozen > 0) return { ok: false, reason: 'frozen', frozenForMs: frozen }
  const stash = placedStash(i.stash) // made with the game, but not dropped yet: nothing to find
  if (!stash || stash.claimedBy !== null) return { ok: false, reason: 'no-stash' }
  if (!withinClaimReach(i.myPos, stash, i.now)) return { ok: false, reason: 'too-far' }
  return { ok: true }
}

/** Scanning Mak Kau Hijau's hidden stash: exactly Bomoh's rules (a chaser in reach, not frozen). */
export function judgeHijauClaim(i: {
  phase: Phase
  me: Player
  stash: HijauStash | null | undefined
  myPos: Position | null
  now: number
}): BomohClaimJudgement {
  return judgeBomohClaim(i)
}

/** Ms left on a chaser's Cheese Ais freeze; 0 when not frozen. */
export function frozenForMs(p: Pick<Player, 'frozen_until'>, now: number): number {
  return p.frozen_until ? Math.max(0, Date.parse(p.frozen_until) - now) : 0
}

/** A used, unconsumed, untaken Nasi Lemak KFC: the player's next card arrives doubled. */
export function comboReady(powerUps: PowerUp[], playerId: string): boolean {
  return powerUps.some((u) => u.player_id === playerId && u.kind === 'combo' && u.used_at !== null && !u.consumed_at && !u.taken_at)
}

/**
 * When a used Durian actually switches on (ms). A plain one: when it was used. A twin (from Nasi Lemak KFC):
 * when its partner blocked a catch, or when the partner's 10 minutes ran out unused. A twin whose partner was
 * stolen before it was switched on is a plain one. Null if not used.
 */
export function shieldArmedAt(u: PowerUp, all: PowerUp[]): number | null {
  if (u.used_at === null) return null
  const partner = u.twin_of ? all.find((x) => x.id === u.twin_of) : undefined
  if (!partner || (partner.used_at === null && partner.taken_at)) return Date.parse(u.used_at)
  if (partner.consumed_at) return Date.parse(partner.consumed_at)
  return Date.parse(partner.used_at ?? u.used_at) + SHIELD_MS
}

/** Whether a used card's effect is still running. */
function usedRunning(u: PowerUp, powerUps: PowerUp[], pings: Ping[], now: number, me?: Pick<Player, 'arrest'>): boolean {
  // Super Ring: runs for as long as its holder is under the house arrest it brought on.
  if (u.kind === 'ring') return !!me?.arrest
  // Sike is empty: nothing ever runs.
  if (u.kind === 'sike') return false
  // Done the moment they succeed or act (power-ups §5a): nothing keeps running.
  if (u.kind === 'toyol' || u.kind === 'along' || u.kind === 'grab' || u.kind === 'dato' || u.kind === 'combo' || u.kind === 'cheese') return false
  const usedAt = Date.parse(u.used_at as string)
  const revealedAfter = (bonusOnly: boolean) =>
    pings.some((p) =>
      p.revealed && p.seq > 0 && (bonusOnly ? p.seq >= BONUS_SEQ_BASE && Date.parse(p.alert_at) >= usedAt : Date.parse(p.reveal_at) > usedAt),
    )
  // A twin still waiting to arm has a future armed time, so it counts as running.
  if (u.kind === 'shield') return u.consumed_at === null && now - (shieldArmedAt(u, powerUps) as number) < SHIELD_MS
  // Woki Toki fills the slot for its 3 minutes (wall clock here; the channel itself follows the game clock).
  if (u.kind === 'woki') return now - usedAt < WOKI_MS
  return u.kind === 'flare' ? !revealedAfter(true) : !revealedAfter(false)
}

/** Slots a game gives: two in Full (room for combos), one in Core. */
export function slotCapacity(mode: 'core' | 'full' | undefined): 1 | 2 {
  return mode === 'full' ? 2 : 1
}

/**
 * What a player's cards fill: a held card or a used one still running is one slot; Dato Seri held is two (it takes
 * both); a doubled card's twin pair is one; a card Toyol or Ah Long took is none.
 */
export function slotsUsed(powerUps: PowerUp[], playerId: string, pings: Ping[], now: number, me?: Pick<Player, 'arrest'>): number {
  const mine = powerUps.filter((x) => x.player_id === playerId && !x.taken_at)
  const fills = (u: PowerUp) => u.used_at === null || usedRunning(u, powerUps, pings, now, me)
  let used = 0
  for (const u of mine) {
    if (!fills(u)) continue
    const partner = u.twin_of ? mine.find((x) => x.id === u.twin_of) : undefined
    if (partner && fills(partner)) continue
    used += u.kind === 'dato' && u.used_at === null ? 2 : 1
  }
  return used
}

/** Every effect a player has running (a twin pair once), for the hand to show. */
export function runningEffects(powerUps: PowerUp[], playerId: string, pings: Ping[], now: number, me?: Pick<Player, 'arrest'>): PowerUpKind[] {
  const mine = powerUps.filter((x) => x.player_id === playerId && !x.taken_at && x.used_at !== null && x.kind !== 'ring')
  const running = mine.filter((u) => usedRunning(u, powerUps, pings, now, me))
  return running.filter((u) => !(u.twin_of && running.some((x) => x.id === u.twin_of))).map((u) => u.kind)
}

/** Like `slotBusy`, but only a used card whose effect is still running (an unused card in hand doesn't count). */
export function runningEffect(powerUps: PowerUp[], playerId: string, pings: Ping[], now: number): PowerUpKind | null {
  for (const u of powerUps.filter((x) => x.player_id === playerId)) {
    if (u.taken_at || u.used_at === null) continue
    if (usedRunning(u, powerUps, pings, now)) return u.kind
  }
  return null
}

/**
 * What fills a player's one slot (power-ups §5a): an unused card, or a used one whose effect is still
 * running. Durian runs until it blocks a catch or 10 minutes pass (a twin waits for its partner first);
 * Gostan, Ponteng, Pak Guard and Tee And Gee until the next reveal after use; Mat Rempit until its own
 * surprise ping is revealed. Nasi Lemak KFC and Cheese Ais are done the moment they're used.
 */
export function slotBusy(
  powerUps: PowerUp[],
  playerId: string,
  pings: Ping[],
  now: number,
  me?: Pick<Player, 'arrest'>,
  capacity = 1,
  need = 1,
): { kind: PowerUpKind; running: boolean } | null {
  // Room left for what's being claimed: then nothing is busy.
  if (slotsUsed(powerUps, playerId, pings, now, me) + need <= capacity) return null
  for (const u of powerUps.filter((x) => x.player_id === playerId)) {
    // Toyol or Ah Long took it: gone from the hand. Truthy, not `!== null`: before migration 0011 it's undefined.
    if (u.taken_at) continue
    if (u.used_at === null) return { kind: u.kind, running: false }
    if (usedRunning(u, powerUps, pings, now, me)) return { kind: u.kind, running: true }
  }
  return null
}

/** Mat Rempit is one at a time, team-wide, with a 3-minute cooldown after each surprise ping (power-ups §5a). */
export function flareBlocked(pings: Ping[], now: number): { reason: 'flare-pending' | 'flare-cooldown'; readyInMs: number } | null {
  const bonus = pings.filter((p) => p.seq >= BONUS_SEQ_BASE)
  const pending = bonus.filter((p) => !p.revealed)
  // The player is told when it'll be ready either way: the pending ping's reveal plus the cooldown.
  if (pending.length) return { reason: 'flare-pending', readyInMs: Math.max(...pending.map((p) => Date.parse(p.reveal_at))) + FLARE_COOLDOWN_MS - now }
  const last = Math.max(...bonus.map((p) => Date.parse(p.reveal_at)), -Infinity)
  const readyInMs = last + FLARE_COOLDOWN_MS - now
  return readyInMs > 0 ? { reason: 'flare-cooldown', readyInMs } : null
}

/** A fake position 120–180 m away, kept inside the play area (and out of lakes) if any of 12 directions allows it. */
export function decoySpot(p: LatLng, area: Pick<Arena, 'boundary' | 'holes'>, seed: string): LatLng {
  const h = hash(seed)
  const start = ((h & 0xffff) / 0x10000) * 2 * Math.PI
  const dist = DECOY_MIN_M + ((h >>> 16) / 0x10000) * (DECOY_MAX_M - DECOY_MIN_M)
  const options = Array.from({ length: 12 }, (_, k) => offset(p, dist, start + (k * Math.PI) / 6))
  return options.find((o) => inPlayArea(o, area)) ?? options[0]
}

/** The runner's shield that is switched on, unused, armed (a twin waits for its partner), and under 10 minutes since armed. */
export function activeShield(powerUps: PowerUp[], runnerId: string, now: number): PowerUp | null {
  let armed: number | null
  return (
    powerUps.find(
      (u) =>
        u.player_id === runnerId &&
        u.kind === 'shield' &&
        u.used_at !== null &&
        u.consumed_at === null &&
        (armed = shieldArmedAt(u, powerUps)) !== null &&
        armed <= now &&
        now - armed < SHIELD_MS,
    ) ?? null
  )
}
