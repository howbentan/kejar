import { LUAR_GARISAN_MAX_ACCURACY_M } from './alerts.js'
import { distanceM } from './geo.js'
import type { Arrest, Position } from './types.js'

/** Super Ring's house arrest (new power-ups §6.2): 2:36 inside a 26 m circle. */
export const ARREST_MS = 156_000
export const ARREST_RADIUS_M = 26
/** On auto-jail (or Mak Kau Hijau) the runner has this long to open Kejar and start it, or goes to Penjara. */
export const ARREST_OPEN_MS = 60_000
/**
 * At release, only a fix this recent (before the end) can show the runner still inside. 40 s covers two of the
 * phone's 15 s sends, so one lost send at the end doesn't put an obeying runner in Penjara (GPS sim 2026-12-14).
 */
export const ARREST_FIX_FRESH_MS = 40_000
/** Cap on how much of the centre fix's own GPS error the circle forgives. */
const CENTER_SLACK_MAX_M = 20

/** When the house arrest ends: 2:36 after it started, or null while it waits for the runner to open Kejar. */
export function arrestEndsAt(a: Arrest): number | null {
  return a.startedAt ? Date.parse(a.startedAt) + ARREST_MS : null
}

/** A fix good enough to judge by: the same accuracy rule as Luar Garisan (50 m or better). */
export function usableFix(p: Position): boolean {
  return p.accuracy_m <= LUAR_GARISAN_MAX_ACCURACY_M
}

/**
 * Inside the circle: within 26 m of the centre plus the fix's GPS error, plus the centre fix's own error (capped at
 * 20 m), since the centre is only where the phone thought it was. Never while waiting (no centre yet).
 */
export function insideArrest(a: Arrest, p: Position): boolean {
  const centerSlack = Math.min(Math.max(a.centerAcc ?? 0, 0), CENTER_SLACK_MAX_M)
  return !!a.center && distanceM(a.center, p) <= ARREST_RADIUS_M + Math.max(0, p.accuracy_m) + centerSlack
}

/**
 * During the arrest: out only on two usable readings in a row outside, `prev` being the usable one before `fix`.
 * One stray reading is GPS noise; under trees it would send most obeying runners to Penjara (GPS sim 2026-12-14).
 */
export function arrestBroken(a: Arrest, prev: Position | null, fix: Position): boolean {
  return usableFix(fix) && !insideArrest(a, fix) && !!prev && usableFix(prev) && !insideArrest(a, prev)
}

/**
 * The release check (key rule): free only if `latest` is usable, landed at or before the end and no more than
 * `ARREST_FIX_FRESH_MS` before it, and is inside. Anything else (outside, too old, too rough, none) is Penjara.
 */
export function releaseVerdict(a: Arrest, latest: Position | null): 'free' | 'revoked' {
  const endsAt = arrestEndsAt(a)
  if (endsAt === null || !latest || !usableFix(latest)) return 'revoked'
  const at = Date.parse(latest.at)
  if (at > endsAt || endsAt - at > ARREST_FIX_FRESH_MS) return 'revoked'
  return insideArrest(a, latest) ? 'free' : 'revoked'
}
