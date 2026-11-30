import { describe, expect, it } from 'vitest'
import { event, game, iso, MIN, player, pos, T0 } from './fixtures.js'
import { shareCardData, thinRoute, tierOf, walkedMetres } from './shareCard.js'
import type { PowerUp } from './types.js'

// Default settings: hide 5 min, 45 min game, a ping every 5 min. Chase starts at T0+5, ends at T0+50, pings reveal at
// T0+10, +15 ... +45 (eight), each window opening 60 s before.
const STATIONS = [
  { lat: 3.002, lng: 101.002 },
  { lat: 3.004, lng: 101.006 },
]
const g = game({ ended_at: iso(T0 + 50 * MIN), arena: { ...game().arena, stations: STATIONS } })
const aina = player('r1', 'runner', { name: 'Aina', tag_id: 7 })
const hafiz = player('r2', 'runner', { name: 'Hafiz' })
const ben = player('c1', 'chaser', { name: 'Ben' })
const players = [aina, hafiz, ben]
const card = (meId: string, over: Partial<Parameters<typeof shareCardData>[0]> = {}) =>
  shareCardData({ game: g, players, events: [], powerUps: [], track: [], meId, ...over })
const up = (kind: PowerUp['kind'], station: number | null, atMs: number, player_id = 'r1'): PowerUp => ({
  id: `${kind}-${atMs}`, game_id: 'g1', player_id, kind, station, claimed_at: iso(atMs), used_at: null, consumed_at: null, sealed: false, taken_at: null, offer: null, twin_of: null, spot: null,
})

describe('tierOf', () => {
  it('reads the deck rarity, and every legendary is legendary', () => {
    expect(tierOf('shield')).toBe('common')
    expect(tierOf('toll')).toBe('rare')
    expect(tierOf('along')).toBe('epic')
    for (const k of ['dato', 'ring', 'bomoh', 'hijau'] as const) expect(tierOf(k)).toBe('legendary')
  })
})

describe('walkedMetres', () => {
  const north = (m: number) => 3 + m / 111_195
  it('adds up the hops between fixes', () => {
    expect(walkedMetres([pos(north(0), 101, T0), pos(north(100), 101, T0 + MIN), pos(north(200), 101, T0 + 2 * MIN)])).toBeCloseTo(200, 0)
  })
  it('skips a fix with poor accuracy and a jump no one could walk', () => {
    const bad = { ...pos(north(150), 101, T0 + MIN), accuracy_m: 200 }
    expect(walkedMetres([pos(north(0), 101, T0), bad, pos(north(100), 101, T0 + 2 * MIN)])).toBeCloseTo(100, 0)
    expect(walkedMetres([pos(north(0), 101, T0), pos(north(2000), 101, T0 + 5_000), pos(north(100), 101, T0 + MIN)])).toBeCloseTo(100, 0)
  })
  it('is 0 with no fixes', () => expect(walkedMetres([])).toBe(0))
})

describe('thinRoute', () => {
  it('keeps at most `max` points, the first and last among them', () => {
    const pts = Array.from({ length: 1000 }, (_, i) => ({ lat: i, lng: i }))
    const out = thinRoute(pts, 300)
    expect(out.length).toBeLessThanOrEqual(300)
    expect(out[0]).toEqual(pts[0])
    expect(out.at(-1)).toEqual(pts[999])
    expect(thinRoute(pts.slice(0, 10), 300)).toEqual(pts.slice(0, 10))
  })
})

describe('shareCardData', () => {
  it('a runner never caught: survived, and check-ins made of those due', () => {
    // A fix in the windows of the pings at +10 and +15 only.
    const track = [pos(3.005, 101.005, T0 + 9.5 * MIN), pos(3.005, 101.005, T0 + 14.5 * MIN)]
    const d = card('r1', { track })
    expect(d).toMatchObject({ side: 'runner', tag: '#07', name: 'Aina', park: 'Test park', lengthMs: 45 * MIN, caughtAtMs: null, freed: 0 })
    expect(d.checkins).toEqual({ made: 2, due: 8 })
    expect(d.route).toHaveLength(2)
  })

  it('a runner caught, freed and caught again: the first catch counts, and only windows before it are due', () => {
    const events = [
      event('caught', T0 + 36 * MIN + 20_000, { actor_id: 'c1', target_id: 'r1' }),
      event('jailbreak', T0 + 40 * MIN, { actor_id: 'r2', data: { freed: 1 } }),
      event('caught', T0 + 44 * MIN, { actor_id: 'c1', target_id: 'r1' }),
    ]
    const d = card('r1', { events })
    expect(d.caughtAtMs).toBe(31 * MIN + 20_000)
    expect(d.checkins!.due).toBe(6)
    expect(d.freed).toBe(0)
  })

  it('counts the Dikejar freed by my own jailbreaks only', () => {
    const events = [event('jailbreak', T0 + 20 * MIN, { actor_id: 'r1', data: { freed: 2 } }), event('jailbreak', T0 + 30 * MIN, { actor_id: 'r2', data: { freed: 1 } })]
    expect(card('r1', { events }).freed).toBe(2)
  })

  it("a Kejar's catches leave out undone ones, and the distance comes from their own fixes", () => {
    const events = [
      event('caught', T0 + 12 * MIN, { id: 'k1', actor_id: 'c1', target_id: 'r1' }),
      event('caught', T0 + 20 * MIN, { id: 'k2', actor_id: 'c1', target_id: 'r2' }),
      event('caught', T0 + 25 * MIN, { id: 'k3', actor_id: 'c1', target_id: 'r2' }),
      event('kejar-undone', T0 + 26 * MIN, { data: { eventId: 'k3' } }),
    ]
    const track = [pos(3, 101, T0 + 6 * MIN), pos(3 + 100 / 111_195, 101, T0 + 7 * MIN)]
    const d = card('c1', { events, track })
    expect(d).toMatchObject({ side: 'chaser', tag: null, name: 'Ben', catches: 2, checkins: null })
    expect(d.walkedM).toBeCloseTo(100, 0)
  })

  it('power-ups: no Sike, stations to their spot, none for no station or a missing one, in claim order', () => {
    const powerUps = [up('toyol', null, T0 + 30 * MIN), up('shield', 2, T0 + 10 * MIN), up('sike', 1, T0 + 12 * MIN), up('cloak', 99, T0 + 20 * MIN), up('flare', 1, T0 + 15 * MIN, 'r2')]
    expect(card('r1', { powerUps }).powers).toEqual([
      { kind: 'shield', tier: 'common', at: STATIONS[1] },
      { kind: 'cloak', tier: 'common', at: null },
      { kind: 'toyol', tier: 'epic', at: null },
    ])
  })

  it('with no fixes: no route and no distance', () => {
    const d = card('c1')
    expect(d.route).toEqual([])
    expect(d.walkedM).toBe(0)
  })

  it('names the endgame only once it was revealed, and the winner', () => {
    expect(card('r1').endgame).toBeNull()
    const shown = game({ ended_at: iso(T0 + 50 * MIN), endgame: { kind: 'banjir', revealedAt: iso(T0 + 40 * MIN) } as never })
    expect(shareCardData({ game: shown, players, events: [], powerUps: [], track: [], meId: 'r1' }).endgame).toBe('banjir')
    expect(card('r1').winner).toBe('runners')
  })
})

describe('review fixes', () => {
  it('a Dikejar sent to Penjara automatically is out from then: caught at that time, check-ins due only before it', () => {
    const events = [event('auto-jailed', T0 + 21 * MIN, { id: 'aj1', target_id: 'r1' })]
    const d = card('r1', { events })
    expect(d.caughtAtMs).toBe(16 * MIN)
    expect(d.checkins!.due).toBe(3)
    // An auto-jail a marshal undid does not count.
    expect(card('r1', { events: [...events, event('auto-jail-undone', T0 + 22 * MIN, { data: { eventId: 'aj1' } })] }).caughtAtMs).toBeNull()
  })

  it("a Kejar's Super Ring catches count, unless the arrest was undone", () => {
    const events = [
      event('ring-locked', T0 + 20 * MIN, { actor_id: 'c1', target_id: 'r1', data: { firedAt: 'f1' } }),
      event('ring-locked', T0 + 25 * MIN, { actor_id: 'c1', target_id: 'r2', data: { firedAt: 'f2' } }),
      event('arrest-ended', T0 + 26 * MIN, { target_id: 'r2', data: { outcome: 'undone', firedAt: 'f2' } }),
    ]
    expect(card('c1', { events }).catches).toBe(1)
  })

  it('standing still with GPS drift adds no distance', () => {
    const drift = Array.from({ length: 200 }, (_, i) => ({ ...pos(3 + ((i % 2) * 4) / 111_195, 101, T0 + i * 5_000), accuracy_m: 8 }))
    expect(walkedMetres(drift)).toBeLessThan(20)
  })

  it('leaves out a card still waiting for its pick, and shows a doubled card once', () => {
    const open = { ...up('toyol', 1, T0 + 49 * MIN), deal: { cards: ['toyol', 'shield'], backs: ['epic', 'common'], auto: 0 } } as PowerUp
    const twin = { ...up('shield', 2, T0 + 10 * MIN), id: 'twin', twin_of: 'shield-' + (T0 + 10 * MIN) } as PowerUp
    expect(card('r1', { powerUps: [up('shield', 2, T0 + 10 * MIN), twin, open] }).powers.map((p) => p.kind)).toEqual(['shield'])
  })
})
