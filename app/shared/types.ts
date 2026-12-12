export type Role = 'runner' | 'chaser' | 'marshal'
export type Phase = 'lobby' | 'hiding' | 'chasing' | 'ended'
export type CheckinMode = 'push' | 'schedule'
/** Core: the chase plus 4 simple power-ups. Full: everything (rules doc §1). */
export type GameMode = 'core' | 'full'

export interface LatLng {
  lat: number
  lng: number
}

/** A reported location; `at` is the server time it was received (ISO). */
export interface Position extends LatLng {
  accuracy_m: number
  at: string
}

export interface Settings {
  lengthMin: number
  hideMin: number
  pingMin: 2 | 3 | 5
  spectatorDelayMin: number
  checkinMode: CheckinMode
  mode: GameMode
  /**
   * Dikejar can see Kejar at check-in (chaser-snapshot design §5). Off by default. Games stored before this
   * setting existed have no value, so readers must test `settings.chaserSnapshot === true`.
   */
  chaserSnapshot: boolean
  /** Set at create, never by a client: the server had voice set up (Cloudflare Realtime), so Woki Toki is dealt. */
  woki?: boolean
  /**
   * How many players the organiser expects: only sets the crew suggestion and the vest count (the printed kit is
   * always armbands #01–#40). Games stored before this setting existed have none, so readers default to 20.
   */
  playersBand: 20 | 30 | 40
  /**
   * Which legendary cards this game uses. Only Full mode reads it. Bomoh isn't built yet, so it stays 'off'.
   * Older games have none: read them as the defaults.
   */
  legendaries: { dato: 'off' | 'stash'; bomoh: 'off' | 'stash'; ring: 'off' | 'stash'; hijau: 'off' | 'stash' }
  /**
   * When the organiser plans to start (home upgrades design): an ISO time, or null. It only informs (the home
   * countdown); it never starts the game. Older games have none: read them as null.
   */
  startsAt?: string | null
  /**
   * Which endgames the organiser allows (endgame design §3). Core only reads Bomba; Banjir Kilat is "coming soon", so
   * its switch is always off. Older games have none: read them as all off, so they never get an endgame.
   */
  endgames?: { bomba: 'on' | 'off'; hebat: 'on' | 'off'; pkp: 'on' | 'off'; banjir: 'on' | 'off' }
}

/** Spec §4.3 defaults. */
export const DEFAULT_SETTINGS: Settings = {
  lengthMin: 45,
  hideMin: 5,
  pingMin: 5,
  spectatorDelayMin: 2,
  checkinMode: 'push',
  mode: 'core',
  chaserSnapshot: false,
  playersBand: 20,
  legendaries: { dato: 'stash', bomoh: 'off', ring: 'off', hijau: 'off' },
  endgames: { bomba: 'on', hebat: 'on', pkp: 'on', banjir: 'on' },
}

export type EndgameKind = 'bomba' | 'hebat' | 'pkp' | 'banjir'

/**
 * The endgame rolled at start and kept secret until `revealedAt` is set. `wanted` is a player id (Hang Hebat only).
 * `bountyAt` is when the wanted runner went out; only an undo clears it.
 */
export interface EndgameState {
  kind: EndgameKind
  revealedAt: string | null
  wanted: string | null
  bountyAt: string | null
}

export interface Arena {
  id: string
  name: string
  boundary: LatLng[]
  jail: LatLng
  start: LatLng
  /** Power-up stations; index i is station i + 1. */
  stations?: LatLng[]
  /** Water cut out of the play area (lakes, ponds): outside for every rule. Absent = none. */
  holes?: LatLng[][]
  /** Toilets inside the play area, shown on maps. */
  toilets?: LatLng[]
}

/**
 * A live rescue (rules §9a). Only the server's clock counts held time. `heldMs` is the time banked from earlier
 * stretches; while the thumb is down `holdSince` is when this stretch began and `lastBeat` the latest heartbeat.
 * Once let go, `holdSince` and `lastBeat` are null and `releasedAt` starts the 5 s reset window. Every time is ISO.
 */
export interface RescueRecord {
  by: string
  startedAt: string
  heldMs: number
  holdSince: string | null
  lastBeat: string | null
  releasedAt: string | null
}

export interface Game {
  id: string
  code: string
  arena: Arena
  settings: Settings
  /** When the game was made (ISO, the column's default). Rows built before it was read may lack it. */
  created_at?: string
  started_at: string | null
  ended_at: string | null
  winner: 'runners' | 'chasers' | null
  /** Set while a marshal has the game paused. */
  paused_at: string | null
  /** Finished pauses, oldest first. */
  pauses: { from: string; to: string }[]
  /**
   * When the last free Dikejar went out (fair-play §1.4): the end is held for FINAL_WHISTLE_MS so a marshal can
   * undo a wrong last catch. Null when no whistle is pending (cleared again if someone is free).
   */
  final_whistle_at: string | null
  /**
   * The live held-key rescue at Penjara (rules §9a): one rescuer holds a button for 20 s in all. Null when no
   * rescue is going.
   */
  rescue: RescueRecord | null
  /** When the one '5 minutes left!' warning went out (rules §2.7). Null until then; set once per game. */
  five_warned_at: string | null
  /**
   * When the organiser cancelled the game (cancel design, 2026-11-16): it also set `ended_at`, so everything that
   * stops on an ended game stops, but there are no results. Null or missing for every other game. A cancelled lobby
   * still reads as phase 'lobby' (phaseAt checks started_at first): check this, or the view's `cancelled`, first.
   */
  cancelled_at?: string | null
  /** When this game's personal data was wiped (fair-play §1.8), 30 days after it ended. Null until then. */
  wiped_at: string | null
  /** When the organiser tapped Brief the players (ISO): the how-to-play story opens on every player's phone from then. Set once; older games have none. */
  briefed_at?: string | null
  /** Deck sets per side, fixed at start, and cards drawn so far (power-ups §5b). Older games have none. */
  runner_sets?: number | null
  chaser_sets?: number | null
  runner_draws?: number
  chaser_draws?: number
  /** Secret seed for the deck shuffle, set at start; never sent to players, so the next card can't be predicted. */
  deck_seed?: string | null
  /**
   * Dato Seri's hidden stash (jail design §4b): where the organiser or a marshal dropped the card, and who
   * scanned it first. Never sent to players as is: they get a fuzzy, unlabelled zone. Older games have none.
   */
  dato_stash?: DatoStash | null
  /**
   * Bomoh's hidden stash (jail design §2e): the purple card's drop spot and who scanned it first. Same shape and
   * secrecy as `dato_stash`. Older games have none.
   */
  bomoh_stash?: BomohStash | null
  /** Super Ring's and Mak Kau Hijau's hidden stashes: the same shape and secrecy as `bomoh_stash`. Older games have none. */
  ring_stash?: RingStash | null
  hijau_stash?: HijauStash | null
  /** Mak Kau Hijau's run, once a player scans the green card; null or absent before that. */
  hijau?: HijauRun | null
  /** The endgame rolled at start. Never sent to a client before `revealedAt` is set. Older games have none. */
  endgame?: EndgameState | null
  /** Woki Toki's open voice channel (shared/woki.ts); null or absent when closed. */
  woki?: import('./woki.js').WokiState | null
  /**
   * The organiser's packing list: `ticks` maps an item id to the label it was ticked under (the item un-ticks
   * itself if its label changes), and `placed` is which cards are taped up. Older games have none.
   */
  kit?: { ticks: Record<string, string>; placed: Record<string, boolean> }
}

export interface DatoStash {
  /**
   * The secret on the printed ★ card (QR `datoQr(code)`): the code of the yellow card assigned to this game, so a
   * copy of any other card (or of the public sheet) never claims it (ruling R15). Never sent to players. Games
   * made before it existed have none, and their card claims nothing until a drop gives them one.
   */
  code?: string
  /**
   * The organisation's reusable yellow card this game was assigned, kept for the game's life. Games made before
   * card sets existed have none, and claim against `code` alone.
   */
  card?: { id: string; letter: string }
  /** Where the card was dropped; null until the organiser or a marshal drops it. */
  lat: number | null
  lng: number | null
  claimedBy: string | null
  claimedAt: string | null
}

/** Bomoh's hidden stash: the same shape as `DatoStash`, kept apart so the two legendaries stay independent. */
export interface BomohStash {
  /** The secret on the printed purple card; never sent to players. See `DatoStash.code`. */
  code?: string
  /** The organisation's reusable purple card this game was assigned. See `DatoStash.card`. */
  card?: { id: string; letter: string }
  /** Where the card was dropped; null until the organiser or a marshal drops it. */
  lat: number | null
  lng: number | null
  claimedBy: string | null
  claimedAt: string | null
}

/** Super Ring's hidden stash (the runner legendary): the same shape as `BomohStash`. */
export type RingStash = BomohStash
/** Mak Kau Hijau's hidden stash (the chaser legendary): the same shape as `BomohStash`. */
export type HijauStash = BomohStash

/** Which legendary a card-lifecycle function acts on: Dato Seri, Bomoh, Super Ring or Mak Kau Hijau. */
export type LegendaryKind = 'dato' | 'bomoh' | 'ring' | 'hijau'

/**
 * Mak Kau Hijau's run (stored on `games.hijau`): who claimed the green card, when its window opens and closes,
 * when the push went out, when it settled, and which players tapped green in time.
 */
export interface HijauRun {
  claimedBy: string
  claimedAt: string
  startsAt: string
  deadline: string
  sentAt: string | null
  settledAt: string | null
  tapped: string[]
  /** Who the push went to (set with `sentAt`, empty before): only they can tap, see the takeover or be jailed. */
  targets: string[]
  /**
   * Where each runner was when they tapped (their fix on the tap, else their latest from the last 20 s), keyed by
   * player id, with the tap's time. A tap with no usable fix has none. The Kejar see these spots until the next ping.
   */
  fixes?: Record<string, HijauFix>
  /** Set when it settles: the end of Penjara's 3-minute lock, or null when the run was void. */
  lockedUntil?: string | null
}

/** A tapper's spot for the Kejar's map (see `HijauRun.fixes`). */
export interface HijauFix {
  lat: number
  lng: number
  at: string
}

/**
 * A runner's house arrest (Super Ring), stored on `players.arrest` (null when not arrested). `center` and
 * `startedAt` are null while waiting for the runner to open Kejar.
 */
export interface Arrest {
  firedAt: string
  route: 'catch' | 'auto-jail' | 'hijau' | 'banjir'
  by: string | null
  center: LatLng | null
  startedAt: string | null
  ringId: string
  catchEventId: string | null
  /** The `arrested` event's id, on every route (`firedAt` moves on resume, so it can't find the event). */
  eventId?: string | null
}

/** Which side a Tupperware slip is printed for. */
export type TupperSide = 'dikejar' | 'kejar'

/**
 * A printed single-use slip for the Tupperware side quest. The token is stored as-is so the print page can redraw
 * the sheet; it only ever reaches the organiser. `bound_game_id` is the one game it was first scanned in.
 */
export interface Slip {
  id: string
  organisation_id: string
  side: TupperSide
  number: number
  token: string
  bound_game_id: string | null
  bound_at: string | null
  used_at: string | null
  used_by: string | null
}

/** A stash that has been dropped somewhere, without its secret code. */
export interface PlacedStash {
  lat: number
  lng: number
  claimedBy: string | null
  claimedAt: string | null
}

/** The dropped stash's spot and claim, or null when there's no stash or it hasn't been dropped yet. */
export function placedStash(s: DatoStash | null | undefined): PlacedStash | null {
  if (!s || typeof s.lat !== 'number' || typeof s.lng !== 'number') return null
  return { lat: s.lat, lng: s.lng, claimedBy: s.claimedBy, claimedAt: s.claimedAt }
}

export interface Player {
  id: string
  game_id: string
  name: string
  role: Role | null
  tag_id: number | null
  accepted_at: string
  caught_at: string | null
  caught_by: string | null
  jailed: boolean
  freed_once: boolean
  /** When this runner was last released from Penjara (ISO), or null if never. */
  freed_at: string | null
  /** Until when this just-freed runner cannot be tagged (ISO; rules §9a head start). Null or absent when none. */
  head_start_until?: string | null
  /** When this runner last pulled the Penjara reel (ISO), or null. One pull per jail stay: a pull older than `caught_at` is spent. */
  reel_pulled_at: string | null
  push: PushSubscriptionJSON | null
  /** Set when a marshal removed this player from the game. */
  removed_at: string | null
  /** Alert flags: currently outside the play area; left the start point early. */
  outside: boolean
  left_start: boolean
  /** Luar Garisan: when this player's first report outside the play area was taken (ISO), cleared by a report back inside. */
  out_warned_at?: string | null
  /** Luar Garisan: when this player was disqualified for leaving the play area twice in a row (ISO). Permanent for the round. */
  disqualified_at?: string | null
  /** Banjir Kilat: when this runner's 30 s in the water started (ISO), cleared once they're back on dry land or in Penjara. */
  flooded_at?: string | null
  /** Tupperware side quest: when this player's one try was spent (ISO), set once. */
  side_quest_at?: string | null
  /** How to play: when this player opened the story, and when they tapped I'm ready (ISO). Each is set once. */
  brief_opened_at?: string | null
  brief_ready_at?: string | null
  /** Cheese Ais: this chaser is frozen until this time (ISO). Null or past means free. */
  frozen_until?: string | null
  /** Super Ring: this runner's house arrest, or null/absent when not arrested. */
  arrest?: Arrest | null
}

export interface Ping {
  game_id: string
  seq: number
  alert_at: string
  reveal_at: string
  alerted: boolean
  revealed: boolean
  /** When the alert was claimed (store clock); null until it goes out. Late alerts don't count toward auto-jail. */
  alert_sent_at: string | null
}

export type EventType =
  | 'joined'
  | 'roles'
  | 'started'
  | 'chase'
  | 'ping'
  | 'caught'
  | 'jailbreak'
  | 'ended'
  | 'powerup'
  | 'used'
  | 'shielded'
  | 'sos'
  | 'report'
  | 'outside'
  /** A first report outside the play area (Luar Garisan). data: { who } */
  | 'out-warned'
  /** A second consecutive report outside: disqualified for the round. data: { who } */
  | 'luar-garisan'
  | 'missed'
  | 'left-start'
  | 'handled'
  | 'paused'
  | 'resumed'
  | 'removed'
  /** A marshal added a removed player back. data: { name } */
  | 'restored'
  | 'auto-jailed'
  | 'auto-jail-undone'
  | 'sos-details'
  | 'sos-responding'
  | 'rated'
  /** Jom mamak: the ballot's options, found once after the end. actor null. data: { options: MamakOption[] } */
  | 'mamak-options'
  /** Jom mamak: a vote (one per player, the latest). actor: the voter. data: { option } (an index into the options) */
  | 'mamak-vote'
  /** Jom mamak: where the organiser locked the group (the latest wins). actor null. data: { place: MamakPlace } */
  | 'mamak-locked'
  /** Jom mamak: the player tapped "i'm good" and isn't coming. actor: the player. data: {} */
  | 'mamak-declined'
  | 'stolen'
  /** Someone opened a Tupperware. The feed never says who, or which legendary it was (jail design §4c). */
  | 'legendary'
  /** Dato Seri's Settle freed `data.freed` runners. Visible, but never names the card (jail design §4). */
  | 'settled'
  /** A wrong Tupperware slip: this player's one try in this game is gone. Never in a feed or an alert. data: {} */
  | 'slip-miss'
  /** A marshal or the organiser undid a chaser's catch (fair-play §1.4). target: the runner. data: { eventId, who } */
  | 'kejar-undone'
  /** The last free Dikejar went out: the end is held for 60 s (fair-play §1.4). data: {} */
  | 'final-whistle'
  /** A free runner scanned Penjara and the held-key rescue began (rules §9a). actor: the rescuer. data: { who } */
  | 'rescue-started'
  /** The rescue ended with nobody out. actor: the rescuer. data: { reason: 'caught' | 'left' | 'removed' | 'locked' | 'reset' } */
  | 'rescue-failed'
  /** A jailed runner landed on the reel's free slot and walked out. actor: the runner. data: { who } */
  | 'reel-free'
  /** The one '5 minutes left!' warning of the game (rules §2.7). data: {} */
  | 'five-left'
  /** A runner froze a chaser with Cheese Ais. actor: the runner, target: the chaser. data: { until } */
  | 'frozen'
  /** A runner was put under house arrest by Super Ring. target: the runner. data: { route } */
  | 'arrested'
  /** A house arrest ended. target: the runner. data: { outcome: 'free' | 'revoked' | 'undone' } */
  | 'arrest-ended'
  /** A chaser's catch landed on a runner under house arrest. actor: the chaser, target: the runner. data: {} */
  | 'ring-locked'
  /** Mak Kau Hijau's green window opened. data: { deadline } */
  | 'hijau'
  /** Mak Kau Hijau settled. data: { jailed: number; void: boolean } */
  | 'hijau-done'
  /** The endgame was revealed. data: { kind, wanted?, who? } (`wanted` is the runner's id, `who` their name) */
  | 'endgame'
  /** Hang Hebat's bounty passed on. target: the new wanted runner. data: { who } */
  | 'wanted'

export type PowerUpKind =
  /** The empty card: a scan that dealt it gets nothing (it never sits in a hand). */
  | 'sike'
  | 'decoy'
  | 'shield'
  | 'cloak'
  | 'flare'
  | 'focus'
  | 'toyol'
  | 'along'
  | 'grab'
  | 'dato'
  | 'cheese'
  | 'combo'
  | 'toll'
  | 'ring'
  /** Woki Toki (2026-12-01): the free Dikejar can talk by push-to-talk voice for 3 minutes. Epic, Dikejar, Full. */
  | 'woki'

export interface PowerUp {
  id: string
  game_id: string
  player_id: string
  kind: PowerUpKind
  /** The station it was claimed at; null for a card Abang Grab delivered. */
  station: number | null
  claimed_at: string
  used_at: string | null
  consumed_at: string | null
  /** Delivered by Abang Grab: can't be stolen (power-ups §6.3). */
  sealed: boolean
  /** Set when Toyol or Ah Long took this card; a taken card is gone from every hand. */
  taken_at: string | null
  /**
   * An open pick (playtest batch §2.1): the five cards a station scan dealt, each one's back colour, and the index the
   * server settles on if nobody picks in time. Set while the player chooses (the card is sealed and out of the hand);
   * null once picked.
   */
  deal?: { cards: PowerUpKind[]; backs: ('common' | 'rare' | 'epic')[]; auto: number } | null
  /** Abang Grab's open offer (power-ups §6.3): the top 3 cards of the holder's deck, until one is picked. */
  offer: PowerUpKind[] | null
  /** Nasi Lemak KFC: the id of the card this one doubles; null for an ordinary card. */
  twin_of: string | null
  /** Tee And Gee: where the gate stands once placed; null otherwise. */
  spot: LatLng | null
}

export interface GameEvent {
  id: string
  game_id: string
  at: string
  type: EventType
  actor_id: string | null
  target_id: string | null
  data: Record<string, unknown>
}

export interface Results {
  winner: 'runners' | 'chasers'
  survivors: string[]
  longestSurvivor: { id: string; ms: number } | null
  mostCatches: { id: string; count: number } | null
  jailbreakHero: { id: string; freed: number } | null
}
