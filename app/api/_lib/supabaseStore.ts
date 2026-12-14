import { LUAR_GARISAN_GRACE_MS } from '../../shared/alerts.js'
import type { WokiMember } from '../../shared/woki.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Arrest, Game, GameEvent, HijauFix, HijauRun, Ping, Player, Position, PowerUp, PowerUpKind, RescueRecord, Slip } from '../../shared/types.js'
import { newToken } from './secrets.js'
import type { GameRow, GameStore, MarshalInviteRow, NewPowerUp, NewSavedArena, Organisation, OrganiserInviteRow, OrganiserRow, PhoneMoveRow, PlayerRow, RedeemInviteResult, RedeemMarshalInviteResult, RedeemPhoneMoveResult, SafetyRecord, SavedArenaRow, GrabPick, StationClaim, StolenCard } from './store.js'

const PLAYER_COLUMNS = 'id, game_id, name, role, tag_id, accepted_at, caught_at, caught_by, jailed, freed_once, freed_at, reel_pulled_at, push, removed_at, outside, left_start, out_warned_at, disqualified_at, brief_opened_at, brief_ready_at, frozen_until, arrest, flooded_at, side_quest_at, head_start_until'
const GAME_COLUMNS = 'id, code, arena, settings, started_at, ended_at, winner, paused_at, pauses, final_whistle_at, rescue, five_warned_at, wiped_at, organiser_id, runner_sets, chaser_sets, runner_draws, chaser_draws, deck_seed, dato_stash, bomoh_stash, kit, briefed_at, endgame'

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

/** PostgREST's "no such function" (PGRST202) or Postgres's undefined_function (42883). */
/** Postgres's undefined_column (42703), or PostgREST's schema-cache miss for a column (PGRST204). */
const isMissingColumn = (error: { code?: string } | null) => error?.code === '42703' || error?.code === 'PGRST204'
const isMissingFunction = (error: { code?: string } | null) => error?.code === 'PGRST202' || error?.code === '42883'

let warnedMissingAddPosition = false
let warnedMissingCooldown = false

/** Production store. Uses the secret key; the game tables deny the anon role entirely. */
export class SupabaseStore implements GameStore {
  private db: SupabaseClient
  private clock: () => number

  /** `clock` must be the same clock the game rules use (the request's `now`), not the database's. */
  constructor(db: SupabaseClient, clock: () => number) {
    this.db = db
    this.clock = clock
  }

  private nowIso() {
    return new Date(this.clock()).toISOString()
  }

  async createGame(g: Omit<GameRow, 'id'>): Promise<Game> {
    return check(await this.db.from('games').insert(g).select(GAME_COLUMNS).single()) as Game
  }
  async gameByCode(code: string): Promise<GameRow | null> {
    return check(await this.db.from('games').select('*').eq('code', code).maybeSingle()) as GameRow | null
  }
  async updateGame(id: string, patch: Partial<GameRow>) {
    check(await this.db.from('games').update(patch).eq('id', id))
  }
  async setWokiMember(gameId: string, playerId: string, member: WokiMember | null) {
    const res = await this.db.rpc('woki_swap', { p_game: gameId, p_player: playerId, p_member: member })
    // Before migration 0033 there is no woki_swap: write as before, and report nothing replaced.
    if (isMissingFunction(res.error)) {
      check(await this.db.rpc('woki_member', { p_game: gameId, p_player: playerId, p_member: member }))
      return null
    }
    return (check(res) as WokiMember | null) ?? null
  }
  async addWokiPulled(gameId: string, playerId: string, sessionId: string, mids: string[]) {
    const res = await this.db.rpc('woki_add_pulled', { p_game: gameId, p_player: playerId, p_session: sessionId, p_mids: mids })
    if (!isMissingFunction(res.error)) return check(res) === true
    // Before migration 0033: read, check the session, write (not atomic, but no worse than before).
    const g = check(await this.db.from('games').select('woki').eq('id', gameId).maybeSingle()) as { woki: { members: Record<string, WokiMember> } | null } | null
    const m = g?.woki?.members[playerId]
    if (!m || m.sessionId !== sessionId) return false
    check(await this.db.rpc('woki_member', { p_game: gameId, p_player: playerId, p_member: { ...m, pulled: [...(m.pulled ?? []), ...mids] } }))
    return true
  }
  async setKitKey(gameId: string, group: 'ticks' | 'placed', key: string, value: string | true | null) {
    // One UPDATE in the database, so two phones ticking at once both land.
    check(await this.db.rpc('set_kit_key', { p_game: gameId, p_group: group, p_key: key, p_value: value }))
  }
  async slips(organisationId: string): Promise<Slip[]> {
    return (check(await this.db.from('slips').select('*').eq('organisation_id', organisationId)) ?? []) as Slip[]
  }
  async slipByToken(token: string): Promise<Slip | null> {
    return (check(await this.db.from('slips').select('*').eq('token', token).maybeSingle()) ?? null) as Slip | null
  }
  async makeSlipSheet(organisationId: string): Promise<Slip[]> {
    const have = await this.slips(organisationId)
    const rows = (['dikejar', 'kejar'] as const).flatMap((side) => {
      const top = Math.max(0, ...have.filter((s) => s.side === side).map((s) => s.number))
      return Array.from({ length: 10 }, (_, i) => ({ organisation_id: organisationId, side, number: top + i + 1, token: newToken() }))
    })
    return check(await this.db.from('slips').insert(rows).select('*')) as Slip[]
  }
  async bindSlip(slipId: string, gameId: string, at: string) {
    check(await this.db.from('slips').update({ bound_game_id: gameId, bound_at: at }).eq('id', slipId).is('bound_game_id', null))
    const row = check(await this.db.from('slips').select('bound_game_id').eq('id', slipId).maybeSingle())
    return (row as { bound_game_id: string | null } | null)?.bound_game_id ?? gameId
  }
  async useSlip(slipId: string, playerId: string, at: string) {
    const rows = check(await this.db.from('slips').update({ used_at: at, used_by: playerId }).eq('id', slipId).is('used_at', null).select('id'))
    return (rows ?? []).length > 0
  }
  async setSideQuest(playerId: string, at: string) {
    const rows = check(await this.db.from('players').update({ side_quest_at: at }).eq('id', playerId).is('side_quest_at', null).select('id'))
    return (rows ?? []).length > 0
  }
  async addPlayer(p: Omit<PlayerRow, 'id'>): Promise<Player> {
    return check(await this.db.from('players').insert(p).select(PLAYER_COLUMNS).single()) as Player
  }
  async playerByToken(gameId: string, tokenHash: string): Promise<Player | null> {
    return check(
      await this.db.from('players').select(PLAYER_COLUMNS).eq('game_id', gameId).eq('token_hash', tokenHash).maybeSingle(),
    ) as Player | null
  }
  async players(gameId: string): Promise<Player[]> {
    return check(
      await this.db.from('players').select(PLAYER_COLUMNS).eq('game_id', gameId).is('removed_at', null).order('accepted_at'),
    ) as Player[]
  }
  async updatePlayers(patches: { id: string; patch: Partial<Player> }[]) {
    // All at once: a draw for 40 players is one round trip's wait, not 40.
    const results = await Promise.all(patches.map(({ id, patch }) => this.db.from('players').update(patch).eq('id', id)))
    for (const r of results) check(r)
  }
  async drawCard(gameId: string, side: 'runner' | 'chaser') {
    return check(await this.db.rpc('draw_card', { p_game: gameId, p_side: side })) as number
  }
  async releaseAutoJailed(id: string, atIso: string) {
    return check(await this.db.rpc('release_auto_jailed', { p_player: id, p_at: atIso })) === true
  }
  async releaseCaught(id: string, by: string, atIso: string) {
    return check(await this.db.rpc('release_caught', { p_player: id, p_by: by, p_at: atIso })) === true
  }
  async claimFinalWhistle(gameId: string, atIso: string) {
    return check(await this.db.rpc('claim_final_whistle', { p_game: gameId, p_at: atIso })) === true
  }
  async clearFinalWhistle(gameId: string) {
    check(await this.db.from('games').update({ final_whistle_at: null }).eq('id', gameId))
  }
  async claimFiveWarning(gameId: string, atIso: string) {
    return check(await this.db.rpc('claim_five_warning', { p_game: gameId, p_at: atIso })) === true
  }
  async claimEndgameReveal(gameId: string, atIso: string, wanted: string | null) {
    return check(await this.db.rpc('claim_endgame_reveal', { p_game: gameId, p_at: atIso, p_wanted: wanted })) === true
  }
  async claimBounty(gameId: string, atIso: string) {
    return check(await this.db.rpc('claim_bounty', { p_game: gameId, p_at: atIso })) === true
  }
  async clearBounty(gameId: string) {
    check(await this.db.rpc('clear_bounty', { p_game: gameId }))
  }
  async setWanted(gameId: string, playerId: string | null) {
    check(await this.db.rpc('set_wanted', { p_game: gameId, p_player: playerId }))
  }
  async startRescue(gameId: string, by: string, atIso: string) {
    return check(await this.db.rpc('start_rescue', { p_game: gameId, p_by: by, p_at: atIso })) === true
  }
  async pullReel(playerId: string, atIso: string) {
    return check(await this.db.rpc('pull_reel', { p_player: playerId, p_at: atIso })) === true
  }
  async releaseReelPull(playerId: string) {
    check(await this.db.from('players').update({ reel_pulled_at: null }).eq('id', playerId))
  }
  async endRescue(gameId: string, startedAtIso: string) {
    return check(await this.db.rpc('end_rescue', { p_game: gameId, p_started: startedAtIso })) === true
  }
  async patchRescue(
    gameId: string,
    startedAtIso: string,
    patch: Partial<Pick<RescueRecord, 'heldMs' | 'holdSince' | 'lastBeat' | 'releasedAt'>>,
  ) {
    return check(await this.db.rpc('patch_rescue', { p_game: gameId, p_started: startedAtIso, p_patch: patch })) === true
  }
  async setHeadStart(playerIds: string[], untilIso: string) {
    if (!playerIds.length) return
    check(await this.db.from('players').update({ head_start_until: untilIso }).in('id', playerIds))
  }
  async catchRunner(id: string, by: string | null) {
    const rows = check(
      await this.db
        .from('players')
        .update({ jailed: true, caught_at: this.nowIso(), caught_by: by, out_warned_at: null })
        .eq('id', id)
        .eq('jailed', false)
        .is('disqualified_at', null)
        .select('id'),
    )
    return (rows ?? []).length > 0
  }
  async addPosition(gameId: string, playerId: string, p: Omit<Position, 'at'>, minGapMs?: number, since?: number) {
    if (minGapMs !== undefined) {
      const res = await this.db.rpc('add_position', {
        p_game: gameId,
        p_player: playerId,
        p_lat: p.lat,
        p_lng: p.lng,
        p_accuracy: p.accuracy_m,
        p_at: this.nowIso(),
        p_min_gap_ms: minGapMs,
        p_since: since === undefined ? null : new Date(since).toISOString(),
      })
      // Deployed before 0012 ran: keep storing locations (without the gap) rather than break every game.
      if (!isMissingFunction(res.error)) return check(res) !== false
      if (!warnedMissingAddPosition) {
        warnedMissingAddPosition = true
        console.error('[api/game] add_position missing — run 0012')
      }
    }
    check(await this.db.from('locations').insert({ game_id: gameId, player_id: playerId, ...p, at: this.nowIso() }))
    return true
  }
  async latestPositions(gameId: string, atIsos: string[]) {
    const out: Record<string, Position[]> = {}
    for (const at of [...new Set(atIsos)]) {
      const rows = check(await this.db.rpc('latest_positions', { p_game: gameId, p_at: at })) as
        | (Position & { player_id: string })[]
        | null
      for (const { player_id, ...p } of rows ?? []) {
        const list = (out[player_id] ??= [])
        if (!list.some((x) => x.at === p.at)) list.push(p)
      }
    }
    for (const list of Object.values(out)) list.sort((a, b) => a.at.localeCompare(b.at))
    return out
  }
  async lastPosition(gameId: string, playerId: string): Promise<Position | null> {
    // Index locations_player_at (game_id, player_id, at desc): one row.
    const rows = check(
      await this.db.from('locations').select('lat, lng, accuracy_m, at').eq('game_id', gameId).eq('player_id', playerId).order('at', { ascending: false }).limit(1),
    ) as Position[] | null
    return rows?.[0] ?? null
  }
  async playerPositions(gameId: string, playerId: string, fromIso: string, toIso: string): Promise<Position[]> {
    return check(
      await this.db
        .from('locations')
        .select('lat, lng, accuracy_m, at')
        .eq('game_id', gameId)
        .eq('player_id', playerId)
        .gte('at', fromIso)
        .lte('at', toIso)
        .order('at'),
    ) as Position[]
  }
  async addPings(pings: Ping[]) {
    check(await this.db.from('pings').insert(pings))
  }
  async pings(gameId: string): Promise<Ping[]> {
    return check(await this.db.from('pings').select('*').eq('game_id', gameId).order('seq')) as Ping[]
  }
  async claimPing(gameId: string, seq: number, field: 'alerted' | 'revealed') {
    const rows = check(
      await this.db
        .from('pings')
        .update(field === 'alerted' ? { alerted: true, alert_sent_at: this.nowIso() } : { [field]: true })
        .eq('game_id', gameId)
        .eq('seq', seq)
        .eq(field, false)
        .select('seq'),
    )
    return (rows ?? []).length > 0
  }
  async cancelGame(gameId: string, atIso: string) {
    const rows = check(await this.db.from('games').update({ cancelled_at: atIso, ended_at: atIso }).eq('id', gameId).is('ended_at', null).select('id'))
    return (rows ?? []).length > 0
  }
  async claimEnd(gameId: string, winner: 'runners' | 'chasers') {
    const rows = check(
      await this.db
        .from('games')
        .update({ ended_at: this.nowIso(), winner })
        .eq('id', gameId)
        .is('ended_at', null)
        .select('id'),
    )
    return (rows ?? []).length > 0
  }
  async addEvent(e: Omit<GameEvent, 'id' | 'at'>): Promise<GameEvent> {
    return check(await this.db.from('events').insert({ ...e, at: this.nowIso() }).select('*').single()) as GameEvent
  }
  async dropOlderEvents(gameId: string, type: GameEvent['type'], actorId: string, beforeIso: string) {
    check(await this.db.from('events').delete().eq('game_id', gameId).eq('type', type).eq('actor_id', actorId).lt('at', beforeIso))
  }
  async events(gameId: string): Promise<GameEvent[]> {
    // PostgREST caps a response (1000 rows by default) and would silently drop the newest events, so read in pages.
    // `id` breaks ties between events stamped the same millisecond, keeping the page boundaries stable.
    const PAGE = 1000
    const out: GameEvent[] = []
    for (let from = 0; ; from += PAGE) {
      const rows = check(
        await this.db.from('events').select('*').eq('game_id', gameId).order('at').order('id').range(from, from + PAGE - 1),
      ) as GameEvent[]
      out.push(...rows)
      if (rows.length < PAGE) return out
    }
  }
  async addPowerUp(p: NewPowerUp): Promise<PowerUp> {
    return check(await this.db.from('powerups').insert({ ...p, claimed_at: this.nowIso() }).select('*').single()) as PowerUp
  }
  async powerUps(gameId: string): Promise<PowerUp[]> {
    return check(await this.db.from('powerups').select('*').eq('game_id', gameId).order('claimed_at')) as PowerUp[]
  }
  async updatePowerUp(id: string, patch: Partial<PowerUp>) {
    check(await this.db.from('powerups').update(patch).eq('id', id))
  }
  async claimStation(p: NewPowerUp, lockMs: number, known?: number): Promise<StationClaim> {
    // The database function locks the station (and the player), re-checks, and inserts in one transaction.
    const args = {
      p_game: p.game_id,
      p_player: p.player_id,
      p_station: p.station,
      p_kind: p.kind,
      p_at: this.nowIso(),
      p_lock_ms: lockMs,
      ...(p.deal ? { p_deal: p.deal } : {}),
    }
    const fn = p.deal ? 'claim_station_deal' : 'claim_station'
    let res = await this.db.rpc(fn, p.deal && known !== undefined ? { ...args, p_known: known } : args)
    // Before migration 0028 is applied there is no p_known version: claim as before rather than fail every scan.
    if (res.error?.code === 'PGRST202' && p.deal && known !== undefined) res = await this.db.rpc(fn, args)
    const r = check(res) as { result: string; locked_for_ms: number | null; powerup: PowerUp | null }[]
    const row = r[0]
    if (row?.result === 'ok' && row.powerup) return { ok: true, powerUp: row.powerup }
    if (row?.result === 'locked') return { ok: false, reason: 'locked', lockedForMs: row.locked_for_ms ?? 0 }
    if (row?.result === 'hand-full') return { ok: false, reason: 'hand-full' }
    return { ok: false, reason: 'already-claimed' }
  }
  async resolveDeal(id: string, kind: PowerUpKind, at: string) {
    const patch = { kind, deal: null, sealed: false, ...(kind === 'sike' ? { used_at: at, consumed_at: at } : {}) }
    const rows = check(await this.db.from('powerups').update(patch).eq('id', id).not('deal', 'is', null).select('*')) as PowerUp[] | null
    return rows?.[0] ?? null
  }
  async markUsed(id: string) {
    const rows = check(
      await this.db.from('powerups').update({ used_at: this.nowIso() }).eq('id', id).is('used_at', null).is('taken_at', null).select('id'),
    )
    return (rows ?? []).length > 0
  }
  async stealFrom(gameId: string, side: 'runner' | 'chaser'): Promise<StolenCard | null> {
    // The database function takes a per-game advisory lock (thefts in one game run one at a time), then locks the
    // chosen card row `for update` and re-checks it before marking it taken, so two thieves never take the same one.
    const rows = check(await this.db.rpc('steal_card', { p_game: gameId, p_side: side, p_at: this.nowIso() })) as
      | { id: string; player_id: string; kind: PowerUp['kind'] }[]
      | null
    const row = rows?.[0]
    return row ? { stolenFrom: row.player_id, kind: row.kind, powerupId: row.id } : null
  }
  async openGrab(powerupId: string, side: 'runner' | 'chaser', n: number) {
    // The database function locks the Grab and bumps the side's counter by n in one transaction.
    const rows = check(await this.db.rpc('open_grab', { p_powerup: powerupId, p_side: side, p_n: n })) as
      | { first_draw: number; offer: PowerUpKind[] | null }[]
      | null
    const row = rows?.[0]
    return row ? { first: row.first_draw, offer: row.offer } : null
  }
  async pickGrab(powerupId: string, playerId: string, choice: number): Promise<GrabPick> {
    if (!Number.isInteger(choice)) return { ok: false, reason: 'bad-choice' }
    // The database function locks the Grab, re-checks, marks it used and inserts the sealed card together.
    const rows = check(
      await this.db.rpc('pick_grab', { p_powerup: powerupId, p_player: playerId, p_choice: choice, p_at: this.nowIso() }),
    ) as { result: string; powerup: PowerUp | null }[] | null
    const row = rows?.[0]
    if (row?.result === 'ok' && row.powerup) return { ok: true, powerUp: row.powerup }
    const reason = row?.result
    return { ok: false, reason: reason === 'already-used' || reason === 'taken' || reason === 'no-offer' || reason === 'bad-choice' ? reason : 'not-yours' }
  }
  /**
   * Dato Seri and Super Ring: the database function takes the player's hand lock (with `known`, migration 0031), locks
   * the game row, re-checks the stash is unclaimed, marks it and inserts the card.
   */
  private async claimStash(fn: 'claim_dato' | 'claim_ring', gameId: string, playerId: string, known?: number): Promise<PowerUp | null> {
    const args = { p_game: gameId, p_player: playerId, p_at: this.nowIso() }
    let res = await this.db.rpc(fn, known === undefined ? args : { ...args, p_known: known })
    // Before migration 0031 is applied there is no p_known version: claim as before rather than fail every claim.
    if (isMissingFunction(res.error) && known !== undefined) res = await this.db.rpc(fn, args)
    const rows = check(res) as PowerUp[] | null
    return rows?.[0] ?? null
  }
  async claimDato(gameId: string, playerId: string, known?: number) {
    return this.claimStash('claim_dato', gameId, playerId, known)
  }
  async claimBomoh(gameId: string, playerId: string, at: Date): Promise<boolean> {
    // The database function locks the game row, re-checks the stash is unclaimed, and marks it claimed. True for the winner.
    return check(await this.db.rpc('claim_bomoh', { p_game: gameId, p_player: playerId, p_at: at.toISOString() })) === true
  }
  async claimRing(gameId: string, playerId: string, known?: number) {
    return this.claimStash('claim_ring', gameId, playerId, known)
  }
  async claimHijau(gameId: string, playerId: string, run: Pick<HijauRun, 'startsAt' | 'deadline'>): Promise<boolean> {
    // One function: locks the game row, re-checks the stash, marks it claimed and writes the run together. True for the winner.
    return (
      check(
        await this.db.rpc('claim_hijau', {
          p_game: gameId,
          p_player: playerId,
          p_at: this.nowIso(),
          p_starts: run.startsAt,
          p_deadline: run.deadline,
        }),
      ) === true
    )
  }
  async claimHijauPush(gameId: string, atIso: string, targets: string[]): Promise<boolean> {
    // One conditional update in the database: only a run with no sentAt takes it, with its targets. True for the winner.
    return check(await this.db.rpc('claim_hijau_push', { p_game: gameId, p_at: atIso, p_targets: targets })) === true
  }
  async tapHijau(gameId: string, playerId: string, atIso: string, fix?: HijauFix | null): Promise<boolean> {
    // One conditional update: not settled, before the deadline, and only if this player isn't in the list yet. The
    // tap's spot (if any) goes into hijau.fixes in the same update.
    return check(await this.db.rpc('tap_hijau', { p_game: gameId, p_player: playerId, p_at: atIso, p_fix: fix ?? null })) === true
  }
  async claimHijauSettle(gameId: string, atIso: string, lockedUntilIso: string | null): Promise<HijauRun | null> {
    // One conditional update that sets settledAt and Penjara's lock and returns the run it settled; null if there was
    // none or it had settled already.
    return (
      (check(await this.db.rpc('claim_hijau_settle', { p_game: gameId, p_at: atIso, p_locked_until: lockedUntilIso })) as HijauRun | null) ?? null
    )
  }
  async startArrest(playerId: string, arrest: Arrest): Promise<boolean> {
    // One conditional update: only a runner with no arrest who isn't jailed. True for the winner.
    return check(await this.db.rpc('start_arrest', { p_player: playerId, p_arrest: arrest })) === true
  }
  async updateArrest(playerId: string, patch: Partial<Arrest>): Promise<void> {
    check(await this.db.rpc('update_arrest', { p_player: playerId, p_patch: patch }))
  }
  async endArrest(playerId: string, firedAt: string, opts: { waiting?: boolean } = {}): Promise<boolean> {
    // One conditional update: clears the arrest only if its firedAt still matches (and, with waiting, it hasn't
    // started). True for the winner.
    return check(await this.db.rpc('end_arrest', { p_player: playerId, p_fired_at: firedAt, p_waiting: !!opts.waiting })) === true
  }
  async freezeChaser(chaserId: string, untilIso: string): Promise<boolean> {
    // One conditional update in the database: only a chaser who isn't frozen right now takes it. True for the winner.
    return check(await this.db.rpc('freeze_chaser', { p_player: chaserId, p_until: untilIso, p_at: this.nowIso() })) === true
  }
  /** Both twin functions return the new card as one row, or nothing; this reads that reply. */
  private async twinRpc(fn: 'apply_combo' | 'add_twin', args: Record<string, unknown>): Promise<PowerUp | null> {
    const rows = check(await this.db.rpc(fn, { ...args, p_at: this.nowIso() })) as PowerUp[] | null
    return rows?.[0] ?? null
  }
  async applyCombo(playerId: string, powerUpId: string): Promise<PowerUp | null> {
    // The database function locks the ready combo, consumes it and inserts the twin together.
    return this.twinRpc('apply_combo', { p_player: playerId, p_powerup: powerUpId })
  }
  async addTwin(powerUpId: string): Promise<PowerUp | null> {
    // The same twin without a combo; the database function locks the card so it only ever gets one.
    return this.twinRpc('add_twin', { p_powerup: powerUpId })
  }
  async consumeShield(id: string) {
    const rows = check(
      await this.db.from('powerups').update({ consumed_at: this.nowIso() }).eq('id', id).is('consumed_at', null).select('id'),
    )
    return (rows ?? []).length > 0
  }
  async addBonusPing(gameId: string, seq: number, alertAt: string, revealAt: string) {
    // Two Mat Rempits at once pick the same number; the primary key lets only one in (one at a time, §5a).
    const { error } = await this.db
      .from('pings')
      .insert({ game_id: gameId, seq, alert_at: alertAt, reveal_at: revealAt, alerted: false, revealed: false, alert_sent_at: null })
    if (!error) return true
    if (error.code === '23505') return false
    throw new Error(error.message)
  }
  async pauseGame(gameId: string) {
    const rows = check(
      await this.db
        .from('games')
        .update({ paused_at: this.nowIso() })
        .eq('id', gameId)
        .not('started_at', 'is', null)
        .is('ended_at', null)
        .is('paused_at', null)
        .select('id'),
    )
    return (rows ?? []).length > 0
  }
  async resumeGame(gameId: string) {
    // The database function closes the pause and shifts the pings in one transaction.
    return check(await this.db.rpc('resume_game', { p_game: gameId, p_at: this.nowIso() })) as number | null
  }
  async setBriefedAt(gameId: string, atIso: string) {
    const rows = check(await this.db.from('games').update({ briefed_at: atIso }).eq('id', gameId).is('briefed_at', null).select('id'))
    return (rows ?? []).length > 0
  }
  async markBrief(playerId: string, field: 'brief_opened_at' | 'brief_ready_at', atIso: string) {
    check(await this.db.from('players').update({ [field]: atIso }).eq('id', playerId).is(field, null))
  }
  async setFlag(playerId: string, field: 'outside' | 'left_start', value: boolean) {
    const rows = check(
      await this.db.from('players').update({ [field]: value }).eq('id', playerId).eq(field, !value).select('id'),
    )
    return (rows ?? []).length > 0
  }
  async markOutside(playerId: string, at: string) {
    const r = check(await this.db.rpc('mark_outside', { p_player: playerId, p_at: at, p_grace_ms: LUAR_GARISAN_GRACE_MS }))
    return (r === 'warned' || r === 'disqualified' ? r : 'unchanged') as 'warned' | 'disqualified' | 'unchanged'
  }
  async clearOutWarning(playerId: string) {
    check(await this.db.from('players').update({ out_warned_at: null }).eq('id', playerId).is('disqualified_at', null).not('out_warned_at', 'is', null))
  }
  async removePlayer(id: string) {
    const rows = check(
      await this.db.from('players').update({ removed_at: this.nowIso() }).eq('id', id).is('removed_at', null).select('id'),
    )
    return (rows ?? []).length > 0
  }
  async removedPlayers(gameId: string): Promise<Player[]> {
    return check(await this.db.from('players').select(PLAYER_COLUMNS).eq('game_id', gameId).not('removed_at', 'is', null)) as Player[]
  }
  async restorePlayer(id: string) {
    const rows = check(await this.db.from('players').update({ removed_at: null }).eq('id', id).not('removed_at', 'is', null).select('id'))
    return (rows ?? []).length > 0
  }
  async addSafetyRecord(r: SafetyRecord) {
    check(await this.db.from('safety_records').insert({ ...r, at: this.nowIso() }))
  }
  async wipeGame(id: string) {
    return check(await this.db.rpc('wipe_game', { p_game: id })) === true
  }
  async gamesToWipe(endedBeforeIso: string, createdBeforeIso: string, limit: number) {
    // Quoted: the timestamps' ':' and '.' are reserved in PostgREST's or-filter syntax.
    const rows = check(
      await this.db
        .from('games')
        .select('id')
        .is('wiped_at', null)
        .or(`ended_at.lt."${endedBeforeIso}",and(ended_at.is.null,created_at.lt."${createdBeforeIso}")`)
        .order('created_at')
        .limit(limit),
    ) as { id: string }[] | null
    return (rows ?? []).map((r) => r.id)
  }
  async liveGameCodes(startedAfterIso: string, limit: number, offset = 0) {
    const rows = check(
      await this.db
        .from('games')
        .select('code')
        .gt('started_at', startedAfterIso)
        .is('ended_at', null)
        .is('wiped_at', null)
        .is('paused_at', null)
        .is('cancelled_at', null)
        .order('started_at')
        .order('code')
        .range(offset, offset + limit - 1),
    ) as { code: string }[] | null
    return (rows ?? []).map((r) => r.code)
  }
  async createOrganisation(o: Omit<Organisation, 'id'>): Promise<Organisation> {
    return check(await this.db.from('organisations').insert(o).select('*').single()) as Organisation
  }
  async createOrganiser(o: Omit<OrganiserRow, 'id'>): Promise<OrganiserRow> {
    return check(await this.db.from('organisers').insert(o).select('*').single()) as OrganiserRow
  }
  async organiserBySessionTokenHash(hash: string): Promise<OrganiserRow | null> {
    return check(
      await this.db.from('organisers').select('*').eq('session_token_hash', hash).maybeSingle(),
    ) as OrganiserRow | null
  }
  async organiserById(id: string): Promise<OrganiserRow | null> {
    return check(await this.db.from('organisers').select('*').eq('id', id).maybeSingle()) as OrganiserRow | null
  }
  async organisersOf(organisationId: string): Promise<OrganiserRow[]> {
    const q = () => this.db.from('organisers').select('*').eq('organisation_id', organisationId).order('created_at')
    let res = await q().is('removed_at', null)
    // Before migration 0034 there is no removed_at column, so nobody has been removed yet.
    if (isMissingColumn(res.error)) res = await q()
    return (check(res) as OrganiserRow[] | null) ?? []
  }
  async removeOrganiser(id: string, byId: string, now: number): Promise<boolean> {
    const nowIso = new Date(now).toISOString()
    // One locked step that also checks the remover is still an organiser (migration 0035, ponytail audit 2026-12-14).
    const res = await this.db.rpc('remove_organiser', { p_id: id, p_by: byId, p_now: nowIso })
    if (!isMissingFunction(res.error)) return check(res) === true
    // Before migration 0035: the three writes one after another, as before.
    // First, so their session stops working before anything else changes. Needs migration 0034.
    const marked = check(await this.db.from('organisers').update({ removed_at: nowIso }).eq('id', id).is('removed_at', null).select('id')) as { id: string }[]
    if (!marked.length) return false
    check(await this.db.from('games').update({ organiser_id: byId, host_push: null }).eq('organiser_id', id))
    check(
      await this.db
        .from('organiser_invites')
        .update({ expires_at: nowIso })
        .eq('organiser_id', id)
        .is('redeemed_at', null)
        .gt('expires_at', nowIso),
    )
    return true
  }
  async createOrganiserInvite(inv: Omit<OrganiserInviteRow, 'id'>): Promise<OrganiserInviteRow> {
    return check(await this.db.from('organiser_invites').insert(inv).select('*').single()) as OrganiserInviteRow
  }
  async redeemOrganiserInvite(tokenHash: string, now: number, sessionTokenHash: string): Promise<RedeemInviteResult> {
    const nowIso = new Date(now).toISOString()
    const claimed = check(
      await this.db
        .from('organiser_invites')
        .update({ redeemed_at: nowIso })
        .eq('token_hash', tokenHash)
        .is('redeemed_at', null)
        .gt('expires_at', nowIso)
        .select('*'),
    ) as OrganiserInviteRow[]
    const inv = claimed[0]
    if (!inv) {
      const exists = check(
        await this.db.from('organiser_invites').select('redeemed_at, expires_at').eq('token_hash', tokenHash).maybeSingle(),
      ) as { redeemed_at: string | null; expires_at: string } | null
      if (!exists) return { ok: false, reason: 'invalid' }
      return { ok: false, reason: exists.redeemed_at ? 'redeemed' : 'expired' }
    }
    if (inv.organiser_id) {
      // A re-link for someone since removed brings no one back (before migration 0034 nobody can be removed).
      const relink = () => this.db.from('organisers').update({ session_token_hash: sessionTokenHash, session_created_at: nowIso }).eq('id', inv.organiser_id!)
      let res = await relink().is('removed_at', null).select('id')
      if (isMissingColumn(res.error)) res = await relink().select('id')
      if (!(check(res) as { id: string }[]).length) return { ok: false, reason: 'expired' }
      // The old device's alerts subscription goes with its session.
      check(await this.db.from('games').update({ host_push: null }).eq('organiser_id', inv.organiser_id))
      // So does every other invite still pending in the organisation: re-links and new-organiser invites alike. The old
      // session could have minted any of them, and nothing records which, so none may outlive the re-link.
      check(
        await this.db
          .from('organiser_invites')
          .update({ expires_at: nowIso })
          .eq('organisation_id', inv.organisation_id)
          .is('redeemed_at', null)
          .gt('expires_at', nowIso),
      )
      return { ok: true, organiserId: inv.organiser_id }
    }
    const created = await this.createOrganiser({
      organisation_id: inv.organisation_id,
      name: inv.name,
      created_at: nowIso,
      session_token_hash: sessionTokenHash,
      session_created_at: nowIso,
    })
    return { ok: true, organiserId: created.id }
  }
  async createMarshalInvite(inv: Omit<MarshalInviteRow, 'id'>): Promise<MarshalInviteRow> {
    return check(await this.db.from('marshal_invites').insert(inv).select('*').single()) as MarshalInviteRow
  }
  async redeemedMarshalInvites(gameId: string, tokenHashes: string[]): Promise<string[]> {
    if (tokenHashes.length === 0) return []
    const rows = check(
      await this.db.from('marshal_invites').select('token_hash').eq('game_id', gameId).in('token_hash', tokenHashes).not('redeemed_at', 'is', null),
    ) as { token_hash: string }[] | null
    return (rows ?? []).map((r) => r.token_hash)
  }
  async redeemMarshalInvite(tokenHash: string, now: number, gameId: string): Promise<RedeemMarshalInviteResult> {
    const nowIso = new Date(now).toISOString()
    const claimed = check(
      await this.db
        .from('marshal_invites')
        .update({ redeemed_at: nowIso })
        .eq('token_hash', tokenHash)
        .eq('game_id', gameId)
        .is('redeemed_at', null)
        .gt('expires_at', nowIso)
        .select('game_id'),
    ) as { game_id: string }[]
    if (claimed[0]) return { ok: true, gameId: claimed[0].game_id }
    const exists = check(
      await this.db
        .from('marshal_invites')
        .select('redeemed_at, expires_at')
        .eq('token_hash', tokenHash)
        .eq('game_id', gameId)
        .maybeSingle(),
    ) as { redeemed_at: string | null; expires_at: string } | null
    if (!exists) return { ok: false, reason: 'invalid' }
    return { ok: false, reason: exists.redeemed_at ? 'redeemed' : 'expired' }
  }
  async expirePhoneMoves(gameId: string, nowMs: number): Promise<void> {
    const nowIso = new Date(nowMs).toISOString()
    check(await this.db.from('phone_moves').update({ expires_at: nowIso }).eq('game_id', gameId).is('redeemed_at', null).gt('expires_at', nowIso))
  }
  async createPhoneMove(row: Omit<PhoneMoveRow, 'id'>): Promise<void> {
    check(await this.db.from('phone_moves').insert(row))
  }
  async redeemPhoneMove(tokenHash: string, nowMs: number, gameId: string, newTokenHash: string): Promise<RedeemPhoneMoveResult> {
    const rows = check(
      await this.db.rpc('redeem_phone_move', {
        p_token_hash: tokenHash,
        p_now: new Date(nowMs).toISOString(),
        p_game: gameId,
        p_new_token_hash: newTokenHash,
      }),
    ) as { out_player: string | null; out_reason: 'invalid' | 'redeemed' | 'expired' | null }[]
    const r = rows[0]
    if (r?.out_player) return { ok: true, playerId: r.out_player }
    return { ok: false, reason: r?.out_reason ?? 'invalid' }
  }
  async addArena(r: NewSavedArena): Promise<SavedArenaRow> {
    const at = this.nowIso()
    return check(await this.db.from('arenas').insert({ ...r, created_at: at, updated_at: at }).select('*').single()) as SavedArenaRow
  }
  async updateArena(id: string, patch: Partial<Pick<SavedArenaRow, 'name' | 'draft' | 'arena' | 'water_checked'>>) {
    check(await this.db.from('arenas').update({ ...patch, updated_at: this.nowIso() }).eq('id', id))
  }
  async arenaById(id: string): Promise<SavedArenaRow | null> {
    // Arena ids are uuids; anything else can't exist (and Postgres would reject it with a 500).
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
    return check(await this.db.from('arenas').select('*').eq('id', id).maybeSingle()) as SavedArenaRow | null
  }
  async arenasFor(organisationId: string): Promise<SavedArenaRow[]> {
    return check(
      await this.db.from('arenas').select('*').eq('organisation_id', organisationId).order('updated_at', { ascending: false }),
    ) as SavedArenaRow[]
  }
  async deleteArena(id: string) {
    check(await this.db.from('arenas').delete().eq('id', id))
  }
  async osmCacheGet(key: string, maxAgeMs: number): Promise<unknown | null> {
    const row = check(await this.db.from('osm_cache').select('body, fetched_at').eq('key', key).maybeSingle()) as
      | { body: unknown; fetched_at: string }
      | null
    return row && this.clock() - Date.parse(row.fetched_at) < maxAgeMs ? row.body : null
  }
  async osmCachePut(key: string, body: unknown) {
    check(await this.db.from('osm_cache').upsert({ key, body, fetched_at: this.nowIso() }, { onConflict: 'key' }))
  }
  async hitRateLimit(key: string, windowMs: number, limit: number) {
    return check(await this.db.rpc('hit_rate_limit', { p_key: key, p_window_ms: windowMs, p_limit: limit })) !== false
  }
  async takeCooldown(key: string, ms: number) {
    const res = await this.db.rpc('take_cooldown', { p_key: key, p_at: this.nowIso(), p_ms: ms })
    // Before migration 0031 is applied: every key is free, as it was before the cooldowns existed.
    if (isMissingFunction(res.error)) {
      if (!warnedMissingCooldown) console.warn('[store] take_cooldown is missing: run migration 0031')
      warnedMissingCooldown = true
      return true
    }
    return check(res) !== false
  }
}
