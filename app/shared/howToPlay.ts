import { SET, type Mode, type Side } from './deck.js'
import type { PowerUpKind } from './types.js'

export type SceneId =
  | 'runner-free'
  | 'checkin'
  | 'miss-two'
  | 'tag-ripped'
  | 'break-out'
  | 'runner-powerups'
  | 'sos'
  | 'chaser-start'
  | 'ping-circles'
  | 'rip-scan'
  | 'snapshot'
  | 'stop-rescue'
  | 'chaser-powerups'
  | 'endgame'
  // The check-in alerts guide (2026-12-10): a drawn phone, the thing to tap in lime.
  | 'alerts-share'
  | 'alerts-add'
  | 'alerts-open'
  | 'alerts-turn-on'
  | 'alerts-ios-settings'
  | 'alerts-ios-app'
  | 'alerts-allow'
  | 'alerts-address'
  | 'alerts-permissions'

export interface Card {
  scene: SceneId
  headline: string
  /** Plain text with `<b>` around the bold parts. Only `<b>` is ever interpreted by the player. */
  line: string
}

const RUNNER: Card[] = [
  { scene: 'runner-free', headline: "You're Dikejar", line: 'Hide, keep moving, and <b>stay free until time runs out</b>. Kejar get released after the hide time.' },
  { scene: 'checkin', headline: 'When it buzzes, check in', line: 'Phone in your pocket. When it buzzes, <b>slow down and open Kejar within 60 s</b>. One miss is free, so never check in at a sprint.' },
  { scene: 'miss-two', headline: "Miss two, you're out", line: 'One missed check-in is free. <b>Miss two in a row and you go to Penjara</b> automatically. Outside the play area at two check-ins in a row? You\'re out too.' },
  { scene: 'tag-ripped', headline: 'Tag ripped? Stop', line: 'If a Kejar rips your armband tag, stop and <b>walk to Penjara</b>. No running, no arguing: use SOS. At Penjara you get <b>one pull of the reel</b>. One slot sets you free.' },
  { scene: 'break-out', headline: 'Break them out', line: 'Scan the Penjara card, then <b>hold the key for 20 s</b> within 30 m. Let go and it waits 5 s, then resets. One rescuer at a time, and Kejar get warned. Everyone gets out once a game, with a <b>10 s head start</b>.' },
  { scene: 'runner-powerups', headline: 'Grab power-ups', line: 'Scan a <b>station</b> to draw a power-up. You hold <b>one at a time</b>, so use it before you grab another.' },
  { scene: 'sos', headline: 'Anything wrong? SOS', line: 'Hurt, lost, or a dispute? <b>Tap the ! in the corner, then hold for 1 second.</b> A marshal comes to you.' },
]

const CHASER_BEFORE_SNAPSHOT: Card[] = [
  { scene: 'chaser-start', headline: "You're Kejar", line: "<b>Wait at the start</b> until you're released. Then catch every Dikejar before time runs out." },
  { scene: 'ping-circles', headline: 'Pings show circles', line: 'Every few minutes, Dikejar show as <b>fuzzy circles</b> where they checked in. Dashed means they missed.' },
  { scene: 'rip-scan', headline: 'Rip, then scan', line: '<b>One hand, upper arm, tag only.</b> No grabbing or tackling. Then scan the tag to make it count.' },
]
const CHASER_SNAPSHOT: Card = { scene: 'snapshot', headline: 'They can see you too', line: 'When their phone buzzes, Dikejar see <b>where you were at that moment</b>. Move after the buzz.' }
const CHASER_AFTER_SNAPSHOT: Card[] = [
  { scene: 'stop-rescue', headline: 'Stop the rescue', line: 'A Dikejar breaking others out must <b>hold the key for 20 s</b>. Catch them at Penjara first and nobody gets out. Anyone freed gets a 10 s head start.' },
  { scene: 'chaser-powerups', headline: 'Grab power-ups', line: "Scan a <b>station</b> to draw a power-up. You hold <b>one at a time</b>. Hit a Durian? <b>You can't catch that Dikejar again.</b>" },
  { scene: 'sos', headline: 'Anything wrong? SOS', line: 'Hurt, or a dispute? <b>Tap the ! in the corner, then hold for 1 second.</b> Never sort it out physically.' },
]

const ENDGAME: Card = { scene: 'endgame', headline: 'Endgame', line: "Near the end, <b>something changes</b>. You'll find out when it happens." }

/** The story for one side. `endgame`: any endgame switch is on, so the last card shows. The cards are the same in Core and Full; only the power-up scene's stickers differ. */
export function cardsFor(side: Side, _mode: Mode, snapshot: boolean, endgame = false): Card[] {
  const last = endgame ? [ENDGAME] : []
  if (side === 'runner') return [...RUNNER, ...last]
  return [...CHASER_BEFORE_SNAPSHOT, ...(snapshot ? [CHASER_SNAPSHOT] : []), ...CHASER_AFTER_SNAPSHOT, ...last]
}

/** The stickers the power-up scene shows: this mode's deck for the side, once each, never a legendary. */
export function stickersFor(side: Side, mode: Mode): PowerUpKind[] {
  return [...new Set(SET[mode][side])].filter((k) => k !== 'dato')
}
