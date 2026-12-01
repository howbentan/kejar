import { describe, expect, it } from 'vitest'
import { game, iso, MIN, player, T0 } from './fixtures.js'
import { WOKI_MS, wokiAfterUse, wokiEligible, wokiEndsAt, wokiLive } from './woki.js'

const NOW = T0 + 20 * MIN

describe('Woki Toki channel rules', () => {
  it('opens for 3 minutes from now on the game clock', () => {
    const g = game()
    const w = wokiAfterUse(g, NOW)
    expect(w.members).toEqual({})
    expect(wokiEndsAt({ ...g, woki: w }, NOW)).toBe(NOW + WOKI_MS)
    expect(wokiLive({ ...g, woki: w }, NOW + WOKI_MS - 1)).toBe(true)
    expect(wokiLive({ ...g, woki: w }, NOW + WOKI_MS)).toBe(false)
  })

  it('a second use while open extends to a full 3 minutes from then and keeps who joined', () => {
    const g0 = game()
    const open = { ...g0, woki: { ...wokiAfterUse(g0, NOW), members: { r1: { sessionId: 's1', trackName: 'r1' } } } }
    const later = NOW + 2 * MIN
    const w = wokiAfterUse(open, later)
    expect(wokiEndsAt({ ...g0, woki: w }, later)).toBe(later + WOKI_MS)
    expect(w.members).toEqual({ r1: { sessionId: 's1', trackName: 'r1' } })
    // Used again after it ended: a fresh channel with nobody on it.
    expect(wokiAfterUse(open, NOW + 10 * MIN).members).toEqual({})
  })

  it('a pause closes it, and the end moves later by the pause', () => {
    const g0 = game()
    const w = wokiAfterUse(g0, NOW)
    const paused = { ...g0, woki: w, paused_at: iso(NOW + MIN) }
    expect(wokiLive(paused, NOW + MIN + 1000)).toBe(false)
    const resumed = { ...g0, woki: w, pauses: [{ from: iso(NOW + MIN), to: iso(NOW + 3 * MIN) }] }
    expect(wokiEndsAt(resumed, NOW + 4 * MIN)).toBe(NOW + WOKI_MS + 2 * MIN)
    expect(wokiLive(resumed, NOW + 4 * MIN)).toBe(true)
  })

  it('only free Dikejar are on it; house arrest counts as free', () => {
    expect(wokiEligible(player('r1', 'runner'))).toBe(true)
    expect(wokiEligible(player('r1', 'runner', { arrest: { route: 'catch' } as never }))).toBe(true)
    expect(wokiEligible(player('r1', 'runner', { jailed: true }))).toBe(false)
    expect(wokiEligible(player('r1', 'runner', { disqualified_at: iso(NOW) } as never))).toBe(false)
    expect(wokiEligible(player('r1', 'runner', { removed_at: iso(NOW) }))).toBe(false)
    expect(wokiEligible(player('c1', 'chaser'))).toBe(false)
  })

  it('closed when there is no channel', () => {
    expect(wokiEndsAt(game(), NOW)).toBeNull()
    expect(wokiLive(game(), NOW)).toBe(false)
  })
})
