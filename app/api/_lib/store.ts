import { LUAR_GARISAN_GRACE_MS } from '../../shared/alerts.js'
import type { WokiMember } from '../../shared/woki.js'
import type { ArenaDraft } from '../../shared/arenaDraft.js'
import type { Arena, Arrest, Game, GameEvent, HijauFix, HijauRun, Ping, Player, Position, PowerUp, PowerUpKind, RescueRecord, Slip } from '../../shared/types.js'
import { newToken } from './secrets.js'

export type GameRow = Game & { organiser_id: string; host_push?: PushSubscriptionJSON | null }
export type PlayerRow = Player & { token_hash: string }

/**
 * Event `data` keys that can hold a player's name, free text or a position (fair-play §1.8). A game's wipe
 * removes them from every event; the SQL `wipe_game` lists the same keys, and a test checks the two agree.
 */
export const WIPE_EVENT_KEYS = ['who', 'chaser', 'name', 'by', 'target_name', 'targetName', 'withName', 'with_name', 'text', 'note', 'lat', 'lng'] as const

/** The placeholder a wiped player is renamed to, numbered by join order within their role. */
export const WIPE_PLACEHOLDER: Record<string, string> = { runner: 'Dikejar', chaser: 'Kejar', marshal: 'Marshal' }

export interface Organisation {
  id: string
  name: string
  created_at: string
}

export interface OrganiserRow {
  id: string
  organisation_id: string
  name: string
  created_at: string
  session_token_hash: string
  session_created_at: string
  /** Set once another organiser removed them (migration 0034); they can no longer sign in. */
  removed_at?: string | null
}

export interface OrganiserInviteRow {
  id: string
  organisation_id: string
  /** Set = a re-link invite for this existing organiser. Null = invite for a brand new organiser. */
  organiser_id: string | null
  name: string
  token_hash: string
  created_at: string
  expires_at: string
  redeemed_at: string | null
}

export interface MarshalInviteRow {
  id: string
  game_id: string
  token_hash: string
  created_at: string
  expires_at: string
  redeemed_at: string | null
}

export interface PhoneMoveRow {
  id: string
  game_id: string
  player_id: string
  token_hash: string
  created_at: string
  expires_at: string
  redeemed_at: string | null
}

export type RedeemPhoneMoveResult = { ok: true; playerId: string } | { ok: false; reason: 'invalid' | 'redeemed' | 'expired' }

export type RedeemInviteResult = { ok: true; organiserId: string } | { ok: false; reason: 'invalid' | 'expired' | 'redeemed' }
export type RedeemMarshalInviteResult = { ok: true; gameId: string } | { ok: false; reason: 'invalid' | 'expired' | 'redeemed' }

/** Everything the game actions need from the database. */
export interface GameStore {
  createGame(g: Omit<GameRow, 'id'>): Promise<Game>
  gameByCode(code: string): Promise<GameRow | null>
  updateGame(id: string, patch: Partial<GameRow>): Promise<void>
  /**
   * The packing list: atomically sets one key of `kit.ticks` or `kit.placed` (a label, or true), or removes it
   * (null), leaving every other key as it is, so two phones ticking at once never drop each other's ticks.
   */
  setKitKey(gameId: string, group: 'ticks' | 'placed', key: string, value: string | true | null): Promise<void>
  /** Woki Toki: one player joins (member) or leaves (null) the open channel in one atomic step, and gets back the
   *  record it replaced. Nothing when it's closed. */
  setWokiMember(gameId: string, playerId: string, member: WokiMember | null): Promise<WokiMember | null>
  /** Adds pulled track mids to a member, only while their record still names `sessionId`. True if it did. */
  addWokiPulled(gameId: string, playerId: string, sessionId: string, mids: string[]): Promise<boolean>
  /** Every Tupperware slip the organisation has printed. */
  slips(organisationId: string): Promise<Slip[]>
  /** The slip with this token, from any organisation (the caller checks `organisation_id`). */
  slipByToken(token: string): Promise<Slip | null>
  /** Makes a new sheet: 10 slips for Dikejar and 10 for Kejar, numbers continuing from each side's highest. */
  makeSlipSheet(organisationId: string): Promise<Slip[]>
  /** Binds the slip to a game only if it has none yet; returns the game it is bound to after the call. */
  bindSlip(slipId: string, gameId: string, at: string): Promise<string>
  /** Marks the slip used only if it wasn't; true for the caller that did it. */
  useSlip(slipId: string, playerId: string, at: string): Promise<boolean>
  /** Spends the player's one side-quest try only if it wasn't spent; true when newly set. */
  setSideQuest(playerId: string, at: string): Promise<boolean>
  addPlayer(p: Omit<PlayerRow, 'id'>): Promise<Player>
  /** Includes removed players, so their page can tell them they were removed. */
  playerByToken(gameId: string, tokenHash: string): Promise<Player | null>
  /** Everyone still in the game (removed players are left out). */
  players(gameId: string): Promise<Player[]>
  updatePlayers(patches: { id: string; patch: Partial<Player> }[]): Promise<void>
  /** Marks a runner caught only if they are not already jailed; true for the first caller. */
  catchRunner(id: string, by: string | null): Promise<boolean>
  /** Atomically counts one more draw from a side's deck; returns the draw number (0 for the first). */
  drawCard(gameId: string, side: 'runner' | 'chaser'): Promise<number>
  /** Frees an auto-jailed runner (jailed, no chaser) only if still in that state; true for the first caller. */
  releaseAutoJailed(id: string, atIso: string): Promise<boolean>
  /**
   * Undo kejar (fair-play §1.4): frees a runner only while still jailed by chaser `by`, setting `freed_at` (which
   * restarts their check-in count) and leaving `freed_once` alone. True for the first caller.
   */
  releaseCaught(id: string, by: string, atIso: string): Promise<boolean>
  /** Starts the final whistle only if none is pending and the game hasn't ended; true for the first caller. */
  claimFinalWhistle(gameId: string, atIso: string): Promise<boolean>
  /** Sets `five_warned_at` only if it is still null and the game hasn't ended; true for the first caller (rules §2.7). */
  claimFiveWarning(gameId: string, atIso: string): Promise<boolean>
  /**
   * The endgame's reveal: sets `endgame.revealedAt` and `endgame.wanted` only if an endgame exists, it isn't revealed
   * yet and the game hasn't ended; true for the first caller.
   */
  claimEndgameReveal(gameId: string, atIso: string, wanted: string | null): Promise<boolean>
  /** Starts Hang Hebat's bounty hold: sets `endgame.bountyAt` only if it is null and the game hasn't ended; true for the first caller. */
  claimBounty(gameId: string, atIso: string): Promise<boolean>
  /** Takes the hold back (`endgame.bountyAt` to null). */
  clearBounty(gameId: string): Promise<void>
  /** Names the wanted runner in `endgame.wanted` (null clears it). */
  setWanted(gameId: string, playerId: string | null): Promise<void>
  /** Sets `briefed_at` only if it is still null; true for the first caller (how to play). */
  setBriefedAt(gameId: string, atIso: string): Promise<boolean>
  /** Sets one of a player's briefing times only if it is still null. */
  markBrief(playerId: string, field: 'brief_opened_at' | 'brief_ready_at', atIso: string): Promise<void>
  /** Calls off a pending final whistle (someone is free again). */
  clearFinalWhistle(gameId: string): Promise<void>
  /**
   * Starts the held-key rescue (rules §9a) as `{ by, startedAt, heldMs: 0, holdSince: null, lastBeat: null,
   * releasedAt: startedAt }` (nobody's thumb is down yet, so the 5 s reset window runs from the scan), only if none
   * is live and the game hasn't ended. True for the first caller.
   */
  startRescue(gameId: string, by: string, atIso: string): Promise<boolean>
  /**
   * Spends a jailed runner's one reel pull for this stay: sets `reel_pulled_at` only if they are jailed and haven't
   * pulled since they were last caught. True for the first caller.
   */
  pullReel(playerId: string, atIso: string): Promise<boolean>
  /** Gives a spent reel pull back (the free result failed to land). */
  releaseReelPull(playerId: string): Promise<void>
  /** Clears the live rescue only if it is still the one that started at `startedAtIso`. True for the first caller. */
  endRescue(gameId: string, startedAtIso: string): Promise<boolean>
  /**
   * Updates the live rescue's hold fields only while it is still the one that started at `startedAtIso` (atomic, so a
   * stale phone can't write into a newer rescue). True if it applied.
   */
  patchRescue(
    gameId: string,
    startedAtIso: string,
    patch: Partial<Pick<RescueRecord, 'heldMs' | 'holdSince' | 'lastBeat' | 'releasedAt'>>,
  ): Promise<boolean>
  /** Gives the freed runners their head start: sets `head_start_until` on each (a freed runner's 10 s of safety). */
  setHeadStart(playerIds: string[], untilIso: string): Promise<void>
  /**
   * With `minGapMs`, writes nothing and returns false when the player already has a fix newer than that.
   * With `since` (ms) too, only fixes at or after `since` count against the gap, so the first fix inside an
   * open check-in window always lands.
   */
  addPosition(gameId: string, playerId: string, p: Omit<Position, 'at'>, minGapMs?: number, since?: number): Promise<boolean>
  /**
   * Each player's latest position at or before each of the given times (deduplicated, ascending).
   * Bounded by players × times, so it stays small however long the game runs.
   */
  latestPositions(gameId: string, atIsos: string[]): Promise<Record<string, Position[]>>
  /** One player's fixes from `fromIso` to `toIso` inclusive, oldest first. Keep the window short (Super Ring's release). */
  playerPositions(gameId: string, playerId: string, fromIso: string, toIso: string): Promise<Position[]>
  /** One player's newest stored fix, or null. */
  lastPosition(gameId: string, playerId: string): Promise<Position | null>
  addPings(pings: Ping[]): Promise<void>
  pings(gameId: string): Promise<Ping[]>
  /** Sets the flag only if it was false; true for the first caller. */
  claimPing(gameId: string, seq: number, field: 'alerted' | 'revealed'): Promise<boolean>
  /** Ends the game only if it has not ended; true for the first caller. */
  claimEnd(gameId: string, winner: 'runners' | 'chasers'): Promise<boolean>
  /** Cancels a game that hasn't ended: sets `cancelled_at` and `ended_at` to `atIso`. True iff this call did it. */
  cancelGame(gameId: string, atIso: string): Promise<boolean>
  addEvent(e: Omit<GameEvent, 'id' | 'at'>): Promise<GameEvent>
  events(gameId: string): Promise<GameEvent[]>
  /** Deletes this player's events of this type stamped before `beforeIso` (a newer rating replaces the older ones). */
  dropOlderEvents(gameId: string, type: GameEvent['type'], actorId: string, beforeIso: string): Promise<void>
  /** claimed_at = the store's clock. */
  addPowerUp(p: NewPowerUp): Promise<PowerUp>
  powerUps(gameId: string): Promise<PowerUp[]>
  updatePowerUp(id: string, patch: Partial<PowerUp>): Promise<void>
  /**
   * Atomically claims a station: refuses if this player already claimed it, or anyone claimed it
   * less than `lockMs` ago. Otherwise stores the power-up (claimed_at = store clock).
   */
  /** `known`: how many power-up rows the claim was judged with for this player; if that changed since, 'hand-full'. */
  claimStation(p: NewPowerUp, lockMs: number, known?: number): Promise<StationClaim>
  /**
   * Settles an open pick, once: sets the card's kind, clears the deal and unseals it (a Sike is used and spent at once).
   * Null when the deal is already settled.
   */
  resolveDeal(id: string, kind: PowerUpKind, at: string): Promise<PowerUp | null>
  /** Marks a power-up used only if it wasn't already; true for the first caller. */
  markUsed(id: string): Promise<boolean>
  /**
   * Toyol / Ah Long (power-ups §6.2): atomically picks a random eligible player on `side` (Ah Long's
   * runners must be free, not jailed), then a random card of theirs, and marks it taken (`taken_at`).
   * Eligible cards are unused, unconsumed, untaken, unsealed and not Dato Seri. Null if nothing qualifies.
   * `rng` is for the in-memory store only; Postgres uses random().
   */
  stealFrom(gameId: string, side: 'runner' | 'chaser', rng?: () => number): Promise<StolenCard | null>
  /**
   * Abang Grab, on use (power-ups §6.3): atomically, if the Grab is still held (unused, untaken), reserves
   * the next `n` draw numbers of `side`'s deck in one step and remembers the first on the Grab. A Grab that
   * already reserved its draws returns the same first number (and its stored offer) without drawing again.
   * Null if the Grab is gone.
   */
  openGrab(powerupId: string, side: 'runner' | 'chaser', n: number): Promise<{ first: number; offer: PowerUpKind[] | null } | null>
  /**
   * Abang Grab, on pick: atomically checks the Grab is this player's, still held and has an offer, marks it
   * used and adds the chosen card (offer[choice]) to the player's slot, sealed, with no station.
   */
  pickGrab(powerupId: string, playerId: string, choice: number): Promise<GrabPick>
  /**
   * Dato Seri's hidden stash (jail design §4b): atomically, if the game has a stash nobody has claimed, marks
   * it claimed by this player (claimedAt = store clock) and gives them the 'dato' card, with no station.
   * Null if there's no stash or someone got there first, or if `known` is given and the player's power-up row count
   * is no longer `known` (another claim got into their hand since this one was judged).
   */
  claimDato(gameId: string, playerId: string, known?: number): Promise<PowerUp | null>
  /**
   * Claims Bomoh's dropped stash for a player, stamping it claimed at `at`. Returns true only for the one caller
   * who wins; no powerups row is inserted, since Bomoh activates on claim. False if nothing was dropped or it's
   * already claimed.
   */
  claimBomoh(gameId: string, playerId: string, at: Date): Promise<boolean>
  /** Super Ring's hidden stash: mirrors `claimDato`, but the card kind is 'ring'. Null if nothing was dropped or it's claimed. */
  claimRing(gameId: string, playerId: string, known?: number): Promise<PowerUp | null>
  /**
   * Mak Kau Hijau: atomically, if the green stash is dropped and unclaimed, marks it claimed by this player and
   * writes `games.hijau` (nothing sent or settled yet, nobody tapped). True only for the one caller who wins.
   */
  claimHijau(gameId: string, playerId: string, run: Pick<HijauRun, 'startsAt' | 'deadline'>): Promise<boolean>
  /** Sets `hijau.sentAt` and `hijau.targets` (who the push goes to) together, once; true for the first caller. */
  claimHijauPush(gameId: string, atIso: string, targets: string[]): Promise<boolean>
  /**
   * Adds the player to `hijau.tapped` only if the run hasn't settled, `atIso` is before the deadline and they aren't in
   * it yet, keeping `fix` (where they tapped) in `hijau.fixes` in the same step when there is one.
   */
  tapHijau(gameId: string, playerId: string, atIso: string, fix?: HijauFix | null): Promise<boolean>
  /**
   * Sets `hijau.settledAt` and `hijau.lockedUntil` (Penjara's lock, null for a void run) once and returns the run;
   * null if there's no run or it already settled.
   */
  claimHijauSettle(gameId: string, atIso: string, lockedUntilIso: string | null): Promise<HijauRun | null>
  /** Starts a runner's house arrest only if they have none and aren't jailed; true for the one caller who wins. */
  startArrest(playerId: string, arrest: Arrest): Promise<boolean>
  /** Merges a patch into the runner's arrest; nothing happens without one. */
  updateArrest(playerId: string, patch: Partial<Arrest>): Promise<void>
  /**
   * Clears the runner's arrest only if its `firedAt` is still `firedAt` (and, with `waiting`, only while it hasn't
   * started, so a no-show never beats an opening fix); true for the one caller who wins.
   */
  endArrest(playerId: string, firedAt: string, opts?: { waiting?: boolean }): Promise<boolean>
  /**
   * Cheese Ais: freezes a chaser until `untilIso`, only if they aren't frozen now (frozen_until null or not after
   * the store clock). True for the one caller that wins.
   */
  freezeChaser(chaserId: string, untilIso: string): Promise<boolean>
  /**
   * Nasi Lemak KFC: atomically finds this player's ready combo (kind combo, used, not consumed, not taken), consumes
   * it and inserts a twin of `powerUpId` (same game, player, kind and sealed; no station; twin_of = powerUpId).
   * Returns the twin, or null if no combo was ready.
   */
  applyCombo(playerId: string, powerUpId: string): Promise<PowerUp | null>
  /**
   * Makes the twin of a card exactly as `applyCombo` does, without consuming a combo (PKP's station claims). Null if
   * the card is unknown or already has a twin.
   */
  addTwin(powerUpId: string): Promise<PowerUp | null>
  /** Consumes a shield only if it wasn't already; true for the first caller. */
  consumeShield(id: string): Promise<boolean>
  /** Adds a bonus (Flare) ping with the next free bonus number; safe when two happen at once. */
  /** Adds surprise ping `seq` only if that number is free; false if another one took it first. */
  addBonusPing(gameId: string, seq: number, alertAt: string, revealAt: string): Promise<boolean>
  /** Pauses a started, unfinished, unpaused game (paused_at = store clock); true for the first caller. */
  pauseGame(gameId: string): Promise<boolean>
  /**
   * Atomically ends the pause: records it, clears paused_at, and moves every unrevealed ping later
   * by its length. Returns that length in ms, or null if the game wasn't paused.
   */
  resumeGame(gameId: string): Promise<number | null>
  /** Writes the flag only if it differs; true if it changed. */
  setFlag(playerId: string, field: 'outside' | 'left_start', value: boolean): Promise<boolean>
  /**
   * Luar Garisan, atomic and decided from the stored row: unchanged if already disqualified; else the first call
   * sets out_warned_at (warned); a later one at least LUAR_GARISAN_GRACE_MS after it sets disqualified_at
   * (disqualified), and one sooner is unchanged.
   */
  markOutside(playerId: string, at: string): Promise<'warned' | 'disqualified' | 'unchanged'>
  /** A report back inside: clears a pending (non-null) warning, never a disqualification. */
  clearOutWarning(playerId: string): Promise<void>
  /** Sets removed_at only if it was unset; true for the first caller. */
  removePlayer(id: string): Promise<boolean>
  /** A game's removed players (players() leaves them out). */
  removedPlayers(gameId: string): Promise<Player[]>
  /** Undoes a removal; false when the player wasn't removed. */
  restorePlayer(id: string): Promise<boolean>
  /** Kept apart from game data (spec §6); at = store clock. The app never reads these back. */
  addSafetyRecord(r: SafetyRecord): Promise<void>
  /**
   * Fair-play §1.8: deletes the game's locations, safety records, phone moves and marshal invites; renames players to
   * role placeholders, clears their push and gives them fresh tokens; strips names and free text from events; sets
   * wiped_at. Atomic, and false (a no-op) if the game is already wiped.
   */
  wipeGame(id: string): Promise<boolean>
  /**
   * Ids of up to `limit` unwiped games, oldest first: those that ended before `endedBeforeIso`, plus those with no
   * ended_at made before `createdBeforeIso` (the end is recorded lazily, so abandoned games never get one).
   * A game with no created_at (older test data) is never swept by the second rule.
   */
  gamesToWipe(endedBeforeIso: string, createdBeforeIso: string, limit: number): Promise<string[]>
  /**
   * Codes of up to `limit` games in play, for the server tick: started after `startedAfterIso`, not ended (a cancel
   * sets ended_at too) and not wiped. Oldest start first.
   */
  /** Codes of started, unended, unpaused, uncancelled, unwiped games, oldest first, `limit` from `offset`. */
  liveGameCodes(startedAfterIso: string, limit: number, offset?: number): Promise<string[]>
  createOrganisation(o: Omit<Organisation, 'id'>): Promise<Organisation>
  createOrganiser(o: Omit<OrganiserRow, 'id'>): Promise<OrganiserRow>
  organiserBySessionTokenHash(hash: string): Promise<OrganiserRow | null>
  organiserById(id: string): Promise<OrganiserRow | null>
  /** The organisation's organisers who haven't been removed, oldest first. */
  organisersOf(organisationId: string): Promise<OrganiserRow[]>
  /**
   * Removes an organiser: marks them removed (so their session stops working), hands every game of theirs to `byId`
   * with no alerts phone, and kills any re-link invite still pending for them. False if they were already removed.
   */
  removeOrganiser(id: string, byId: string, now: number): Promise<boolean>
  createOrganiserInvite(inv: Omit<OrganiserInviteRow, 'id'>): Promise<OrganiserInviteRow>
  /** Atomically claims the invite (unredeemed, unexpired at `now`), then creates or re-links the organiser. */
  redeemOrganiserInvite(tokenHash: string, now: number, sessionTokenHash: string): Promise<RedeemInviteResult>
  createMarshalInvite(inv: Omit<MarshalInviteRow, 'id'>): Promise<MarshalInviteRow>
  /** Atomically claims the invite (unredeemed, unexpired at `now`, for this specific game). */
  redeemMarshalInvite(tokenHash: string, now: number, gameId: string): Promise<RedeemMarshalInviteResult>
  /** Which of these invite hashes, for this game, have been redeemed. */
  redeemedMarshalInvites(gameId: string, tokenHashes: string[]): Promise<string[]>
  createPhoneMove(row: Omit<PhoneMoveRow, 'id'>): Promise<void>
  /** Expires every unredeemed, unexpired phone move in the game at `nowMs`. */
  expirePhoneMoves(gameId: string, nowMs: number): Promise<void>
  /** Atomically claims the move (unredeemed, unexpired at `now`, this game), swaps that player's token to `newTokenHash` and clears their push. */
  redeemPhoneMove(tokenHash: string, nowMs: number, gameId: string, newTokenHash: string): Promise<RedeemPhoneMoveResult>
  /** created_at = updated_at = store clock. */
  addArena(r: NewSavedArena): Promise<SavedArenaRow>
  /** updated_at = store clock. */
  updateArena(id: string, patch: Partial<Pick<SavedArenaRow, 'name' | 'draft' | 'arena' | 'water_checked'>>): Promise<void>
  arenaById(id: string): Promise<SavedArenaRow | null>
  /** Newest updated first. */
  arenasFor(organisationId: string): Promise<SavedArenaRow[]>
  deleteArena(id: string): Promise<void>
  /** The cached body, or null if missing or older than maxAgeMs by the store clock. */
  osmCacheGet(key: string, maxAgeMs: number): Promise<unknown | null>
  /** fetched_at = store clock; replaces any earlier entry. */
  osmCachePut(key: string, body: unknown): Promise<void>
  /** Counts this request in the current window for `key`; true while it is within `limit`. */
  hitRateLimit(key: string, windowMs: number, limit: number): Promise<boolean>
  /** True, and holds `key` for `ms` from the store clock, if `key` is free; false while it is still held. One atomic step. */
  takeCooldown(key: string, ms: number): Promise<boolean>
}

/** A park set up once and reused (Plan 4b). Games copy `arena`; the saved row is never changed by a game. */
export interface SavedArenaRow {
  id: string
  organisation_id: string
  name: string
  /** What the organiser chose, kept so the lakes can be re-checked and the area rebuilt. */
  draft: ArenaDraft
  arena: Arena
  water_checked: boolean
  created_at: string
  updated_at: string
}

export type NewSavedArena = Omit<SavedArenaRow, 'id' | 'created_at' | 'updated_at'>

export interface SafetyRecord {
  game_id: string
  type: 'sos' | 'report' | 'removed' | 'auto-jail-undone' | 'kejar-undone' | 'phone-move'
  player_id: string | null
  target_id: string | null
  lat: number | null
  lng: number | null
  data: Record<string, unknown>
}

export interface StolenCard {
  stolenFrom: string
  kind: PowerUpKind
  powerupId: string
}

export type StationClaim =
  | { ok: true; powerUp: PowerUp }
  | { ok: false; reason: 'already-claimed' | 'locked' | 'hand-full'; lockedForMs?: number }

export type GrabPick =
  | { ok: true; powerUp: PowerUp }
  | { ok: false; reason: 'not-yours' | 'already-used' | 'taken' | 'no-offer' | 'bad-choice' }

export type NewPowerUp = Omit<PowerUp, 'id' | 'claimed_at' | 'used_at' | 'consumed_at' | 'sealed' | 'taken_at' | 'offer' | 'twin_of' | 'spot'> & Partial<Pick<PowerUp, 'twin_of' | 'spot'>>

/** In-memory store for tests. */
export class MemoryStore implements GameStore {
  private clock: () => number
  private seq = 0
  private games: GameRow[] = []
  private playerRows: PlayerRow[] = []
  private locs: (Position & { game_id: string; player_id: string })[] = []
  private pingRows: Ping[] = []
  private eventRows: GameEvent[] = []
  private powerUpRows: PowerUp[] = []
  /** Abang Grab id → the first draw number it reserved (the `offer_from` column in Postgres). */
  private grabFrom = new Map<string, number>()
  safetyRows: (SafetyRecord & { at: string })[] = []
  private organisationRows: Organisation[] = []
  private organiserRows: OrganiserRow[] = []
  private organiserInviteRows: OrganiserInviteRow[] = []
  private marshalInviteRows: MarshalInviteRow[] = []
  private phoneMoveRows: PhoneMoveRow[] = []
  private arenaRows: SavedArenaRow[] = []
  private osmCacheRows = new Map<string, { body: unknown; fetched_at: number }>()
  private slipRows: Slip[] = []
  private rateRows = new Map<string, number>()
  private cooldowns = new Map<string, number>()

  constructor(clock: () => number) {
    this.clock = clock
  }

  private id(prefix: string) {
    return `${prefix}${++this.seq}`
  }
  private nowIso() {
    return new Date(this.clock()).toISOString()
  }
  /** An undo can't land after the game's end is recorded. */
  private gameEnded(gameId: string) {
    return !!this.games.find((g) => g.id === gameId)?.ended_at
  }
  private strip<T extends object>(row: T, key: string): T {
    const copy = { ...row } as Record<string, unknown>
    delete copy[key]
    return copy as T
  }

  async wipeGame(id: string) {
    // No await below, so the wipe is atomic here.
    const g = this.games.find((x) => x.id === id)
    if (!g || g.wiped_at) return false
    g.wiped_at = this.nowIso()
    g.host_push = null
    this.locs = this.locs.filter((l) => l.game_id !== id)
    // Safety records stay as anonymous counts: their text, names and position go.
    for (const r of this.safetyRows) if (r.game_id === id) Object.assign(r, { data: {}, lat: null, lng: null })
    this.phoneMoveRows = this.phoneMoveRows.filter((r) => r.game_id !== id)
    this.marshalInviteRows = this.marshalInviteRows.filter((r) => r.game_id !== id)
    // A Tee And Gee gate's position is a chaser's exact position.
    for (const u of this.powerUpRows) if (u.game_id === id) u.spot = null
    // A house arrest's centre is a runner's position, and when someone got the side quest says where they were at a ping.
    for (const p of this.playerRows) if (p.game_id === id) Object.assign(p, { arrest: null, side_quest_at: null })
    // Mak Kau Hijau's tap spots are runners' exact positions (fair-play §1.8): the rest of the run stays.
    if (g.hijau?.fixes) {
      const { fixes: _fixes, ...rest } = g.hijau
      g.hijau = rest
    }
    const mine = this.playerRows
      .filter((p) => p.game_id === id)
      .sort((a, b) => Date.parse(a.accepted_at) - Date.parse(b.accepted_at) || this.playerRows.indexOf(a) - this.playerRows.indexOf(b))
    const seen: Record<string, number> = {}
    for (const p of mine) {
      const label = WIPE_PLACEHOLDER[p.role ?? ''] ?? 'Player'
      seen[label] = (seen[label] ?? 0) + 1
      p.name = `${label} ${seen[label]}`
      p.push = null
      p.token_hash = `wiped-${this.id('t')}`
    }
    for (const e of this.eventRows) {
      if (e.game_id !== id) continue
      const data = { ...e.data }
      for (const k of WIPE_EVENT_KEYS) delete data[k]
      e.data = data
    }
    return true
  }
  async gamesToWipe(endedBeforeIso: string, createdBeforeIso: string, limit: number) {
    const endedCut = Date.parse(endedBeforeIso)
    const createdCut = Date.parse(createdBeforeIso)
    const since = (g: GameRow) => Date.parse(g.ended_at ?? g.created_at!)
    return this.games
      .filter((g) =>
        g.wiped_at ? false : g.ended_at ? Date.parse(g.ended_at) < endedCut : !!g.created_at && Date.parse(g.created_at) < createdCut,
      )
      .sort((a, b) => since(a) - since(b))
      .slice(0, limit)
      .map((g) => g.id)
  }
  async liveGameCodes(startedAfterIso: string, limit: number, offset = 0) {
    const cut = Date.parse(startedAfterIso)
    return this.games
      .filter((g) => !!g.started_at && Date.parse(g.started_at) > cut && !g.ended_at && !g.wiped_at && !g.paused_at && !g.cancelled_at)
      .sort((a, b) => Date.parse(a.started_at!) - Date.parse(b.started_at!) || (a.code < b.code ? -1 : 1))
      .slice(offset, offset + limit)
      .map((g) => g.code)
  }
  async createGame(g: Omit<GameRow, 'id'>) {
    // created_at = the store clock, like the column's default.
    const row = { created_at: this.nowIso(), ...g, id: this.id('g') }
    this.games.push(row)
    const { organiser_id, ...rest } = row
    return rest as Game
  }
  async gameByCode(code: string) {
    const g = this.games.find((x) => x.code === code)
    return g ? { ...g } : null
  }
  async updateGame(id: string, patch: Partial<GameRow>) {
    const g = this.games.find((x) => x.id === id)
    if (g) Object.assign(g, patch)
  }
  async setWokiMember(gameId: string, playerId: string, member: WokiMember | null) {
    // No await between the read and the write, so it's atomic here.
    const g = this.games.find((x) => x.id === gameId)
    if (!g?.woki) return null
    const members = { ...g.woki.members }
    const replaced = members[playerId] ?? null
    if (member) members[playerId] = member
    else delete members[playerId]
    g.woki = { ...g.woki, members }
    return replaced ? structuredClone(replaced) : null
  }
  async addWokiPulled(gameId: string, playerId: string, sessionId: string, mids: string[]) {
    const g = this.games.find((x) => x.id === gameId)
    const m = g?.woki?.members[playerId]
    if (!g?.woki || !m || m.sessionId !== sessionId) return false
    g.woki = { ...g.woki, members: { ...g.woki.members, [playerId]: { ...m, pulled: [...(m.pulled ?? []), ...mids] } } }
    return true
  }
  async setKitKey(gameId: string, group: 'ticks' | 'placed', key: string, value: string | true | null) {
    // No await between the read and the write, so it's atomic here.
    const g = this.games.find((x) => x.id === gameId)
    if (!g) return
    const kit = { ticks: { ...(g.kit?.ticks ?? {}) }, placed: { ...(g.kit?.placed ?? {}) } }
    const into = kit[group] as Record<string, string | boolean>
    if (value === null) delete into[key]
    else into[key] = value
    g.kit = kit
  }
  async addPlayer(p: Omit<PlayerRow, 'id'>) {
    const row = { ...p, id: this.id('p') }
    this.playerRows.push(row)
    return this.strip(row, 'token_hash')
  }
  async playerByToken(gameId: string, tokenHash: string) {
    const p = this.playerRows.find((x) => x.game_id === gameId && x.token_hash === tokenHash)
    return p ? this.strip(p, 'token_hash') : null
  }
  async players(gameId: string) {
    return this.playerRows.filter((x) => x.game_id === gameId && !x.removed_at).map((p) => this.strip(p, 'token_hash'))
  }
  async updatePlayers(patches: { id: string; patch: Partial<Player> }[]) {
    for (const { id, patch } of patches) {
      const p = this.playerRows.find((x) => x.id === id)
      if (p) Object.assign(p, patch)
    }
  }
  async drawCard(gameId: string, side: 'runner' | 'chaser') {
    const g = this.games.find((x) => x.id === gameId)!
    const key = side === 'runner' ? 'runner_draws' : 'chaser_draws'
    const n = g[key] ?? 0
    g[key] = n + 1
    return n
  }
  async releaseAutoJailed(id: string, atIso: string) {
    const p = this.playerRows.find((x) => x.id === id)
    if (!p || !p.jailed || p.caught_by !== null || this.gameEnded(p.game_id)) return false
    Object.assign(p, { jailed: false, caught_at: null, freed_at: atIso, out_warned_at: null })
    return true
  }
  async releaseCaught(id: string, by: string, atIso: string) {
    const p = this.playerRows.find((x) => x.id === id)
    if (!p || !p.jailed || p.caught_by !== by || this.gameEnded(p.game_id)) return false
    Object.assign(p, { jailed: false, caught_by: null, caught_at: null, freed_at: atIso })
    return true
  }
  async claimFinalWhistle(gameId: string, atIso: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g || g.ended_at || g.final_whistle_at) return false
    g.final_whistle_at = atIso
    return true
  }
  async claimFiveWarning(gameId: string, atIso: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g || g.ended_at || g.five_warned_at) return false
    g.five_warned_at = atIso
    return true
  }
  async claimEndgameReveal(gameId: string, atIso: string, wanted: string | null) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g?.endgame || g.endgame.revealedAt || g.ended_at) return false
    g.endgame = { ...g.endgame, revealedAt: atIso, wanted }
    return true
  }
  async claimBounty(gameId: string, atIso: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g?.endgame || g.endgame.bountyAt || g.ended_at) return false
    g.endgame = { ...g.endgame, bountyAt: atIso }
    return true
  }
  async clearBounty(gameId: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (g?.endgame) g.endgame = { ...g.endgame, bountyAt: null }
  }
  async setWanted(gameId: string, playerId: string | null) {
    const g = this.games.find((x) => x.id === gameId)
    if (g?.endgame) g.endgame = { ...g.endgame, wanted: playerId }
  }
  async setBriefedAt(gameId: string, atIso: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g || g.briefed_at) return false
    g.briefed_at = atIso
    return true
  }
  async markBrief(playerId: string, field: 'brief_opened_at' | 'brief_ready_at', atIso: string) {
    const p = this.playerRows.find((x) => x.id === playerId)
    if (p && !p[field]) p[field] = atIso
  }
  async clearFinalWhistle(gameId: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (g) g.final_whistle_at = null
  }
  async startRescue(gameId: string, by: string, atIso: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g || g.ended_at || g.rescue) return false
    g.rescue = { by, startedAt: atIso, heldMs: 0, holdSince: null, lastBeat: null, releasedAt: atIso }
    return true
  }
  async pullReel(playerId: string, atIso: string) {
    const p = this.playerRows.find((x) => x.id === playerId)
    if (!p || !p.jailed) return false
    if (p.reel_pulled_at && !(p.caught_at && Date.parse(p.reel_pulled_at) < Date.parse(p.caught_at))) return false
    p.reel_pulled_at = atIso
    return true
  }
  async releaseReelPull(playerId: string) {
    const p = this.playerRows.find((x) => x.id === playerId)
    if (p) p.reel_pulled_at = null
  }
  async endRescue(gameId: string, startedAtIso: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g?.rescue || g.rescue.startedAt !== startedAtIso) return false
    g.rescue = null
    return true
  }
  async patchRescue(
    gameId: string,
    startedAtIso: string,
    patch: Partial<Pick<RescueRecord, 'heldMs' | 'holdSince' | 'lastBeat' | 'releasedAt'>>,
  ) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g?.rescue || g.rescue.startedAt !== startedAtIso) return false
    g.rescue = { ...g.rescue, ...patch }
    return true
  }
  async setHeadStart(playerIds: string[], untilIso: string) {
    for (const p of this.playerRows) if (playerIds.includes(p.id)) p.head_start_until = untilIso
  }
  async catchRunner(id: string, by: string | null) {
    const p = this.playerRows.find((x) => x.id === id)
    if (!p || p.jailed || p.disqualified_at) return false
    Object.assign(p, { jailed: true, caught_at: this.nowIso(), caught_by: by, out_warned_at: null })
    return true
  }
  async addPosition(gameId: string, playerId: string, p: Omit<Position, 'at'>, minGapMs?: number, since?: number) {
    // No await between the check and the push, so two calls can't both pass the gap.
    if (minGapMs !== undefined) {
      const cutoff = new Date(this.clock() - minGapMs).toISOString()
      const from = since === undefined ? null : new Date(since).toISOString()
      if (this.locs.some((l) => l.player_id === playerId && l.at > cutoff && (from === null || l.at >= from))) return false
    }
    this.locs.push({ ...p, at: this.nowIso(), game_id: gameId, player_id: playerId })
    return true
  }
  async latestPositions(gameId: string, atIsos: string[]) {
    const out: Record<string, Position[]> = {}
    for (const t of atIsos) {
      const best = new Map<string, Position & { game_id: string; player_id: string }>()
      for (const l of this.locs) {
        if (l.game_id !== gameId || l.at > t) continue
        const cur = best.get(l.player_id)
        if (!cur || l.at >= cur.at) best.set(l.player_id, l)
      }
      for (const [id, l] of best) {
        const list = (out[id] ??= [])
        if (!list.some((p) => p.at === l.at)) list.push({ lat: l.lat, lng: l.lng, accuracy_m: l.accuracy_m, at: l.at })
      }
    }
    for (const list of Object.values(out)) list.sort((a, b) => a.at.localeCompare(b.at))
    return out
  }
  async playerPositions(gameId: string, playerId: string, fromIso: string, toIso: string) {
    return this.locs
      .filter((l) => l.game_id === gameId && l.player_id === playerId && l.at >= fromIso && l.at <= toIso)
      .map((l) => ({ lat: l.lat, lng: l.lng, accuracy_m: l.accuracy_m, at: l.at }))
      .sort((a, b) => a.at.localeCompare(b.at))
  }
  async lastPosition(gameId: string, playerId: string) {
    const mine = await this.playerPositions(gameId, playerId, '', '\uffff')
    return mine.length ? mine[mine.length - 1] : null
  }
  /** Bulk read for tests only — the game must never depend on reading every row. */
  async positions(gameId: string, sinceIso: string) {
    const out: Record<string, Position[]> = {}
    for (const l of this.locs) {
      if (l.game_id !== gameId || l.at < sinceIso) continue
      ;(out[l.player_id] ??= []).push({ lat: l.lat, lng: l.lng, accuracy_m: l.accuracy_m, at: l.at })
    }
    return out
  }
  async addPings(pings: Ping[]) {
    // Mirror the database's primary key on (game_id, seq).
    for (const p of pings) {
      if (this.pingRows.some((x) => x.game_id === p.game_id && x.seq === p.seq)) {
        throw Object.assign(new Error('duplicate key value violates unique constraint "pings_pkey"'), { code: '23505' })
      }
    }
    this.pingRows.push(...pings.map((p) => ({ ...p })))
  }
  async pings(gameId: string) {
    return this.pingRows.filter((p) => p.game_id === gameId).map((p) => ({ ...p }))
  }
  async claimPing(gameId: string, seq: number, field: 'alerted' | 'revealed') {
    const p = this.pingRows.find((x) => x.game_id === gameId && x.seq === seq)
    if (!p || p[field]) return false
    p[field] = true
    if (field === 'alerted') p.alert_sent_at = this.nowIso()
    return true
  }
  async cancelGame(gameId: string, atIso: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g || g.ended_at) return false
    g.cancelled_at = atIso
    g.ended_at = atIso
    return true
  }
  async claimEnd(gameId: string, winner: 'runners' | 'chasers') {
    const g = this.games.find((x) => x.id === gameId)
    if (!g || g.ended_at) return false
    g.ended_at = this.nowIso()
    g.winner = winner
    return true
  }
  async addEvent(e: Omit<GameEvent, 'id' | 'at'>) {
    const row = { ...e, id: this.id('e'), at: this.nowIso() }
    this.eventRows.push(row)
    return { ...row }
  }
  async events(gameId: string) {
    return this.eventRows.filter((e) => e.game_id === gameId).map((e) => ({ ...e }))
  }
  async dropOlderEvents(gameId: string, type: GameEvent['type'], actorId: string, beforeIso: string) {
    this.eventRows = this.eventRows.filter((e) => !(e.game_id === gameId && e.type === type && e.actor_id === actorId && e.at < beforeIso))
  }
  async addPowerUp(p: NewPowerUp) {
    const row: PowerUp = { twin_of: null, spot: null, ...p, id: this.id('u'), claimed_at: this.nowIso(), used_at: null, consumed_at: null, sealed: false, taken_at: null, offer: null }
    this.powerUpRows.push(row)
    return { ...row }
  }
  async powerUps(gameId: string) {
    return this.powerUpRows.filter((u) => u.game_id === gameId).map((u) => ({ ...u }))
  }
  async updatePowerUp(id: string, patch: Partial<PowerUp>) {
    const u = this.powerUpRows.find((x) => x.id === id)
    if (u) Object.assign(u, patch)
  }
  // The methods below check and write with no await in between, so they're atomic here.
  async claimStation(p: NewPowerUp, lockMs: number, known?: number): Promise<StationClaim> {
    if (known !== undefined && this.powerUpRows.filter((u) => u.game_id === p.game_id && u.player_id === p.player_id).length !== known) {
      return { ok: false, reason: 'hand-full' }
    }
    const here = this.powerUpRows.filter((u) => u.game_id === p.game_id && u.station === p.station)
    if (here.some((u) => u.player_id === p.player_id)) return { ok: false, reason: 'already-claimed' }
    const last = Math.max(...here.map((u) => Date.parse(u.claimed_at)), -Infinity)
    const lockedForMs = last + lockMs - this.clock()
    if (lockedForMs > 0) return { ok: false, reason: 'locked', lockedForMs }
    const row: PowerUp = { twin_of: null, spot: null, ...p, id: this.id('u'), claimed_at: this.nowIso(), used_at: null, consumed_at: null, sealed: !!p.deal, taken_at: null, offer: null }
    this.powerUpRows.push(row)
    return { ok: true, powerUp: { ...row } }
  }
  async resolveDeal(id: string, kind: PowerUpKind, at: string) {
    const u = this.powerUpRows.find((x) => x.id === id)
    if (!u || !u.deal) return null
    Object.assign(u, { kind, deal: null, sealed: false }, kind === 'sike' ? { used_at: at, consumed_at: at } : {})
    return { ...u }
  }
  async markUsed(id: string) {
    const u = this.powerUpRows.find((x) => x.id === id)
    if (!u || u.used_at || u.taken_at) return false // a card Toyol or Ah Long took can't be used
    u.used_at = this.nowIso()
    return true
  }
  async stealFrom(gameId: string, side: 'runner' | 'chaser', rng: () => number = Math.random): Promise<StolenCard | null> {
    const pick = <T,>(xs: T[]): T => xs[Math.min(xs.length - 1, Math.floor(rng() * xs.length))]
    const stealable = (u: PowerUp) =>
      u.game_id === gameId && !u.used_at && !u.consumed_at && !u.taken_at && !u.sealed && u.kind !== 'dato' && u.kind !== 'ring' // Dato Seri and Super Ring are immune
    const owners = this.playerRows
      .filter((p) => p.game_id === gameId && p.role === side && !p.removed_at && !p.disqualified_at && !(side === 'runner' && p.jailed))
      .filter((p) => this.powerUpRows.some((u) => u.player_id === p.id && stealable(u)))
    if (!owners.length) return null
    const victim = pick(owners)
    const card = pick(this.powerUpRows.filter((u) => u.player_id === victim.id && stealable(u)))
    card.taken_at = this.nowIso()
    return { stolenFrom: victim.id, kind: card.kind, powerupId: card.id }
  }
  async openGrab(powerupId: string, side: 'runner' | 'chaser', n: number) {
    const u = this.powerUpRows.find((x) => x.id === powerupId)
    if (!u || u.used_at || u.taken_at) return null
    const reserved = this.grabFrom.get(u.id)
    if (reserved !== undefined) return { first: reserved, offer: u.offer ? [...u.offer] : null }
    const g = this.games.find((x) => x.id === u.game_id)!
    const key = side === 'runner' ? 'runner_draws' : 'chaser_draws'
    const first = g[key] ?? 0
    g[key] = first + n
    this.grabFrom.set(u.id, first)
    return { first, offer: null }
  }
  async pickGrab(powerupId: string, playerId: string, choice: number): Promise<GrabPick> {
    const u = this.powerUpRows.find((x) => x.id === powerupId)
    if (!u || u.player_id !== playerId) return { ok: false, reason: 'not-yours' }
    // Toyol or Ah Long took it while its offer was open: say so, rather than "already used".
    if (u.taken_at) return { ok: false, reason: 'taken' }
    if (u.used_at) return { ok: false, reason: 'already-used' }
    if (!u.offer) return { ok: false, reason: 'no-offer' }
    if (!Number.isInteger(choice) || choice < 0 || choice >= u.offer.length) return { ok: false, reason: 'bad-choice' }
    u.used_at = this.nowIso()
    const row: PowerUp = {
      id: this.id('u'),
      game_id: u.game_id,
      player_id: playerId,
      kind: u.offer[choice],
      station: null,
      claimed_at: this.nowIso(),
      used_at: null,
      consumed_at: null,
      sealed: true,
      taken_at: null,
      offer: null,
      twin_of: null,
      spot: null,
    }
    this.powerUpRows.push(row)
    return { ok: true, powerUp: { ...row } }
  }
  private handChanged(gameId: string, playerId: string, known?: number) {
    return known !== undefined && this.powerUpRows.filter((u) => u.game_id === gameId && u.player_id === playerId).length !== known
  }
  async claimDato(gameId: string, playerId: string, known?: number) {
    if (this.handChanged(gameId, playerId, known)) return null
    const g = this.games.find((x) => x.id === gameId)
    // Not dropped yet (no spot), or already claimed: nothing to take.
    if (!g?.dato_stash || typeof g.dato_stash.lat !== 'number' || g.dato_stash.claimedBy !== null) return null
    // A fresh object: gameByCode hands out shallow copies that share the old one.
    g.dato_stash = { ...g.dato_stash, claimedBy: playerId, claimedAt: this.nowIso() }
    const row: PowerUp = {
      id: this.id('u'),
      game_id: gameId,
      player_id: playerId,
      kind: 'dato',
      station: null,
      claimed_at: this.nowIso(),
      used_at: null,
      consumed_at: null,
      sealed: false,
      taken_at: null,
      offer: null,
      twin_of: null,
      spot: null,
    }
    this.powerUpRows.push(row)
    return { ...row }
  }
  async claimBomoh(gameId: string, playerId: string, at: Date) {
    const g = this.games.find((x) => x.id === gameId)
    // Not dropped yet (no spot), or already claimed: nothing to take.
    if (!g?.bomoh_stash || typeof g.bomoh_stash.lat !== 'number' || g.bomoh_stash.claimedBy !== null) return false
    // A fresh object: gameByCode hands out shallow copies that share the old one.
    g.bomoh_stash = { ...g.bomoh_stash, claimedBy: playerId, claimedAt: at.toISOString() }
    return true
  }
  async claimRing(gameId: string, playerId: string, known?: number) {
    if (this.handChanged(gameId, playerId, known)) return null
    const g = this.games.find((x) => x.id === gameId)
    // Not dropped yet (no spot), or already claimed: nothing to take.
    if (!g?.ring_stash || typeof g.ring_stash.lat !== 'number' || g.ring_stash.claimedBy !== null) return null
    // A fresh object: gameByCode hands out shallow copies that share the old one.
    g.ring_stash = { ...g.ring_stash, claimedBy: playerId, claimedAt: this.nowIso() }
    const row: PowerUp = {
      id: this.id('u'),
      game_id: gameId,
      player_id: playerId,
      kind: 'ring',
      station: null,
      claimed_at: this.nowIso(),
      used_at: null,
      consumed_at: null,
      sealed: false,
      taken_at: null,
      offer: null,
      twin_of: null,
      spot: null,
    }
    this.powerUpRows.push(row)
    return { ...row }
  }
  async claimHijau(gameId: string, playerId: string, run: Pick<HijauRun, 'startsAt' | 'deadline'>) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g?.hijau_stash || typeof g.hijau_stash.lat !== 'number' || g.hijau_stash.claimedBy !== null) return false
    g.hijau_stash = { ...g.hijau_stash, claimedBy: playerId, claimedAt: this.nowIso() }
    g.hijau = {
      claimedBy: playerId,
      claimedAt: this.nowIso(),
      startsAt: run.startsAt,
      deadline: run.deadline,
      sentAt: null,
      settledAt: null,
      tapped: [],
      targets: [],
      fixes: {},
      lockedUntil: null,
    }
    return true
  }
  async claimHijauPush(gameId: string, atIso: string, targets: string[]) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g?.hijau || g.hijau.sentAt) return false
    g.hijau = { ...g.hijau, sentAt: atIso, targets: [...targets] }
    return true
  }
  async tapHijau(gameId: string, playerId: string, atIso: string, fix?: HijauFix | null) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g?.hijau || g.hijau.settledAt || g.hijau.tapped.includes(playerId) || !(Date.parse(atIso) < Date.parse(g.hijau.deadline))) return false
    const fixes = fix ? { ...(g.hijau.fixes ?? {}), [playerId]: { ...fix } } : (g.hijau.fixes ?? {})
    g.hijau = { ...g.hijau, tapped: [...g.hijau.tapped, playerId], fixes }
    return true
  }
  async claimHijauSettle(gameId: string, atIso: string, lockedUntilIso: string | null) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g?.hijau || g.hijau.settledAt) return null
    g.hijau = { ...g.hijau, settledAt: atIso, lockedUntil: lockedUntilIso }
    return { ...g.hijau, tapped: [...g.hijau.tapped], targets: [...(g.hijau.targets ?? [])], fixes: { ...(g.hijau.fixes ?? {}) } }
  }
  async startArrest(playerId: string, arrest: Arrest) {
    const p = this.playerRows.find((x) => x.id === playerId)
    if (!p || p.arrest || p.jailed) return false
    p.arrest = { ...arrest }
    return true
  }
  async updateArrest(playerId: string, patch: Partial<Arrest>) {
    const p = this.playerRows.find((x) => x.id === playerId)
    // A fresh object: players() hands out shallow copies that share the old one.
    if (p?.arrest) p.arrest = { ...p.arrest, ...patch }
  }
  async endArrest(playerId: string, firedAt: string, opts: { waiting?: boolean } = {}) {
    const p = this.playerRows.find((x) => x.id === playerId)
    if (!p?.arrest || p.arrest.firedAt !== firedAt) return false
    if (opts.waiting && p.arrest.startedAt) return false
    p.arrest = null
    return true
  }
  async freezeChaser(chaserId: string, untilIso: string) {
    const p = this.playerRows.find((x) => x.id === chaserId)
    if (!p) return false
    if (p.frozen_until && Date.parse(p.frozen_until) > this.clock()) return false
    p.frozen_until = untilIso
    return true
  }
  /** The twin of a card: same game, player, kind and sealed, no station, `twin_of` set. Shared by combos and PKP. */
  private pushTwin(src: PowerUp, playerId: string): PowerUp {
    const twin: PowerUp = {
      id: this.id('u'),
      game_id: src.game_id,
      player_id: playerId,
      kind: src.kind,
      station: null,
      claimed_at: this.nowIso(),
      used_at: null,
      consumed_at: null,
      sealed: src.sealed,
      taken_at: null,
      offer: null,
      twin_of: src.id,
      spot: null,
    }
    this.powerUpRows.push(twin)
    return { ...twin }
  }
  async applyCombo(playerId: string, powerUpId: string) {
    const combo = this.powerUpRows.find((u) => u.player_id === playerId && u.kind === 'combo' && u.used_at && !u.consumed_at && !u.taken_at)
    const src = this.powerUpRows.find((u) => u.id === powerUpId)
    if (!combo || !src) return null
    combo.consumed_at = this.nowIso()
    return this.pushTwin(src, playerId)
  }
  async addTwin(powerUpId: string) {
    const src = this.powerUpRows.find((u) => u.id === powerUpId)
    if (!src || this.powerUpRows.some((u) => u.twin_of === powerUpId)) return null
    return this.pushTwin(src, src.player_id)
  }
  async consumeShield(id: string) {
    const u = this.powerUpRows.find((x) => x.id === id)
    if (!u || u.consumed_at) return false
    u.consumed_at = this.nowIso()
    return true
  }
  async addBonusPing(gameId: string, seq: number, alertAt: string, revealAt: string) {
    if (this.pingRows.some((p) => p.game_id === gameId && p.seq === seq)) return false
    this.pingRows.push({ game_id: gameId, seq, alert_at: alertAt, reveal_at: revealAt, alerted: false, revealed: false, alert_sent_at: null })
    return true
  }
  async pauseGame(gameId: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g || !g.started_at || g.ended_at || g.paused_at) return false
    g.paused_at = this.nowIso()
    return true
  }
  async resumeGame(gameId: string) {
    const g = this.games.find((x) => x.id === gameId)
    if (!g?.paused_at) return null
    const pausedAt = Date.parse(g.paused_at)
    const d = this.clock() - pausedAt
    g.pauses = [...g.pauses, { from: g.paused_at, to: this.nowIso() }]
    g.paused_at = null
    const shift = (t: string) => new Date(Date.parse(t) + d).toISOString()
    // The 60 s hold freezes with the pause like every other timer (one that blew during the pause counts from now).
    if (g.final_whistle_at) {
      g.final_whistle_at = new Date(Date.parse(g.final_whistle_at) + this.clock() - Math.max(Date.parse(g.final_whistle_at), pausedAt)).toISOString()
    }
    // A live rescue's held time and its 5 s reset window freeze the same way (rules §9a): every time it carries moves
    // by the pause, so paused time never counts as held or as let go.
    if (g.rescue) {
      const r = g.rescue
      const move = (t: string | null) => (t ? new Date(Date.parse(t) + this.clock() - Math.max(Date.parse(t), pausedAt)).toISOString() : null)
      g.rescue = { ...r, startedAt: move(r.startedAt)!, holdSince: move(r.holdSince), lastBeat: move(r.lastBeat), releasedAt: move(r.releasedAt) }
    }
    // A freed runner's 10 s head start waits out the pause too (one that already ended is left alone).
    for (const p of this.playerRows) {
      if (p.game_id === gameId && p.head_start_until && Date.parse(p.head_start_until) > pausedAt) p.head_start_until = shift(p.head_start_until)
    }
    // A house arrest's clock freezes the same way: it counts from when it started (or, while waiting for the runner to
    // open Kejar, from when it fired), so the time it had already run is kept.
    const held = (t: string) => new Date(Date.parse(t) + this.clock() - Math.max(Date.parse(t), pausedAt)).toISOString()
    for (const p of this.playerRows) {
      if (p.game_id !== gameId || !p.arrest) continue
      p.arrest = p.arrest.startedAt ? { ...p.arrest, startedAt: held(p.arrest.startedAt) } : { ...p.arrest, firedAt: held(p.arrest.firedAt) }
    }
    // A Mak Kau Hijau window that hasn't closed waits out the pause whole (one that already closed is left alone).
    if (g.hijau && Date.parse(g.hijau.deadline) > pausedAt) {
      g.hijau = { ...g.hijau, startsAt: shift(g.hijau.startsAt), deadline: shift(g.hijau.deadline) }
    }
    // Penjara's lock after it is held still too, while it runs (an expired one is left alone).
    if (g.hijau?.lockedUntil && Date.parse(g.hijau.lockedUntil) > pausedAt) {
      g.hijau = { ...g.hijau, lockedUntil: shift(g.hijau.lockedUntil) }
    }
    // A running freeze (Cheese Ais) waits out the pause too.
    for (const p of this.playerRows) {
      if (p.game_id === gameId && p.frozen_until && Date.parse(p.frozen_until) > pausedAt) p.frozen_until = shift(p.frozen_until)
    }
    for (const p of this.pingRows) {
      if (p.game_id !== gameId || p.revealed) continue
      // An alert that already went out stays where it was, so its stored time matches the clock.
      if (!p.alerted) p.alert_at = shift(p.alert_at)
      p.reveal_at = shift(p.reveal_at)
    }
    return d
  }
  async slips(organisationId: string) {
    return this.slipRows.filter((s) => s.organisation_id === organisationId).map((s) => ({ ...s }))
  }
  async slipByToken(token: string) {
    const s = this.slipRows.find((x) => x.token === token)
    return s ? { ...s } : null
  }
  async makeSlipSheet(organisationId: string) {
    const made: Slip[] = []
    for (const side of ['dikejar', 'kejar'] as const) {
      const top = Math.max(0, ...this.slipRows.filter((s) => s.organisation_id === organisationId && s.side === side).map((s) => s.number))
      for (let i = 1; i <= 10; i++) {
        const slip: Slip = { id: this.id('slip'), organisation_id: organisationId, side, number: top + i, token: newToken(), bound_game_id: null, bound_at: null, used_at: null, used_by: null }
        this.slipRows.push(slip)
        made.push({ ...slip })
      }
    }
    return made
  }
  async bindSlip(slipId: string, gameId: string, at: string) {
    const s = this.slipRows.find((x) => x.id === slipId)
    if (!s) return gameId
    if (!s.bound_game_id) {
      s.bound_game_id = gameId
      s.bound_at = at
    }
    return s.bound_game_id
  }
  async useSlip(slipId: string, playerId: string, at: string) {
    const s = this.slipRows.find((x) => x.id === slipId)
    if (!s || s.used_at) return false
    s.used_at = at
    s.used_by = playerId
    return true
  }
  async setSideQuest(playerId: string, at: string) {
    const p = this.playerRows.find((x) => x.id === playerId)
    if (!p || p.side_quest_at) return false
    p.side_quest_at = at
    return true
  }
  async setFlag(playerId: string, field: 'outside' | 'left_start', value: boolean) {
    const p = this.playerRows.find((x) => x.id === playerId)
    if (!p || p[field] === value) return false
    p[field] = value
    return true
  }
  async markOutside(playerId: string, at: string) {
    const p = this.playerRows.find((x) => x.id === playerId)
    if (!p || p.disqualified_at || p.jailed) return 'unchanged' as const
    if (!p.out_warned_at) {
      p.out_warned_at = at
      return 'warned' as const
    }
    if (Date.parse(at) - Date.parse(p.out_warned_at) < LUAR_GARISAN_GRACE_MS) return 'unchanged' as const
    p.disqualified_at = at
    return 'disqualified' as const
  }
  async clearOutWarning(playerId: string) {
    const p = this.playerRows.find((x) => x.id === playerId)
    if (p && !p.disqualified_at) p.out_warned_at = null
  }
  async removePlayer(id: string) {
    const p = this.playerRows.find((x) => x.id === id)
    if (!p || p.removed_at) return false
    p.removed_at = this.nowIso()
    return true
  }
  async removedPlayers(gameId: string) {
    return this.playerRows.filter((x) => x.game_id === gameId && !!x.removed_at).map((p) => this.strip(p, 'token_hash'))
  }
  async restorePlayer(id: string) {
    const p = this.playerRows.find((x) => x.id === id)
    if (!p || !p.removed_at) return false
    p.removed_at = null
    return true
  }
  async addSafetyRecord(r: SafetyRecord) {
    this.safetyRows.push({ ...r, at: this.nowIso() })
  }
  async createOrganisation(o: Omit<Organisation, 'id'>) {
    const row = { ...o, id: this.id('org') }
    this.organisationRows.push(row)
    return { ...row }
  }
  async createOrganiser(o: Omit<OrganiserRow, 'id'>) {
    const row = { ...o, id: this.id('r') }
    this.organiserRows.push(row)
    return { ...row }
  }
  async organiserBySessionTokenHash(hash: string) {
    const r = this.organiserRows.find((x) => x.session_token_hash === hash)
    return r ? { ...r } : null
  }
  async organiserById(id: string) {
    const r = this.organiserRows.find((x) => x.id === id)
    return r ? { ...r } : null
  }
  async organisersOf(organisationId: string) {
    return this.organiserRows
      .filter((o) => o.organisation_id === organisationId && !o.removed_at)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .map((o) => ({ ...o }))
  }
  async removeOrganiser(id: string, byId: string, now: number) {
    const o = this.organiserRows.find((x) => x.id === id)
    const by = this.organiserRows.find((x) => x.id === byId)
    // The remover's own standing is checked in the same step (ponytail audit 2026-12-14): two organisers removing
    // each other can't both land.
    if (!o || o.removed_at || !by || by.removed_at || by.organisation_id !== o.organisation_id || id === byId) return false
    o.removed_at = new Date(now).toISOString()
    for (const g of this.games) if (g.organiser_id === id) Object.assign(g, { organiser_id: byId, host_push: null })
    for (const inv of this.organiserInviteRows) {
      if (inv.organiser_id === id && !inv.redeemed_at && now < Date.parse(inv.expires_at)) inv.expires_at = new Date(now).toISOString()
    }
    return true
  }
  async createOrganiserInvite(inv: Omit<OrganiserInviteRow, 'id'>) {
    const row = { ...inv, id: this.id('oi') }
    this.organiserInviteRows.push(row)
    return { ...row }
  }
  async redeemOrganiserInvite(tokenHash: string, now: number, sessionTokenHash: string): Promise<RedeemInviteResult> {
    const inv = this.organiserInviteRows.find((x) => x.token_hash === tokenHash)
    if (!inv) return { ok: false, reason: 'invalid' }
    if (inv.redeemed_at) return { ok: false, reason: 'redeemed' }
    if (now >= Date.parse(inv.expires_at)) return { ok: false, reason: 'expired' }
    // A re-link for someone since removed brings no one back.
    if (inv.organiser_id && this.organiserRows.find((x) => x.id === inv.organiser_id)?.removed_at) return { ok: false, reason: 'expired' }
    inv.redeemed_at = new Date(now).toISOString()
    if (inv.organiser_id) {
      const existing = this.organiserRows.find((x) => x.id === inv.organiser_id)!
      existing.session_token_hash = sessionTokenHash
      existing.session_created_at = new Date(now).toISOString()
      // The old device's alerts subscription goes with its session.
      for (const g of this.games) if (g.organiser_id === existing.id) g.host_push = null
      // So does every other invite still pending in the organisation: the old session could have minted any of them.
      for (const o of this.organiserInviteRows) {
        if (o !== inv && o.organisation_id === inv.organisation_id && !o.redeemed_at && now < Date.parse(o.expires_at)) o.expires_at = new Date(now).toISOString()
      }
      return { ok: true, organiserId: existing.id }
    }
    const created = await this.createOrganiser({
      organisation_id: inv.organisation_id,
      name: inv.name,
      created_at: new Date(now).toISOString(),
      session_token_hash: sessionTokenHash,
      session_created_at: new Date(now).toISOString(),
    })
    return { ok: true, organiserId: created.id }
  }
  async createMarshalInvite(inv: Omit<MarshalInviteRow, 'id'>) {
    const row = { ...inv, id: this.id('mi') }
    this.marshalInviteRows.push(row)
    return { ...row }
  }
  async redeemMarshalInvite(tokenHash: string, now: number, gameId: string): Promise<RedeemMarshalInviteResult> {
    const inv = this.marshalInviteRows.find((x) => x.token_hash === tokenHash && x.game_id === gameId)
    if (!inv) return { ok: false, reason: 'invalid' }
    if (inv.redeemed_at) return { ok: false, reason: 'redeemed' }
    if (now >= Date.parse(inv.expires_at)) return { ok: false, reason: 'expired' }
    inv.redeemed_at = new Date(now).toISOString()
    return { ok: true, gameId: inv.game_id }
  }
  async redeemedMarshalInvites(gameId: string, tokenHashes: string[]) {
    return this.marshalInviteRows.filter((x) => x.game_id === gameId && x.redeemed_at && tokenHashes.includes(x.token_hash)).map((x) => x.token_hash)
  }
  async expirePhoneMoves(gameId: string, nowMs: number) {
    for (const r of this.phoneMoveRows) {
      if (r.game_id === gameId && !r.redeemed_at && nowMs < Date.parse(r.expires_at)) r.expires_at = new Date(nowMs).toISOString()
    }
  }
  async createPhoneMove(row: Omit<PhoneMoveRow, 'id'>) {
    this.phoneMoveRows.push({ ...row, id: this.id('pm') })
  }
  async redeemPhoneMove(tokenHash: string, nowMs: number, gameId: string, newTokenHash: string): Promise<RedeemPhoneMoveResult> {
    // No await between the checks and the writes, so two calls can't both claim the move.
    const mv = this.phoneMoveRows.find((x) => x.token_hash === tokenHash && x.game_id === gameId)
    if (!mv) return { ok: false, reason: 'invalid' }
    if (mv.redeemed_at) return { ok: false, reason: 'redeemed' }
    if (nowMs >= Date.parse(mv.expires_at)) return { ok: false, reason: 'expired' }
    mv.redeemed_at = new Date(nowMs).toISOString()
    const p = this.playerRows.find((x) => x.id === mv.player_id)
    if (p) Object.assign(p, { token_hash: newTokenHash, push: null })
    return { ok: true, playerId: mv.player_id }
  }
  async addArena(r: NewSavedArena) {
    const row: SavedArenaRow = { ...r, id: this.id('ar'), created_at: this.nowIso(), updated_at: this.nowIso() }
    this.arenaRows.push(row)
    return structuredClone(row)
  }
  async updateArena(id: string, patch: Partial<Pick<SavedArenaRow, 'name' | 'draft' | 'arena' | 'water_checked'>>) {
    const row = this.arenaRows.find((x) => x.id === id)
    if (row) Object.assign(row, structuredClone(patch), { updated_at: this.nowIso() })
  }
  async arenaById(id: string) {
    const row = this.arenaRows.find((x) => x.id === id)
    return row ? structuredClone(row) : null
  }
  async arenasFor(organisationId: string) {
    return this.arenaRows
      .filter((x) => x.organisation_id === organisationId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map((x) => structuredClone(x))
  }
  async deleteArena(id: string) {
    this.arenaRows = this.arenaRows.filter((x) => x.id !== id)
  }
  async osmCacheGet(key: string, maxAgeMs: number) {
    const hit = this.osmCacheRows.get(key)
    return hit && this.clock() - hit.fetched_at < maxAgeMs ? structuredClone(hit.body) : null
  }
  async osmCachePut(key: string, body: unknown) {
    this.osmCacheRows.set(key, { body: structuredClone(body), fetched_at: this.clock() })
  }
  async hitRateLimit(key: string, windowMs: number, limit: number) {
    const windowStart = Math.floor(this.clock() / windowMs) * windowMs
    for (const k of this.rateRows.keys()) if (!k.endsWith(`|${windowStart}`)) this.rateRows.delete(k)
    const id = `${key}|${windowStart}`
    const count = (this.rateRows.get(id) ?? 0) + 1
    this.rateRows.set(id, count)
    return count <= limit
  }
  async takeCooldown(key: string, ms: number) {
    if ((this.cooldowns.get(key) ?? 0) > this.clock()) return false
    this.cooldowns.set(key, this.clock() + ms)
    return true
  }
}
