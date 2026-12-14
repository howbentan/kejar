import {
  alertsFrom,
  NOTE_MAX,
  LUAR_GARISAN_MAX_ACCURACY_M,
  LUAR_GARISAN_WINDOW_MS,
  LUAR_GARISAN_WARN,
  OUTSIDE_MARGIN_M,
  REASON_LABEL,
  SOS_DETAILS_MS,
  SOS_OUTCOME_LABEL,
  SOS_REASON_LABEL,
  SOS_REPEAT_MS,
  START_RADIUS_M,
  who,
  type ReportReason,
  type SosReason,
} from '../../shared/alerts.js'
import { autoJailDue, checkinsSince, countedCheckIn, countRestartAt, fairlyWarned } from '../../shared/checkins.js'
import { backOf, dealFrom, deckFor, grabOffer, setsFor } from '../../shared/deck.js'
import { arenaFromDraft, pointProblems, type ArenaDraft } from '../../shared/arenaDraft.js'
import { arenaAroundPoint } from '../../shared/arenas.js'
import { hebatLive, maskEndgame, pickWanted, pkpClosed, revealDue, rollEndgame, wantedOut } from '../../shared/endgame.js'
import { FLOOD_GRACE_MS, floodNow, inWater, wetElapsed, wetSince } from '../../shared/flood.js'
import { isOut, undoableArrestId, undoableCatchId } from '../../shared/players.js'
import { ARREST_FIX_FRESH_MS, ARREST_OPEN_MS, arrestBroken, arrestEndsAt, insideArrest, releaseVerdict, usableFix } from '../../shared/arrest.js'
import { atJail, judgeCatch, RUNNER_TRUSTED_MS, judgeJailbreak, judgeSettle } from '../../shared/catch.js'
import { ALERT_LEAD_MS, BONUS_SEQ_BASE, chaseStartOf, dueWork, FINAL_WHISTLE_MS, phaseAt, pingTimes } from '../../shared/clock.js'
import { HIJAU_FIX_FRESH_MS, HIJAU_MS, hijauCounts, hijauLockEnd, hijauStartsAt, hijauTargets, penjaraLockLeft } from '../../shared/hijau.js'
import { isSlipQr, slipTokenFromQr, JAIL_QR, MAX_PLAYERS_PER_GAME, newGameCode, stationFromQr, tagIdFromQr } from '../../shared/ids.js'
import { activeShield, COMBO_EXCLUDED, comboReady, flareBlocked, judgeBomohClaim, judgeClaim, judgeDatoClaim, judgeHijauClaim, judgeRingClaim, frozenForMs, FREEZE_MS, runningEffects, slotCapacity, STATION_LOCK_MS, TOLL_FRESH_MS } from '../../shared/powerups.js'
import { confirmedHeldMs, fiveLeftDue, HEAD_START_MS, legacyRescue, pickReel, REEL_OPEN_AFTER_MS, reelPulledThisStay, RESCUE_HOLD_MS, RESCUE_RESET_MS, rescueProgress, rescueSuccessAt, rescueVerdict, sentDuringPause } from '../../shared/penjara.js'
import { computeResults } from '../../shared/results.js'
import { packItems, placeIdFor, placeItems, SECRET_PACK_IDS, SECRET_PLACE_IDS } from '../../shared/kit.js'
import { LEGENDARY_KINDS, pickLegendaries, sidesOf, type SideSwitch } from '../../shared/legendaries.js'
import { validateTeams } from '../../shared/teams.js'
import { boxesFor, boxFor, judgeSlip, legendariesOn, SIDE_QUEST_RADIUS_M, sideOf as tupperSideOf, sideOfLegendary } from '../../shared/tupperware.js'
import { DEFAULT_SETTINGS, type Arena, type Arrest, type BomohStash, type DatoStash, type Game, type GameEvent, type HijauFix, type LatLng, type LegendaryKind, type Player, type Position, type PowerUp, type PowerUpKind, type RescueRecord, type Role, type Settings } from '../../shared/types.js'
import { latestAtOrBefore, snapshotWindow, viewFor, type SnapshotInput } from '../../shared/views.js'
import { distanceM } from '../../shared/geo.js'
import { MAMAK_NAME_MAX, MAMAK_PIN_MAX_M, MAMAK_WINDOW_MS, parkCentre, type MamakOption, type MamakPlace } from '../../shared/mamak.js'
import { secretSeed } from '../../shared/seed.js'
import { shareCardData } from '../../shared/shareCard.js'
import type { VoiceClient } from './voice.js'
import { wokiAfterUse, wokiEligible, wokiEndsAt, wokiLive, type WokiMember } from '../../shared/woki.js'
import { buildPlayArea, distanceOutsidePlayArea, inPlayArea, ringAreaHa } from '../../shared/playArea.js'
import { MARSHAL_INVITE_TTL_MS, ORGANISER_INVITE_TTL_MS, PHONE_MOVE_TTL_MS } from '../../shared/invites.js'
import { findMamaks, OSM_CACHE_MS, nearbyParks as lookupNearby, parkFeatures as lookupParkFeatures, searchParks as lookupParks, type FetchJson } from './osm.js'
import { hashToken, newToken } from './secrets.js'
import type { GameRow, GameStore, OrganiserRow, SafetyRecord, SavedArenaRow } from './store.js'

export class ActionError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Sends one push; rejects with `{ statusCode }` when the push service refuses. */
export type PushFn = (sub: PushSubscriptionJSON, payload: string) => Promise<void>

export interface Ctx {
  store: GameStore
  now: number
  push: PushFn
  rng: () => number
  /** For the OpenStreetMap lookups (Plan 4b). */
  fetchJson?: FetchJson
  /** Cloudflare Realtime voice for Woki Toki; undefined where it isn't set up. */
  voice?: VoiceClient
}

type Body = Record<string, unknown>
type Action = (ctx: Ctx, body: Body) => Promise<unknown>

const tag2 = (n: number) => String(n).padStart(2, '0')
const tagLabelOf = (players: Player[], id: string) => {
  const p = players.find((x) => x.id === id)
  return p?.tag_id ? `#${tag2(p.tag_id)}` : (p?.name ?? '')
}
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const iso = (ms: number) => new Date(ms).toISOString()

export const CANCELLED_LINE = 'The organiser cancelled this game.'

/** The game named in the body. A cancelled game is refused (410) unless `cancelled: 'allow'` (state, cancelGame). */
async function loadGame(ctx: Ctx, body: Body, opts: { cancelled?: 'allow' } = {}): Promise<GameRow> {
  const game = await ctx.store.gameByCode(str(body.code).toUpperCase())
  if (!game) throw new ActionError(404, 'Game not found')
  if (game.cancelled_at && opts.cancelled !== 'allow') throw new ActionError(410, CANCELLED_LINE)
  // A game past its retention wipe takes nothing new (a wiped lobby would otherwise keep taking names nobody sweeps).
  if (game.wiped_at) throw new ActionError(410, 'This game has been cleared')
  return game
}

/** An event id from a marshal's request: never longer than an id the server makes. */
function eventIdOf(body: Body): string {
  const id = str(body.eventId)
  if (id.length > 64) throw new ActionError(400, 'Unknown event')
  return id
}

async function requireAnyOrganiser(ctx: Ctx, body: Body): Promise<OrganiserRow> {
  const o = body.organiserToken ? await ctx.store.organiserBySessionTokenHash(hashToken(str(body.organiserToken))) : null
  if (!o) throw new ActionError(403, 'Sign in as an organiser first')
  if (o.removed_at) throw new ActionError(410, "You're no longer an organiser")
  return o
}

async function requireOrganiser(ctx: Ctx, game: GameRow, body: Body): Promise<OrganiserRow> {
  const o = await requireAnyOrganiser(ctx, body)
  if (o.id !== game.organiser_id) throw new ActionError(403, 'Organiser only')
  return o
}

/** The calling player. Removed players are refused unless `allowRemoved` (their page still polls state). */
async function requirePlayer(ctx: Ctx, game: Game, body: Body, allowRemoved = false): Promise<Player> {
  const p = body.token ? await ctx.store.playerByToken(game.id, hashToken(str(body.token))) : null
  if (!p) throw new ActionError(401, 'Not in this game')
  if (p.removed_at && !allowRemoved) throw new ActionError(403, 'You were removed from this game')
  return p
}

function requireRunning(game: Game, now: number) {
  const phase = phaseAt(game, now).phase
  if (phase !== 'hiding' && phase !== 'chasing') throw new ActionError(409, 'The game is not running')
}

/** Pushes to each player's subscription; forgets subscriptions the push service says are gone. Returns how many went out. */
async function pushTo(ctx: Ctx, players: Player[], payload: unknown): Promise<number> {
  const body = JSON.stringify(payload)
  const expired: string[] = []
  const sent = await Promise.allSettled(
    players
      .filter((p) => p.push)
      .map((p) =>
        ctx.push(p.push!, body).catch((e: { statusCode?: number }) => {
          if (e?.statusCode === 404 || e?.statusCode === 410) expired.push(p.id)
          throw e
        }),
      ),
  )
  if (expired.length) await ctx.store.updatePlayers(expired.map((id) => ({ id, patch: { push: null } })))
  return sent.filter((r) => r.status === 'fulfilled').length
}

/** Pushes an alert to every marshal and the organiser; returns how many phones it reached. */
async function alertMarshals(ctx: Ctx, game: GameRow, text: string): Promise<number> {
  const payload = { type: 'alert', code: game.code, text }
  const marshals = (await ctx.store.players(game.id)).filter((p) => p.role === 'marshal')
  let reached = await pushTo(ctx, marshals, payload)
  if (game.host_push) {
    try {
      await ctx.push(game.host_push, JSON.stringify(payload))
      reached++
    } catch (e) {
      const status = (e as { statusCode?: number })?.statusCode
      if (status === 404 || status === 410) await ctx.store.updateGame(game.id, { host_push: null })
    }
  }
  return reached
}

/** Coordinates sent with a request, or null when missing or invalid. */
/**
 * `data` plus how many Dikejar are free and how many are in Penjara right now, for an event that changes (or is about)
 * those counts: the feed line keeps the numbers from when it happened, not the ones of whenever it's read.
 */
async function withCounts(store: GameStore, gameId: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
  const runners = (await store.players(gameId)).filter((p) => p.role === 'runner')
  return { ...data, free: runners.filter((p) => !isOut(p)).length, inside: runners.filter((p) => p.jailed).length }
}

function coordsOf(body: Body): LatLng | null {
  const { lat, lng } = body as { lat?: unknown; lng?: unknown }
  if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  return { lat, lng }
}

/** The organiser (null) or a player with the marshal role. */
async function requireMarshal(ctx: Ctx, game: GameRow, body: Body): Promise<Player | null> {
  if (body.organiserToken) {
    await requireOrganiser(ctx, game, body)
    return null
  }
  const p = await requirePlayer(ctx, game, body)
  if (p.role !== 'marshal') throw new ActionError(403, 'Marshals only')
  return p
}

/**
 * Who a marshal action is by, for display: the marshal's own name, or the organiser's when `requireMarshal`
 * returned null for them (organisers aren't players, so they have no `Player.name`).
 */
async function marshalName(ctx: Ctx, game: GameRow, body: Body, marshal: Player | null): Promise<string> {
  return marshal ? marshal.name : (await requireOrganiser(ctx, game, body)).name
}

// ---- Legendary stashes: each side's Tupperware, a dropped box's spot and who claimed it ----

/** A game's personal data is wiped this long after it ends (fair-play §1.8). */
export const WIPE_AFTER_MS = 30 * 24 * 60 * 60_000
/**
 * A game that never recorded an end (ended_at is written lazily from requests) is wiped this long after it was made. A
 * lobby lives a day or so and a game runs a couple of hours, so any game this old is certainly over.
 */
export const WIPE_UNENDED_AFTER_MS = 32 * 24 * 60 * 60_000
/** How many expired games one request sweeps, so the wipe stays cheap. */
const WIPE_BATCH = 3

/** Wipes a few expired games. Best effort: it runs on requests that already happen, so an error here is swallowed. */
async function wipeExpired(ctx: Ctx): Promise<void> {
  try {
    const ids = await ctx.store.gamesToWipe(iso(ctx.now - WIPE_AFTER_MS), iso(ctx.now - WIPE_UNENDED_AFTER_MS), WIPE_BATCH)
    for (const id of ids) {
      try {
        await ctx.store.wipeGame(id)
      } catch {
        // One bad game doesn't stop the rest.
      }
    }
  } catch {
    // Never fails the request.
  }
}

/** The stash a game holds for one legendary, by its own field (`dato_stash` or `bomoh_stash`). */
function stashOf(g: Game, legendary: LegendaryKind): DatoStash | BomohStash | null | undefined {
  if (legendary === 'ring') return g.ring_stash
  if (legendary === 'hijau') return g.hijau_stash
  return legendary === 'dato' ? g.dato_stash : g.bomoh_stash
}

/** Writes (or clears, with `null`) a legendary's stash onto a game, into its own field. */
function writeStash(ctx: Ctx, gameId: string, legendary: LegendaryKind, stash: DatoStash | BomohStash | null): Promise<void> {
  const field = ({ dato: 'dato_stash', bomoh: 'bomoh_stash', ring: 'ring_stash', hijau: 'hijau_stash' } as const)[legendary]
  return ctx.store.updateGame(gameId, { [field]: stash })
}

/**
 * A lobby forgets a legendary's box: no stash, and its side's walk step is no longer placed, so the box has to be
 * dropped again. Used when the lobby switches to Core.
 */
async function liftBox(ctx: Ctx, game: GameRow, legendary: LegendaryKind): Promise<void> {
  if (stashOf(game, legendary)) await writeStash(ctx, game.id, legendary, null)
  if (game.kit?.placed?.[placeIdFor(legendary)]) await ctx.store.setKitKey(game.id, 'placed', placeIdFor(legendary), null)
}

/** The organiser taps Brief the players: how to play opens on every phone. Lobby only; the first time stays (idempotent). */
const startBriefing: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  await requireOrganiser(ctx, game, body)
  requireLobby(game, ctx.now)
  await ctx.store.setBriefedAt(game.id, iso(ctx.now))
  return { ok: true }
}

/** A runner or chaser's phone opened the story, or tapped I'm ready. Any phase (it can be reopened mid-game); set once. */
async function markBriefing(ctx: Ctx, body: Body, field: 'brief_opened_at' | 'brief_ready_at') {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  if (me.role === 'marshal') throw new ActionError(403, 'Marshals have no story')
  await ctx.store.markBrief(me.id, field, iso(ctx.now))
  return { ok: true }
}
const briefOpened: Action = (ctx, body) => markBriefing(ctx, body, 'brief_opened_at')
const briefReady: Action = (ctx, body) => markBriefing(ctx, body, 'brief_ready_at')

function requireLobby(game: Game, now: number) {
  if (phaseAt(game, now).phase !== 'lobby') throw new ActionError(409, 'Game already started')
}

const LEGENDARY_ERROR = 'Legendary cards must be off or on'

/**
 * The legendaries a request asks for. With `pick` (create, and a switch to Full) the organiser's sides decide and the
 * app picks one legendary per side (new power-ups design §6.1): `legendarySides` from HostNew, or an older request's
 * per-legendary `legendaries` read as sides. Without it (a game's own stored settings) the stored pick is kept.
 */
function legendariesFrom(input: object, pick?: () => number): Settings['legendaries'] {
  const { legendaries: givenRaw, legendarySides } = input as { legendaries?: unknown; legendarySides?: unknown }
  const given = givenRaw ?? {}
  if (typeof given !== 'object' || given === null || Array.isArray(given)) throw new ActionError(400, LEGENDARY_ERROR)
  const merged = { ...DEFAULT_SETTINGS.legendaries, ...given } as Record<string, unknown>
  for (const kind of LEGENDARY_KINDS) {
    if (merged[kind] !== 'off' && merged[kind] !== 'stash') throw new ActionError(400, LEGENDARY_ERROR)
  }
  // Only the four known keys are stored, so nothing else a client sends ends up in the game's settings.
  const stored = Object.fromEntries(LEGENDARY_KINDS.map((k) => [k, merged[k]])) as Settings['legendaries']
  // The organiser's own picks (any mix, each with its own box) are kept as given; only an older client's per-side
  // switches still get one random legendary per side.
  if (!pick || (givenRaw !== undefined && legendarySides === undefined)) return stored
  let sides: SideSwitch
  if (legendarySides !== undefined) {
    const s = legendarySides as Partial<SideSwitch> | null
    const ok = (v: unknown) => v === 'off' || v === 'on'
    if (typeof s !== 'object' || s === null || !ok(s.runner) || !ok(s.chaser)) throw new ActionError(400, LEGENDARY_ERROR)
    sides = { runner: s.runner!, chaser: s.chaser! }
  } else {
    sides = sidesOf(stored)
  }
  return pickLegendaries(sides, pick)
}

/**
 * The endgame switches a request asks for. Missing ones take the defaults. Core's hidden switches (Hang Hebat, PKP) are kept as given, not forced off: `setMode`
 * re-reads the stored settings, so a Core game switched to Full must still have them. `rollEndgame` ignores them in
 * Core. Only the four known keys are stored.
 */
function endgamesFrom(input: object): NonNullable<Settings['endgames']> {
  const { endgames: given } = input as { endgames?: unknown }
  if (given !== undefined && (typeof given !== 'object' || given === null || Array.isArray(given))) throw new ActionError(400, 'Unknown endgame setting')
  const merged = { ...DEFAULT_SETTINGS.endgames, ...(given ?? {}) } as Record<string, unknown>
  for (const kind of ['bomba', 'hebat', 'pkp', 'banjir'] as const) {
    if (merged[kind] !== 'on' && merged[kind] !== 'off') throw new ActionError(400, 'Unknown endgame setting')
  }
  const sw = (k: string) => merged[k] as 'on' | 'off'
  return { bomba: sw('bomba'), hebat: sw('hebat'), pkp: sw('pkp'), banjir: sw('banjir') }
}

/**
 * Validates settings. `fresh` is a new game (create): only it gets the default endgame switches. A stored game
 * re-read here (a mode switch, a start time) that has none keeps none, so it reads as all off (endgame design §6.1).
 */
function settingsFrom(input: unknown, pick?: () => number, fresh = false): Settings {
  const given = typeof input === 'object' && input ? input : {}
  // The legendaries first: create's pick is the request's first random draw.
  const legendaries = legendariesFrom(given, pick)
  const { legendarySides: _sides, ...rest } = given as { legendarySides?: unknown }
  const s = { ...DEFAULT_SETTINGS, ...rest } as Settings
  const inRange = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi
  if (!inRange(s.lengthMin, 15, 90)) throw new ActionError(400, 'Game length must be 15–90 minutes')
  if (!inRange(s.hideMin, 1, 15)) throw new ActionError(400, 'Hide time must be 1–15 minutes')
  if (![2, 3, 5].includes(s.pingMin)) throw new ActionError(400, 'Ping interval must be 2, 3 or 5 minutes')
  if (!inRange(s.spectatorDelayMin, 0, 5)) throw new ActionError(400, 'Spectator delay must be 0–5 minutes')
  if (s.checkinMode !== 'push' && s.checkinMode !== 'schedule') throw new ActionError(400, 'Unknown check-in mode')
  if (s.mode !== 'core' && s.mode !== 'full') throw new ActionError(400, 'Unknown game mode')
  if (typeof s.chaserSnapshot !== 'boolean') throw new ActionError(400, 'Kejar snapshot must be on or off')
  // The check-in switch is a Full-mode extra: always off in Core (rules §3).
  if (s.mode === 'core') s.chaserSnapshot = false
  if (![20, 30, 40].includes(s.playersBand)) throw new ActionError(400, 'Expected players must be 20, 30 or 40')
  s.legendaries = legendaries
  if (fresh || (given as { endgames?: unknown }).endgames !== undefined) s.endgames = endgamesFrom(given)
  else delete s.endgames
  // The planned start only survives as a real time; anything else a client sends is dropped.
  s.startsAt = typeof s.startsAt === 'string' && Number.isFinite(Date.parse(s.startsAt)) ? s.startsAt : null
  return s
}

/** The moments a view looks at: now, the spectator delay, the last revealed ping, and the last scheduled one. */
function viewTimes(game: Game, pings: { seq: number; revealed: boolean; reveal_at: string }[], now: number): string[] {
  const times = [iso(now), iso(now - game.settings.spectatorDelayMin * 60_000)]
  // Latest reveal by time: bonus (Flare) pings have high numbers but can come before scheduled ones.
  const last = pings
    .filter((p) => p.revealed && p.seq > 0)
    .sort((a, b) => Date.parse(b.reveal_at) - Date.parse(a.reveal_at))[0]
  if (last) times.push(last.reveal_at)
  // The check-in banner judges the last scheduled ping too, which a later bonus reveal would hide.
  const scheduled = pingTimes(game, now)
    .filter((t) => t.revealAt <= now)
    .at(-1)
  if (scheduled && iso(scheduled.revealAt) !== last?.reveal_at) times.push(iso(scheduled.revealAt))
  return times
}

/** The worst accuracy stored for a fix, in metres. */
export const MAX_ACCURACY_M = 5_000

/**
 * A fix's accuracy as stored: missing is 0, and anything over 5,000 m is held at 5,000 m. Null when it isn't
 * a finite, non-negative number. Shared by `location` (which refuses a null) and scans (which store 0).
 */
function cleanAccuracy(v: unknown): number | null {
  if (v === undefined) return 0
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null
  return Math.min(v, MAX_ACCURACY_M)
}

/** Fastest anyone believably moves between two fixes, in m/s (a sprint is about 10). */
const MAX_SPEED_MPS = 15
/** Each fix's accuracy counts as slack up to this much, so claiming a terrible fix buys nothing. */
const JUMP_ACCURACY_CAP_M = 50
const JUMP_SLACK_M = 30

/**
 * Light anti-cheat (security follow-up run 2, lead 4): a fix farther from the phone's last stored fix than anyone could
 * have moved since is not believed, so a made-up location beside Penjara or a station counts for nothing. Such a fix
 * is neither stored nor judged; a real phone's next fixes catch up within seconds to a couple of minutes.
 */
async function jumpedTooFar(ctx: Ctx, game: Game, me: Player, fix: LatLng & { accuracy_m: number }) {
  const last = await ctx.store.lastPosition(game.id, me.id)
  if (!last) return false
  const secs = Math.max(0, ctx.now - Date.parse(last.at)) / 1000
  const slack = Math.min(last.accuracy_m, JUMP_ACCURACY_CAP_M) + Math.min(fix.accuracy_m, JUMP_ACCURACY_CAP_M) + JUMP_SLACK_M
  return distanceM(last, fix) > MAX_SPEED_MPS * secs + slack
}

/** Records coordinates sent along with a scan, so judging uses where the phone is right now (unless it jumped). */
async function recordScanLocation(ctx: Ctx, game: Game, me: Player, body: Body) {
  const { lat, lng, accuracy_m } = body as { lat?: unknown; lng?: unknown; accuracy_m?: unknown }
  if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180) return
  // A scan is never refused over its accuracy: a bad value is just stored as 0.
  const fix = { lat, lng, accuracy_m: cleanAccuracy(accuracy_m) ?? 0 }
  if (await jumpedTooFar(ctx, game, me, fix)) return
  await ctx.store.addPosition(game.id, me.id, fix)
}

/**
 * True, and holds `key` for `ms`, if it was free. A failing store answers true: an alert sent twice beats one lost.
 */
async function cooldownFree(ctx: Ctx, key: string, ms: number) {
  try {
    return await ctx.store.takeCooldown(key, ms)
  } catch (e) {
    console.error('[api/game] cooldown check failed, going ahead', key, e)
    return true
  }
}

const latest = (list: Position[] | undefined) => (list && list.length ? list[list.length - 1] : null)

const lastAtOf = (list: Position[] | undefined, t: number) => {
  const at = latestAtOrBefore(list, t)
  return at ? Date.parse(at.at) : null
}

/**
 * A free runner's chaser snapshot needs the chasers as of one more moment: the alert of the last scheduled
 * ping they checked into (checkins design §5). Loads just that moment, only when it isn't already loaded.
 */
async function withSnapshotMoment(ctx: Ctx, input: SnapshotInput, times: string[]): Promise<Record<string, Position[]>> {
  const w = snapshotWindow(input)
  // Cost: one extra latest_positions call (one RPC) on most polls by a free runner with the switch on, since
  // the view's usual moments never include an alert; folding it into viewTimes would cost the same RPC for every viewer.
  if (!w || times.includes(iso(w.alertAt))) return input.positions
  const extra = await ctx.store.latestPositions(input.game.id, [iso(w.alertAt)])
  const out: Record<string, Position[]> = { ...input.positions }
  for (const [id, list] of Object.entries(extra)) {
    const merged = [...(out[id] ?? [])]
    for (const p of list) if (!merged.some((x) => x.at === p.at)) merged.push(p)
    out[id] = merged.sort((a, b) => a.at.localeCompare(b.at))
  }
  return out
}

/**
 * Reveals the endgame once it's due (endgame design §6.3): Hang Hebat names its wanted runner first, then the claim
 * picks the one caller who posts the feed line and pushes everyone. Hang Hebat with nobody to name is still claimed,
 * so it isn't retried, but says nothing: there's no bounty to announce.
 */
async function revealEndgame(ctx: Ctx, game: Game): Promise<void> {
  const { store, now } = ctx
  const kind = game.endgame!.kind
  const players = kind === 'hebat' ? await store.players(game.id) : []
  const wanted = kind === 'hebat' ? pickWanted(players, await store.events(game.id), chaseStartOf(game, now)!) : null
  if (!(await store.claimEndgameReveal(game.id, iso(now), wanted?.id ?? null))) return
  if (kind === 'hebat' && !wanted) return
  await store.addEvent({
    game_id: game.id,
    type: 'endgame',
    actor_id: null,
    target_id: null,
    data: wanted ? { kind, wanted: wanted.id, who: who(wanted) } : { kind },
  })
  const body =
    kind === 'pkp'
      ? '5 minutes left · PKP!'
      : wanted
        ? `Endgame: Hang Hebat! ${wanted.tag_id !== null ? `#${tag2(wanted.tag_id)} ` : ''}${wanted.name} is wanted.`
        : kind === 'banjir'
          ? 'Banjir kilat! Water rises at 8, 6, 4 and 2 min left.'
          : 'Endgame: Bomba!'
  try {
    await pushTo(ctx, await store.players(game.id), { type: 'notice', code: game.code, title: 'kejar.', body })
  } catch {
    // The feed line carries it, and every screen shows the endgame from the next poll.
  }
  // The pick read the players before the claim: a catch of the wanted runner in between ran its own check while no
  // one was wanted yet, so nothing else would blow the bounty whistle. Check now, from fresh reads.
  if (wanted) await allOutCheck(ctx, game, 'bounty')
}

/** Brings the game up to date: chase start, alerts, reveals and the end. Safe to call from many pages at once. */
async function advance(ctx: Ctx, game: Game): Promise<void> {
  const { store, now } = ctx
  const phase = phaseAt(game, now).phase
  if (phase === 'lobby') return
  if (game.rescue) await settleRescue(ctx, game, phase)

  if ((phase === 'chasing' || phase === 'ended') && (await store.claimPing(game.id, 0, 'revealed'))) {
    await store.addEvent({ game_id: game.id, type: 'chase', actor_id: null, target_id: null, data: {} })
  }

  // The endgame is revealed once, on whichever poll first finds it due (there's no server tick): the claim decides
  // who posts it. It comes before the pings below, so a Bomba alert is never sent ahead of its reveal.
  if (revealDue(game, now)) await revealEndgame(ctx, game)

  // '5 minutes left!' goes out once per game: the claim decides who posts it (rules §2.7).
  if (fiveLeftDue(game, now) && (await store.claimFiveWarning(game.id, iso(now)))) {
    await store.addEvent({ game_id: game.id, type: 'five-left', actor_id: null, target_id: null, data: {} })
    // PKP is revealed at this same moment, and its push says both: one buzz, not two.
    if (game.endgame?.kind !== 'pkp') {
      const everyone = await store.players(game.id)
      try {
        await pushTo(ctx, everyone, { type: 'notice', code: game.code, title: 'kejar.', body: '5 minutes left!' })
      } catch {
        // The feed line and the lime clock still carry it.
      }
    }
  }

  let pingRows = await store.pings(game.id)
  const work = dueWork(game, pingRows, now)
  let whistleNow = false
  // Super Ring's house arrests are judged lazily, on any poll (there's no server tick); never while paused. Only a
  // claimed Super Ring can put anyone under house arrest, so until then this skips the players read.
  const arrestsPossible = !!game.ring_stash?.claimedBy
  if (arrestsPossible && phase === 'chasing' && !game.paused_at && !game.ended_at && (await settleArrests(ctx, game))) whistleNow = true
  // Mak Kau Hijau's push and judging, likewise lazy; a pause holds both (resume moves its times).
  if (game.hijau && !game.hijau.settledAt && !game.paused_at && (await stepHijau(ctx, game))) whistleNow = true
  // Scheduled pings come from the clock; bonus (Flare) pings carry their own times.
  const times = new Map<number, { revealAt: number }>([
    ...pingTimes(game, now).map((t) => [t.seq, t] as const),
    ...pingRows.filter((r) => r.seq >= BONUS_SEQ_BASE).map((r) => [r.seq, { revealAt: Date.parse(r.reveal_at) }] as const),
  ])

  for (const seq of work.alert) {
    if (!(await store.claimPing(game.id, seq, 'alerted'))) continue
    // Skip stale alerts when catching up after a gap: only alert pings still in the future.
    if (game.settings.checkinMode !== 'push' || now >= (times.get(seq)?.revealAt ?? 0)) continue
    const runners = (await store.players(game.id)).filter((p) => p.role === 'runner' && !isOut(p))
    await pushTo(ctx, runners, { type: 'checkin', code: game.code, seq, revealAt: times.get(seq)?.revealAt })
  }

  // The alerts just claimed (here or by a concurrent call) now carry their send times.
  if (work.alert.length && work.reveal.length) pingRows = await store.pings(game.id)
  const sentAt = new Map(pingRows.map((r) => [r.seq, r.alert_sent_at ? Date.parse(r.alert_sent_at) : null] as const))
  const warned = (t: { seq: number; revealAt: number }) => fairlyWarned(sentAt.get(t.seq) ?? null, t.revealAt, game.settings.checkinMode)

  for (const seq of work.reveal) {
    if (!(await store.claimPing(game.id, seq, 'revealed'))) continue
    const revealAt = times.get(seq)?.revealAt ?? now
    const positions = await store.latestPositions(game.id, [iso(revealAt)])
    // A runner under house arrest is left out entirely: hidden from chasers, so not in the seen/missed counts
    // either (comparing counts with dots would give them away), and judged by the circle, not check-ins.
    const free = (await store.players(game.id)).filter((p) => p.role === 'runner' && !isOut(p) && !p.arrest)
    // Cloaked runners don't count as seen, so the feed can't give them away.
    const prevRevealAt = Math.max(
      chaseStartOf(game, now) ?? 0,
      ...pingRows.filter((r) => r.revealed && r.seq > 0 && Date.parse(r.reveal_at) < revealAt).map((r) => Date.parse(r.reveal_at)),
    )
    const cloaked = new Set(
      (await store.powerUps(game.id))
        .filter((u) => u.kind === 'cloak' && u.used_at && Date.parse(u.used_at) > prevRevealAt && Date.parse(u.used_at) <= revealAt)
        .map((u) => u.player_id),
    )
    const scheduled = seq < BONUS_SEQ_BASE ? pingTimes(game, now).find((t) => t.seq === seq) : undefined
    // Bomba's last call shows everyone: Ponteng doesn't hide a runner from it, so the count includes them.
    const lastCall = scheduled?.lastCall === true
    const seen = free.filter((p) => (lastCall || !cloaked.has(p.id)) && (positions[p.id] ?? []).length > 0).length
    // The count starts fresh at each runner's own last release (checkins design §4.4), from Penjara or from house
    // arrest (one events read per claimed reveal).
    const events = (await store.events(game.id)).filter((e) => e.type === 'arrest-ended')
    const sinceFor = (p: Player) => checkinsSince(chaseStartOf(game, now)!, countRestartAt(p, events))
    // With the chaser-snapshot switch on, a scheduled reveal records who checked in (a location inside its
    // check-in window, counted under the same release rule as auto-jail), so a runner's view can find the last
    // window they checked into without loading every reveal's positions (checkins design §5.4).
    const checkedInIds =
      game.settings.chaserSnapshot === true && scheduled
        ? free
            .filter((p) => countedCheckIn(scheduled.alertAt, scheduled.revealAt, lastAtOf(positions[p.id], scheduled.revealAt), sinceFor(p)))
            .map((p) => p.id)
        : null
    // Cloaked runners count as missed, matching what chasers see on the map.
    await store.addEvent({
      game_id: game.id,
      type: 'ping',
      actor_id: null,
      target_id: null,
      data: { seq, seen, missed: free.length - seen, ...(checkedInIds ? { checkedIn: checkedInIds } : {}), ...(lastCall ? { lastCall: true } : {}) },
    })
    if (seq < BONUS_SEQ_BASE) {
      // Flares give only 30 s notice, so only scheduled pings count towards a missed streak.
      // The last three are loaded so a jailed runner's screen can show the check-ins it was judged on.
      // A ping whose alert gave under 25 s of warning is skipped: it is neither a miss nor a reset, and a
      // skipped reveal judges nobody (fair-play §1.1).
      const lastThree = pingTimes(game, now).filter((t) => t.seq <= seq && warned(t)).slice(-3)
      const lastTwo = warned({ seq, revealAt }) ? lastThree.slice(-2) : []
      const atReveals = lastTwo.length === 2 ? await store.latestPositions(game.id, lastThree.map((t) => iso(t.revealAt))) : {}
      for (const p of lastTwo.length === 2 ? free : []) {
        // Only a location inside each ping's check-in window counts as a check-in (§4.2).
        const since = sinceFor(p)
        const judged = lastThree.map((t) => {
          const at = latestAtOrBefore(atReveals[p.id], t.revealAt)
          return { alertAt: t.alertAt, revealAt: t.revealAt, lastAt: at ? Date.parse(at.at) : null }
        })
        const pings = judged.slice(-2)
        // Two missed scheduled check-ins in a row: sent to Penjara like a catch, with no chaser (or house arrest,
        // with Super Ring; its `arrested` event keeps the check-ins in case they never open Kejar).
        if (autoJailDue(pings, since)) {
          const checkins = judged
            .filter((t) => t.alertAt >= since)
            .map((t) => ({ revealAt: t.revealAt, ok: countedCheckIn(t.alertAt, t.revealAt, t.lastAt, since) }))
          if ((await jailOrArrest(ctx, game, p, null, 'auto-jail', { seq, checkins })) === 'jailed') {
            await store.addEvent({ game_id: game.id, type: 'auto-jailed', actor_id: null, target_id: p.id, data: await withCounts(store, game.id, { who: who(p), seq, checkins }) })
          }
        }
      }
      // Auto-jailing the last free runner blows the final whistle, the same as a catch.
      if (await allOutCheck(ctx, game, 'auto-jail')) whistleNow = true
    }
  }

  // A whistle just blown here (or by a concurrent call) isn't on `game` yet: read it back before judging the end.
  const g = whistleNow && !game.final_whistle_at ? ((await store.gameByCode(game.code)) ?? game) : game
  if (g.final_whistle_at && !g.ended_at) await settleWhistle(ctx, g)
  else if (work.end) await finish(ctx, g)
}

/**
 * Settles a live rescue (rules §9a). Once the game has ended (the clock ran out) it is cleared and frees nobody;
 * while paused it waits. The rescue is read fresh, so a thumb that went down or up in another request since `game`
 * was read counts. The rescuer's fixes decide whether they stayed: `fix` is one just sent (the `location` heartbeat
 * judges each fix as it lands), else their latest stored fix. A rescue that reached 20 s held is judged only up to
 * that moment, so a fix (or a lock) that came after it can't take the success back. `end_rescue` decides who
 * settles it, so a success frees once and a failure posts once.
 */
async function settleRescue(ctx: Ctx, game: Game, phase = phaseAt(game, ctx.now).phase, fix?: Position): Promise<void> {
  const { store, now } = ctx
  if (!game.rescue) return
  const current = await store.gameByCode(game.code)
  if (!current?.rescue) return
  if (phase === 'ended' || current.ended_at) {
    await store.endRescue(game.id, current.rescue.startedAt)
    return
  }
  if (current.paused_at) return
  // A rescue a running game started before the held key reads as a key let go at its start (`legacyRescue`).
  const r = legacyRescue(current.rescue)
  // Nothing settles a rescue the instant it succeeds or resets (there's no server tick), so it is judged as of that
  // moment: a fix, a Luar Garisan or a lock that came after it can't change how it ended.
  const progress = rescueProgress(r, now)
  const resetAt = !progress.holding && progress.offSince !== null && now - progress.offSince >= RESCUE_RESET_MS ? progress.offSince + RESCUE_RESET_MS : null
  const successAt = rescueSuccessAt(r, now)
  const judgedTo = successAt ?? resetAt ?? now
  const players = await store.players(game.id)
  const found = players.find((p) => p.id === r.by)
  const outOnlyAfter = (p: Player) =>
    (!p.jailed || (!!p.caught_at && Date.parse(p.caught_at) > judgedTo)) && (!p.disqualified_at || Date.parse(p.disqualified_at) > judgedTo)
  const rescuer = found && isOut(found) && outOnlyAfter(found) ? { ...found, jailed: false, disqualified_at: null } : found
  // `fix` is the sender's; a newer rescue by someone else (this one ended meanwhile) is judged on its own fixes.
  // Every fix since the rescue started: leaving takes two in a row away (GPS sim 2026-12-14).
  let fixes: Position[] = rescuer ? await store.playerPositions(game.id, r.by, r.startedAt, iso(judgedTo)) : []
  if (fix && r.by === game.rescue.by && !fixes.some((f) => f.at === fix.at)) fixes = [...fixes, fix]
  fixes = fixes.filter((f) => Date.parse(f.at) <= judgedTo)
  const verdict = rescueVerdict({ rescue: r, rescuer, fixes, jail: current.arena.jail, now, pauses: current.pauses, pausedAt: current.paused_at })
  if (verdict.kind === 'holding' || verdict.kind === 'paused') return
  // A removed rescuer has left the game: the same as being caught. A hold that succeeds once Penjara is locked
  // after Mak Kau Hijau, or once PKP has shut it for good, frees nobody. `advance` settles the rescue before it
  // claims the reveal, so a PKP reveal that is due but not yet posted counts too.
  let reason: 'left' | 'removed' | 'reset' | 'locked' | null = verdict.kind === 'failed' ? verdict.reason : verdict.kind === 'reset' ? 'reset' : null
  if (verdict.kind === 'success') {
    const closed = pkpClosed(current) || (current.endgame?.kind === 'pkp' && revealDue(current, judgedTo))
    if (closed || penjaraLockLeft(current, judgedTo) > 0) reason = 'locked'
  }
  if (!(await store.endRescue(game.id, r.startedAt))) return
  if (reason) {
    await store.addEvent({ game_id: game.id, type: 'rescue-failed', actor_id: r.by, target_id: null, data: { reason } })
    return
  }
  // Frees exactly as the scan used to: everyone in Penjara who hasn't used their one escape.
  const freedIds = players.filter((p) => p.role === 'runner' && p.jailed && !p.freed_once).map((p) => p.id)
  if (freedIds.length === 0) return
  await freeFromPenjara(ctx, freedIds)
  await store.addEvent({ game_id: game.id, type: 'jailbreak', actor_id: r.by, target_id: null, data: await withCounts(store, game.id, { freed: freedIds.length }) })
}

/**
 * Frees runners from Penjara (a rescue, Settle, the reel) with their 10 s head start (rules §9a). The head start goes
 * on first, so no catch can land in between them being free and safe.
 */
async function freeFromPenjara(ctx: Ctx, ids: string[]): Promise<void> {
  await ctx.store.setHeadStart(ids, iso(ctx.now + HEAD_START_MS))
  await ctx.store.updatePlayers(ids.map((id) => ({ id, patch: { jailed: false, freed_once: true, freed_at: iso(ctx.now), out_warned_at: null } })))
}

/**
 * The hold fields after the rescuer's thumb goes down (or beats) or comes up at `now`, or null when nothing changes
 * (rules §9a). Held time is banked through `rescueProgress`, so a thumb whose beats lapsed counts as lifted at its
 * last beat: a late let-go doesn't stretch the 5 s window, and a late press doesn't count the quiet gap as held. A
 * rescue that has already reset or reached 20 s of confirmed holding is left alone for `settleRescue` to end; one
 * past 20 s only on the display still takes the beat, which is what confirms it.
 */
function holdPatch(r: RescueRecord, now: number, down: boolean): Partial<RescueRecord> | null {
  const p = rescueProgress(r, now)
  if (confirmedHeldMs(r, now) >= RESCUE_HOLD_MS) return null
  if (!p.holding && p.offSince !== null && now - p.offSince >= RESCUE_RESET_MS) return null
  if (down) return p.holding ? { lastBeat: iso(now) } : { heldMs: p.heldMs, holdSince: iso(now), lastBeat: iso(now), releasedAt: null }
  if (!r.holdSince) return null
  return { heldMs: p.heldMs, holdSince: null, lastBeat: null, releasedAt: iso(p.offSince ?? now) }
}

/** What put the last free Dikejar out: it picks the feed line (views.ts). */
type WhistleCause = 'catch' | 'auto-jail' | 'removed' | 'luar-garisan' | 'hijau' | 'bounty' | 'banjir'

/**
 * Hang Hebat's state moves under a `game` read earlier in the request (a reveal or a bounty claimed in this call or
 * a concurrent one, an undo), so the whistle rules read it fresh. Other games skip the read.
 */
async function withFreshEndgame(ctx: Ctx, game: Game): Promise<Game> {
  if (game.endgame?.kind !== 'hebat') return game
  const fresh = await ctx.store.gameByCode(game.code)
  return fresh ? { ...game, endgame: fresh.endgame } : game
}

/**
 * Everyone is out (fair-play §1.4): instead of ending at once, the final whistle starts, and the end is held for
 * FINAL_WHISTLE_MS so a marshal can undo a wrong last catch. The first caller posts the feed line. True when every
 * runner is out (a whistle is pending, here or already).
 *
 * Once Hang Hebat is live only the wanted runner counts (endgame design §8.2): out by any route (or under house
 * arrest) claims the bounty and blows the whistle, and with them free "everyone out" can't happen.
 */
async function allOutCheck(ctx: Ctx, game: Game, cause: WhistleCause = 'catch'): Promise<boolean> {
  // The endgame first, then the players: an undo frees the runner before it clears the bounty, so a call that sees
  // no bounty also sees them free, and can't claim a fresh one from a stale read.
  const g = await withFreshEndgame(ctx, game)
  const players = await ctx.store.players(game.id)
  if (hebatLive(g)) {
    const e = g.endgame!
    // A removed wanted runner isn't out (endgame design §8.2): their bounty passes on. `players` already skips removed
    // rows; the check says so here too, since a call racing the removal can still find them wanted.
    const wanted = players.find((p) => p.id === e.wanted && !p.removed_at)
    if (!e.bountyAt && !(wanted && wantedOut(wanted))) return false
    if (!e.bountyAt) await ctx.store.claimBounty(game.id, iso(ctx.now))
    cause = 'bounty'
  } else {
    const runners = players.filter((p) => p.role === 'runner')
    if (runners.length === 0 || !runners.every(isOut)) return false
  }
  if (await ctx.store.claimFinalWhistle(game.id, iso(ctx.now))) {
    await ctx.store.addEvent({ game_id: game.id, type: 'final-whistle', actor_id: null, target_id: null, data: { cause } })
  }
  return true
}

/**
 * A pending final whistle: someone free again calls it off (and a chase whose time ran out during the hold then
 * ends on time, as a Dikejar win); otherwise the game ends once the hold is over. Never while paused. Under Hang
 * Hebat a claimed bounty holds whoever is free (caught is caught); without one it is called off.
 */
async function settleWhistle(ctx: Ctx, game: Game) {
  const g = await withFreshEndgame(ctx, game)
  const allOut = async () => {
    const runners = (await ctx.store.players(game.id)).filter((p) => p.role === 'runner')
    return runners.length > 0 && runners.every(isOut)
  }
  if (hebatLive(g) ? !!g.endgame!.bountyAt : await allOut()) {
    if (!g.paused_at && ctx.now >= Date.parse(g.final_whistle_at!) + FINAL_WHISTLE_MS) await finish(ctx, g)
    return
  }
  if (await callOffWhistle(ctx, g)) return
  const cleared = { ...g, final_whistle_at: null }
  if (phaseAt(cleared, ctx.now).phase === 'ended') await finish(ctx, cleared)
}

/**
 * Clears the final whistle because someone is free again, then checks once more: a catch racing this call may
 * have found the old whistle still set (so started none) just before it was cleared. True if a whistle is
 * pending again. A claimed Hang Hebat bounty is never called off here (a rescue, the reel, Settle): only an undo
 * clears it first.
 */
async function callOffWhistle(ctx: Ctx, game: Game): Promise<boolean> {
  const g = await withFreshEndgame(ctx, game)
  if (hebatLive(g) && g.endgame!.bountyAt) return true
  await ctx.store.clearFinalWhistle(game.id)
  return allOutCheck(ctx, g)
}

async function finish(ctx: Ctx, game: Game) {
  const results = computeResults(await withFreshEndgame(ctx, game), await ctx.store.players(game.id), await ctx.store.events(game.id))
  if (await ctx.store.claimEnd(game.id, results.winner)) {
    await ctx.store.addEvent({ game_id: game.id, type: 'ended', actor_id: null, target_id: null, data: { winner: results.winner } })
  }
}

/** Super Ring's messages to the runner (new power-ups §6.2). */
const ARREST_STARTED = 'Super Ring! House arrest: stay within 26 m for 2:36.'
const ARREST_OPEN = 'Super Ring! Open Kejar in 60 s.'
const ARREST_FREE = 'Free! Super Ring is spent.'
const BAIL_REVOKED = 'Bail revoked. To Penjara.'

/** A private notice to one player; a push that can't be delivered never fails the action. */
async function notify(ctx: Ctx, game: Game, p: Player, title: string, body: string) {
  try {
    await pushTo(ctx, [p], { type: 'notice', code: game.code, title, body })
  } catch {
    // Their own screen still shows it on the next poll.
  }
}

/**
 * The one way into Penjara (new power-ups §6.2): every route (a catch, auto-jail, later Mak Kau Hijau) goes
 * through here. A runner holding an unused Super Ring gets house arrest instead: on a catch it starts at once,
 * centred on their fix if it's at most 20 s old (else the chaser's), and locks that chaser off them; on any other
 * route it waits for them to open Kejar. `data` goes on the `arrested` event. Returns null when neither happened:
 * already jailed, or a concurrent call is firing their Super Ring right now.
 */
async function jailOrArrest(
  ctx: Ctx,
  game: Game,
  runner: Player,
  by: Player | null,
  route: Arrest['route'],
  data: Record<string, unknown> = {},
): Promise<'jailed' | 'arrested' | null> {
  const { store, now } = ctx
  const ring = (await store.powerUps(game.id)).find((u) => u.player_id === runner.id && u.kind === 'ring' && u.used_at === null && !u.taken_at)
  if (!ring) {
    if (!(await store.catchRunner(runner.id, by?.id ?? null))) return null
    await dropFromWoki(ctx, game, runner.id)
    return 'jailed'
  }
  // Someone else's call won the card a moment ago: it is firing there, so this one does nothing.
  if (!(await store.markUsed(ring.id))) return null
  const firedAt = iso(now)
  let center: LatLng | null = null
  let centerAcc: number | undefined
  if (route === 'catch') {
    const positions = await store.latestPositions(game.id, [firedAt])
    const theirs = latest(positions[runner.id])
    const chaser = by ? latest(positions[by.id]) : null
    // The runner's own fix if it's fresh and usable, else the chaser's usable fix. Final fallback: the chaser's fix
    // whatever its accuracy (the catch scan just stored it, so the tag was ripped right there), then the runner's.
    const usable = (f: Position | null) => !!f && usableFix(f)
    const pick =
      theirs && usable(theirs) && now - Date.parse(theirs.at) <= RUNNER_TRUSTED_MS ? theirs : usable(chaser) ? chaser : (chaser ?? theirs)
    center = pick ? { lat: pick.lat, lng: pick.lng } : null
    centerAcc = pick ? pick.accuracy_m : undefined
  }
  const arrest: Arrest = { firedAt, route, by: by?.id ?? null, center, startedAt: center ? firedAt : null, ringId: ring.id, catchEventId: null, ...(centerAcc !== undefined ? { centerAcc } : {}) }
  if (!(await store.startArrest(runner.id, arrest))) {
    // Jailed by a racing call first: the card was never spent.
    await store.updatePowerUp(ring.id, { used_at: null })
    return null
  }
  // No actor: the feed line never says who, or which card.
  const fired = await store.addEvent({ game_id: game.id, type: 'arrested', actor_id: null, target_id: runner.id, data: { route, firedAt, ...data } })
  await store.updateArrest(runner.id, route === 'catch' && by ? { eventId: fired.id, catchEventId: fired.id } : { eventId: fired.id })
  if (route === 'catch' && by) {
    await store.addEvent({ game_id: game.id, type: 'ring-locked', actor_id: by.id, target_id: runner.id, data: { firedAt } })
  }
  await notify(ctx, game, runner, 'House arrest', center ? ARREST_STARTED : ARREST_OPEN)
  return 'arrested'
}

/**
 * Ends a house arrest in Penjara: a fix outside the circle, no fresh fix inside at the end (`revoked`), or no fix
 * at all within 60 s of a waiting one (`no-show`). The runner goes in with no chaser, under an `auto-jailed` event,
 * so the Penjara screens and a marshal's phone-problem undo work as for auto-jail. A no-show reads as what sent
 * them: missed check-ins (cause `no-show`, keeping the check-ins in `data`), Mak Kau Hijau (cause `hijau`, with
 * `arrest` so players' feed stays quiet about the card), or a catch (cause `revoked`, bail revoked). A no-show only
 * ends an arrest still waiting, so it never beats an opening fix. True when that put the last free runner out.
 */
async function arrestToPenjara(ctx: Ctx, game: Game, runner: Player, a: Arrest, why: 'revoked' | 'no-show', data: Record<string, unknown> = {}): Promise<boolean> {
  const { store } = ctx
  if (!(await store.endArrest(runner.id, a.firedAt, { waiting: why === 'no-show' }))) return false
  const cause = why === 'revoked' || a.route === 'catch' ? 'revoked' : a.route === 'hijau' ? 'hijau' : a.route === 'banjir' ? 'banjir' : 'no-show'
  const extra = cause === 'hijau' || cause === 'banjir' ? { arrest: true } : cause === 'no-show' ? data : {}
  if (await store.catchRunner(runner.id, null)) {
    await dropFromWoki(ctx, game, runner.id)
    if (why === 'revoked') await notify(ctx, game, runner, 'Penjara', BAIL_REVOKED)
    await store.addEvent({ game_id: game.id, type: 'auto-jailed', actor_id: null, target_id: runner.id, data: await withCounts(store, game.id, { who: who(runner), cause, ...extra }) })
  }
  await store.addEvent({ game_id: game.id, type: 'arrest-ended', actor_id: null, target_id: runner.id, data: { outcome: 'revoked', firedAt: a.firedAt } })
  return allOutCheck(ctx, game, 'auto-jail')
}

/**
 * Judges every house arrest that is due (the caller skips paused games): a waiting one with no fix 60 s after it
 * fired goes to Penjara; a started one at its end is judged on the runner's latest fix at or before the end, so a
 * late poll never changes the outcome. A Luar Garisan runner's arrest just ends. True if a final whistle is pending.
 */
async function settleArrests(ctx: Ctx, game: Game): Promise<boolean> {
  const { store, now } = ctx
  let allOut = false
  for (const p of (await store.players(game.id)).filter((r) => r.role === 'runner' && r.arrest && !r.jailed)) {
    const a = p.arrest!
    if (p.disqualified_at) {
      await store.endArrest(p.id, a.firedAt)
      continue
    }
    const endsAt = arrestEndsAt(a)
    if (endsAt === null) {
      if (now < Date.parse(a.firedAt) + ARREST_OPEN_MS) continue
      // By id: a resume moves a waiting arrest's `firedAt`, so it no longer matches the event's.
      const fired = a.eventId ? (await store.events(game.id)).find((e) => e.id === a.eventId) : undefined
      const kept = fired && Array.isArray(fired.data.checkins) ? { seq: fired.data.seq, checkins: fired.data.checkins } : {}
      if (await arrestToPenjara(ctx, game, p, a, 'no-show', kept)) allOut = true
      continue
    }
    if (now < endsAt) continue
    // The latest usable fix in the last 20 s up to the end: a rough fix is ignored, never a revoke on its own. A
    // resume moves the end, so that window can reach back into a pause: a fix sent then counts for nothing.
    const recent = await store.playerPositions(game.id, p.id, iso(endsAt - ARREST_FIX_FRESH_MS), iso(endsAt))
    const fix = [...recent].reverse().find((f) => usableFix(f) && !sentDuringPause(Date.parse(f.at), game.pauses, game.paused_at)) ?? null
    if (releaseVerdict(a, fix) === 'revoked') {
      if (await arrestToPenjara(ctx, game, p, a, 'revoked')) allOut = true
    } else if (await store.endArrest(p.id, a.firedAt)) {
      // Free, and it doesn't use their one freed: they never went in.
      await notify(ctx, game, p, 'Free!', ARREST_FREE)
      await store.addEvent({ game_id: game.id, type: 'arrest-ended', actor_id: null, target_id: p.id, data: { outcome: 'free', firedAt: a.firedAt } })
    }
  }
  return allOut
}

/** Mak Kau Hijau's push (new power-ups §6.3). */
const HIJAU_PUSH = 'Mak kau hijau! Paint her green in 20 s.'

/**
 * Moves an unsettled Mak Kau Hijau along (the caller skips paused games). From `startsAt`, the first call sends
 * the one batch push and records its time; from the deadline, the first call settles it once. It is void (nobody
 * jailed, revealed or locked in) when the push went out under 15 s before the deadline or never, and silently when
 * the deadline fell after the game's end. Otherwise every target who didn't tap goes to Penjara (or house arrest,
 * with Super Ring) under an `auto-jailed` event, so the marshals' undo works, and Penjara is locked for 3 minutes
 * from the deadline (`lockedUntil`, stored with the settle). True if a final whistle is pending.
 */
async function stepHijau(ctx: Ctx, game: Game): Promise<boolean> {
  const { store, now } = ctx
  const run = game.hijau!
  const deadline = Date.parse(run.deadline)
  if (now < Date.parse(run.startsAt)) return false
  if (now < deadline) {
    if (run.sentAt || game.ended_at) return false
    // Who gets the push is recorded with its time: only they can tap, see the takeover or be jailed by this run.
    const targets = hijauTargets(await store.players(game.id))
    if (!(await store.claimHijauPush(game.id, iso(now), targets.map((p) => p.id)))) return false
    await store.addEvent({ game_id: game.id, type: 'hijau', actor_id: null, target_id: null, data: { deadline } })
    try {
      await pushTo(ctx, targets, { type: 'hijau', code: game.code, deadline, title: 'Mak kau hijau!', body: HIJAU_PUSH })
    } catch {
      // The takeover still shows to anyone with Kejar open, and the batch time is what counts.
    }
    return false
  }
  // The whistle went first (an early end, or the clock ran out before the deadline): it judges nobody.
  const ended = !!game.ended_at || phaseAt(game, deadline).phase === 'ended'
  const lockedUntil = !ended && hijauCounts(run) ? iso(hijauLockEnd(game, now)) : null
  const settled = await store.claimHijauSettle(game.id, iso(now), lockedUntil)
  if (!settled) return false
  const done = (data: Record<string, unknown>) => store.addEvent({ game_id: game.id, type: 'hijau-done', actor_id: null, target_id: null, data })
  if (ended) {
    await done({ void: true, jailed: 0, ended: true })
    return false
  }
  if (!lockedUntil) {
    await done({ void: true, jailed: 0 })
    return false
  }
  let jailed = 0
  // Only runners the push went to who are still eligible: one freed (or released) since never got this run's warning.
  const pushedTo = new Set(settled.targets ?? [])
  for (const p of hijauTargets(await store.players(game.id)).filter((r) => pushedTo.has(r.id) && !settled.tapped.includes(r.id))) {
    if ((await jailOrArrest(ctx, game, p, null, 'hijau')) !== 'jailed') continue
    jailed++
    await store.addEvent({ game_id: game.id, type: 'auto-jailed', actor_id: null, target_id: p.id, data: await withCounts(store, game.id, { who: who(p), cause: 'hijau' }) })
  }
  await done({ void: false, jailed })
  return allOutCheck(ctx, game, 'hijau')
}

/**
 * A fix from a runner under house arrest (the caller skips paused games and anything but the chase). A rough fix
 * counts for nothing. The first usable fix starts a waiting arrest right there, if it lands within 60 s; once
 * started, a usable fix outside the circle before the end sends them to Penjara at once. A runner who is Luar
 * Garisan (perhaps from this very fix) is out of the round: the arrest just ends, as `settleArrests` does.
 */
async function arrestFix(ctx: Ctx, game: Game, me: Player, fix: Position) {
  const a = me.arrest
  if (!a) return
  if (me.disqualified_at) {
    await ctx.store.endArrest(me.id, a.firedAt)
    return
  }
  if (!usableFix(fix)) return
  if (!a.startedAt) {
    if (ctx.now >= Date.parse(a.firedAt) + ARREST_OPEN_MS) return
    await ctx.store.updateArrest(me.id, { center: { lat: fix.lat, lng: fix.lng }, startedAt: iso(ctx.now), centerAcc: fix.accuracy_m })
    await notify(ctx, game, me, 'House arrest', ARREST_STARTED)
    return
  }
  // After the end, only the fix at or before it counts, which a poll judges.
  if (ctx.now >= arrestEndsAt(a)! || insideArrest(a, fix)) return
  // Out only on two usable readings in a row: the one before this, since the arrest started, must be outside too.
  const before = await ctx.store.playerPositions(game.id, me.id, a.startedAt, iso(Date.parse(fix.at) - 1))
  const prev = [...before].reverse().find((f) => usableFix(f) && !sentDuringPause(Date.parse(f.at), game.pauses, game.paused_at)) ?? null
  if (!arrestBroken(a, prev, fix)) return
  await arrestToPenjara(ctx, game, me, a, 'revoked')
}

const create: Action = async (ctx, body) => {
  const organiser = await requireAnyOrganiser(ctx, body)
  let arena: Arena
  if (body.draft !== undefined) {
    arena = buildArena(asDraft(body.draft), 'one-off')
  } else if (body.savedArenaId !== undefined) {
    const saved = await requireArena(ctx, organiser, body.savedArenaId)
    const o = (typeof body.overrides === 'object' && body.overrides ? body.overrides : {}) as Record<string, unknown>
    const draft = asDraft({
      ...saved.draft,
      ...(o.jail !== undefined ? { jail: o.jail } : {}),
      ...(o.start !== undefined ? { start: o.start } : {}),
      ...(o.stations !== undefined ? { stations: o.stations } : {}),
    })
    // A copy for this game only: the saved arena is never changed by a game.
    arena = buildArena(draft, saved.id)
  } else if (body.arenaId === 'around-me') {
    const c = body.center as { lat?: unknown; lng?: unknown } | undefined
    if (typeof c?.lat !== 'number' || typeof c?.lng !== 'number') throw new ActionError(400, 'Need your location for an Around me game')
    const radiusM = body.radiusM === undefined ? 200 : Number(body.radiusM)
    if (!Number.isFinite(radiusM) || radiusM < 100 || radiusM > 500) {
      throw new ActionError(400, 'Play area must be 100–500 m across from the centre')
    }
    const stations = Array.isArray(body.stations) ? (body.stations as LatLng[]) : []
    if (stations.some((st) => typeof st?.lat !== 'number' || typeof st?.lng !== 'number')) {
      throw new ActionError(400, 'Invalid station position')
    }
    try {
      arena = arenaAroundPoint({ lat: c.lat, lng: c.lng }, radiusM, stations)
    } catch (e) {
      throw new ActionError(400, e instanceof Error ? e.message : String(e))
    }
  } else {
    throw new ActionError(400, 'Unknown arena')
  }
  // A new game has no planned start yet; the organiser sets one in the lobby (setStartTime).
  // The app picks one legendary per side here (new power-ups design §6.1), before anything else draws from rng.
  // Woki Toki is dealt only where voice is set up; whatever a client sends for it is ignored.
  const settings = { ...settingsFrom(body.settings, ctx.rng, true), startsAt: null, woki: !!ctx.voice }
  let code = newGameCode(ctx.rng)
  while (await ctx.store.gameByCode(code)) code = newGameCode(ctx.rng)
  await ctx.store.createGame({
    code,
    arena,
    settings,
    started_at: null,
    ended_at: null,
    winner: null,
    paused_at: null,
    pauses: [],
    final_whistle_at: null,
    rescue: null,
    five_warned_at: null,
    wiped_at: null,
    briefed_at: null,
    organiser_id: organiser.id,
  })
  await wipeExpired(ctx)
  return { code }
}

export { MAX_PLAYERS_PER_GAME }
/** A player's streamed location is stored at most once this often; scans always record their own fix. */
export const LOCATION_MIN_GAP_MS = 2_000

/** A name as people read it in a lobby: case and extra spaces don't make two names different. */
const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

/** Refuses a name someone in the game already has (one name per game: two alike can't be told apart in the lobby). */
async function requireFreeName(ctx: Ctx, gameId: string, name: string) {
  const taken = (await ctx.store.players(gameId)).find((p) => nameKey(p.name) === nameKey(name))
  if (taken) throw new ActionError(409, `${taken.name} is taken. Pick another name.`)
}

/**
 * Two joining with the same name at the same moment can both pass `requireFreeName`. Once in, whoever came second in
 * the store's join order steps back out.
 */
async function keepFirstOfName(ctx: Ctx, gameId: string, me: Player) {
  const first = (await ctx.store.players(gameId)).find((p) => nameKey(p.name) === nameKey(me.name))
  if (first && first.id !== me.id) {
    await ctx.store.removePlayer(me.id)
    throw new ActionError(409, `${first.name} is taken. Pick another name.`)
  }
}

const join: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  if (body.token) {
    const existing = await ctx.store.playerByToken(game.id, hashToken(str(body.token)))
    if (existing) return { token: str(body.token), playerId: existing.id }
  }
  // A newcomer after the start can only come in through a rejoin link from a marshal.
  if (phaseAt(game, ctx.now).phase !== 'lobby') throw new ActionError(409, 'Game started. Ask for a rejoin link.')
  if (body.accepted !== true) throw new ActionError(400, 'Accept the code of conduct and waiver to join')
  if ((await ctx.store.players(game.id)).length >= MAX_PLAYERS_PER_GAME) throw new ActionError(409, 'This game is full')
  const name = str(body.name).trim()
  if (name.length < 1 || name.length > 24) throw new ActionError(400, 'Name must be 1–24 characters')
  await requireFreeName(ctx, game.id, name)
  const token = newToken()
  const p = await ctx.store
    .addPlayer({
      game_id: game.id,
      name,
      role: null,
      tag_id: null,
      accepted_at: iso(ctx.now),
      caught_at: null,
      caught_by: null,
      jailed: false,
      freed_once: false,
      freed_at: null,
      reel_pulled_at: null,
      push: null,
      removed_at: null,
      outside: false,
      left_start: false,
      brief_opened_at: null,
      brief_ready_at: null,
      token_hash: hashToken(token),
    })
    // The database holds the cap too (0032): a join that would make 41 is refused there with 'game-full'.
    .catch((e: unknown) => {
      if (e instanceof Error && e.message.includes('game-full')) throw new ActionError(409, 'This game is full')
      throw e
    })
  // Two joining at the same moment can both pass the count above. Re-count with the newcomer in: whoever lands past
  // the cap, in the store's own join order, steps back out.
  const everyone = await ctx.store.players(game.id)
  if (everyone.findIndex((x) => x.id === p.id) >= MAX_PLAYERS_PER_GAME) {
    await ctx.store.removePlayer(p.id)
    throw new ActionError(409, 'This game is full')
  }
  await keepFirstOfName(ctx, game.id, p)
  await ctx.store.addEvent({ game_id: game.id, type: 'joined', actor_id: p.id, target_id: null, data: {} })
  return { token, playerId: p.id }
}

/**
 * Random sides for the lobby's draw: about 1 Kejar for every 4 players (at least 1), the rest Dikejar. `all` draws
 * everyone again; `unassigned` keeps every side already picked and only tops up the Kejar count from the new ones.
 */
function drawSides(players: Player[], draw: 'all' | 'unassigned', rng: () => number): Record<string, Role> {
  const pool = players.filter((p) => p.role !== 'marshal')
  const want = Math.max(1, Math.round(pool.length / 4))
  const open = draw === 'all' ? pool : pool.filter((p) => !p.role)
  const kept = draw === 'all' ? 0 : pool.filter((p) => p.role === 'chaser').length
  const order = [...open]
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const chasers = Math.max(0, want - kept)
  return Object.fromEntries(order.map((p, i) => [p.id, i < chasers ? 'chaser' : 'runner']))
}

const setRoles: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  await requireOrganiser(ctx, game, body)
  requireLobby(game, ctx.now)
  // Sides are drawn at random (the default) or picked one by one, always in the lobby so kit goes on before the
  // start. Marshals only join through their invite link and are never a player's option.
  if (body.shuffle !== undefined) throw new ActionError(400, "Pick each player's side")
  if (body.draw !== undefined && body.draw !== 'all' && body.draw !== 'unassigned') throw new ActionError(400, 'Draw all or unassigned')
  const players = await ctx.store.players(game.id)
  const given = (body.draw ? drawSides(players, body.draw, ctx.rng) : (body.roles ?? {})) as Record<string, Role>
  const roles: Record<string, Role> = Object.fromEntries(players.filter((p) => p.role).map((p) => [p.id, p.role!]))
  const changes: { id: string; role: Role }[] = []
  for (const [id, role] of Object.entries(given)) {
    const p = players.find((x) => x.id === id)
    if (!p || p.role === 'marshal') throw new ActionError(400, 'Pick a player in this game')
    if (role !== 'runner' && role !== 'chaser') throw new ActionError(400, 'Players are Dikejar or Kejar')
    roles[id] = role
    changes.push({ id, role })
  }
  await ctx.store.updatePlayers(changes.map(({ id, role }) => ({ id, patch: role === 'runner' ? { role } : { role, tag_id: null } })))
  await ctx.store.addEvent({ game_id: game.id, type: 'roles', actor_id: null, target_id: null, data: {} })
  return { roles, problems: validateTeams(roles) }
}

const start: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  await requireOrganiser(ctx, game, body)
  requireLobby(game, ctx.now)
  const players = await ctx.store.players(game.id)
  const roles = Object.fromEntries(players.filter((p) => p.role).map((p) => [p.id, p.role!]))
  const problems = [
    ...players.filter((p) => !p.role).map((p) => `${p.name} has no role`),
    ...validateTeams(roles),
    ...players.filter((p) => p.role === 'runner' && p.tag_id === null).map((p) => `Runner ${p.name} has no tag`),
  ]
  if (problems.length) throw new ActionError(409, problems.join(' · '))
  const startedAt = iso(ctx.now)
  // The endgame is rolled now and kept on the game, secret until its reveal. Bomba changes the ping schedule, so the
  // ping rows below are built from a game that already carries it.
  const rolled = rollEndgame(game.settings, ctx.rng)
  const endgame = rolled ? { kind: rolled, revealedAt: null, wanted: null, bountyAt: null } : null
  const started = { ...game, started_at: startedAt, endgame }
  const count = (role: Role) => Object.values(roles).filter((r) => r === role).length
  await ctx.store.updateGame(game.id, {
    started_at: startedAt,
    runner_sets: setsFor('runner', count('runner')),
    deck_seed: newToken(),
    endgame,
    chaser_sets: setsFor('chaser', count('chaser')),
  })
  const chaseAt = iso(chaseStartOf(started)!)
  await ctx.store.addPings([
    { game_id: game.id, seq: 0, alert_at: chaseAt, reveal_at: chaseAt, alerted: true, revealed: false, alert_sent_at: null },
    ...pingTimes(started).map((t) => ({
      game_id: game.id,
      seq: t.seq,
      alert_at: iso(t.alertAt),
      reveal_at: iso(t.revealAt),
      alerted: false,
      revealed: false,
      alert_sent_at: null,
    })),
  ])
  await ctx.store.addEvent({ game_id: game.id, type: 'started', actor_id: null, target_id: null, data: {} })
  return { startedAt }
}

const linkTag: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  requireLobby(game, ctx.now)
  if (me.role !== 'runner') throw new ActionError(403, 'Only Dikejar have tags')
  const tagId = Number(body.tagId)
  if (!Number.isInteger(tagId) || tagId < 1 || tagId > 99) throw new ActionError(400, 'Tag number must be 1–99')
  const taken = (await ctx.store.players(game.id)).find((p) => p.tag_id === tagId && p.id !== me.id)
  if (taken) throw new ActionError(409, `Tag ${tag2(tagId)} is already taken`)
  await ctx.store.updatePlayers([{ id: me.id, patch: { tag_id: tagId } }])
  return { tagId }
}

/**
 * A player's own share card (share card design, 2026-11-30): once the game has ended, a Dikejar or Kejar gets their own
 * card data. Only their own route and power-ups ever leave the server; marshals and the organiser have no card.
 */
const shareCard: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body, { cancelled: 'allow' })
  if (!body.token) throw new ActionError(403, 'Only players get a card')
  const me = await requirePlayer(ctx, game, body)
  if (me.role !== 'runner' && me.role !== 'chaser') throw new ActionError(403, 'Only players get a card')
  if (game.cancelled_at || phaseAt(game, ctx.now).phase !== 'ended') throw new ActionError(409, 'The game has not ended')
  const chaseStart = chaseStartOf(game) ?? Date.parse(game.started_at!)
  const end = phaseAt(game, ctx.now).endsAt ?? ctx.now
  const [players, events, powerUps, track] = await Promise.all([
    ctx.store.players(game.id),
    ctx.store.events(game.id),
    ctx.store.powerUps(game.id),
    ctx.store.playerPositions(game.id, me.id, iso(chaseStart), iso(end)),
  ])
  // Every Kejar's walk, for shade sedih: only the badge leaves the server, never another player's route.
  const chasers = players.filter((p) => p.role === 'chaser')
  const tracks = await Promise.all(chasers.map((p) => (p.id === me.id ? track : ctx.store.playerPositions(game.id, p.id, iso(chaseStart), iso(end)))))
  const chaserTracks = Object.fromEntries(chasers.map((p, n) => [p.id, tracks[n]]))
  return shareCardData({ game, players, events, powerUps, track, chaserTracks, meId: me.id })
}

/**
 * Woki Toki's voice steps (design 2026-12-01). Only a free Dikejar, while the channel is open, gets anything; the
 * server alone decides whose tracks a phone may pull, and the Cloudflare secret never leaves it.
 */
async function wokiCaller(ctx: Ctx, body: Body): Promise<{ game: GameRow; me: Player; voice: VoiceClient }> {
  const game = await loadGame(ctx, body)
  if (!body.token) throw new ActionError(403, 'Only free Dikejar can use Woki Toki')
  const me = await requirePlayer(ctx, game, body)
  if (!wokiEligible(me)) throw new ActionError(403, 'Only free Dikejar can use Woki Toki')
  if (!ctx.voice || !wokiLive(game, ctx.now)) throw new ActionError(409, 'Woki Toki is off')
  return { game, me, voice: ctx.voice }
}
const sdp = (v: unknown): string => {
  const s = str(v)
  if (!s || s.length > 20_000) throw new ActionError(400, 'Bad session description')
  return s
}

const wokiIce: Action = async (ctx, body) => {
  const { voice } = await wokiCaller(ctx, body)
  return { iceServers: await voice.iceServers(600) }
}

const wokiJoin: Action = async (ctx, body) => {
  const { game, me, voice } = await wokiCaller(ctx, body)
  const offer = sdp(body.offer)
  const mid = str(body.mid)
  if (!mid || mid.length > 8) throw new ActionError(400, 'Bad session description')
  const sessionId = await voice.newSession()
  const answer = await voice.publish(sessionId, offer, mid, me.id)
  // A rejoin replaces the member record, so the session it replaced is closed here: otherwise a later drop (jail,
  // removal, pause) would close only this new one and the old session's mic and pulled tracks would stay open. It is
  // the record this write actually replaced, not the one read earlier, so overlapping joins leave none behind
  // (audit run 3, lead 3).
  const replaced = await ctx.store.setWokiMember(game.id, me.id, { sessionId, trackName: me.id, mid, joinedAt: ctx.now })
  if (replaced && replaced.sessionId !== sessionId) await closeWokiSession(ctx, replaced)
  return { answer }
}

const wokiPull: Action = async (ctx, body) => {
  const { game, me, voice } = await wokiCaller(ctx, body)
  const members = game.woki!.members
  const mine = members[me.id]
  if (!mine) throw new ActionError(409, 'Join Woki Toki first')
  // The phone names who it hasn't heard yet (so no one is pulled twice); it gets only those who are joined and free.
  const asked = new Set((Array.isArray(body.ids) ? body.ids : []).slice(0, 20).map(str))
  const free = new Set((await ctx.store.players(game.id)).filter(wokiEligible).map((p) => p.id))
  const tracks = Object.entries(members)
    .filter(([id]) => id !== me.id && asked.has(id) && free.has(id))
    .map(([, m]) => ({ sessionId: m.sessionId, trackName: m.trackName }))
  if (!tracks.length) return { offer: null, mids: {} }
  const pulled = await voice.pull(mine.sessionId, tracks)
  const mids = Object.values(pulled.mids)
  // Only onto the session the pull went to: if a rejoin replaced it meanwhile, that session is being closed, and these
  // new tracks with it.
  if (!(await ctx.store.addWokiPulled(game.id, me.id, mine.sessionId, mids))) {
    await closeWokiSession(ctx, { ...mine, mid: undefined, pulled: mids })
    return { offer: null, mids: {} }
  }
  return pulled
}

const wokiAnswer: Action = async (ctx, body) => {
  const { game, me, voice } = await wokiCaller(ctx, body)
  const mine = game.woki!.members[me.id]
  if (!mine) throw new ActionError(409, 'Join Woki Toki first')
  await voice.renegotiate(mine.sessionId, sdp(body.answer))
  return { ok: true }
}

/** Closes a member's Cloudflare session: their mic and every track they pulled (best effort). */
async function closeWokiSession(ctx: Ctx, member: WokiMember): Promise<void> {
  try {
    await ctx.voice?.close(member.sessionId, [...(member.mid ? [member.mid] : []), ...(member.pulled ?? [])])
  } catch (e) {
    console.error('[woki] could not close a dropped track', e)
  }
}

/** A Dikejar who is no longer free leaves the channel: out of the members, and their mic closed (best effort). */
async function dropFromWoki(ctx: Ctx, game: Game, playerId: string): Promise<void> {
  if (!game.woki?.members[playerId]) return
  // Close whatever the record held when it was removed, which may be newer than the game read earlier.
  const member = (await ctx.store.setWokiMember(game.id, playerId, null)) ?? game.woki.members[playerId]
  await closeWokiSession(ctx, member)
}

const state: Action = async (ctx, body) => {
  let game: Game = await loadGame(ctx, body, { cancelled: 'allow' })
  let me: Player
  if (body.token) me = await requirePlayer(ctx, game, body, true)
  else {
    const organiser = await requireOrganiser(ctx, game as GameRow, body)
    me = {
      id: 'host',
      game_id: game.id,
      name: organiser.name,
      role: 'marshal',
      tag_id: null,
      accepted_at: iso(ctx.now),
      caught_at: null,
      caught_by: null,
      jailed: false,
      freed_once: false,
      freed_at: null,
      reel_pulled_at: null,
      push: (game as GameRow).host_push ?? null,
      removed_at: null,
      outside: false,
      left_start: false,
      brief_opened_at: null,
      brief_ready_at: null,
    }
  }
  if (!game.cancelled_at) await advance(ctx, game)
  game = (await loadGame(ctx, body, { cancelled: 'allow' })) as Game
  // Woki Toki's channel past its end (not just paused) is cleared on the next look; phones hang up from the view.
  if (game.woki && !game.paused_at && (wokiEndsAt(game, ctx.now) ?? 0) <= ctx.now) {
    const members = Object.values(game.woki.members ?? {})
    await ctx.store.updateGame(game.id, { woki: null })
    // The channel's over: every member's session is closed too, not just left for the phones to hang up.
    for (const m of members) await closeWokiSession(ctx, m)
    game = { ...game, woki: null }
  }
  const players = await ctx.store.players(game.id)
  // Anyone on the channel who is no longer free, by whatever route, is dropped on the next look.
  for (const id of Object.keys(game.woki?.members ?? {})) {
    const p = players.find((x) => x.id === id)
    if (!p || !wokiEligible(p)) await dropFromWoki(ctx, game, id)
  }
  if (game.woki) game = (await loadGame(ctx, body, { cancelled: 'allow' })) as Game
  if (me.id !== 'host') me = players.find((p) => p.id === me.id) ?? me
  const events = await ctx.store.events(game.id)
  const pings = await ctx.store.pings(game.id)
  const ended = phaseAt(game, ctx.now).phase === 'ended'
  const times = viewTimes(game, pings, ctx.now)
  const loaded = await ctx.store.latestPositions(game.id, times)
  return viewFor({
    game,
    me,
    players,
    // Masked like the view itself, so the snapshot's window agrees with the one the view finds before the reveal.
    positions: await withSnapshotMoment(ctx, { game: maskEndgame(game), me, positions: loaded, events, now: ctx.now }, times),
    pings,
    events,
    now: ctx.now,
    results: ended ? computeResults(game, players, events) : null,
    powerUps: await ownDealsSettled(ctx, game, me.id),
  })
}

const location: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  if (phaseAt(game, ctx.now).phase === 'ended') return { ok: true }
  const { lat, lng, accuracy_m } = body as { lat: unknown; lng: unknown; accuracy_m: unknown }
  if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new ActionError(400, 'Invalid location')
  }
  const accuracy = cleanAccuracy(accuracy_m)
  if (accuracy === null) throw new ActionError(400, 'Invalid location')
  const fix = { lat, lng, accuracy_m: accuracy }
  if (await jumpedTooFar(ctx, game, me, fix)) return { ok: true, ignored: 'jump' }
  // The gap never drops the first fix inside an open check-in window (a still phone re-sends its last fix
  // right after the alert), so only rows since the window's alert count against it.
  const since = openWindowAlert(pingTimes(game, ctx.now), ctx.now)
  // The rescuer's phone sends a fix every RESCUE_BEAT_MS (1 s) during the rescue, under the 2 s gap: their fixes
  // are the hold's heartbeat, so none is dropped. A rescue lasts 20 s held plus any let-gos, so that is a few rows.
  const rescuing = game.rescue?.by === me.id
  const stored = await ctx.store.addPosition(game.id, me.id, fix, rescuing && !game.paused_at ? undefined : LOCATION_MIN_GAP_MS, since)
  if (!stored) {
    // Bonus (Flare) windows live in the pings table, so it is read only when the gap dropped this fix.
    const bonus = openWindowAlert(
      (await ctx.store.pings(game.id))
        .filter((r) => r.seq >= BONUS_SEQ_BASE)
        .map((r) => ({ alertAt: Date.parse(r.alert_at), revealAt: Date.parse(r.reveal_at) })),
      ctx.now,
    )
    if (bonus !== undefined && (since === undefined || bonus > since)) {
      await ctx.store.addPosition(game.id, me.id, fix, LOCATION_MIN_GAP_MS, bonus)
    }
  }
  await checkWhere(ctx, game, me, { lat, lng }, accuracy)
  // Banjir Kilat judges every fix too. Read again: this same fix may just have disqualified them.
  if (me.role === 'runner' && game.endgame?.kind === 'banjir') await floodFix(ctx, game, await requirePlayer(ctx, game, body), fix)
  // Super Ring's house arrest freezes with the game, like Luar Garisan. Luar Garisan above still applies to it, so
  // they're read again: this same fix may just have disqualified them.
  if (me.arrest && !game.paused_at && phaseAt(game, ctx.now).phase === 'chasing') {
    await arrestFix(ctx, game, await requirePlayer(ctx, game, body), { ...fix, at: iso(ctx.now) })
  }
  if (rescuing) {
    // A fix saying the thumb is still down is the hold's heartbeat (rules §9a). Only a hold already under way takes
    // it: a fix sent just before a let-go that lands after it must not start the hold again. Read fresh for that.
    if (body.holding === true && !game.paused_at) {
      const live = (await ctx.store.gameByCode(game.code))?.rescue
      const r = live?.by === me.id ? legacyRescue(live) : null
      const patch = r?.holdSince ? holdPatch(r, ctx.now, true) : null
      if (r && patch) await ctx.store.patchRescue(game.id, r.startedAt, patch)
    }
    // Each fix is judged as it lands, so a step outside and back between two polls still counts.
    await settleRescue(ctx, game, undefined, { ...fix, at: iso(ctx.now) })
  }
  // Read again: this same fix may just have disqualified them.
  await sideQuestFix(ctx, game, await requirePlayer(ctx, game, body), fix)
  return { ok: true }
}

/**
 * The Tupperware side quest wakes up (spec §5.4): a fix from a free runner or chaser that lands while a scheduled
 * ping window is open, near their own side's dropped, unclaimed box. Runners send their fix at the check-in and
 * chasers every 5 s while Kejar is open, so "a fix inside a window" stands in for polling. It happens once per
 * player; only the one that sets it sends the push. The box's spot never leaves the server.
 */
async function sideQuestFix(ctx: Ctx, game: Game, me: Player, fix: { lat: number; lng: number; accuracy_m: number }) {
  const side = tupperSideOf(me.role)
  if (!side || me.side_quest_at || isOut(me) || me.removed_at) return
  if (game.paused_at || phaseAt(game, ctx.now).phase !== 'chasing') return
  if (openWindowAlert(pingTimes(game, ctx.now), ctx.now) === undefined) return
  // Any of the side's boxes still there: with two legendaries on a side, either one wakes it.
  const near = boxesFor(game, side).some((b) => b.spot.claimedBy === null && distanceM(fix, b.spot) <= SIDE_QUEST_RADIUS_M + Math.min(fix.accuracy_m, 20))
  if (!near) return
  if (!(await ctx.store.setSideQuest(me.id, iso(ctx.now)))) return
  await notify(ctx, game, me, 'Side quest', "Something's nearby…")
}

/**
 * The alert time of the latest check-in window open at `now` (alert to reveal, as `checkedIn` judges it),
 * or undefined when none is open.
 */
function openWindowAlert(windows: { alertAt: number; revealAt: number }[], now: number): number | undefined {
  const open = windows.filter((w) => w.alertAt <= now && now <= w.revealAt).map((w) => w.alertAt)
  return open.length ? Math.max(...open) : undefined
}

const FLOOD_WARN = "Banjir! Get to dry land in 30 s."

/**
 * Banjir Kilat (design 2026-11-16): a usable fix from a free runner in the water starts their 30 s; one back on dry
 * land clears it; one still in the water 30 s on (pauses not counted) sends them to Penjara, or house arrest with a
 * Super Ring. A quiet phone is never jailed for its silence: only a fix in the water does it.
 */
async function floodFix(ctx: Ctx, game: Game, me: Player, fix: { lat: number; lng: number; accuracy_m: number }) {
  const { store, now } = ctx
  const clear = async () => {
    if (me.flooded_at) await store.updatePlayers([{ id: me.id, patch: { flooded_at: null } }])
  }
  // A pause freezes the 30 s: nothing starts, clears or counts until the game resumes.
  if (game.paused_at) return
  const live = phaseAt(game, now).phase === 'chasing' && floodNow(game, now) !== null
  if (!live || me.jailed || me.disqualified_at || me.arrest || me.removed_at) return clear()
  if (fix.accuracy_m > LUAR_GARISAN_MAX_ACCURACY_M) return
  if (!inWater(fix, game, now)) return clear()
  const since = wetSince(me)
  if (since === null) {
    await store.updatePlayers([{ id: me.id, patch: { flooded_at: iso(now) } }])
    await notify(ctx, game, me, 'Banjir!', FLOOD_WARN)
    return
  }
  if (wetElapsed(game, since, now) < FLOOD_GRACE_MS) return
  await store.updatePlayers([{ id: me.id, patch: { flooded_at: null } }])
  if ((await jailOrArrest(ctx, game, me, null, 'banjir')) !== 'jailed') return
  await store.addEvent({ game_id: game.id, type: 'auto-jailed', actor_id: null, target_id: me.id, data: await withCounts(store, game.id, { who: who(me), cause: 'banjir' }) })
  await allOutCheck(ctx, game, 'banjir')
}

const LUAR_GARISAN_COPY = {
  runner: {
    warn: LUAR_GARISAN_WARN,
    out: 'Luar Garisan lah! You left the area. No win this round.',
  },
  chaser: {
    warn: LUAR_GARISAN_WARN,
    out: "Luar Garisan lah! You left the area. Your catches don't count.",
  },
}

/** One report clearly outside: the first warns, the second consecutive one disqualifies (spec §5-§6). */
async function luarGaris(ctx: Ctx, game: Game, me: Player) {
  // A warning older than 2 minutes has lapsed: this report warns afresh rather than disqualifying.
  if (me.out_warned_at && ctx.now - Date.parse(me.out_warned_at) > LUAR_GARISAN_WINDOW_MS) await ctx.store.clearOutWarning(me.id)
  const verdict = await ctx.store.markOutside(me.id, iso(ctx.now))
  if (verdict === 'unchanged') return
  const copy = LUAR_GARISAN_COPY[me.role === 'chaser' ? 'chaser' : 'runner']
  const warned = verdict === 'warned'
  // Order matters: the event, then the end-of-game check, then the push, so a failing push can't stop either.
  // A warning is pushed every time, but logged once per 2 minutes per player: stepping back and forth across the
  // 20 m line must not grow the game's events without end (audit run 3, lead 8).
  if (!warned || (await cooldownFree(ctx, `out-warned:${me.id}`, OUTSIDE_ALERT_GAP_MS))) {
    await ctx.store.addEvent({
      game_id: game.id,
      type: warned ? 'out-warned' : 'luar-garisan',
      actor_id: me.id,
      target_id: null,
      data: { who: who(me) },
    })
  }
  // Disqualifying the last free runner blows the final whistle, the same as catching them (spec §7a, fair-play §1.4).
  if (!warned && me.role === 'runner') await allOutCheck(ctx, game, 'luar-garisan')
  try {
    await pushTo(ctx, [me], { type: 'notice', code: game.code, title: warned ? 'Outside the play area' : 'Luar Garisan', body: warned ? copy.warn : copy.out })
  } catch {
    // A push that can't be delivered must not fail the location report; the in-app banner and screen still show it.
  }
}

const OUTSIDE_ALERT_GAP_MS = 2 * 60_000

/** Raises marshal alerts for leaving the play area, or a chaser leaving the start early (spec §5.1). */
async function checkWhere(ctx: Ctx, game: Game, me: Player, here: LatLng, accuracy: number) {
  const phase = phaseAt(game, ctx.now).phase
  if ((phase !== 'hiding' && phase !== 'chasing') || me.jailed || (me.role !== 'runner' && me.role !== 'chaser')) return
  // Luar Garisan freezes with the game: nothing counts while paused, and a disqualified or removed player is done.
  // The marshal outside alert below is unchanged and keeps running either way.
  // A fix worse than LUAR_GARISAN_MAX_ACCURACY_M neither warns, disqualifies nor clears (the raw accuracy, before the slack clamp below).
  const ruleLive = !game.paused_at && !me.disqualified_at && !me.removed_at && accuracy <= LUAR_GARISAN_MAX_ACCURACY_M
  // Lakes cut out of the park count as outside too (Plan 4b).
  const outsideBy = distanceOutsidePlayArea(here, game.arena)
  // Alert only when clearly outside; re-arm only once back inside, so GPS jitter at the edge can't spam.
  if (outsideBy > OUTSIDE_MARGIN_M) {
    // One marshal alert per player per 2 minutes, however often they step in and out (security follow-up run 2, lead 5).
    if ((await ctx.store.setFlag(me.id, 'outside', true)) && (await cooldownFree(ctx, `outside:${me.id}`, OUTSIDE_ALERT_GAP_MS))) {
      await ctx.store.addEvent({ game_id: game.id, type: 'outside', actor_id: me.id, target_id: null, data: { who: who(me) } })
    }
    if (ruleLive) await luarGaris(ctx, game, me)
  } else {
    if (outsideBy === 0 && me.outside) await ctx.store.setFlag(me.id, 'outside', false)
    if (ruleLive && me.out_warned_at) await ctx.store.clearOutWarning(me.id)
  }
  const farFromStart = (p: LatLng, acc: number) => distanceM(p, game.arena.start) > START_RADIUS_M + Math.min(Math.max(acc, 0), 20)
  if (phase === 'hiding' && me.role === 'chaser' && !me.left_start && farFromStart(here, accuracy)) {
    // Two readings in a row: one stray reading while waiting at the start is GPS noise (GPS sim 2026-12-14).
    const before = (await ctx.store.playerPositions(game.id, me.id, iso(ctx.now - 60_000), iso(ctx.now - 1))).at(-1)
    if (before && farFromStart(before, before.accuracy_m) && (await ctx.store.setFlag(me.id, 'left_start', true))) {
      await ctx.store.addEvent({ game_id: game.id, type: 'left-start', actor_id: me.id, target_id: null, data: { name: me.name } })
    }
  }
}

const catchAction: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  await recordScanLocation(ctx, game, me, body)
  await advance(ctx, game)
  const fresh = (await loadGame(ctx, body)) as Game
  if (fresh.paused_at) return { ok: false, reason: 'paused' }
  const players = await ctx.store.players(game.id)
  const tagId = tagIdFromQr(str(body.tagQr))
  const runner = players.find((p) => p.role === 'runner' && p.tag_id === tagId)
  const positions = await ctx.store.latestPositions(game.id, [iso(ctx.now)])
  const events = await ctx.store.events(game.id)
  const shieldings = events
    .filter((e) => e.type === 'shielded' && e.actor_id && e.target_id)
    .map((e) => ({ chaserId: e.actor_id as string, runnerId: e.target_id as string, at: Date.parse(e.at) }))
  // Super Ring's locks, minus any whose house arrest a marshal undid (Undo kejar: the catch never happened).
  const undone = new Set(events.filter((e) => e.type === 'arrest-ended' && e.data.outcome === 'undone').map((e) => `${e.target_id}|${str(e.data.firedAt)}`))
  const ringLocks = events
    .filter((e) => e.type === 'ring-locked' && e.actor_id && e.target_id && !undone.has(`${e.target_id}|${str(e.data.firedAt)}`))
    .map((e) => ({ chaserId: e.actor_id as string, runnerId: e.target_id as string }))
  const verdict = judgeCatch({
    phase: phaseAt(fresh, ctx.now).phase,
    chaser: players.find((p) => p.id === me.id) ?? me,
    tagId,
    players,
    chaserPos: latest(positions[me.id]),
    runnerPos: runner ? latest(positions[runner.id]) : null,
    now: ctx.now,
    shieldings,
    ringLocks,
  })
  if (!verdict.ok) {
    // The Durian and Super Ring refusals name the runner so the chaser knows who is off limits.
    const named: string[] = ['durian-locked', 'durian-head-start', 'ring-locked', 'arrest']
    return runner && named.includes(verdict.reason) ? { ...verdict, name: runner.name } : verdict
  }
  // A switched-on Shield absorbs one otherwise-valid catch.
  const shield = activeShield(await ctx.store.powerUps(game.id), verdict.runnerId, ctx.now)
  // consumeShield is atomic, so two chasers scanning at once can't both be blocked by one shield.
  if (shield && (await ctx.store.consumeShield(shield.id))) {
    await ctx.store.addEvent({ game_id: game.id, type: 'shielded', actor_id: me.id, target_id: verdict.runnerId, data: {} })
    return { ok: false, reason: 'shielded', name: runner?.name }
  }
  const sent = runner ? await jailOrArrest(ctx, fresh, runner, players.find((p) => p.id === me.id) ?? me, 'catch') : null
  if (sent === null) return { ok: false, reason: 'already-caught' }
  // Catching the rescuer fails a live rescue, held or let go: nobody gets out (rules §9a). Super Ring saving the
  // rescuer from Penjara doesn't save the rescue.
  const failRescue = async () => {
    if (fresh.rescue?.by === verdict.runnerId && (await ctx.store.endRescue(game.id, fresh.rescue.startedAt))) {
      await ctx.store.addEvent({ game_id: game.id, type: 'rescue-failed', actor_id: verdict.runnerId, target_id: null, data: { reason: 'caught' } })
    }
  }
  // Super Ring fired: house arrest, not a catch, and this chaser hands the tag back for good.
  if (sent === 'arrested') {
    await failRescue()
    // Nobody under house arrest is out, but Hang Hebat's wanted runner put under it loses the bounty (§8.2).
    await allOutCheck(ctx, fresh)
    return { ok: false, reason: 'ring', name: runner!.name }
  }
  await ctx.store.addEvent({
    game_id: game.id,
    type: 'caught',
    actor_id: me.id,
    target_id: verdict.runnerId,
    data: await withCounts(ctx.store, game.id, {
      flagged: verdict.flagged,
      who: tagLabelOf(players, verdict.runnerId),
      chaser: me.name,
      ...(verdict.flagged ? { farFromLast: true } : {}),
    }),
  })
  await failRescue()
  // The last free runner caught: the final whistle, not the end (fair-play §1.4).
  await allOutCheck(ctx, fresh)
  const caught = players.find((p) => p.id === verdict.runnerId)
  // Wrong-catch backstop: armbands are reused, so a scan of a photo can "catch" a runner whose pocketed phone is
  // far away. Only a borderline catch (far from their last spot, but not implausibly so) tells the runner straight
  // away and lets them dispute it. The push goes after the catch is recorded and can never undo it (same as Luar Garisan).
  if (verdict.flagged && caught) {
    try {
      await pushTo(ctx, [caught], {
        type: 'notice',
        code: game.code,
        title: 'Kena tangkap!',
        body: `${me.name} caught you. Not you? Tap to tell a marshal.`,
        url: `/g/${game.code}?dispute=1`,
      })
    } catch {
      // The marshal alert and the Penjara screen's Tell a marshal still cover it.
    }
  }
  const label = caught?.tag_id ? `#${tag2(caught.tag_id)} ${caught.name}` : (caught?.name ?? '')
  return { ...verdict, label }
}

const jailbreak: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  if (me.disqualified_at) return { ok: false, reason: 'disqualified' }
  if (str(body.qr).trim() !== JAIL_QR) throw new ActionError(400, "That's not the Penjara code")
  await recordScanLocation(ctx, game, me, body)
  await advance(ctx, game)
  const fresh = (await loadGame(ctx, body)) as Game
  if (fresh.paused_at) return { ok: false, reason: 'paused' }
  if (pkpClosed(fresh)) return { ok: false, reason: 'penjara-closed' }
  const positions = await ctx.store.latestPositions(game.id, [iso(ctx.now)])
  const verdict = judgeJailbreak({
    phase: phaseAt(fresh, ctx.now).phase,
    runner: me,
    players: await ctx.store.players(game.id),
    runnerPos: latest(positions[me.id]),
    jail: game.arena.jail,
    now: ctx.now,
    lockedMs: penjaraLockLeft(fresh, ctx.now),
  })
  if (!verdict.ok) return verdict
  // The scan claims the rescue instead of freeing at once (rules §9a): the rescuer then holds the key
  // (`rescueHold`), and `advance` settles it.
  if (await ctx.store.startRescue(game.id, me.id, iso(ctx.now))) {
    await ctx.store.addEvent({ game_id: game.id, type: 'rescue-started', actor_id: me.id, target_id: null, data: await withCounts(ctx.store, game.id, { who: who(me) }) })
    return { ok: true, rescue: 'started' }
  }
  // One rescuer at a time. Their own re-scan (a reload, a reopened app) resumes it as it was; anyone else is told
  // who has it, and nothing changes.
  const live = (await loadGame(ctx, body)).rescue
  if (!live) return { ok: false, reason: 'try-again' }
  if (live.by === me.id) return { ok: true, rescue: 'resumed' }
  const rescuer = (await ctx.store.players(game.id)).find((p) => p.id === live.by)
  return { ok: false, reason: 'rescue-taken', byName: rescuer?.name ?? '' }
}

/**
 * The rescuer's thumb on the key (rules §9a): `down: true` when it goes down, and again as a heartbeat while it stays
 * (the rescue fix carries one too, see `location`); `down: false` when it comes up. Only the server's clock counts
 * held time. Refused while paused: the key does nothing then. Answers the held time as the server now counts it.
 */
const rescueHold: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  if (typeof body.down !== 'boolean') throw new ActionError(400, 'Say whether the key is held')
  await advance(ctx, game)
  const fresh = (await loadGame(ctx, body)) as Game
  if (fresh.paused_at) return { ok: false, reason: 'paused' }
  if (fresh.rescue?.by !== me.id) return { ok: false, reason: 'not-rescuer' }
  // A press carries where the phone is (security follow-up, 2026-11-30): one well away from Penjara ends the rescue
  // like any other fix. A thumb going down must carry a believable one (run 2, lead 4), so a hold can't be faked from
  // afar; letting go never needs one.
  const where = coordsOf(body)
  const accuracy = where ? cleanAccuracy(body.accuracy_m) : null
  const fix =
    where && accuracy !== null && !(await jumpedTooFar(ctx, fresh, me, { ...where, accuracy_m: accuracy }))
      ? { lat: where.lat, lng: where.lng, accuracy_m: accuracy, at: iso(ctx.now) }
      : undefined
  if (body.down && !fix) return { ok: false, reason: 'no-location' }
  const r = legacyRescue(fresh.rescue)
  const patch = holdPatch(r, ctx.now, body.down)
  // A stale press can't write into a newer rescue: the patch applies only to the one that started at `startedAt`.
  if (patch && !(await ctx.store.patchRescue(game.id, r.startedAt, patch))) return { ok: false, reason: 'not-rescuer' }
  if (fix) await ctx.store.addPosition(game.id, me.id, fix)
  await settleRescue(ctx, fresh, undefined, fix)
  if (fix && (await ctx.store.gameByCode(game.code))?.rescue?.by !== me.id) return { ok: false, reason: 'not-rescuer' }
  const { heldMs, holding } = rescueProgress({ ...r, ...patch }, ctx.now)
  return { ok: true, heldMs, holding }
}

/**
 * The Penjara reel (§2.2): a jailed runner at Penjara pulls once per stay. The server picks the slot (one in ten is
 * free, none once the escape is used) and the phone only animates to it. The pull is spent first, atomically, so a
 * double tap or two phones pull once. A free slot frees the runner like a jailbreak, so a pending final whistle is
 * called off; a black slot changes nothing and posts nothing.
 */
const pullReel: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  if (me.disqualified_at) return { ok: false, reason: 'disqualified' }
  await recordScanLocation(ctx, game, me, body)
  await advance(ctx, game)
  const fresh = (await loadGame(ctx, body)) as Game
  if (fresh.paused_at) return { ok: false, reason: 'paused' }
  if (pkpClosed(fresh)) return { ok: false, reason: 'penjara-closed' }
  if (phaseAt(fresh, ctx.now).phase !== 'chasing') return { ok: false, reason: 'not-chasing' }
  const current = (await ctx.store.players(game.id)).find((p) => p.id === me.id)
  if (!current || current.role !== 'runner' || !current.jailed) return { ok: false, reason: 'not-jailed' }
  if (reelPulledThisStay(current)) return { ok: false, reason: 'already-pulled' }
  // Locked after Mak Kau Hijau: no free slot for anyone, so the pull waits (it isn't spent).
  const lockedMs = penjaraLockLeft(fresh, ctx.now)
  if (lockedMs > 0) return { ok: false, reason: 'penjara-locked', lockedMs }
  // Shut for the first minute after the tag (the pull isn't spent).
  const opensAt = (current.caught_at ? Date.parse(current.caught_at) : 0) + REEL_OPEN_AFTER_MS
  if (ctx.now < opensAt) return { ok: false, reason: 'reel-too-soon', readyInMs: opensAt - ctx.now }
  const positions = await ctx.store.latestPositions(game.id, [iso(ctx.now)])
  if (!atJail(latest(positions[me.id]), game.arena.jail, ctx.now)) return { ok: false, reason: 'too-far-from-jail' }
  if (!(await ctx.store.pullReel(me.id, iso(ctx.now)))) return { ok: false, reason: 'already-pulled' }
  const result = pickReel(ctx.rng, current.freed_once)
  if (result === 'free') {
    try {
      await freeFromPenjara(ctx, [me.id])
      await ctx.store.addEvent({ game_id: game.id, type: 'reel-free', actor_id: me.id, target_id: null, data: { who: who(me) } })
    } catch (e) {
      await ctx.store.releaseReelPull(me.id) // give the pull back
      throw e
    }
    // Someone is free again: no final whistle (advance would call it off too, on the next poll).
    if (fresh.final_whistle_at) await callOffWhistle(ctx, fresh)
  }
  return { ok: true, result }
}

/**
 * Settle (jail design §4b, §4d; owner, 2026-12-01): the jailed Dato Seri holder scans the Penjara code and frees
 * everyone in Penjara, themselves included, with no one-escape rule. The card is spent first, atomically, so a
 * double tap settles once, and given back if the freeing fails. Visible to everyone, without naming the card.
 */
const settle: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  if (me.disqualified_at) return { ok: false, reason: 'disqualified' }
  // Settle from anywhere (owner, 2026-12-11): no Penjara scan, no location.
  await advance(ctx, game)
  const fresh = (await loadGame(ctx, body)) as Game
  if (fresh.paused_at) return { ok: false, reason: 'paused' }
  // PKP: Settle frees nobody either, so Dato Seri is kept, unspent.
  if (pkpClosed(fresh)) return { ok: false, reason: 'penjara-closed' }
  const dato = (await ctx.store.powerUps(game.id)).find(
    (u) => u.player_id === me.id && u.kind === 'dato' && u.used_at === null && !u.taken_at,
  )
  const verdict = judgeSettle({
    phase: phaseAt(fresh, ctx.now).phase,
    holder: me,
    holdsDato: !!dato,
    players: await ctx.store.players(game.id),
    now: ctx.now,
    lockedMs: penjaraLockLeft(fresh, ctx.now),
  })
  if (!verdict.ok) return verdict
  if (!(await ctx.store.markUsed(dato!.id))) return { ok: false, reason: 'already-used' }
  try {
    await freeFromPenjara(ctx, verdict.freedIds)
  } catch (e) {
    await ctx.store.updatePowerUp(dato!.id, { used_at: null }) // give Dato Seri back
    throw e
  }
  await ctx.store.addEvent({ game_id: game.id, type: 'settled', actor_id: me.id, target_id: null, data: await withCounts(ctx.store, game.id, { freed: verdict.freedIds.length, who: me.name }) })
  return verdict
}

/** The browsers' push services: the server only ever sends alerts to these. */
const PUSH_HOSTS = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com']

/**
 * A push subscription from a phone, cut down to what web push needs (the address and its keys). Null unless the
 * address is https on a known push service, so the server never sends requests to an address a player made up.
 */
function cleanSubscription(raw: unknown): PushSubscriptionJSON | null {
  const s = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined
  if (!s || typeof s.endpoint !== 'string' || s.endpoint.length > 2048) return null
  let url: URL
  try {
    url = new URL(s.endpoint)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || !PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) return null
  // web-push re-reads the address with Node's legacy url.parse, which ends a host at characters (';', quotes, '{', '`')
  // that WHATWG URL lets through: only plain hostnames are kept, so both parsers agree on where pushes go.
  if (!/^[a-z0-9.-]+$/.test(url.hostname)) return null
  const key = (v: unknown) => (typeof v === 'string' && v.length <= 256 ? v : undefined)
  const p256dh = key(s.keys?.p256dh)
  const auth = key(s.keys?.auth)
  // The parsed address is stored, never the raw string, so what was checked is what gets sent to.
  return { endpoint: url.href, ...(p256dh && auth ? { keys: { p256dh, auth } } : {}) }
}

const subscribe: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const sub = cleanSubscription(body.subscription)
  if (!body.token) {
    // The organiser: their phone gets SOS and report alerts.
    await requireOrganiser(ctx, game, body)
    if (!sub) throw new ActionError(400, 'Invalid push subscription')
    await ctx.store.updateGame(game.id, { host_push: sub })
    return { ok: true }
  }
  const me = await requirePlayer(ctx, game, body)
  if (!sub) throw new ActionError(400, 'Invalid push subscription')
  await ctx.store.updatePlayers([{ id: me.id, patch: { push: sub } }])
  return { ok: true }
}

const createOrganiserInvite: Action = async (ctx, body) => {
  const organiser = await requireAnyOrganiser(ctx, body)
  let targetOrganiserId: string | null = null
  let name: string
  if (body.organiserId) {
    // A re-link invite: any organiser can send a peer a fresh sign-in link for their own account
    // (true peers, per the design — not restricted to whoever happens to be "the owner").
    const target = await ctx.store.organiserById(str(body.organiserId))
    if (!target || target.removed_at || target.organisation_id !== organiser.organisation_id) throw new ActionError(404, 'Unknown organiser')
    targetOrganiserId = target.id
    name = target.name
  } else {
    name = str(body.name).trim()
    if (name.length < 1 || name.length > 40) throw new ActionError(400, 'Name must be 1–40 characters')
  }
  const inviteToken = newToken()
  await ctx.store.createOrganiserInvite({
    organisation_id: organiser.organisation_id,
    organiser_id: targetOrganiserId,
    name,
    token_hash: hashToken(inviteToken),
    created_at: iso(ctx.now),
    expires_at: iso(ctx.now + ORGANISER_INVITE_TTL_MS),
    redeemed_at: null,
  })
  return { inviteToken }
}

const listOrganisers: Action = async (ctx, body) => {
  const me = await requireAnyOrganiser(ctx, body)
  const organisers = (await ctx.store.organisersOf(me.organisation_id)).map((o) => ({ id: o.id, name: o.name, you: o.id === me.id }))
  return { organisers }
}

/** Takes an organiser out of the organisation. Their games pass to whoever removed them. */
const removeOrganiser: Action = async (ctx, body) => {
  const me = await requireAnyOrganiser(ctx, body)
  const id = str(body.organiserId)
  if (id === me.id) throw new ActionError(400, "You can't remove yourself")
  const target = await ctx.store.organiserById(id)
  if (!target || target.removed_at || target.organisation_id !== me.organisation_id) throw new ActionError(404, 'Unknown organiser')
  if (!(await ctx.store.removeOrganiser(id, me.id, ctx.now))) throw new ActionError(404, 'Unknown organiser')
  return { ok: true }
}

const redeemOrganiserInvite: Action = async (ctx, body) => {
  const inviteToken = str(body.inviteToken)
  if (!inviteToken) throw new ActionError(400, 'Missing invite token')
  const organiserToken = newToken()
  const result = await ctx.store.redeemOrganiserInvite(hashToken(inviteToken), ctx.now, hashToken(organiserToken))
  if (!result.ok) {
    if (result.reason === 'invalid') throw new ActionError(404, 'That invite link is not valid')
    if (result.reason === 'redeemed') throw new ActionError(410, 'That invite link has already been used')
    throw new ActionError(410, 'That invite link has expired')
  }
  const organiser = await ctx.store.organiserBySessionTokenHash(hashToken(organiserToken))
  return { organiserToken, organiserId: organiser!.id, name: organiser!.name }
}

const createMarshalInvite: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  await requireOrganiser(ctx, game, body)
  requireLobby(game, ctx.now)
  const inviteToken = newToken()
  await ctx.store.createMarshalInvite({
    game_id: game.id,
    token_hash: hashToken(inviteToken),
    created_at: iso(ctx.now),
    expires_at: iso(ctx.now + MARSHAL_INVITE_TTL_MS),
    redeemed_at: null,
  })
  return { inviteToken }
}

/**
 * The crew step's JOINED marks: of the invite links the organiser's phone made (at most 20), which have a helper on
 * them. Only the organiser asks, and only about links they hold, so it says nothing about anyone else's.
 */
const crewStatus: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  await requireOrganiser(ctx, game, body)
  const tokens = Array.isArray(body.inviteTokens) ? body.inviteTokens.map(str).filter(Boolean).slice(0, 20) : []
  const byHash = new Map(tokens.map((t) => [hashToken(t), t]))
  const redeemed = await ctx.store.redeemedMarshalInvites(game.id, [...byHash.keys()])
  return { joined: redeemed.map((h) => byHash.get(h)!) }
}

const redeemMarshalInvite: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  if (phaseAt(game, ctx.now).phase !== 'lobby') throw new ActionError(410, 'Game started. That link no longer works.')
  const inviteToken = str(body.inviteToken)
  if (!inviteToken) throw new ActionError(400, 'Missing invite token')
  const name = str(body.name).trim()
  if (name.length < 1 || name.length > 24) throw new ActionError(400, 'Name must be 1–24 characters')
  // One phone, one place in a game: a phone that already joined keeps its player, and the link stays unused for
  // the marshal's own phone. Checked before the invite is claimed.
  if (body.token) {
    const existing = await ctx.store.playerByToken(game.id, hashToken(str(body.token)))
    if (existing && !existing.removed_at) throw new ActionError(409, 'This phone is already in the game. Use another phone.')
  }
  // Before the invite is claimed, so a taken name doesn't use up the link.
  await requireFreeName(ctx, game.id, name)
  const result = await ctx.store.redeemMarshalInvite(hashToken(inviteToken), ctx.now, game.id)
  if (!result.ok) {
    if (result.reason === 'invalid') throw new ActionError(404, 'That invite link is not valid')
    if (result.reason === 'redeemed') throw new ActionError(410, 'That invite link has already been used')
    throw new ActionError(410, 'That invite link has expired')
  }
  const token = newToken()
  const p = await ctx.store.addPlayer({
    game_id: game.id,
    name,
    role: 'marshal',
    tag_id: null,
    accepted_at: iso(ctx.now),
    caught_at: null,
    caught_by: null,
    jailed: false,
    freed_once: false,
    freed_at: null,
    reel_pulled_at: null,
    push: null,
    removed_at: null,
    outside: false,
    left_start: false,
    brief_opened_at: null,
    brief_ready_at: null,
    token_hash: hashToken(token),
  })
  await ctx.store.addEvent({ game_id: game.id, type: 'joined', actor_id: p.id, target_id: null, data: {} })
  return { token, playerId: p.id }
}

/**
 * New phone (fair-play §1.7): a marshal or the organiser makes a one-time link that moves a runner or chaser onto
 * another phone. Any phase but ended. Redeeming it swaps the player's session token, so the old phone stops working.
 */
const createPhoneMove: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const marshal = await requireMarshal(ctx, game, body)
  if (phaseAt(game, ctx.now).phase === 'ended') throw new ActionError(409, 'The game has ended')
  const target = (await ctx.store.players(game.id)).find((p) => p.id === str(body.playerId))
  if (!target || target.removed_at || (target.role !== 'runner' && target.role !== 'chaser')) {
    throw new ActionError(400, 'Pick a player still in the game')
  }
  const inviteToken = newToken()
  await ctx.store.createPhoneMove({
    game_id: game.id,
    player_id: target.id,
    token_hash: hashToken(inviteToken),
    created_at: iso(ctx.now),
    expires_at: iso(ctx.now + PHONE_MOVE_TTL_MS),
    redeemed_at: null,
  })
  await ctx.store.addSafetyRecord({
    game_id: game.id,
    type: 'phone-move',
    player_id: marshal?.id ?? null,
    target_id: target.id,
    lat: null,
    lng: null,
    data: { game_code: game.code, by: await marshalName(ctx, game, body, marshal), target_name: target.name },
  })
  return { inviteToken }
}

const redeemPhoneMove: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const inviteToken = str(body.inviteToken)
  if (!inviteToken) throw new ActionError(400, 'Missing invite token')
  const token = newToken()
  const result = await ctx.store.redeemPhoneMove(hashToken(inviteToken), ctx.now, game.id, hashToken(token))
  if (!result.ok) {
    if (result.reason === 'invalid') throw new ActionError(404, 'That invite link is not valid')
    if (result.reason === 'redeemed') throw new ActionError(410, 'That invite link has already been used')
    throw new ActionError(410, 'That invite link has expired')
  }
  return { token, playerId: result.playerId }
}

const sideOf = (p: Player): 'runner' | 'chaser' => (p.role === 'chaser' ? 'chaser' : 'runner')

/** The card at a given draw number of a side's shared deck. Games started before decks existed have no sets. */
async function deckListOf(ctx: Ctx, game: Game, side: 'runner' | 'chaser'): Promise<PowerUpKind[]> {
  const stored = side === 'runner' ? game.runner_sets : game.chaser_sets
  const sets = stored ?? setsFor(side, (await ctx.store.players(game.id)).filter((p) => p.role === side).length)
  return deckFor(game.settings.mode ?? 'core', side, sets, game.settings.woki === true)
}

/**
 * The cards this side has taken in the current round of its deck: its station cards, newest last, as many as the
 * draws since the round began (`drawn` is the draw number just taken).
 */
async function takenThisRound(ctx: Ctx, gameId: string, side: 'runner' | 'chaser', drawn: number, deckLength: number): Promise<PowerUpKind[]> {
  const inRound = drawn % deckLength
  if (inRound === 0) return []
  const sideIds = new Set((await ctx.store.players(gameId)).filter((p) => p.role === side).map((p) => p.id))
  const sideCards = (await ctx.store.powerUps(gameId)).filter((u) => u.station !== null && sideIds.has(u.player_id))
  return sideCards.slice(-inRound).map((u) => u.kind)
}

/** Abang Grab shows this many cards (power-ups §6.3). Each round of the deck is a full reshuffle, so 3 are always there. */
const GRAB_OFFER = 3

const claim: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  if (me.disqualified_at) return { ok: false, reason: 'disqualified' }
  await recordScanLocation(ctx, game, me, body)
  await advance(ctx, game)
  const fresh = (await loadGame(ctx, body)) as Game
  if (fresh.paused_at) return { ok: false, reason: 'paused' }
  const qr = str(body.qr)
  if (isSlipQr(qr)) return claimSlip(ctx, fresh as GameRow, me, slipTokenFromQr(qr))
  const station = stationFromQr(str(body.qr))
  const positions = await ctx.store.latestPositions(game.id, [iso(ctx.now)])
  const judgedUps = await ctx.store.powerUps(game.id)
  const verdict = judgeClaim({
    phase: phaseAt(fresh, ctx.now).phase,
    me,
    station,
    arena: game.arena,
    myPos: latest(positions[me.id]),
    powerUps: judgedUps,
    pings: await ctx.store.pings(game.id),
    now: ctx.now,
    slots: slotCapacity(fresh.settings.mode),
  })
  if (!verdict.ok) return verdict
  // Banjir Kilat: a station under water is closed (a hidden legendary card under water can still be scanned).
  const spot = station === null ? undefined : game.arena.stations?.[station - 1]
  if (spot && inWater(spot, fresh as Game, ctx.now)) return { ok: false, reason: 'flooded' as const }
  // The deal (playtest batch §2.1): five face-down cards from what this round of the side's deck has left. The
  // draw number is still taken atomically and counts one card per scan; the picked card is the one taken.
  const side = sideOf(me)
  const deck = await deckListOf(ctx, fresh, side)
  const drawn = await ctx.store.drawCard(game.id, side)
  const cards = dealFrom(deck, await takenThisRound(ctx, game.id, side, drawn, deck.length), ctx.rng)
  const auto = Math.min(cards.length - 1, Math.floor(ctx.rng() * cards.length))
  const backs = cards.map((c) => backOf(c, ctx.rng))
  // The row holds a real card until the pick (a Sike resolves to 'sike' then); sealed and out of the hand meanwhile.
  // Always the deck's first real card, so nothing that reads the row can learn what was dealt.
  const provisional = deck.find((k) => k !== 'sike')!
  // Re-checked atomically by the store, so double-taps and simultaneous scans can't both win; and if a card landed in
  // my hand since it was judged (a scan at another station at the same moment), this one is hand-full.
  const claimed = await ctx.store.claimStation(
    { game_id: game.id, player_id: me.id, kind: provisional, station: station!, deal: { cards, backs, auto } },
    STATION_LOCK_MS,
    judgedUps.filter((u) => u.player_id === me.id).length,
  )
  if (!claimed.ok) return claimed
  return { ok: true, deal: { id: claimed.powerUp.id, backs } }
}

/** How long a deal waits for its pick before the server settles it at its own index. */
const DEAL_OPEN_MS = 60_000

/**
 * Settles a deal at `index`: the card goes into the hand (or nothing, for a Sike), the feed says a power-up was
 * picked up, and PKP's twin or a waiting Nasi Lemak KFC apply now, as they used to at the scan. A deal settled
 * already answers with the card it settled on.
 */
async function settleDeal(ctx: Ctx, game: Game, row: PowerUp, index: number): Promise<{ ok: true; kind: PowerUpKind; double?: true }> {
  const cards = row.deal!.cards
  const kind = cards[Math.max(0, Math.min(cards.length - 1, Math.floor(index)))]
  const settled = await ctx.store.resolveDeal(row.id, kind, iso(ctx.now))
  if (!settled) {
    const current = (await ctx.store.powerUps(game.id)).find((u) => u.id === row.id)!
    return { ok: true, kind: current.kind }
  }
  if (kind === 'sike') return { ok: true, kind }
  await ctx.store.addEvent({ game_id: game.id, type: 'powerup', actor_id: row.player_id, target_id: null, data: {} })
  const me = (await ctx.store.players(game.id)).find((p) => p.id === row.player_id)
  // PKP doubles every station card with a twin. It doesn't use up a combo, so a combo-ready player gets two goes
  // and stays combo ready. A card that can't be doubled takes the normal combo path.
  if (pkpClosed(game) && !COMBO_EXCLUDED.includes(kind)) {
    return { ok: true, kind, ...((await ctx.store.addTwin(settled.id)) ? { double: true as const } : {}) }
  }
  return { ok: true, kind, ...(me ? await doubleIfCombo(ctx, me, settled) : {}) }
}

/** The player picks one of their deal's five cards. */
const pickCard: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  const row = (await ctx.store.powerUps(game.id)).find((u) => u.id === str(body.dealId) && u.player_id === me.id && u.station !== null)
  if (!row) return { ok: false, reason: 'no-deal' }
  if (!row.deal) return { ok: true, kind: row.kind }
  return settleDeal(ctx, game, row, Number(body.index) || 0)
}

/**
 * The game's power-ups for a view, after settling this player's own pick if nobody answered it within a minute (at
 * its own index). Only the picker's own refresh settles it, so other requests don't pay a read for it; until then the
 * card stays sealed and out of every hand.
 */
async function ownDealsSettled(ctx: Ctx, game: Game, playerId: string): Promise<PowerUp[]> {
  const all = await ctx.store.powerUps(game.id)
  const due = all.filter((u) => u.deal && u.player_id === playerId && Date.parse(u.claimed_at) + DEAL_OPEN_MS <= ctx.now)
  if (!due.length) return all
  for (const row of due) await settleDeal(ctx, game, row, row.deal!.auto)
  return ctx.store.powerUps(game.id)
}

/**
 * Nasi Lemak KFC (new power-ups §5.2): a card delivered while the player is combo ready arrives with a twin, the
 * second use. A card it can't double (COMBO_EXCLUDED) arrives as normal and leaves the combo ready for the card
 * after. `delivered` must be this player's own just-delivered card: the store doesn't check whose it is.
 */
async function doubleIfCombo(ctx: Ctx, me: Player, delivered: PowerUp): Promise<{ double?: true }> {
  if (COMBO_EXCLUDED.includes(delivered.kind)) return {}
  return (await ctx.store.applyCombo(me.id, delivered.id)) ? { double: true } : {}
}

/** When a Mak Kau Hijau claimed now runs: it starts clear of every check-in window, scheduled or Mat Rempit (§6.3). */
async function hijauRunFor(ctx: Ctx, game: GameRow): Promise<{ startsAt: string; deadline: string }> {
  const windows = [
    ...pingTimes(game, ctx.now),
    ...(await ctx.store.pings(game.id))
      .filter((p) => p.seq >= BONUS_SEQ_BASE && !p.revealed)
      .map((p) => ({ alertAt: Date.parse(p.alert_at), revealAt: Date.parse(p.reveal_at) })),
  ]
  const startsAt = hijauStartsAt(ctx.now, windows)
  return { startsAt: iso(startsAt), deadline: iso(startsAt + HIJAU_MS) }
}

/**
 * Right after a Mak Kau Hijau claim (a Tupperware slip): one that can't finish before the whistle is
 * settled void, and one starting now sends its push with the claim instead of waiting for the next poll.
 */
async function startHijauRun(ctx: Ctx, game: GameRow, run: { startsAt: string }) {
  const startsAt = Date.parse(run.startsAt)
  const endsAt = phaseAt(game, ctx.now).endsAt
  if (endsAt !== null && startsAt + HIJAU_MS > endsAt) {
    // It can't run to its deadline before the whistle: the card is spent and does nothing.
    if (await ctx.store.claimHijauSettle(game.id, iso(ctx.now), null)) {
      await ctx.store.addEvent({ game_id: game.id, type: 'hijau-done', actor_id: null, target_id: null, data: { void: true, jailed: 0, ended: true } })
    }
  } else if (startsAt <= ctx.now) {
    // Starting now: the push goes out with the claim instead of waiting for the next poll.
    const fresh = await ctx.store.gameByCode(game.code)
    if (fresh?.hijau && !fresh.hijau.settledAt) await stepHijau(ctx, fresh)
  }
}

const SLIP_STASH = { dato: 'dato_stash', ring: 'ring_stash', bomoh: 'bomoh_stash', hijau: 'hijau_stash' } as const
const TAKEN = { ok: false, reason: 'taken' } as const

/**
 * Scanning the slip inside a side's Tupperware (Tupperware spec §5.5). One try per player per game: only a wrong slip
 * (unknown, used, another organisation's or dead from another game) uses it, recorded as a `slip-miss` that no feed or
 * alert shows. A real slip of this organisation is bound to this game by any scan, before anything is judged, so a
 * slip taken home unclaimed is dead next time; only a claim uses it up. Then the legendary's own checks (phase, reach,
 * jail, hand, freeze) and its atomic claim, exactly as a hidden card: losing the race answers `taken`. The feed only
 * ever says `Something legendary was found.`
 */
async function claimSlip(ctx: Ctx, game: GameRow, me: Player, token: string | null) {
  const organisationId = (await ctx.store.organiserById(game.organiser_id))?.organisation_id ?? null
  const triedBefore = (await ctx.store.events(game.id)).some((e) => e.type === 'slip-miss' && e.actor_id === me.id)
  // Nothing is bound or used once the try is gone (Review Focus 3).
  if (triedBefore) return { ok: false, reason: 'no-try' } as const
  // A finished or cancelled game binds nothing: the slip stays free for the next game.
  if (game.ended_at || phaseAt(game, ctx.now).phase === 'ended') return { ok: false, reason: 'not-chasing' } as const
  let slip = token ? await ctx.store.slipByToken(token) : null
  if (slip && organisationId && slip.organisation_id === organisationId && !slip.used_at && !slip.bound_game_id) {
    // Two games scanning the same slip at once: the store keeps the first, and the loser sees it as dead here.
    slip = { ...slip, bound_game_id: await ctx.store.bindSlip(slip.id, game.id, iso(ctx.now)) }
  }
  const side = tupperSideOf(me.role)
  // A marshal or a player with no side has nothing to claim; the scan still bound the slip.
  if (!side) return { ok: false, reason: 'cannot-claim' } as const
  // A slip names only its side: with two boxes on that side it claims the one they stand at (the nearest still there).
  const positions = await ctx.store.latestPositions(game.id, [iso(ctx.now)])
  const box = boxFor(game, side, latest(positions[me.id]) ?? null)
  const slipVerdict = judgeSlip({ slip, organisationId: organisationId ?? '', gameId: game.id, side, triedBefore, box })
  if (!slipVerdict.ok) {
    if (slipVerdict.reason === 'wrong') {
      await ctx.store.addEvent({ game_id: game.id, type: 'slip-miss', actor_id: me.id, target_id: null, data: {} })
    }
    return slipVerdict
  }
  const { legendary } = box!
  const stash = game[SLIP_STASH[legendary]]
  const base = { phase: phaseAt(game, ctx.now).phase, me, stash, myPos: latest(positions[me.id]), now: ctx.now }
  const hand = async () => ({ powerUps: await ctx.store.powerUps(game.id), pings: await ctx.store.pings(game.id), slots: slotCapacity(game.settings.mode) })
  const held = legendary === 'dato' || legendary === 'ring' ? await hand() : null
  const verdict =
    legendary === 'dato'
      ? judgeDatoClaim({ ...base, ...held! })
      : legendary === 'ring'
        ? judgeRingClaim({ ...base, ...held! })
        : legendary === 'bomoh'
          ? judgeBomohClaim(base)
          : judgeHijauClaim(base)
  // The box was there a moment ago (judgeSlip), so a judge's no-stash means someone else just took it.
  if (!verdict.ok) return verdict.reason === 'no-stash' ? TAKEN : verdict
  const run = legendary === 'hijau' ? await hijauRunFor(ctx, game) : null
  // Under the same per-player hand lock as station claims (run 2, lead 9): if a card reached my hand since the
  // judging, this claim takes nothing.
  const known = held?.powerUps.filter((u) => u.player_id === me.id).length
  const won =
    legendary === 'dato'
      ? !!(await ctx.store.claimDato(game.id, me.id, known))
      : legendary === 'ring'
        ? !!(await ctx.store.claimRing(game.id, me.id, known))
        : legendary === 'bomoh'
          ? await ctx.store.claimBomoh(game.id, me.id, new Date(ctx.now))
          : await ctx.store.claimHijau(game.id, me.id, run!)
  if (!won) return TAKEN
  // The slip is this side's and bound to this game, whose one box of this side we just won: no other claim can use it.
  await ctx.store.useSlip(slip!.id, me.id, iso(ctx.now))
  await ctx.store.addEvent({ game_id: game.id, type: 'legendary', actor_id: me.id, target_id: null, data: {} })
  if (run) await startHijauRun(ctx, game, run)
  return { ok: true, kind: legendary, slip: true } as const
}

/**
 * A runner taps green during Mak Kau Hijau (§6.3). Judged by server time against the one shared deadline: a tap
 * that lands at or after it is `too-late`. A tap while paused counts as made at the pause (the 20 s is held
 * still, and resume moves the deadline). A repeat tap (a retry on a bad connection) is fine. The tap reveals the
 * runner to the Kejar where they tapped (`tapFix`); a tap with no usable fix still counts.
 */
const touchGreen: Action = async (ctx, body) => {
  const loaded = await loadGame(ctx, body)
  await requirePlayer(ctx, loaded, body)
  await advance(ctx, loaded)
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  const run = game.hijau
  if (!run || ctx.now < Date.parse(run.startsAt)) return { ok: false, reason: 'not-running' }
  if (run.tapped.includes(me.id)) return { ok: true }
  const at = game.paused_at ? Math.min(ctx.now, Date.parse(game.paused_at)) : ctx.now
  if (run.settledAt || at >= Date.parse(run.deadline)) return { ok: false, reason: 'too-late' }
  if (!(run.targets ?? []).includes(me.id) || !hijauTargets([me]).length) return { ok: false, reason: 'not-a-target' }
  if (await ctx.store.tapHijau(game.id, me.id, iso(at), await tapFix(ctx, game, me, body, at))) return { ok: true }
  // Lost to the deadline, or a racing tap of their own already landed.
  const after = (await loadGame(ctx, body)).hijau
  return after?.tapped.includes(me.id) ? { ok: true } : { ok: false, reason: 'too-late' }
}

/**
 * Where a runner tapped green, for the Kejar's map: the fix sent with the tap if it's usable (50 m or better), else
 * their latest stored fix from the 20 s before the tap if that's usable, else none. Stamped with the tap's time, so
 * the next ping reveal after the tap replaces it.
 */
async function tapFix(ctx: Ctx, game: Game, me: Player, body: Body, at: number): Promise<HijauFix | null> {
  const { lat, lng, accuracy_m } = body as { lat?: unknown; lng?: unknown; accuracy_m?: unknown }
  if (typeof lat === 'number' && typeof lng === 'number' && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    const accuracy = cleanAccuracy(accuracy_m)
    if (accuracy !== null && usableFix({ lat, lng, accuracy_m: accuracy, at: iso(at) })) return { lat, lng, at: iso(at) }
  }
  const stored = latest((await ctx.store.latestPositions(game.id, [iso(at)]))[me.id])
  if (!stored || at - Date.parse(stored.at) > HIJAU_FIX_FRESH_MS || !usableFix(stored)) return null
  return { lat: stored.lat, lng: stored.lng, at: iso(at) }
}

/** Adds a sheet of 20 slips (10 per side) to the organisation's stock. Any organiser of the organisation may print more. */
const makeSlipSheet: Action = async (ctx, body) => {
  const organiser = await requireAnyOrganiser(ctx, body)
  await ctx.store.makeSlipSheet(organiser.organisation_id)
  return { ok: true }
}

/**
 * The organisation's slips, `dikejar` first then by number, with each one's state. The tokens are returned on
 * purpose: this is the organiser-only source the printed QR codes come from, and no player or marshal view has it.
 */
const listSlips: Action = async (ctx, body) => {
  const organiser = await requireAnyOrganiser(ctx, body)
  const slips = await ctx.store.slips(organiser.organisation_id)
  return slips
    .map((s) => ({ side: s.side, number: s.number, token: s.token, state: s.used_at ? 'used' : s.bound_game_id ? 'bound' : 'unused' }))
    .sort((a, b) => (a.side === b.side ? a.number - b.number : a.side === 'dikejar' ? -1 : 1))
}

/**
 * The organiser hides a side's Tupperware and saves the spot. It goes into the stash of whichever legendary that side
 * picked at creation, with no card or code: the box is found by walking up to it, not by scanning a printed card.
 * Organiser only, Full mode only, lobby only, and dropping again moves it.
 */
const dropTupperware: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  await requireOrganiser(ctx, game, body)
  if (game.settings.mode !== 'full') throw new ActionError(409, 'Tupperware is in Full mode only')
  requireLobby(game, ctx.now)
  // Each legendary in play has its own box. An older client names only the side: that drops the side's first one.
  const legendary = (LEGENDARY_KINDS as readonly unknown[]).includes(body.legendary)
    ? (body.legendary as LegendaryKind)
    : body.side === 'dikejar' || body.side === 'kejar'
      ? legendariesOn(game, body.side)[0]
      : undefined
  if (body.legendary === undefined && body.side !== 'dikejar' && body.side !== 'kejar') throw new ActionError(400, 'Invalid legendary')
  if (!legendary || !legendariesOn(game, sideOfLegendary(legendary)).includes(legendary)) throw new ActionError(409, "That legendary isn't in this game.")
  const at = coordsOf(body)
  if (!at) throw new ActionError(400, 'Invalid location')
  if (!inPlayArea(at, game.arena)) throw new ActionError(400, 'Drop it inside the play area')
  await writeStash(ctx, game.id, legendary, { lat: at.lat, lng: at.lng, claimedBy: null, claimedAt: null })
  return { ok: true }
}

const usePowerup: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  if (me.disqualified_at) return { ok: false, reason: 'disqualified' }
  await advance(ctx, game)
  const fresh = (await loadGame(ctx, body)) as Game
  if (fresh.paused_at) return { ok: false, reason: 'paused' }
  const { phase, endsAt } = phaseAt(fresh, ctx.now)
  const all = await ctx.store.powerUps(game.id)
  const u = all.find((x) => x.id === str(body.powerupId))
  // A card still waiting for its pick isn't in the hand yet.
  if (!u || u.player_id !== me.id || u.deal) return { ok: false, reason: 'not-yours' }
  // Taken by Toyol or Ah Long (e.g. a Grab with its offer open): the owner is told it was taken.
  if (u.taken_at) return { ok: false, reason: 'taken' }
  if (u.used_at) return { ok: false, reason: 'already-used' }
  if (phase !== 'chasing') return { ok: false, reason: 'not-chasing' }
  if (me.jailed) return { ok: false, reason: 'cannot-use' }
  // A frozen chaser's power-up slot is shut (Cheese Ais): nothing is spent.
  const frozenFor = frozenForMs(me, ctx.now)
  if (frozenFor > 0) return { ok: false, reason: 'frozen', frozenForMs: frozenFor }
  // The same card can't run twice at once (two slots, playtest 2026-11-24): a second Durian, or a doubled card's
  // second use, waits until the first one's effect has finished, so both can't land on one ping. A different card
  // may run beside it. A doubled Durian's twin never gets here: it is switched on with its partner.
  const pings = await ctx.store.pings(game.id)
  if (runningEffects(all, me.id, pings, ctx.now, me).includes(u.kind)) return { ok: false, reason: 'effect-running' }
  // Dato Seri is only ever used through Settle, at Penjara (jail design §4b).
  if (u.kind === 'dato') return { ok: false, reason: 'settle-at-penjara' }
  // Super Ring is never used from the slot: it steps in by itself when its holder would go to Penjara.
  if (u.kind === 'ring') return { ok: false, reason: 'automatic' }
  // A Flare's reveal must land before the whistle.
  if (u.kind === 'flare' && (endsAt ?? 0) - ctx.now < ALERT_LEAD_MS) return { ok: false, reason: 'too-late' }

  // Mat Rempit: one at a time, team-wide, then a 3-minute wait (power-ups §5a). A refusal isn't spent.
  if (u.kind === 'flare') {
    // No new check-in window may open inside Mak Kau Hijau's run (§6.3): refused from its claim until it settles.
    if (fresh.hijau && !fresh.hijau.settledAt) return { ok: false, reason: 'hijau-running' }
    const blocked = flareBlocked(pings, ctx.now)
    if (blocked) return { ok: false, ...blocked }
  }
  if (u.kind === 'grab') {
    // Abang Grab (power-ups §6.3): show the top 3 of this side's deck. Not marked used here: the Grab stays in
    // the slot with its offer until grabPick. The 3 draws are reserved in one atomic step, and a Grab that
    // already has them (re-opened screen, double-tap) gets the same 3 back without drawing again.
    const side = sideOf(me)
    // One card is taken from the deck (the one kept); the offer is drawn from what this round has left.
    const opened = await ctx.store.openGrab(u.id, side, 1)
    if (!opened) return { ok: false, reason: 'already-used' }
    let offer = u.offer ?? opened.offer
    if (!offer) {
      const deck = await deckListOf(ctx, fresh, side)
      const taken = await takenThisRound(ctx, game.id, side, opened.first, deck.length)
      offer = grabOffer(deck, taken, secretSeed(fresh.deck_seed ?? fresh.id, `grab:${u.id}`), GRAB_OFFER)
      await ctx.store.updatePowerUp(u.id, { offer })
    }
    return { ok: true, kind: 'grab', offer }
  }
  // Cheese Ais: the target is checked before the card is spent; a refusal keeps the card.
  let cheeseTarget: Player | undefined
  if (u.kind === 'cheese') {
    cheeseTarget = (await ctx.store.players(game.id)).find((p) => p.id === str(body.targetId))
    const t = cheeseTarget
    if (!t || t.role !== 'chaser' || t.removed_at || t.disqualified_at || frozenForMs(t, ctx.now) > 0) return { ok: false, reason: 'no-target' }
  }
  // Tee And Gee (new power-ups §5.3): the gate goes where the chaser stands now. No fresh fix, no gate, and the
  // card is kept (checked before the card is spent).
  let gateSpot: { lat: number; lng: number } | null = null
  if (u.kind === 'toll') {
    const fix = latest((await ctx.store.latestPositions(game.id, [iso(ctx.now)]))[me.id])
    if (!fix || ctx.now - Date.parse(fix.at) > TOLL_FRESH_MS) return { ok: false, reason: 'no-location' }
    gateSpot = { lat: fix.lat, lng: fix.lng }
  }
  // markUsed is atomic: a double-tap uses the power-up once.
  if (!(await ctx.store.markUsed(u.id))) return { ok: false, reason: 'already-used' }
  if (u.kind === 'combo' && comboReady(all, me.id)) {
    // Nasi Lemak KFC can't double itself (new power-ups §5.2): marks never stack, so this one is spent at once
    // (used and consumed) and the slot frees. The first mark stays for the next delivery.
    await ctx.store.updatePowerUp(u.id, { consumed_at: iso(ctx.now) })
    await ctx.store.addEvent({ game_id: game.id, type: 'used', actor_id: me.id, target_id: null, data: { kind: 'combo' } })
    return { ok: true, kind: 'combo', wasted: true }
  }
  if (u.kind === 'toll' && gateSpot) await ctx.store.updatePowerUp(u.id, { spot: gateSpot })
  if (u.kind === 'shield') {
    // A doubled Durian is one tap (new power-ups §5.2): its other half is switched on too, whichever row was
    // tapped, and arms itself through shieldArmedAt when this one blocks a catch or runs out. A stolen half is skipped.
    const other = all.find((x) => x.id !== u.id && x.player_id === me.id && x.kind === 'shield' && (x.twin_of === u.id || x.id === u.twin_of))
    if (other && other.used_at === null && !other.taken_at) await ctx.store.markUsed(other.id)
  }
  if (u.kind === 'cheese' && cheeseTarget) {
    // Spent first, frozen second (atomic in the store: of two racing runners only one lands); a lost race gives the card back.
    const until = iso(ctx.now + FREEZE_MS)
    let landed: boolean
    try {
      landed = await ctx.store.freezeChaser(cheeseTarget.id, until)
    } catch (e) {
      await ctx.store.updatePowerUp(u.id, { used_at: null })
      throw e
    }
    if (!landed) {
      await ctx.store.updatePowerUp(u.id, { used_at: null })
      return { ok: false, reason: 'no-target' }
    }
    await ctx.store.addEvent({ game_id: game.id, type: 'frozen', actor_id: me.id, target_id: cheeseTarget.id, data: { until } })
    return { ok: true, kind: 'cheese', name: cheeseTarget.name }
  }
  if (u.kind === 'toyol' || u.kind === 'along') {
    // Spent first (so two taps can't both steal), taken second (atomic per card in the store, so two thieves never
    // take the same one); if nothing was there to take, the card goes back unspent (power-ups §6.2).
    let stolen
    try {
      stolen = await ctx.store.stealFrom(game.id, u.kind === 'toyol' ? 'chaser' : 'runner', ctx.rng)
    } catch (e) {
      await ctx.store.updatePowerUp(u.id, { used_at: null })
      throw e
    }
    if (!stolen) {
      await ctx.store.updatePowerUp(u.id, { used_at: null })
      return { ok: false, reason: 'nothing-to-steal' }
    }
    await ctx.store.addEvent({
      game_id: game.id,
      type: 'stolen',
      actor_id: me.id,
      target_id: stolen.stolenFrom,
      data: { kind: u.kind, takenKind: stolen.kind },
    })
    // Only that it worked: whose card it was and what it was stay secret, even from the thief (power-ups §6.2).
    return { ok: true, kind: u.kind }
  }
  if (u.kind === 'flare') {
    // The next surprise-ping number is a claim: if two Mat Rempits land at once, only one gets it.
    const seq = BONUS_SEQ_BASE + pings.filter((p) => p.seq >= BONUS_SEQ_BASE).length
    let added: boolean
    try {
      added = await ctx.store.addBonusPing(game.id, seq, iso(ctx.now), iso(ctx.now + ALERT_LEAD_MS))
    } catch (e) {
      await ctx.store.updatePowerUp(u.id, { used_at: null }) // give the Mat Rempit back
      throw e
    }
    if (!added) {
      await ctx.store.updatePowerUp(u.id, { used_at: null })
      return { ok: false, ...(flareBlocked(await ctx.store.pings(game.id), ctx.now) ?? { reason: 'flare-pending', readyInMs: 0 }) }
    }
  }
  if (u.kind === 'woki') {
    // Opens (or stretches to a full 3 minutes) the crew's channel, and tells every free Dikejar (design 2026-12-01).
    await ctx.store.updateGame(game.id, { woki: wokiAfterUse(fresh, ctx.now) })
    const crew = (await ctx.store.players(game.id)).filter(wokiEligible)
    await pushTo(ctx, crew, { type: 'notice', code: game.code, title: 'Woki Toki on', body: 'Open Kejar to talk.' })
  }
  await ctx.store.addEvent({ game_id: game.id, type: 'used', actor_id: me.id, target_id: null, data: { kind: u.kind } })
  return { ok: true, kind: u.kind }
}

/**
 * Abang Grab, step 2: keep one of the offered cards. `choice` is its index in the offer (0–2). The Grab is done
 * and the kept card takes its place in the slot, sealed (Toyol and Ah Long can't take it) and not switched on.
 */
const grabPick: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  if (me.disqualified_at) return { ok: false, reason: 'disqualified' }
  await advance(ctx, game)
  const fresh = (await loadGame(ctx, body)) as Game
  if (fresh.paused_at) return { ok: false, reason: 'paused' }
  if (phaseAt(fresh, ctx.now).phase !== 'chasing') return { ok: false, reason: 'not-chasing' }
  if (me.jailed) return { ok: false, reason: 'cannot-use' }
  const choice = typeof body.choice === 'number' ? body.choice : NaN
  // Checked and written atomically by the store, so two picks at once deliver one card.
  const picked = await ctx.store.pickGrab(str(body.powerupId), me.id, choice)
  if (!picked.ok) return picked
  // The other two aren't put back: their draw numbers are spent, so they return at the next reshuffle
  // (our stand-in for "the bottom of the deck", power-ups §6.3).
  await ctx.store.addEvent({ game_id: game.id, type: 'powerup', actor_id: me.id, target_id: null, data: {} })
  return { ok: true, kind: picked.powerUp.kind, powerupId: picked.powerUp.id, ...(await doubleIfCombo(ctx, me, picked.powerUp)) }
}

const sos: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  requireRunning(game, ctx.now)
  await recordScanLocation(ctx, game, me, body)
  // A panicked double-tap raises one alert, not several.
  const recent = (await ctx.store.events(game.id)).find(
    (e) => e.type === 'sos' && e.actor_id === me.id && ctx.now - Date.parse(e.at) < SOS_REPEAT_MS,
  )
  if (recent) return { ok: true, repeat: true, sosId: recent.id }
  // Taps landing at the same moment all pass the check above; the cooldown is one atomic step, so only one alerts
  // (security follow-up run 2, lead 7). A loser that can't see the winner's event yet has no id to give.
  if (!(await cooldownFree(ctx, `sos:${me.id}`, SOS_REPEAT_MS))) {
    const winner = (await ctx.store.events(game.id)).find((e) => e.type === 'sos' && e.actor_id === me.id && ctx.now - Date.parse(e.at) < SOS_REPEAT_MS)
    return { ok: true, repeat: true, ...(winner ? { sosId: winner.id } : {}) }
  }
  const where = coordsOf(body)
  const data = { who: who(me), lat: where?.lat ?? null, lng: where?.lng ?? null }
  const e = await ctx.store.addEvent({ game_id: game.id, type: 'sos', actor_id: me.id, target_id: null, data })
  await ctx.store.addSafetyRecord({
    game_id: game.id,
    type: 'sos',
    player_id: me.id,
    target_id: null,
    lat: data.lat,
    lng: data.lng,
    data: { game_code: game.code, name: data.who },
  })
  return { ok: true, notified: await alertMarshals(ctx, game, `SOS from ${data.who}`), sosId: e.id }
}

/** "What's happening?" after an SOS: folds into the marshals' alert, no second push (motion design §6.0). */
/** How many times one SOS's details may be logged. */
const SOS_DETAILS_PER_SOS = 5

const sosDetails: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  const reason = str(body.reason) as SosReason
  if (!Object.hasOwn(SOS_REASON_LABEL, reason)) throw new ActionError(400, 'Pick what is happening')
  const sosId = str(body.sosId)
  const events = await ctx.store.events(game.id)
  const mine = events.find((e) => e.id === sosId && e.type === 'sos' && e.actor_id === me.id)
  if (!mine || ctx.now - Date.parse(mine.at) > SOS_DETAILS_MS) return { ok: false, reason: 'not-yours' }
  let withPlayer: Player | undefined
  if ((reason === 'unsafe' || reason === 'dispute') && str(body.withId)) {
    withPlayer = (await ctx.store.players(game.id)).find((p) => p.id === str(body.withId) && p.id !== me.id)
    if (!withPlayer) throw new ActionError(400, 'Pick another player in this game')
  }
  const withName = withPlayer ? who(withPlayer) : null
  // A repeated tap of the same chip changes nothing: don't write it again.
  const latest = events.filter((e) => e.type === 'sos-details' && e.data.sosId === sosId).at(-1)
  if (latest && latest.data.reason === reason && (latest.target_id ?? null) === (withPlayer?.id ?? null)) return { ok: true }
  // Changing your mind is fine; flipping chips forever must not grow the game's rows (audit run 3, lead 9).
  if (events.filter((e) => e.type === 'sos-details' && e.data.sosId === sosId).length >= SOS_DETAILS_PER_SOS) return { ok: true }
  await ctx.store.addEvent({ game_id: game.id, type: 'sos-details', actor_id: me.id, target_id: withPlayer?.id ?? null, data: { sosId, reason, withName } })
  await ctx.store.addSafetyRecord({
    game_id: game.id,
    type: 'sos',
    player_id: me.id,
    target_id: withPlayer?.id ?? null,
    lat: null,
    lng: null,
    data: { game_code: game.code, follows: sosId, reason, with_name: withName },
  })
  return { ok: true }
}

const REPORT_GAP_MS = 30_000

const report: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  // Unlike other actions, a report stays valid after the game ends (Plan C3 post-game flow) — only the lobby refuses it.
  if (phaseAt(game, ctx.now).phase === 'lobby') throw new ActionError(409, 'The game is not running')
  const reason = str(body.reason) as ReportReason
  if (!Object.hasOwn(REASON_LABEL, reason)) throw new ActionError(400, 'Pick a reason')
  const note = str(body.note).trim()
  if (note.length > NOTE_MAX) throw new ActionError(400, `Keep the note under ${NOTE_MAX} characters`)
  const target = (await ctx.store.players(game.id)).find((p) => p.id === str(body.targetId))
  if (!target || target.id === me.id) throw new ActionError(400, 'Pick another player in this game')
  // One report every 30 s per player, so nobody can flood the marshals' phones (SOS has its own 30 s guard).
  const recent = (await ctx.store.events(game.id)).some((e) => e.type === 'report' && e.actor_id === me.id && ctx.now - Date.parse(e.at) < REPORT_GAP_MS)
  // The check above misses reports landing at the same moment; the cooldown is one atomic step (run 2, lead 7).
  if (recent || !(await cooldownFree(ctx, `report:${me.id}`, REPORT_GAP_MS))) throw new ActionError(429, 'You just reported. Wait a moment.')
  await recordScanLocation(ctx, game, me, body)
  const where = coordsOf(body)
  const data = { name: who(me), targetName: who(target), reason, note, lat: where?.lat ?? null, lng: where?.lng ?? null }
  const e = await ctx.store.addEvent({ game_id: game.id, type: 'report', actor_id: me.id, target_id: target.id, data })
  await ctx.store.addSafetyRecord({
    game_id: game.id,
    type: 'report',
    player_id: me.id,
    target_id: target.id,
    lat: data.lat,
    lng: data.lng,
    data: { game_code: game.code, name: data.name, target_name: data.targetName, reason, note },
  })
  return { ok: true, notified: await alertMarshals(ctx, game, alertsFrom([e])[0].text) }
}

/** "How fun was it?" after the game, 1-5 plus an optional note (Plan C3). Marshal-only reading, in `views.ts`. */
const rate: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  // Post-game only (unlike `report`, which also works mid-game): `ratingsFor` in views.ts relies on this.
  if (phaseAt(game, ctx.now).phase !== 'ended') throw new ActionError(409, 'Rate the game once it has ended')
  const rating = Number(body.rating)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ActionError(400, 'Pick a rating from 1 to 5')
  const note = str(body.note).trim()
  if (note.length > NOTE_MAX) throw new ActionError(400, `Keep the note under ${NOTE_MAX} characters`)
  // One rating per player: the latest replaces the earlier ones (security follow-up run 2, lead 6).
  const e = await ctx.store.addEvent({ game_id: game.id, type: 'rated', actor_id: me.id, target_id: null, data: { name: who(me), rating, note } })
  await ctx.store.dropOlderEvents(game.id, 'rated', me.id, e.at)
  return { ok: true }
}

/** Jom mamak (design 2026-12-12) is open from the game's end for an hour. */
function requireMamakOpen(game: Game, now: number) {
  const { phase, endsAt } = phaseAt(game, now)
  if (phase !== 'ended') throw new ActionError(409, 'Jom mamak opens when the game ends')
  if (endsAt !== null && now > endsAt + MAMAK_WINDOW_MS) throw new ActionError(409, 'Jom mamak has closed')
}

async function mamakOptionsOf(ctx: Ctx, gameId: string): Promise<MamakOption[] | null> {
  const e = (await ctx.store.events(gameId)).find((x) => x.type === 'mamak-options')
  return e ? (e.data.options as MamakOption[]) : null
}

async function mamakLocked(ctx: Ctx, gameId: string): Promise<boolean> {
  return (await ctx.store.events(gameId)).some((x) => x.type === 'mamak-locked')
}

/** One Overpass search per game at a time: phones landing on game over together share it. */
const mamakInFlight = new Map<string, Promise<MamakOption[] | null>>()

/** Searches for the game's mamaks and stores them; null when the search failed, so a later call retries. */
function searchMamaks(ctx: Ctx, game: Game): Promise<MamakOption[] | null> {
  let flight = mamakInFlight.get(game.id)
  if (!flight) {
    flight = (async () => {
      const found = await findMamaks(parkCentre(game.arena.boundary), osmDeps(ctx))
      // Another server process may have stored the options meanwhile: the earliest event wins in the view either way.
      if (found && !(await mamakOptionsOf(ctx, game.id))) {
        await ctx.store.addEvent({ game_id: game.id, type: 'mamak-options', actor_id: null, target_id: null, data: { options: found } })
      }
      return found
    })().finally(() => mamakInFlight.delete(game.id))
    mamakInFlight.set(game.id, flight)
  }
  return flight
}

/** Finds the ballot's mamaks once per game and stores them; a failed search stores nothing, so a later call retries. */
const mamakOptions: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  if (body.organiserToken) await requireOrganiser(ctx, game as GameRow, body)
  else await requirePlayer(ctx, game, body)
  requireMamakOpen(game, ctx.now)
  const have = await mamakOptionsOf(ctx, game.id)
  if (have) return { ok: true, found: have.length }
  // One search a minute per game, across every phone and server process: a failing Overpass isn't asked again by
  // each phone's 20 s poll (audit run 3, lead 7). A search already running here is shared instead.
  if (!mamakInFlight.has(game.id) && !(await cooldownFree(ctx, `mamak-search:${game.id}`, MAMAK_RETRY_MS))) return { ok: false }
  const found = await searchMamaks(ctx, game)
  return found ? { ok: true, found: found.length } : { ok: false }
}

/** A failed search during the game is tried again after this long, so a busy Overpass isn't asked every 10 s. */
const MAMAK_RETRY_MS = 60_000
const mamakTriedAt = new Map<string, number>()

/** The tick searches during the game (playtest 2026-12-13), so game over never waits on Overpass. */
async function prefetchMamaks(ctx: Ctx, games: Game[]) {
  const due: Game[] = []
  for (const game of games) {
    const phase = phaseAt(game, ctx.now).phase
    if (phase !== 'hiding' && phase !== 'chasing') continue
    if (ctx.now - (mamakTriedAt.get(game.id) ?? -Infinity) < MAMAK_RETRY_MS) continue
    if (await mamakOptionsOf(ctx, game.id)) continue
    mamakTriedAt.set(game.id, ctx.now)
    due.push(game)
  }
  // A found list is stored, so its game needs no record of the attempt.
  await Promise.allSettled(due.map(async (g) => (await searchMamaks(ctx, g)) && mamakTriedAt.delete(g.id)))
}

/** A player marks the ballot; their latest vote replaces earlier ones. */
const mamakVote: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  if (me.role !== 'runner' && me.role !== 'chaser' && me.role !== 'marshal') throw new ActionError(403, 'Only players vote')
  requireMamakOpen(game, ctx.now)
  const options = await mamakOptionsOf(ctx, game.id)
  if (!options) throw new ActionError(409, 'Still finding mamaks')
  const option = Number(body.option)
  if (!Number.isInteger(option) || option < 0 || option >= options.length) throw new ActionError(400, 'Pick one of the mamaks')
  if (await mamakLocked(ctx, game.id)) throw new ActionError(409, 'The mamak is already locked')
  const e = await ctx.store.addEvent({ game_id: game.id, type: 'mamak-vote', actor_id: me.id, target_id: null, data: { option } })
  await ctx.store.dropOlderEvents(game.id, 'mamak-vote', me.id, e.at)
  return { ok: true }
}

/** The organiser locks the group's mamak: one of the options, or a pin of their own within 5 km of the park. */
const mamakLock: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  await requireOrganiser(ctx, game as GameRow, body)
  requireMamakOpen(game, ctx.now)
  const centre = parkCentre(game.arena.boundary)
  let place: MamakPlace
  if (body.pin !== undefined) {
    if (!isLatLng(body.pin)) throw new ActionError(400, 'Invalid pin')
    const distM = Math.round(distanceM(centre, body.pin))
    if (distM > MAMAK_PIN_MAX_M) throw new ActionError(400, 'Pick somewhere within 5 km of the park')
    const name = str(body.name).trim().slice(0, MAMAK_NAME_MAX) || 'mamak'
    place = { name, at: { lat: body.pin.lat, lng: body.pin.lng }, distM, allDay: false }
  } else {
    const options = (await mamakOptionsOf(ctx, game.id)) ?? []
    const option = Number(body.option)
    if (!Number.isInteger(option) || option < 0 || option >= options.length) throw new ActionError(400, 'Pick one of the mamaks')
    const o = options[option]
    place = { name: o.name, at: o.at, distM: o.distM, allDay: o.allDay }
  }
  await ctx.store.addEvent({ game_id: game.id, type: 'mamak-locked', actor_id: null, target_id: null, data: { place } })
  return { ok: true }
}

/** "i'm good": the player isn't coming. */
const mamakDecline: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const me = await requirePlayer(ctx, game, body)
  requireMamakOpen(game, ctx.now)
  const e = await ctx.store.addEvent({ game_id: game.id, type: 'mamak-declined', actor_id: me.id, target_id: null, data: {} })
  await ctx.store.dropOlderEvents(game.id, 'mamak-declined', me.id, e.at)
  return { ok: true }
}

/** A marshal taps "I'm going" on an SOS; everyone sees who's responding on the alert. No uniqueness check — a second marshal can still respond. */
const respondToSos: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const marshal = await requireMarshal(ctx, game, body)
  const name = await marshalName(ctx, game, body, marshal)
  await ctx.store.addEvent({
    game_id: game.id,
    type: 'sos-responding',
    actor_id: marshal?.id ?? null,
    target_id: null,
    data: { sosId: eventIdOf(body), name },
  })
  return { ok: true }
}

/** The event types whose closing outcome belongs in `safety_records` (its `type` check allows only these). */
const OUTCOME_RECORD_TYPES: readonly string[] = ['sos', 'report'] satisfies SafetyRecord['type'][]

/**
 * A marshal closes an alert. An SOS must carry an outcome (one of the takeover's chips), recorded on the event
 * and as a safety record; other alerts may close without one. The closer's name goes on the event either way.
 */
const handleAlert: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const marshal = await requireMarshal(ctx, game, body)
  const eventId = eventIdOf(body)
  const outcome = body.outcome === undefined || body.outcome === null ? null : str(body.outcome)
  if (outcome !== null && !Object.hasOwn(SOS_OUTCOME_LABEL, outcome)) throw new ActionError(400, 'Pick what happened')
  const closing = (await ctx.store.events(game.id)).find((e) => e.id === eventId)
  if (closing?.type === 'sos' && outcome === null) throw new ActionError(400, 'Pick what happened before closing an SOS')
  const name = await marshalName(ctx, game, body, marshal)
  await ctx.store.addEvent({
    game_id: game.id,
    type: 'handled',
    actor_id: marshal?.id ?? null,
    target_id: null,
    data: { eventId, name, ...(outcome ? { outcome } : {}) },
  })
  if (outcome && closing && OUTCOME_RECORD_TYPES.includes(closing.type)) {
    await ctx.store.addSafetyRecord({
      game_id: game.id,
      type: closing.type as SafetyRecord['type'],
      player_id: marshal?.id ?? null,
      target_id: null,
      lat: null,
      lng: null,
      data: { game_code: game.code, event_id: eventId, outcome },
    })
  }
  return { ok: true }
}

/**
 * True when undoing `out` takes Hang Hebat's bounty back: it put the wanted runner out and claimed the bounty. The
 * claim is stamped in the same request as the out's event, so that event is at or before `bountyAt`; a later out
 * (caught again after a rescue, a revoked house arrest) came after a real one, and caught is caught (§8.2).
 */
function claimedBounty(game: Game, target: Player, out: GameEvent): boolean {
  const e = game.endgame
  return !!e?.bountyAt && e.wanted === target.id && Date.parse(out.at) <= Date.parse(e.bountyAt)
}

/** A marshal frees an auto-jailed runner after a phone fault, without using their one escape (motion design §5b). */
const undoAutoJail: Action = async (ctx, body) => {
  const loaded = await loadGame(ctx, body)
  const marshal = await requireMarshal(ctx, loaded, body)
  // Bring the game up to date first: a final whistle that ran out with nobody polling has ended the game.
  await advance(ctx, loaded)
  const game = await loadGame(ctx, body)
  // Once the game has ended its result is final (fair-play §1.4: after 60 s the Kejar win is final).
  if (phaseAt(game, ctx.now).phase === 'ended') return { ok: false, reason: 'not-undoable' }
  const eventId = eventIdOf(body)
  const jailing = (await ctx.store.events(game.id)).find((e) => e.id === eventId && e.type === 'auto-jailed')
  const target = jailing && (await ctx.store.players(game.id)).find((p) => p.id === jailing.target_id)
  // Only while they're still in Penjara from this auto-jail: not a chaser's catch, not after a later release.
  const undoable =
    !!target && target.jailed && target.caught_by === null && (!target.freed_at || Date.parse(jailing.at) >= Date.parse(target.freed_at))
  // Atomic, so two marshals tapping at once (or a racing release) free the runner only once.
  if (!undoable || !(await ctx.store.releaseAutoJailed(target.id, iso(ctx.now)))) return { ok: false, reason: 'not-undoable' }
  await ctx.store.addEvent({ game_id: game.id, type: 'auto-jail-undone', actor_id: marshal?.id ?? null, target_id: target.id, data: { eventId } })
  const name = await marshalName(ctx, game, body, marshal)
  await ctx.store.addEvent({ game_id: game.id, type: 'handled', actor_id: marshal?.id ?? null, target_id: null, data: { eventId, name } })
  await ctx.store.addSafetyRecord({
    game_id: game.id,
    type: 'auto-jail-undone',
    player_id: marshal?.id ?? null,
    target_id: target.id,
    lat: null,
    lng: null,
    data: { game_code: game.code, by: marshal?.name ?? 'Organiser', target_name: target.name },
  })
  // The auto-jail never happened, so neither did a bounty it claimed (only the out that claimed it, not a later one).
  if (claimedBounty(game, target, jailing)) await ctx.store.clearBounty(game.id)
  // Someone is free again: no final whistle (advance would call it off too, on the next poll).
  if (game.final_whistle_at) await callOffWhistle(ctx, game)
  return { ok: true }
}

/**
 * Undo kejar (fair-play §1.4): a marshal or the organiser undoes a wrong catch. Only the runner's latest catch,
 * only while it still holds them, and only during the chase (a pending final whistle keeps the chase open). The
 * runner goes back to free without using their one escape, and the catch drops out of awards and stats.
 */
const undoKejar: Action = async (ctx, body) => {
  const loaded = await loadGame(ctx, body)
  const marshal = await requireMarshal(ctx, loaded, body)
  // Bring the game up to date first: a hold that ran out with nobody polling has ended the game, so the Kejar win is final.
  await advance(ctx, loaded)
  const game = await loadGame(ctx, body)
  const eventId = eventIdOf(body)
  const events = await ctx.store.events(game.id)
  const catching = events.find((e) => e.id === eventId && (e.type === 'caught' || (e.type === 'arrested' && e.data.route === 'catch')))
  const target = catching && (await ctx.store.players(game.id)).find((p) => p.id === catching.target_id)
  const chasing = phaseAt(game, ctx.now).phase === 'chasing'
  if (catching?.type === 'arrested') {
    // A catch that fired Super Ring (new power-ups §6.2): ends the live house arrest, lifts that chaser's lock (the
    // reader skips locks whose arrest ended 'undone') and gives the card back, still switched on.
    const a = target?.arrest
    if (!target || !a || !chasing || undoableArrestId(target) !== eventId || !(await ctx.store.endArrest(target.id, a.firedAt))) {
      return { ok: false, reason: 'not-undoable' }
    }
    await ctx.store.updatePowerUp(a.ringId, { used_at: null })
    await ctx.store.addEvent({ game_id: game.id, type: 'arrest-ended', actor_id: marshal?.id ?? null, target_id: target.id, data: { outcome: 'undone', firedAt: a.firedAt } })
  } else {
    const undoable = !!target && chasing && undoableCatchId(target, events) === eventId
    // Atomic, so two marshals tapping at once (or a racing release) free the runner only once.
    if (!undoable || !(await ctx.store.releaseCaught(target.id, catching.actor_id!, iso(ctx.now)))) {
      return { ok: false, reason: 'not-undoable' }
    }
  }
  // An undone house arrest's line names nobody: the feed never said who Super Ring saved.
  const arrest = catching.type === 'arrested' ? { arrest: true } : {}
  await ctx.store.addEvent({ game_id: game.id, type: 'kejar-undone', actor_id: marshal?.id ?? null, target_id: target.id, data: { eventId, who: who(target), ...arrest } })
  const name = await marshalName(ctx, game, body, marshal)
  await ctx.store.addEvent({ game_id: game.id, type: 'handled', actor_id: marshal?.id ?? null, target_id: null, data: { eventId, name } })
  await ctx.store.addSafetyRecord({
    game_id: game.id,
    type: 'kejar-undone',
    player_id: marshal?.id ?? null,
    target_id: target.id,
    lat: null,
    lng: null,
    data: { game_code: game.code, by: marshal?.name ?? 'Organiser', target_name: target.name },
  })
  // The catch never happened, so neither did a bounty it claimed (only the out that claimed it, not a later one).
  if (claimedBounty(game, target, catching)) await ctx.store.clearBounty(game.id)
  await callOffWhistle(ctx, game)
  return { ok: true }
}

/**
 * Hang Hebat's wanted runner was removed (endgame design §8.2): the bounty passes to the next free runner by the
 * same rule as the reveal, with a feed line and a push. With nobody left it is cleared, and the normal rules end the
 * game as today.
 */
async function passBounty(ctx: Ctx, game: Game, removed: Player) {
  const { store, now } = ctx
  const players = await store.players(game.id)
  const next = pickWanted(players, await store.events(game.id), chaseStartOf(game, now)!, removed.id)
  await store.setWanted(game.id, next?.id ?? null)
  if (!next) return
  await store.addEvent({ game_id: game.id, type: 'wanted', actor_id: null, target_id: next.id, data: { who: who(next) } })
  const body = `Hang Hebat: ${next.tag_id !== null ? `#${tag2(next.tag_id)} ` : ''}${next.name} is now wanted.`
  try {
    await pushTo(ctx, players, { type: 'notice', code: game.code, title: 'kejar.', body })
  } catch {
    // The feed line carries it, and every screen shows the new poster from the next poll.
  }
}

/**
 * Add back: a marshal undoes a removal mid-game (a tester who wiped their tab, a mistaken tap). The player comes back
 * as they were, with a one-time rejoin link for their phone, exactly as New phone makes.
 */
const restorePlayer: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const marshal = await requireMarshal(ctx, game, body)
  const target = (await ctx.store.removedPlayers(game.id)).find((p) => p.id === str(body.playerId))
  if (!target) throw new ActionError(400, 'That player is still in the game')
  if (!(await ctx.store.restorePlayer(target.id))) throw new ActionError(400, 'That player is still in the game')
  await ctx.store.addEvent({ game_id: game.id, type: 'restored', actor_id: marshal?.id ?? null, target_id: target.id, data: { name: target.name } })
  const { inviteToken } = (await createPhoneMove(ctx, body)) as { inviteToken: string }
  return { ok: true, inviteToken }
}

const removePlayer: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const marshal = await requireMarshal(ctx, game, body)
  const target = (await ctx.store.players(game.id)).find((p) => p.id === str(body.playerId))
  if (!target || !(await ctx.store.removePlayer(target.id))) return { ok: false }
  // A removed marshal keeps no power: the rejoin links still pending in this game die with them. Links don't record
  // who made them, so all go; another marshal can make a fresh one.
  if (target.role === 'marshal') await ctx.store.expirePhoneMoves(game.id, ctx.now)
  await ctx.store.addEvent({
    game_id: game.id,
    type: 'removed',
    actor_id: marshal?.id ?? null,
    target_id: target.id,
    data: { name: target.name },
  })
  await ctx.store.addSafetyRecord({
    game_id: game.id,
    type: 'removed',
    player_id: marshal?.id ?? null,
    target_id: target.id,
    lat: null,
    lng: null,
    data: { game_code: game.code, by: marshal?.name ?? 'Organiser', target_name: target.name },
  })
  if (hebatLive(game) && !game.endgame!.bountyAt && game.endgame!.wanted === target.id) await passBounty(ctx, game, target)
  // The removed runner may have been the last one still free: the final whistle (fair-play §1.4).
  const phase = phaseAt(game, ctx.now).phase
  if (phase === 'hiding' || phase === 'chasing') await allOutCheck(ctx, game, 'removed')
  return { ok: true }
}

// ---- Saved arenas and park setup (Plan 4b) ----

const isLatLng = (v: unknown): v is LatLng =>
  typeof v === 'object' && v !== null && Number.isFinite((v as LatLng).lat) && Number.isFinite((v as LatLng).lng)
const isRing = (v: unknown): v is LatLng[] => Array.isArray(v) && v.length >= 3 && v.length <= 5_000 && v.every(isLatLng)

/** Checks the shape of a draft sent by the browser; the rules themselves are in arenaFromDraft. */
function asDraft(v: unknown): ArenaDraft {
  const d = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>
  const circle = d.circle as { center?: unknown; radiusM?: unknown } | null | undefined
  const ok =
    typeof d.name === 'string' &&
    (d.source === 'osm' || d.source === 'circle') &&
    (d.osmRef === null || typeof d.osmRef === 'string') &&
    (d.outline === null || isRing(d.outline)) &&
    (circle === null || (typeof circle === 'object' && isLatLng(circle.center) && typeof circle.radiusM === 'number')) &&
    Array.isArray(d.water) && d.water.every(isRing) &&
    Array.isArray(d.toilets) && d.toilets.every(isLatLng) &&
    typeof d.waterChecked === 'boolean' &&
    (d.jail === null || isLatLng(d.jail)) &&
    (d.start === null || isLatLng(d.start)) &&
    Array.isArray(d.stations) && d.stations.every(isLatLng)
  if (!ok) throw new ActionError(400, 'Invalid play area')
  return d as unknown as ArenaDraft
}

function buildArena(draft: ArenaDraft, id: string): Arena {
  try {
    return arenaFromDraft(draft, id)
  } catch (e) {
    throw new ActionError(400, e instanceof Error ? e.message : String(e))
  }
}

async function requireArena(ctx: Ctx, organiser: OrganiserRow, id: unknown): Promise<SavedArenaRow> {
  const row = await ctx.store.arenaById(str(id))
  if (!row || row.organisation_id !== organiser.organisation_id) throw new ActionError(404, 'Arena not found')
  return row
}

function osmDeps(ctx: Ctx) {
  return {
    fetchJson: ctx.fetchJson ?? (async () => Promise.reject(new Error('OpenStreetMap lookups are not available'))),
    cache: {
      get: (key: string) => ctx.store.osmCacheGet(key, OSM_CACHE_MS),
      put: (key: string, body: unknown) => ctx.store.osmCachePut(key, body),
    },
  }
}

const areaHaOf = (a: Arena) => ringAreaHa(a.boundary) - (a.holes ?? []).reduce((sum, h) => sum + ringAreaHa(h), 0)

const searchParks: Action = async (ctx, body) => {
  await requireAnyOrganiser(ctx, body)
  const query = str(body.query).trim()
  if (query.length < 3 || query.length > 80) throw new ActionError(400, 'Type at least 3 letters')
  try {
    return await lookupParks(query, osmDeps(ctx))
  } catch {
    throw new ActionError(502, 'Park search is down. Try again soon.')
  }
}

/** Malaysia and a margin: enough to refuse nonsense without caring about borders. */
const inMalaysia = (c: LatLng) => c.lat >= -1 && c.lat <= 8 && c.lng >= 95 && c.lng <= 121

const nearbyParks: Action = async (ctx, body) => {
  await requireAnyOrganiser(ctx, body)
  if (!isLatLng(body.center) || !inMalaysia(body.center)) throw new ActionError(400, 'Invalid centre')
  const skip = Array.isArray(body.skip) ? body.skip.filter((x): x is string => typeof x === 'string').slice(0, 50) : []
  return { nearby: await lookupNearby(body.center, new Set(skip), osmDeps(ctx)) }
}

const parkFeatures: Action = async (ctx, body) => {
  await requireAnyOrganiser(ctx, body)
  if (!isRing(body.outline)) throw new ActionError(400, 'Invalid park outline')
  return lookupParkFeatures(body.outline, osmDeps(ctx))
}

const saveArena: Action = async (ctx, body) => {
  const organiser = await requireAnyOrganiser(ctx, body)
  const draft = asDraft(body.draft)
  const existing = body.arenaId !== undefined ? await requireArena(ctx, organiser, body.arenaId) : null
  const arena = buildArena(draft, existing?.id ?? 'saved')
  const fields = { name: arena.name, draft, arena, water_checked: draft.waterChecked }
  if (existing) {
    await ctx.store.updateArena(existing.id, fields)
    return { arenaId: existing.id }
  }
  const row = await ctx.store.addArena({ organisation_id: organiser.organisation_id, ...fields })
  return { arenaId: row.id }
}

const listArenas: Action = async (ctx, body) => {
  const organiser = await requireAnyOrganiser(ctx, body)
  const rows = await ctx.store.arenasFor(organiser.organisation_id)
  await wipeExpired(ctx)
  return {
    arenas: rows.map((r) => ({
      id: r.id,
      name: r.name,
      areaHa: areaHaOf(r.arena),
      waterChecked: r.water_checked,
      arena: r.arena,
      /** What the organiser chose, so the park can be edited. */
      draft: r.draft,
      problems: pointProblems(r.arena),
    })),
  }
}

const deleteArena: Action = async (ctx, body) => {
  const organiser = await requireAnyOrganiser(ctx, body)
  const row = await requireArena(ctx, organiser, body.arenaId)
  await ctx.store.deleteArena(row.id)
  return { ok: true }
}

/** Looks for lakes again on a park saved while Overpass was down; says which points now need moving. */
const recheckWater: Action = async (ctx, body) => {
  const organiser = await requireAnyOrganiser(ctx, body)
  const row = await requireArena(ctx, organiser, body.arenaId)
  if (row.draft.source !== 'osm' || !row.draft.outline) {
    if (!row.water_checked) await ctx.store.updateArena(row.id, { water_checked: true })
    return { waterChecked: true, problems: pointProblems(row.arena) }
  }
  const found = await lookupParkFeatures(row.draft.outline, osmDeps(ctx))
  if (!found.waterChecked) return { waterChecked: false, problems: pointProblems(row.arena) }
  const draft: ArenaDraft = { ...row.draft, water: found.water, toilets: found.toilets, waterChecked: true }
  // Rebuild the area without rejecting misplaced points: the organiser moves them afterwards.
  const area = buildPlayArea({ outline: draft.outline, water: draft.water, circle: draft.circle })
  const shape = { boundary: area.boundary, holes: area.holes }
  const arena: Arena = { ...row.arena, ...shape, toilets: draft.toilets.filter((t) => inPlayArea(t, shape)) }
  await ctx.store.updateArena(row.id, { draft, arena, water_checked: true })
  return { waterChecked: true, problems: pointProblems(arena) }
}

const pause: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const marshal = await requireMarshal(ctx, game, body)
  await advance(ctx, game)
  const phase = phaseAt((await loadGame(ctx, body)) as Game, ctx.now).phase
  if (phase !== 'hiding' && phase !== 'chasing') throw new ActionError(409, 'The game is not running')
  if (!(await ctx.store.pauseGame(game.id))) return { ok: false }
  // A pause hangs every phone up: the channel is emptied so a rejoin after resume starts clean (no dead sessions).
  const paused = (await loadGame(ctx, body)) as Game
  for (const id of Object.keys(paused.woki?.members ?? {})) await dropFromWoki(ctx, paused, id)
  await ctx.store.addEvent({ game_id: game.id, type: 'paused', actor_id: marshal?.id ?? null, target_id: null, data: {} })
  return { ok: true }
}

const resume: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body)
  const marshal = await requireMarshal(ctx, game, body)
  if ((await ctx.store.resumeGame(game.id)) === null) return { ok: false }
  // Luar Garisan froze with the pause: a warning given before it must not carry over into the resumed game.
  const warned = (await ctx.store.players(game.id)).filter((p) => p.out_warned_at && !p.disqualified_at)
  if (warned.length > 0) await ctx.store.updatePlayers(warned.map((p) => ({ id: p.id, patch: { out_warned_at: null } })))
  await ctx.store.addEvent({ game_id: game.id, type: 'resumed', actor_id: marshal?.id ?? null, target_id: null, data: {} })
  return { ok: true }
}

/**
 * The organiser ticks an item off the packing list, or marks a card as taped up. Organiser or marshal, lobby only.
 * The yellow card and its place are the organiser's alone. A tick stores the item's label at that moment, so it
 * un-ticks itself if the label changes later. Each write sets or removes just its own key, atomically in the
 * store, so two phones ticking at once never drop each other's ticks.
 */
const setKit: Action = async (ctx, body) => {
  const loaded = await loadGame(ctx, body)
  const marshal = await requireMarshal(ctx, loaded, body)
  requireLobby(loaded, ctx.now)
  const organiser = marshal === null
  const tick = body.tick as { id?: unknown; on?: unknown } | undefined
  const placed = body.placed as { id?: unknown; on?: unknown } | undefined
  if (!tick && !placed) throw new ActionError(400, 'Nothing to save')
  if (!organiser && ((tick && SECRET_PACK_IDS.includes(str(tick.id))) || (placed && SECRET_PLACE_IDS.includes(str(placed.id))))) {
    throw new ActionError(403, 'Organiser only')
  }
  const game: Game = loaded
  // Everything is checked before anything is written.
  const item = tick ? packItems(game).find((x) => x.id === tick.id) : undefined
  const place = placed ? placeItems(game, organiser).find((x) => x.id === placed.id) : undefined
  if (tick && typeof tick.on !== 'boolean') throw new ActionError(400, 'Tick on or off')
  if (tick && !item) throw new ActionError(400, 'Unknown item')
  if (placed && typeof placed.on !== 'boolean') throw new ActionError(400, 'Place on or off')
  if (placed && !place) throw new ActionError(400, 'Unknown place')
  if (tick && item) await ctx.store.setKitKey(game.id, 'ticks', item.id, tick.on ? item.label : null)
  if (placed && place) await ctx.store.setKitKey(game.id, 'placed', place.id, placed.on ? true : null)
  return { ok: true }
}

/**
 * The organiser switches between Core and Full while still in the lobby; never after the start (rules doc §1).
 * Core lifts every box: no stash, and the walk's Tupperware steps are no longer placed. A switch to Full re-picks
 * each side's legendary; there is no box to lift then, as only a Full lobby can drop one and leaving Full lifted it.
 */
const setMode: Action = async (ctx, body) => {
  const loaded = await loadGame(ctx, body)
  await requireOrganiser(ctx, loaded, body)
  requireLobby(loaded, ctx.now)
  // Switching to Full re-picks each side's legendary (new power-ups design §6.1), as Core let go of every card.
  const toFull = body.mode === 'full' && loaded.settings.mode !== 'full'
  const settings = settingsFrom({ ...loaded.settings, mode: body.mode }, toFull ? ctx.rng : undefined)
  await ctx.store.updateGame(loaded.id, { settings })
  if (settings.mode !== 'full') {
    for (const kind of LEGENDARY_KINDS) await liftBox(ctx, loaded, kind)
    return { ok: true }
  }
  return { ok: true }
}

/**
 * The organiser edits the game's settings in the lobby (length, pings, players, legendaries, endgames, Core or Full);
 * never after the start. The planned start keeps its own action. A legendary switched off, or every one when the game
 * goes to Core, lifts its box.
 */
const setSettings: Action = async (ctx, body) => {
  const loaded = await loadGame(ctx, body)
  await requireOrganiser(ctx, loaded, body)
  requireLobby(loaded, ctx.now)
  const given = typeof body.settings === 'object' && body.settings !== null && !Array.isArray(body.settings) ? (body.settings as Record<string, unknown>) : null
  if (!given) throw new ActionError(400, 'Missing settings')
  const { startsAt: _keep, legendarySides: _old, woki: _server, ...patch } = given
  const settings = settingsFrom({ ...loaded.settings, ...patch, startsAt: loaded.settings.startsAt ?? null })
  await ctx.store.updateGame(loaded.id, { settings })
  for (const kind of LEGENDARY_KINDS) {
    if (settings.mode !== 'full' || settings.legendaries[kind] !== 'stash') await liftBox(ctx, loaded, kind)
  }
  return { ok: true }
}

/**
 * The organiser's planned start (home upgrades design): from now up to 24 hours ahead, or null to clear. It only
 * informs the players' home countdown; the organiser still taps start.
 */
const setStartTime: Action = async (ctx, body) => {
  const loaded = await loadGame(ctx, body)
  await requireOrganiser(ctx, loaded, body)
  requireLobby(loaded, ctx.now)
  let startsAt: string | null = null
  if (body.startsAt !== null) {
    const t = typeof body.startsAt === 'string' ? Date.parse(body.startsAt) : NaN
    if (!Number.isFinite(t) || t < ctx.now || t > ctx.now + 24 * 60 * 60_000) throw new ActionError(400, 'Pick a start time in the next 24 hours')
    startsAt = new Date(t).toISOString()
  }
  await ctx.store.updateGame(loaded.id, { settings: settingsFrom({ ...loaded.settings, startsAt }) })
  return { ok: true }
}

/**
 * The organiser calls the game off (cancel design, 2026-11-16): it stops at once with no results, every action but
 * state is refused from then on, and every player still in it is told. A second cancel is harmless.
 */
const cancelGame: Action = async (ctx, body) => {
  const game = await loadGame(ctx, body, { cancelled: 'allow' })
  await requireOrganiser(ctx, game, body)
  if (game.cancelled_at) return { ok: true }
  if (phaseAt(game, ctx.now).phase === 'ended' || !(await ctx.store.cancelGame(game.id, iso(ctx.now)))) {
    throw new ActionError(409, 'The game has already ended')
  }
  const players = (await ctx.store.players(game.id)).filter((p) => !p.removed_at)
  await pushTo(ctx, players, { type: 'alert', code: game.code, text: `The organiser cancelled game ${game.code}.` })
  return { ok: true }
}

/** How far back the tick looks for games still in play: longer than any game runs, hide phase and pauses included. */
export const TICK_LOOKBACK_MS = 12 * 60 * 60_000
/** Games read per page. */
export const TICK_BATCH = 50
/** Pages one tick works through at most, so a tick stays short however many games run at once. */
const TICK_MAX_PAGES = 6

/**
 * The server tick (owner, 2026-12-02): brings every game in play up to date, exactly as a phone's poll would, so
 * pings, check-in judging, auto-jail, the endgame and the final whistle happen on time with every phone asleep.
 * Called by /api/tick on a schedule, never by players (it isn't in `actions`). One game failing doesn't stop the rest.
 */
export async function tick(ctx: Ctx): Promise<{ games: number; failed: number }> {
  // Paused games are left out (nothing is due while paused), and every page of live games is worked through, so no
  // one organiser's games can hold the tick's slots and starve everyone else's (audit run 3, lead 5).
  const codes: string[] = []
  for (let page = 0; page < TICK_MAX_PAGES; page++) {
    const got = await ctx.store.liveGameCodes(iso(ctx.now - TICK_LOOKBACK_MS), TICK_BATCH, page * TICK_BATCH)
    codes.push(...got)
    if (got.length < TICK_BATCH) break
  }
  let failed = 0
  const live: Game[] = []
  for (const code of codes) {
    try {
      const game = await ctx.store.gameByCode(code)
      if (!game || game.ended_at || game.cancelled_at || game.wiped_at) continue
      await advance(ctx, game)
      live.push(game)
    } catch (e) {
      failed++
      console.error('[tick]', code, e)
    }
  }
  // After every game has moved on, so a slow Overpass never holds up the clock.
  if (ctx.fetchJson) await prefetchMamaks(ctx, live)
  await wipeExpired(ctx)
  return { games: codes.length, failed }
}

export const actions = {
  wokiIce,
  wokiJoin,
  wokiPull,
  wokiAnswer,
  shareCard,
  create,
  cancelGame,
  setKit,
  setMode,
  setSettings,
  setStartTime,
  startBriefing,
  briefOpened,
  briefReady,
  join,
  setRoles,
  start,
  linkTag,
  state,
  location,
  catch: catchAction,
  jailbreak,
  rescueHold,
  pullReel,
  settle,
  subscribe,
  claim,
  usePowerup,
  grabPick,
  touchGreen,
  makeSlipSheet,
  listSlips,
  dropTupperware,
  pause,
  resume,
  sos,
  sosDetails,
  report,
  rate,
  mamakOptions,
  mamakVote,
  mamakLock,
  mamakDecline,
  handleAlert,
  respondToSos,
  undoAutoJail,
  undoKejar,
  removePlayer,
  restorePlayer,
  pickCard,
  searchParks,
  nearbyParks,
  parkFeatures,
  saveArena,
  listArenas,
  deleteArena,
  recheckWater,
  createOrganiserInvite,
  redeemOrganiserInvite,
  listOrganisers,
  removeOrganiser,
  createMarshalInvite,
  crewStatus,
  redeemMarshalInvite,
  createPhoneMove,
  redeemPhoneMove,
} satisfies Record<string, Action>

export type ActionName = keyof typeof actions
