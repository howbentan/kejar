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
  shareCardData({ game: g, players, events: [], powerUps: [], track: [], chaserTracks: {}, meId, ...over })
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
    expect(shareCardData({ game: shown, players, events: [], powerUps: [], track: [], chaserTracks: {}, meId: 'r1' }).endgame).toBe('banjir')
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

describe('the badge (share card v2)', () => {
  const caught = (at: number, target: string, actor = 'c1', id?: string) => event('caught', T0 + at * MIN, { id: id ?? `k-${target}-${at}`, actor_id: actor, target_id: target })
  const stash = (by: string) => ({ lat: 3, lng: 101, claimedBy: by, claimedAt: iso(T0 + 20 * MIN) })
  const badge = (meId: string, over: Partial<Parameters<typeof shareCardData>[0]> = {}) => card(meId, over).badge
  const north = (m: number, at: number) => pos(3 + m / 111_195, 101, T0 + at * MIN)
  const two = [...players, player('c2', 'chaser', { name: 'Wei' })]

  it('hang hebat: the wanted runner at the whistle, never caught', () => {
    const hebat = game({ ended_at: iso(T0 + 50 * MIN), endgame: { kind: 'hebat', revealedAt: iso(T0 + 40 * MIN), wanted: 'r1', bountyAt: null } as never })
    expect(badge('r1', { game: hebat })).toEqual({ id: 'hebat', detail: 'wanted, never caught' })
  })

  it('power kaw kaw: used Settle with Dato Seri, and it comes before being freed or surviving', () => {
    const events = [caught(10, 'r1'), event('settled', T0 + 15 * MIN, { actor_id: 'r1', data: { freed: 2 } })]
    expect(badge('r1', { events, players: [{ ...aina, freed_once: true, freed_at: iso(T0 + 15 * MIN) }, hafiz, ben] })).toEqual({ id: 'kawkaw', detail: 'settled with dato seri' })
  })

  it('tak kena langsung: never out the whole game', () => {
    expect(badge('r1')).toEqual({ id: 'untouchable', detail: 'never caught, whole game' })
  })

  it('general adnan: the last Dikejar to go out in a Kejar win by everyone out', () => {
    const jailed = [{ ...aina, jailed: true }, { ...hafiz, jailed: true }, ben]
    expect(badge('r1', { events: [caught(10, 'r2'), caught(30, 'r1')], players: jailed })).toEqual({ id: 'adnan', detail: 'last dikejar standing' })
  })

  it('hero penjara: completed a rescue, which frees everyone in Penjara', () => {
    const events = [caught(10, 'r2'), event('jailbreak', T0 + 20 * MIN, { actor_id: 'r1', data: { freed: 3 } }), caught(25, 'r1'), caught(26, 'r2')]
    expect(badge('r1', { events })).toEqual({ id: 'hero', detail: 'freed everyone in penjara · 3' })
  })

  it('lepas lokap: caught, freed, and still free at the whistle', () => {
    expect(badge('r1', { events: [caught(10, 'r1'), caught(12, 'r2')], players: [{ ...aina, freed_once: true, freed_at: iso(T0 + 20 * MIN) }, hafiz, ben] })).toEqual({
      id: 'lokap',
      detail: 'caught, freed, survived',
    })
  })

  it('paus juta ringgit: found Super Ring', () => {
    const ring = game({ ended_at: iso(T0 + 50 * MIN), ring_stash: stash('r1') } as never)
    expect(badge('r1', { game: ring, events: [caught(12, 'r2'), caught(30, 'r1', 'c1'), event('auto-jailed', T0 + 31 * MIN, { target_id: 'r2' })] })).toEqual({
      id: 'paus',
      detail: 'found super ring',
    })
  })

  it('skill issue: the first Dikejar out; an undone catch passes it on', () => {
    expect(badge('r1', { events: [caught(10, 'r1'), caught(20, 'r2')] })?.id).toBe('skill')
    expect(badge('r2', { events: [caught(10, 'r2'), caught(20, 'r1'), event('kejar-undone', T0 + 21 * MIN, { data: { eventId: 'k-r1-20' } })] })?.id).toBe('skill')
    const undone = [caught(8, 'r2', 'c1', 'first'), event('kejar-undone', T0 + 9 * MIN, { data: { eventId: 'first' } }), caught(10, 'r1'), caught(40, 'r2')]
    expect(badge('r1', { events: undone })?.id).toBe('skill')
  })

  it('a disqualified Dikejar gets no badge, and the time they went out', () => {
    const d = card('r1', { players: [{ ...aina, disqualified_at: iso(T0 + 14 * MIN + 12_000) }, hafiz, ben] })
    expect(d.badge).toBeNull()
    expect(d.outAtMs).toBe(9 * MIN + 12_000)
  })

  it('pemburu hebat: my catch claimed the bounty; an auto-jail bounty gives nobody this badge', () => {
    const hebat = (bountyAt: number) => game({ ended_at: iso(T0 + 50 * MIN), endgame: { kind: 'hebat', revealedAt: iso(T0 + 40 * MIN), wanted: 'r1', bountyAt: iso(T0 + bountyAt * MIN) } as never })
    expect(badge('c1', { game: hebat(42), events: [caught(42, 'r1')] })).toEqual({ id: 'bounty', detail: 'caught hang hebat' })
    expect(badge('c1', { game: hebat(42), events: [event('auto-jailed', T0 + 42 * MIN, { target_id: 'r1' })] })?.id).not.toBe('bounty')
  })

  it('raja kejar: most catches, ties both get it, Super Ring catches count', () => {
    const events = [caught(10, 'r1', 'c2'), event('ring-locked', T0 + 20 * MIN, { actor_id: 'c1', target_id: 'r2', data: { firedAt: 'f' } }), caught(30, 'r2', 'c1')]
    expect(badge('c1', { players: two, events })).toEqual({ id: 'raja', detail: 'most catches · 2' })
    const tie = [caught(10, 'r1', 'c1'), event('ring-locked', T0 + 20 * MIN, { actor_id: 'c2', target_id: 'r2', data: { firedAt: 'f' } })]
    expect(badge('c1', { players: two, events: tie })?.id).toBe('raja')
    expect(badge('c2', { players: two, events: tie })?.id).toBe('raja')
  })

  it('hihihi and mak aku hijau: found Pontianak or Mak Kau Hijau', () => {
    const found = game({ ended_at: iso(T0 + 50 * MIN), bomoh_stash: stash('c1'), hijau_stash: stash('c2') } as never)
    expect(badge('c1', { game: found, players: two })).toEqual({ id: 'hihihi', detail: 'found pontianak' })
    expect(badge('c2', { game: found, players: two })).toEqual({ id: 'makaku', detail: 'found mak kau hijau' })
  })

  it('tangkap pertama: the first catch of the game', () => {
    const events = [caught(10, 'r1', 'c2'), caught(20, 'r2', 'c1'), caught(30, 'r1', 'c1')]
    expect(badge('c2', { players: two, events })).toEqual({ id: 'opener', detail: 'first catch of the game' })
  })

  it('shade sedih: walked the furthest of any Kejar, at least 1 km', () => {
    const far = Array.from({ length: 30 }, (_, i) => north(i * 60, 6 + i))
    const near = [north(0, 6), north(100, 7)]
    expect(badge('c2', { players: two, track: far, chaserTracks: { c1: near, c2: far } })).toEqual({ id: 'shade', detail: 'furthest walked · 1.7 km' })
    expect(badge('c1', { players: two, track: near, chaserTracks: { c1: near, c2: far } })).toBeNull()
  })

  it('counts the cards used', () => {
    expect(card('r1', { powerUps: [up('shield', 1, T0 + 10 * MIN), up('cloak', null, T0 + 20 * MIN)] }).cards).toBe(2)
  })
})

describe('share card v2 review fixes', () => {
  it('general adnan is never handed out by a Hang Hebat bounty win while a Dikejar is still free', () => {
    const hebat = game({ ended_at: iso(T0 + 50 * MIN), endgame: { kind: 'hebat', revealedAt: iso(T0 + 40 * MIN), wanted: 'r2', bountyAt: iso(T0 + 45 * MIN) } as never })
    const events = [
      event('caught', T0 + 10 * MIN, { id: 'a', actor_id: 'c1', target_id: 'r1' }),
      event('caught', T0 + 45 * MIN, { id: 'b', actor_id: 'c1', target_id: 'r2' }),
    ]
    // Aina was freed and is free at the whistle; Hafiz, the wanted runner, was caught last for the bounty.
    const ps = [{ ...aina, freed_once: true, freed_at: iso(T0 + 20 * MIN) }, { ...hafiz, jailed: true }, ben]
    expect(card('r2', { game: hebat, events, players: ps }).badge?.id).not.toBe('adnan')
  })
})
