import { distanceM } from './geo.js'
import { isOut } from './players.js'
import type { LatLng, Phase, Player, Position } from './types.js'

/** Spec §4.6–4.7. */
export const CATCH_RADIUS_M = 50
/** Plausibility of a catch against the runner's last fix (fair play §1.2). */
export const PLAUSIBLE_BASE_M = 50
export const RUNNER_SPEED_MPS = 6
export const PLAUSIBLE_MAX_AGE_MS = 10 * 60_000
/** However old the runner's last fix, a real catch is never further than this from it (owner, 2026-11-30). */
export const PLAUSIBLE_CAP_M = 300
/** A catch beyond this share of the plausible limit is flagged for marshals. */
export const BORDERLINE_RATIO = 0.8
export const JAIL_RADIUS_M = 30
/** A chaser must have a location this recent to catch (blocks catching from photos of tags). */
export const CHASER_FRESH_MS = 60_000
/** Only a runner fix this recent is trusted enough to reject a catch as too far (runners pocket phones). */
export const RUNNER_TRUSTED_MS = 20_000
/** A jailbreak needs a location this recent. */
export const JAIL_FRESH_MS = 30_000
/** Cap on how much GPS error we forgive per phone. */
const MAX_ACCURACY_M = 20
const slack = (p: Position) => Math.min(Math.max(p.accuracy_m, 0), MAX_ACCURACY_M)

export type CatchJudgement =
  /** `label` names the runner for the chaser's stamp: `#07 Aina` (motion design §4). Added by the catch action. */
  | { ok: true; flagged: boolean; runnerId: string; label?: string }
  | {
      ok: false
      reason:
        | 'not-chasing'
        | 'not-a-chaser'
        | 'unknown-tag'
        | 'already-caught'
        | 'too-far'
        | 'implausible'
        | 'no-location'
        | 'shielded'
        | 'disqualified'
        | 'already-out'
        | 'durian-locked'
        | 'durian-head-start'
        /** The runner was just freed from Penjara and has a head start (rules §9a); `leftMs` says how long is left. */
        | 'head-start'
        /** Super Ring fired on this catch: house arrest instead of Penjara, and this chaser is locked off (catch action). */
        | 'ring'
        /** This chaser's catch once fired the runner's Super Ring: locked off them for the game. */
        | 'ring-locked'
        /** The runner is under house arrest: nobody can catch them right now. */
        | 'arrest'
      /** The runner's name, on the Durian and Super Ring refusals (added by the catch action). */
      name?: string
      /** On the `head-start` refusal: how long the runner's head start has left, in ms. */
      leftMs?: number
    }

/** After a Durian blocks a catch, no other chaser can catch that runner for this long (fair play §1.5). */
export const DURIAN_HEAD_START_MS = 15_000

export function judgeCatch(i: {
  phase: Phase
  chaser: Player
  tagId: number | null
  players: Player[]
  chaserPos: Position | null
  runnerPos: Position | null
  now: number
  /** Every Durian block this game, from the `shielded` events. */
  shieldings: { chaserId: string; runnerId: string; at: number }[]
  /** Every chaser locked off a runner by Super Ring, from the `ring-locked` events (minus any undone). */
  ringLocks?: { chaserId: string; runnerId: string }[]
}): CatchJudgement {
  if (i.phase !== 'chasing') return { ok: false, reason: 'not-chasing' }
  if (i.chaser.role !== 'chaser') return { ok: false, reason: 'not-a-chaser' }
  // Luar Garisan: catches are refused outright, never a tag-rip that doesn't count (spec §8).
  if (i.chaser.disqualified_at) return { ok: false, reason: 'disqualified' }
  const runner = i.tagId === null ? undefined : i.players.find((p) => p.role === 'runner' && p.tag_id === i.tagId)
  if (!runner) return { ok: false, reason: 'unknown-tag' }
  if (runner.jailed) return { ok: false, reason: 'already-caught' }
  if (runner.disqualified_at) return { ok: false, reason: 'already-out' }
  // A runner just freed from Penjara gets a head start: no tag scan can catch them until it is over.
  const headStartLeft = runner.head_start_until ? Date.parse(runner.head_start_until) - i.now : 0
  if (headStartLeft > 0) return { ok: false, reason: 'head-start', leftMs: headStartLeft }
  // Durian can't be camped: a stung chaser is off this runner for the game, and everyone waits out a head start.
  const stings = i.shieldings.filter((s) => s.runnerId === runner.id)
  if (stings.some((s) => s.chaserId === i.chaser.id)) return { ok: false, reason: 'durian-locked' }
  if (stings.some((s) => i.now - s.at < DURIAN_HEAD_START_MS)) return { ok: false, reason: 'durian-head-start' }
  // Super Ring, like Durian: the chaser whose catch fired it is off this runner for the game, and nobody catches
  // a runner under house arrest.
  if ((i.ringLocks ?? []).some((l) => l.runnerId === runner.id && l.chaserId === i.chaser.id)) return { ok: false, reason: 'ring-locked' }
  if (runner.arrest) return { ok: false, reason: 'arrest' }

  const age = (p: Position) => i.now - Date.parse(p.at)
  if (!i.chaserPos || age(i.chaserPos) > CHASER_FRESH_MS) return { ok: false, reason: 'no-location' }
  const r = i.runnerPos
  // Nothing to compare against: the rip counts.
  if (!r) return { ok: true, flagged: false, runnerId: runner.id }
  const d = distanceM(i.chaserPos, r)
  // Runners pocket their phones, so an older check-in can't prove they're far away now.
  if (age(r) <= RUNNER_TRUSTED_MS && d > CATCH_RADIUS_M + slack(i.chaserPos) + slack(r)) {
    return { ok: false, reason: 'too-far' }
  }
  // Even a pocketed phone can't have moved this far since its last fix (a photo of a reused tag from across the park).
  const limit = plausibleLimitM(i.chaserPos, r, i.now)
  if (d > limit) return { ok: false, reason: 'implausible' }
  return { ok: true, flagged: d > BORDERLINE_RATIO * limit, runnerId: runner.id }
}

/** How far a runner could plausibly be from their last fix: catch radius, both GPS errors, and running since. */
export function plausibleLimitM(chaserPos: Position, runnerPos: Position, now: number): number {
  const age = Math.max(0, now - Date.parse(runnerPos.at))
  return Math.min(PLAUSIBLE_CAP_M, PLAUSIBLE_BASE_M + slack(chaserPos) + slack(runnerPos) + (RUNNER_SPEED_MPS * Math.min(age, PLAUSIBLE_MAX_AGE_MS)) / 1000)
}

/** Penjara is locked after Mak Kau Hijau (owner, 2026-11-13): `lockedMs` is how long it stays locked. */
export type LockedRefusal = { ok: false; reason: 'penjara-locked'; lockedMs: number }

export type BreakJudgement =
  | { ok: true; freedIds: string[] }
  | { ok: false; reason: 'not-chasing' | 'not-a-free-runner' | 'too-far-from-jail' | 'nobody-to-free' }
  | LockedRefusal

export function judgeJailbreak(i: {
  phase: Phase
  runner: Player
  players: Player[]
  runnerPos: Position | null
  jail: LatLng
  now: number
  /** How long Penjara stays locked after Mak Kau Hijau (`penjaraLockLeft`); 0 or absent when it isn't. */
  lockedMs?: number
}): BreakJudgement {
  if (i.phase !== 'chasing') return { ok: false, reason: 'not-chasing' }
  // Under house arrest they can't be caught, so they mustn't hold a rescue nobody could stop (new power-ups §6.2).
  if (i.runner.role !== 'runner' || isOut(i.runner) || i.runner.arrest) return { ok: false, reason: 'not-a-free-runner' }
  if (i.lockedMs && i.lockedMs > 0) return { ok: false, reason: 'penjara-locked', lockedMs: i.lockedMs }
  if (!atJail(i.runnerPos, i.jail, i.now)) return { ok: false, reason: 'too-far-from-jail' }
  const freedIds = i.players.filter((p) => p.role === 'runner' && p.jailed && !p.freed_once).map((p) => p.id)
  if (freedIds.length === 0) return { ok: false, reason: 'nobody-to-free' }
  return { ok: true, freedIds }
}

/** At Penjara: a fix within `JAIL_FRESH_MS`, within `JAIL_RADIUS_M` plus its GPS error (capped). */
export function atJail(p: Position | null, jail: LatLng, now: number): boolean {
  return !!p && now - Date.parse(p.at) <= JAIL_FRESH_MS && distanceM(p, jail) <= JAIL_RADIUS_M + slack(p)
}

/** Settle frees the holder plus this many others at most (jail design §4d, rules doc §9c). */
export const SETTLE_MAX_TARGETS = 2

export type SettleJudgement =
  | { ok: true; freedIds: string[] }
  | LockedRefusal
  | {
      ok: false
      reason:
        | 'not-chasing'
        | 'not-jailed'
        | 'no-dato'
        | 'too-far-from-jail'
        | 'too-many-targets'
        | 'unknown-target'
        | 'target-already-freed'
        | 'nobody-to-free'
      /** For the target refusals: which pick was wrong. */
      targetId?: string
    }

/**
 * Settle, in hidden-stash mode (jail design §4, §4b, §4d): a jailed runner holding Dato Seri, at Penjara (the
 * same place check as a jailbreak), frees themselves if they haven't used their one escape, plus up to 2 other
 * jailed runners of their choice. Every pick must be a different jailed runner who hasn't used their escape:
 * a bad pick refuses the whole Settle rather than being dropped. Refuses if nobody would be freed.
 * `players` are those still in the game (removed players are left out, so they count as unknown).
 */
export function judgeSettle(i: {
  phase: Phase
  holder: Player
  holdsDato: boolean
  players: Player[]
  holderPos: Position | null
  jail: LatLng
  targetIds: string[]
  now: number
  /** As for `judgeJailbreak`: Penjara locked after Mak Kau Hijau. */
  lockedMs?: number
}): SettleJudgement {
  if (i.phase !== 'chasing') return { ok: false, reason: 'not-chasing' }
  if (i.holder.role !== 'runner' || !i.holder.jailed) return { ok: false, reason: 'not-jailed' }
  if (!i.holdsDato) return { ok: false, reason: 'no-dato' }
  if (i.lockedMs && i.lockedMs > 0) return { ok: false, reason: 'penjara-locked', lockedMs: i.lockedMs }
  if (!atJail(i.holderPos, i.jail, i.now)) return { ok: false, reason: 'too-far-from-jail' }
  if (i.targetIds.length > SETTLE_MAX_TARGETS) return { ok: false, reason: 'too-many-targets' }
  const seen = new Set<string>([i.holder.id])
  for (const id of i.targetIds) {
    const t = i.players.find((p) => p.id === id)
    if (!t || seen.has(id) || t.role !== 'runner' || !t.jailed) return { ok: false, reason: 'unknown-target', targetId: id }
    if (t.freed_once) return { ok: false, reason: 'target-already-freed', targetId: id }
    seen.add(id)
  }
  const freedIds = [...(i.holder.freed_once ? [] : [i.holder.id]), ...i.targetIds]
  if (freedIds.length === 0) return { ok: false, reason: 'nobody-to-free' }
  return { ok: true, freedIds }
}
