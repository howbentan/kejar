import { toWall } from './clock.js'
import type { Game, Player } from './types.js'

/**
 * Woki Toki (design 2026-12-01): an epic Dikejar card that opens push-to-talk voice for every free Dikejar for 3
 * minutes. The channel's end is kept on the game clock, so a pause closes it and resume gives back the time it had.
 */
export const WOKI_MS = 180_000

/** The open channel: when it ends on the game clock, and who has joined (their Cloudflare session and track). */
export interface WokiState {
  endsAtGame: number
  members: Record<string, WokiMember>
}

/**
 * A joined player: their Cloudflare session, their mic track's name and its mid (to close it), when they joined (a
 * rejoin gets a new stamp, so the crew pull them again), and the mids of the crew's tracks they pulled (closed with
 * theirs when they're dropped).
 */
export interface WokiMember {
  sessionId: string
  trackName: string
  mid?: string
  joinedAt?: number
  pulled?: string[]
}

/** On the channel: a runner who is free right now (house arrest counts as free). */
export const wokiEligible = (p: Pick<Player, 'role' | 'jailed' | 'removed_at'> & { disqualified_at?: string | null }): boolean =>
  p.role === 'runner' && !p.jailed && !p.disqualified_at && !p.removed_at

/** A wall-clock moment on the game clock: the time minus every pause before it. */
function gameTimeAt(game: Pick<Game, 'pauses' | 'paused_at'>, wall: number): number {
  let t = wall
  for (const p of game.pauses) {
    const from = Date.parse(p.from)
    if (from < wall) t -= Math.min(Date.parse(p.to), wall) - from
  }
  if (game.paused_at && Date.parse(game.paused_at) < wall) t -= wall - Date.parse(game.paused_at)
  return t
}

/** When the channel ends on the wall clock (pauses so far pushed in), or null when there is none. */
export function wokiEndsAt(game: Pick<Game, 'woki' | 'pauses' | 'paused_at'>, now: number): number | null {
  return game.woki ? toWall(game as Game, game.woki.endsAtGame, now) : null
}

/** Open and talking: a channel whose end is still ahead, and the game not paused. */
export function wokiLive(game: Pick<Game, 'woki' | 'pauses' | 'paused_at'>, now: number): boolean {
  const end = wokiEndsAt(game, now)
  return end !== null && !game.paused_at && now < end
}

/** The channel after a Woki Toki is used: a full 3 minutes from now, keeping who joined if it was still open. */
export function wokiAfterUse(game: Pick<Game, 'woki' | 'pauses' | 'paused_at'>, now: number): WokiState {
  const open = wokiLive(game, now)
  return { endsAtGame: gameTimeAt(game, now) + WOKI_MS, members: open && game.woki ? { ...game.woki.members } : {} }
}
