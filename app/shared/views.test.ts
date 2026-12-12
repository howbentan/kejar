import { describe, expect, it } from 'vitest'
import { event, game, iso, MIN, ping, player, pos, T0 } from './fixtures.js'
import { distanceM } from './geo.js'
import { DEFAULT_SETTINGS, type Game, type GameEvent, type Player, type Position, type PowerUp } from './types.js'
import { BONUS_SEQ_BASE, pingTimes, SCHEDULED_ALERT_LEAD_MS } from './clock.js'
import { CHASER_SNAPSHOT_FUZZ_M, viewFor } from './views.js'
import { STATION_LOCK_MS } from './powerups.js'

const g = game()
const NOW = T0 + 16 * MIN // chase started at +5; pings revealed at +10 and +15
const pings = [ping(1, T0 + 10 * MIN), ping(2, T0 + 15 * MIN)]

const chaser = player('c1', 'chaser', { name: 'Ben' })
const aina = player('r1', 'runner', { name: 'Aina', tag_id: 7 })
const hafiz = player('r2', 'runner', { name: 'Hafiz', tag_id: 3 })
const wei = player('r3', 'runner', { name: 'Wei', tag_id: 14 })
const siti = player('m1', 'marshal', { name: 'Siti' })
/** The organiser's own view: the synthetic player the state action builds for them. */
const organiserMe: Player = { ...siti, id: 'host', name: 'Organiser' }
const players = [chaser, aina, hafiz, wei, siti]

const A = { lat: 3.002, lng: 101.002 }
const B = { lat: 3.004, lng: 101.004 }
const positions: Record<string, Position[]> = {
  c1: [pos(3.005, 101.005, NOW - 5_000)],
  r1: [pos(A.lat, A.lng, T0 + 14.9 * MIN), pos(B.lat, B.lng, T0 + 15.5 * MIN)],
  r2: [pos(3.003, 101.003, T0 + 9 * MIN)],
  m1: [pos(3.006, 101.006, NOW - 2_000)],
}

const view = (me: Player, over: Partial<Parameters<typeof viewFor>[0]> = {}) =>
  viewFor({ game: g, me, players, positions, pings, events: [], now: NOW, results: null, powerUps: [], ...over })

describe('chaser view', () => {
  it('chaser sees runners fuzzed at the last reveal, not live', () => {
    const dot = view(chaser).dots.find((d) => d.id === 'r1')!
    expect(dot.kind).toBe('runner')
    expect(dot.fuzzy).toBe(true)
    expect(dot.label).toBe('#07')
    expect(distanceM(dot, A)).toBeLessThanOrEqual(15)
    expect(distanceM(dot, B)).toBeGreaterThan(100)
  })

  it('missed check-in shows last known position, flagged', () => {
    const dot = view(chaser).dots.find((d) => d.id === 'r2')!
    expect(dot.missed).toBe(true)
    expect(distanceM(dot, { lat: 3.003, lng: 101.003 })).toBeLessThanOrEqual(15)
  })

  it('a location sent before the 60 s window shows as missed, one inside it does not', () => {
    const at = (ms: number) => ({ ...positions, r2: [pos(3.003, 101.003, T0 + 15 * MIN - ms)] })
    expect(view(chaser, { positions: at(61_000) }).dots.find((d) => d.id === 'r2')!.missed).toBe(true)
    expect(view(chaser, { positions: at(55_000) }).dots.find((d) => d.id === 'r2')!.missed).toBeUndefined()
    expect(view(chaser, { positions: at(30_000) }).dots.find((d) => d.id === 'r2')!.missed).toBeUndefined()
  })

  it('runner with no position at reveal is listed as never checked in', () => {
    const v = view(chaser)
    expect(v.dots.find((d) => d.id === 'r3')).toBeUndefined()
    expect(v.feed.map((f) => f.text)).toContain('#14 never checked in')
  })

  it('shows no runner dots before the first reveal', () => {
    const v = view(chaser, { pings: [], now: T0 + 6 * MIN })
    expect(v.dots.filter((d) => d.kind === 'runner')).toEqual([])
  })

  it('never shows jailed runners', () => {
    const jailed = { ...aina, jailed: true }
    const v = view(chaser, { players: [chaser, jailed, hafiz, wei, siti] })
    expect(v.dots.find((d) => d.id === 'r1')).toBeUndefined()
  })
})

describe('a just-jailed runner slides off before disappearing for good', () => {
  const caughtAt = T0 + 14 * MIN
  const lastSeenAt = T0 + 13.5 * MIN
  const positionsBeforeCaught = { ...positions, r1: [pos(A.lat, A.lng, lastSeenAt)] }

  it('a runner auto-jailed in the last 15s still has a dot, for the slide-off moment', () => {
    const jailed = { ...aina, jailed: true, caught_at: iso(caughtAt) }
    const v = view(chaser, { players: [chaser, jailed, hafiz, wei, siti], positions: positionsBeforeCaught, now: caughtAt + 5_000 })
    expect(v.dots.find((d) => d.id === 'r1')).toMatchObject({ lat: A.lat, lng: A.lng, caughtAt: iso(caughtAt) })
  })

  it('a runner jailed more than 15s ago has no dot, as today', () => {
    const jailed = { ...aina, jailed: true, caught_at: iso(caughtAt) }
    const v = view(chaser, { players: [chaser, jailed, hafiz, wei, siti], positions: positionsBeforeCaught, now: caughtAt + 20_000 })
    expect(v.dots.find((d) => d.id === 'r1')).toBeUndefined()
  })

  it('a runner whose auto-jail is undone mid-window does not keep sliding', () => {
    const unjailed = { ...aina, jailed: false, caught_at: iso(caughtAt) }
    const v = view(chaser, { players: [chaser, unjailed, hafiz, wei, siti], positions: positionsBeforeCaught, now: caughtAt + 5_000 })
    const dot = v.dots.find((d) => d.id === 'r1')
    expect(dot).toMatchObject({ kind: 'runner' }) // back to an ordinary free-runner dot, not mid-slide
    expect(dot?.caughtAt).toBeUndefined()
  })

  it('a marshal also sees a just-jailed runner mid-slide', () => {
    const jailed = { ...hafiz, jailed: true, caught_at: iso(caughtAt) }
    const v = view(siti, { players: [chaser, aina, jailed, wei, siti], now: caughtAt + 5_000 })
    expect(v.dots.find((d) => d.id === 'r2')).toMatchObject({ kind: 'runner', caughtAt: iso(caughtAt) })
  })

  it('a free runner viewing teammates also sees one mid-slide to Penjara', () => {
    const jailed = { ...hafiz, jailed: true, caught_at: iso(caughtAt) }
    const v = view(aina, { players: [chaser, aina, jailed, wei, siti], now: caughtAt + 5_000 })
    expect(v.dots.find((d) => d.id === 'r2')).toMatchObject({ kind: 'teammate', caughtAt: iso(caughtAt) })
  })
})

describe('runner view', () => {
  it('runner sees teammates but never chasers', () => {
    const v = view(aina)
    expect(v.dots.find((d) => d.id === 'r1')?.kind).toBe('me')
    expect(v.dots.find((d) => d.id === 'r2')?.kind).toBe('teammate')
    expect(v.dots.some((d) => d.kind === 'chaser')).toBe(false)
  })

  it('chaserNearby only when a fresh chaser fix is within 100 m', () => {
    const me = pos(3.0, 101.0, NOW - 5_000)
    const at = (dLat: number, ageMs: number) => ({ c1: [pos(3.0 + dLat, 101.0, NOW - ageMs)], r1: [me] })
    expect(view(aina, { positions: at(0.0008, 5_000) }).chaserNearby).toBe(true) // ~89 m, fresh
    expect(view(aina, { positions: at(0.0008, 2 * MIN) }).chaserNearby).toBe(false) // stale
    expect(view(aina, { positions: at(0.0011, 5_000) }).chaserNearby).toBe(false) // ~122 m
  })

  it('is never true for a chaser', () => {
    expect(view(chaser).chaserNearby).toBe(false)
  })
})

describe('marshal and jailed views', () => {
  it('marshal sees everyone live', () => {
    const v = view(siti)
    expect(v.dots.find((d) => d.id === 'r1')).toMatchObject({ kind: 'runner', lat: B.lat, lng: B.lng })
    expect(v.dots.find((d) => d.id === 'c1')?.kind).toBe('chaser')
  })

  it('jailed runner sees everyone delayed by the spectator delay', () => {
    const jailed = { ...hafiz, jailed: true }
    const ps = { ...positions, c1: [pos(3.001, 101.001, NOW - 3 * MIN), pos(3.009, 101.009, NOW - 1 * MIN)] }
    const v = view(jailed, { players: [chaser, aina, jailed, wei, siti], positions: ps })
    expect(v.dots.find((d) => d.id === 'c1')).toMatchObject({ lat: 3.001, lng: 101.001 })
  })

  it('a marshal sees the live position of a runner with an open SOS', () => {
    const events = [event('sos', T0, { actor_id: 'r1', data: { who: 'Aina #07' } })]
    const v = view(siti, { events, positions: { ...positions, r1: [pos(3.01, 101.01, T0 + MIN)] } })
    expect(v.sosPositions.r1).toEqual({ lat: 3.01, lng: 101.01 })
  })

  it('sosPositions is empty once the SOS is handled', () => {
    const events = [event('sos', T0, { actor_id: 'r1' }), event('handled', T0 + MIN, { data: { eventId: `sos-${T0}` } })]
    const v = view(siti, { events })
    expect(v.sosPositions).toEqual({})
  })

  it('sosPositions is empty for non-marshal roles even with an open SOS', () => {
    const events = [event('sos', T0, { actor_id: 'r1' })]
    const v = view(aina, { events, positions: { ...positions, r1: [pos(3.01, 101.01, T0 + MIN)] } })
    expect(v.sosPositions).toEqual({})
  })
})

describe('timers and counts', () => {
  it('gives the next alert and reveal during the chase', () => {
    const v = view(aina)
    expect(v.nextRevealAt).toBe(T0 + 20 * MIN)
    expect(v.nextAlertAt).toBe(T0 + 20 * MIN - SCHEDULED_ALERT_LEAD_MS)
  })
  it('counts free and jailed runners', () => {
    const v = view(chaser, { players: [chaser, { ...aina, jailed: true }, hafiz, wei, siti] })
    expect(v.counts).toEqual({ runnersFree: 2, runnersJailed: 1, runnersLuarGarisan: 0, chasers: 1 })
  })
})

describe('end of game and jail details', () => {
  it('shares the roster once the game has ended so results can show names', () => {
    const v = view(aina, { game: game({ ended_at: new Date(NOW).toISOString() }) })
    expect(v.roster.map((r) => r.name)).toContain('Ben')
  })
  it('hides the roster from players mid-game', () => {
    expect(view(aina).roster).toEqual([])
  })
  it("gives marshals each runner's Penjara details, naming the catcher rather than their id", () => {
    const caughtAt = iso(NOW - 2 * MIN)
    const caught = { ...aina, jailed: true, caught_by: 'c1', caught_at: caughtAt }
    const auto = { ...hafiz, jailed: true, freed_once: true }
    const roster = view(siti, { players: [chaser, caught, auto, wei, siti] }).roster
    expect(roster.find((r) => r.id === 'r1')).toMatchObject({ caught_by: 'Ben', caught_at: caughtAt, freed_once: false })
    expect(roster.find((r) => r.id === 'r2')).toMatchObject({ caught_by: null, freed_once: true })
  })
  it('tells a jailed runner who caught them', () => {
    const jailed = { ...aina, jailed: true, caught_by: 'c1' }
    expect(view(jailed, { players: [chaser, jailed, hafiz, wei, siti] }).caughtBy).toBe('Ben')
    expect(view(aina).caughtBy).toBeNull()
  })
})

describe('ping moment', () => {
  it('tells every player when the last ping went out', () => {
    expect(view(aina).lastRevealAt).toBe(T0 + 15 * MIN)
    expect(view(chaser).lastRevealAt).toBe(T0 + 15 * MIN)
  })
  it('is null before the first ping', () => {
    expect(view(aina, { pings: [] }).lastRevealAt).toBeNull()
  })
  it('tells a free Dikejar whether the last ping put them on the map', () => {
    expect(view(aina).pingShowedMe).toBe(true)
    // Wei never checked in, so the ping showed nobody there.
    expect(view(wei).pingShowedMe).toBe(false)
    // Ponteng's cloak, used before the ping, hides Aina from it.
    const cloak: PowerUp = {
      id: 'u1', game_id: 'g1', player_id: 'r1', kind: 'cloak', station: 1,
      claimed_at: new Date(T0 + 13 * MIN).toISOString(), used_at: new Date(T0 + 14 * MIN).toISOString(),
      consumed_at: null, sealed: false, taken_at: null, offer: null, twin_of: null, spot: null,
    }
    expect(view(aina, { powerUps: [cloak] }).pingShowedMe).toBe(false)
    expect(view(chaser).pingShowedMe).toBe(false)
  })
})

describe('final whistle', () => {
  it('carries when the hold began, or null when there was none', () => {
    expect(view(aina).finalWhistleAt).toBeNull()
    const at = T0 + 15.5 * MIN
    expect(view(aina, { game: { ...g, final_whistle_at: iso(at) } }).finalWhistleAt).toBe(at)
  })
})

describe('two-part feed', () => {
  const line = (me: Player, e: Parameters<typeof event>[2], type: Parameters<typeof event>[0]) =>
    view(me, { events: [event(type, T0 + 15.5 * MIN, e)] }).feed[0]
  const both = (type: Parameters<typeof event>[0], e: Parameters<typeof event>[2] = {}) => ({ runner: line(aina, e, type), chaser: line(chaser, e, type) })

  it('ping', () => {
    const { runner, chaser: c } = both('ping', { data: { seen: 5, missed: 1 } })
    expect(runner).toMatchObject({ text: 'Ping: 5 Dikejar seen, 1 missed check-in.', means: 'Kejar know about where you are.', act: false, label: 'PING' })
    expect(c).toMatchObject({ means: 'New circles on your map.', act: false })
    expect(line(aina, { data: { seen: 5, missed: 0 } }, 'ping').text).toBe('Ping: 5 Dikejar seen.')
    expect(line(aina, { data: { seen: 3, missed: 2 } }, 'ping').text).toBe('Ping: 3 Dikejar seen, 2 missed check-ins.')
  })
  it('Mat Rempit', () => {
    const { runner, chaser: c } = both('used', { actor_id: 'c1', data: { kind: 'flare' } })
    expect(runner).toMatchObject({ text: 'A Kejar used Mat Rempit.', means: 'Check in now. Extra ping in 30 s.', act: true, label: 'Mat Rempit' })
    expect(c).toMatchObject({ means: 'Extra ping in 30 s. Get close.', act: false })
  })
  it('Pak Guard', () => {
    const { runner, chaser: c } = both('used', { actor_id: 'c1', data: { kind: 'focus' } })
    expect(runner).toMatchObject({
      text: 'A Kejar used Pak Guard.',
      means: 'Stay 75 m away from that Kejar.',
      act: true,
      label: 'Pak Guard',
    })
    expect(c).toMatchObject({ means: 'Next ping shows Dikejar near them.', act: false })
  })
  it('catch', () => {
    const { runner, chaser: c } = both('caught', { actor_id: 'c1', target_id: 'r1' })
    expect(runner).toMatchObject({ text: 'Ben caught #07.', means: '#07 is out. 3 still free.', label: 'CATCH' })
    expect(c).toMatchObject({ means: 'Nice. 3 left to find.' })
  })
  // The counts are the ones from the moment it happened: two catches in a row used to both read today's count.
  it('a line keeps the counts saved with its event, not the live ones', () => {
    const { runner, chaser: c } = both('caught', { actor_id: 'c1', target_id: 'r1', data: { free: 5, inside: 1 } })
    expect(runner.means).toBe('#07 is out. 5 still free.')
    expect(c.means).toBe('Nice. 5 left to find.')
    expect(line(aina, { actor_id: 'r2', data: { freed: 1, inside: 2 } }, 'jailbreak').means).toBe('2 still inside.')
    expect(line(aina, { actor_id: 'r2', data: { freed: 1, inside: 0 } }, 'settled').means).toBe('Penjara is empty again.')
    expect(line(aina, { actor_id: 'r2', data: { inside: 4 } }, 'rescue-started').means).toBe('Hold 20 s to free 4.')
    expect(line(aina, { target_id: 'r1', data: { cause: 'revoked', free: 6 } }, 'auto-jailed').means).toBe('6 Dikejar still free.')
  })
  it('catch: says which event it was and who it was about, and whether it was mine (for the one-off pops)', () => {
    const e = { actor_id: 'c1', target_id: 'r1' }
    expect(line(hafiz, e, 'caught')).toMatchObject({ kind: 'caught', who: '#07 Aina', mine: false })
    expect(line(aina, e, 'caught')).toMatchObject({ kind: 'caught', mine: true })
    expect(line(chaser, e, 'caught')).toMatchObject({ kind: 'caught', mine: true })
  })
  it('never names the target of a line whose text hides it (Super Ring, Brain Freeze, Toyol/Ah Long)', () => {
    expect(line(hafiz, { target_id: 'r1' }, 'arrested')).toMatchObject({ who: null })
    expect(line(aina, { actor_id: 'r1', target_id: 'c1', data: { kind: 'toyol', takenKind: 'flare' } }, 'stolen')).toMatchObject({ who: null })
    expect(line(aina, { actor_id: 'r3', target_id: 'c1' }, 'frozen')).toMatchObject({ who: null })
  })
  it('Durian', () => {
    const { runner, chaser: c } = both('shielded', { target_id: 'r1' })
    expect(runner).toMatchObject({ text: '#07 blocked a catch with Durian.', means: '#07 is safe. Durian used up.', label: 'Durian' })
    expect(c).toMatchObject({ means: 'No catch. Their Durian is used up.' })
  })
  it('jailbreak', () => {
    const { runner, chaser: c } = both('jailbreak', { actor_id: 'r3', data: { freed: 2 } })
    expect(runner).toMatchObject({ text: 'Jailbreak! 2 Dikejar free.', means: 'Penjara is empty again.', label: 'FREE' })
    expect(c).toMatchObject({ means: '2 Dikejar got out near Penjara.' })
  })
  it('a rescue starting: the chasers get both lines and are told to act', () => {
    const { runner, chaser: c } = both('rescue-started', { actor_id: 'r3', data: { who: 'Wei #14' } })
    expect(c).toMatchObject({ text: 'Rescue starting at Penjara!', means: 'Go! Catch them before 20 s.', act: true, label: 'RESCUE' })
    expect(runner).toMatchObject({ text: 'Rescue starting at Penjara!', act: false, label: 'RESCUE' })
    expect(line(siti, { actor_id: 'r3' }, 'rescue-started')).toMatchObject({ text: 'Rescue starting at Penjara!', means: null, act: false })
  })
  it('a rescue failing with no reason keeps the old line', () => {
    const { runner, chaser: c } = both('rescue-failed', { actor_id: 'r3' })
    expect(runner).toMatchObject({ text: 'Rescue failed. Nobody gets out.', label: 'RESCUE' })
    expect(c).toMatchObject({ text: 'Rescue failed. Nobody gets out.', act: false })
  })
  it('a rescue failing says why', () => {
    const why = (reason: string) => both('rescue-failed', { actor_id: 'r3', data: { reason } })
    expect(why('caught').runner).toMatchObject({ text: 'The rescue failed: Wei was caught.', label: 'RESCUE' })
    expect(why('caught').chaser).toMatchObject({ text: 'The rescue failed: Wei was caught.' })
    expect(why('left').runner.text).toBe('The rescue failed: Wei walked away.')
    // A chaser is never told who was rescuing (a let-go names nobody they could hunt); marshals still are.
    expect(why('left').chaser.text).toBe('The rescue failed: the rescuer walked away.')
    expect(why('left').chaser.text).not.toContain('Wei')
    expect(line(siti, { actor_id: 'r3', data: { reason: 'left' } }, 'rescue-failed').text).toBe('The rescue failed: Wei walked away.')
    expect(why('reset').runner.text).toBe('The rescue reset.')
    expect(why('locked').runner.text).toBe('The rescue failed: Penjara is locked.')
    expect(why('removed').runner.text).toBe('The rescue failed.')
  })
  it('auto-jail', () => {
    const { runner, chaser: c } = both('auto-jailed', { target_id: 'r2' })
    expect(runner).toMatchObject({
      text: '#03 missed 2 check-ins in a row.',
      means: "Check in when your phone buzzes.",
      label: '2×',
    })
    expect(c).toMatchObject({ means: 'One less to find.' })
  })
  it('marshals get the line without a meaning', () => {
    expect(line(siti, { actor_id: 'c1', data: { kind: 'flare' } }, 'used')).toMatchObject({ text: 'A Kejar used Mat Rempit.', means: null, act: false })
  })
  it('runner power-ups stay secret', () => {
    const feed = view(chaser, { events: [event('used', T0 + 15.5 * MIN, { actor_id: 'r1', data: { kind: 'cloak' } })] }).feed
    expect(feed.some((f) => /Ponteng|used/i.test(f.text))).toBe(false)
  })
})

describe('check-in state', () => {
  // Next scheduled ping reveals at +20, its window opens at +19:15.
  const ALERT = T0 + 20 * MIN - SCHEDULED_ALERT_LEAD_MS
  const REVEAL = T0 + 20 * MIN
  const checkin = (me: Player, over: Partial<Parameters<typeof viewFor>[0]> = {}) => view(me, over).checkin

  it('is early before the window opens', () => {
    expect(checkin(aina, { now: REVEAL - 2 * MIN })).toEqual({ state: 'early', alertAt: ALERT, revealAt: REVEAL, missedInRow: 0 })
  })
  it('is open once the window opens and no fresh location has come in', () => {
    expect(checkin(aina, { now: REVEAL - 30_000 })?.state).toBe('open')
  })
  it('is in with a location inside the window', () => {
    const at = { ...positions, r1: [...positions.r1, pos(A.lat, A.lng, REVEAL - 20_000)] }
    expect(checkin(aina, { now: REVEAL - 15_000, positions: at })?.state).toBe('in')
  })
  it('is missed after a revealed ping with no check-in, until the next window', () => {
    expect(checkin(hafiz, { now: T0 + 16 * MIN })).toEqual({ state: 'missed', alertAt: ALERT, revealAt: REVEAL, missedInRow: 1 })
  })
  it('a skipped ping (under 25 s of warning) is never missed, and is not the previous ping that counted', () => {
    // Ping 2 (+15) was alerted only 20 s ahead, so Hafiz's miss of it is ignored; ping 1 he did check in for.
    const skipped = [ping(1, T0 + 10 * MIN), ping(2, T0 + 15 * MIN, { alert_sent_at: iso(T0 + 15 * MIN - 20_000) })]
    const hafizIn = { ...positions, r2: [pos(3.003, 101.003, T0 + 9.9 * MIN)] }
    expect(checkin(hafiz, { now: T0 + 16 * MIN, pings: skipped, positions: hafizIn })).toMatchObject({ state: 'early', missedInRow: 0 })
  })
  it('a skipped ping does not paint a runner as missed on the chaser map', () => {
    const skipped = [ping(1, T0 + 10 * MIN), ping(2, T0 + 15 * MIN, { alert_sent_at: iso(T0 + 15 * MIN - 20_000) })]
    const dot = view(chaser, { pings: skipped }).dots.find((d) => d.id === 'r2')!
    expect(dot.missed).toBeUndefined()
  })
  it("doesn't count a ping whose alert came before the runner was freed", () => {
    const freed = { ...hafiz, freed_at: new Date(T0 + 14.5 * MIN).toISOString() }
    expect(checkin(freed, { now: T0 + 16 * MIN, players: [chaser, aina, freed, wei, siti] })?.state).toBe('early')
  })
  it('is null for a chaser, a jailed runner, and during hiding', () => {
    expect(checkin(chaser)).toBeNull()
    const jailed = { ...aina, jailed: true }
    expect(checkin(jailed, { players: [chaser, jailed, hafiz, wei, siti] })).toBeNull()
    expect(checkin(aina, { now: T0 + 3 * MIN, pings: [] })).toBeNull()
  })
  it('is null for a runner disqualified for Luar Garisan', () => {
    const out = { ...hafiz, disqualified_at: new Date(T0 + 12 * MIN).toISOString() }
    expect(checkin(out, { now: T0 + 16 * MIN, players: [chaser, aina, out, wei, siti] })).toBeNull()
  })
  it('a pause inside the window keeps a check-in sent before it', () => {
    const paused = game({ paused_at: new Date(T0 + 19.5 * MIN).toISOString() })
    const at = { ...positions, r1: [...positions.r1, pos(A.lat, A.lng, T0 + 19.4 * MIN)] }
    const c = checkin(aina, { game: paused, now: T0 + 20.2 * MIN, positions: at })
    expect(c?.state).toBe('in')
    expect(c?.revealAt).toBe(T0 + 20.7 * MIN)
  })
})

describe('the endgame stays secret until its reveal (Review Focus 5)', () => {
  const bomba = { kind: 'bomba' as const, revealedAt: null, wanted: null, bountyAt: null }
  const secretBits = (v: ReturnType<typeof viewFor>) => ({ nextRevealAt: v.nextRevealAt, nextAlertAt: v.nextAlertAt, checkin: v.checkin, feed: v.feed })
  const same = (base: ReturnType<typeof game>, now: number) =>
    expect(secretBits(view(aina, { game: { ...base, endgame: bomba }, now }))).toEqual(secretBits(view(aina, { game: { ...base, endgame: null }, now })))

  it("a runner's view of an unrevealed Bomba game matches a game with no endgame, at 12 minutes left", () => {
    same(g, T0 + 38 * MIN)
  })
  it('still matches where Bomba drops a normal ping (pings every 3 min, 11:30 left)', () => {
    same(game({ settings: { ...g.settings, pingMin: 3 } }), T0 + 38.5 * MIN)
  })
  it('still matches past the mark when nobody has polled the reveal yet', () => {
    same(g, T0 + 41 * MIN)
  })
})

describe('deck and slot', () => {
  it("shows how many cards are left in my side's deck", () => {
    const v = view(aina, { game: { ...g, runner_sets: 1, runner_draws: 2 } })
    // A Core runner set is 6 cards plus 2 Sikes.
    expect(v.deckLeft).toBe(6)
  })
  it('has no deck count for a marshal', () => {
    expect(view(siti, { game: { ...g, runner_sets: 1, runner_draws: 2 } }).deckLeft).toBeNull()
  })
  it('names a power-up whose effect is still running', () => {
    const durian: PowerUp = { id: 'u9', game_id: 'g1', player_id: 'r1', kind: 'shield', station: 1, claimed_at: '', used_at: new Date(NOW - MIN).toISOString(), consumed_at: null, sealed: false, taken_at: null, offer: null, twin_of: null, spot: null }
    expect(view(aina, { powerUps: [durian] }).activePowerUp).toBe('shield')
    expect(view(aina).activePowerUp).toBeNull()
  })
  const card = (over: Partial<PowerUp>): PowerUp => ({ id: 'u9', game_id: 'g1', player_id: 'r1', kind: 'shield', station: 1, claimed_at: '', used_at: null, consumed_at: null, sealed: false, taken_at: null, offer: null, twin_of: null, spot: null, ...over })
  it('a running Durian says when it ends; other running effects wait for the next ping', () => {
    const usedAt = NOW - MIN
    expect(view(aina, { powerUps: [card({ used_at: new Date(usedAt).toISOString() })] }).activeEndsAt).toBe(usedAt + 10 * MIN)
    expect(view(aina, { powerUps: [card({ kind: 'cloak', used_at: new Date(usedAt).toISOString() })] }).activeEndsAt).toBeNull()
    expect(view(aina).activeEndsAt).toBeNull()
  })
  it('a chaser holding Mat Rempit during the team cooldown sees when it unlocks', () => {
    const flare = card({ player_id: 'c1', kind: 'flare' })
    const bonus = ping(BONUS_SEQ_BASE, NOW - MIN)
    expect(view(chaser, { powerUps: [flare], pings: [...pings, bonus] }).flareReadyAt).toBe(NOW - MIN + 3 * MIN)
    expect(view(chaser, { powerUps: [flare] }).flareReadyAt).toBeNull()
    expect(view(chaser, { pings: [...pings, bonus] }).flareReadyAt).toBeNull()
  })
})

describe('Toyol and Ah Long', () => {
  const stolen = (kind: 'toyol' | 'along') =>
    event('stolen', T0 + 15.5 * MIN, { actor_id: kind === 'toyol' ? 'r1' : 'c1', target_id: kind === 'toyol' ? 'c1' : 'r1', data: { kind, takenKind: 'flare' } })
  const texts = (me: Player, e = stolen('toyol')) => view(me, { events: [e] }).feed.map((f) => f.text)
  it('the feed never says who stole or who lost', () => {
    expect(texts(aina)).toEqual(['Toyol stole a power-up!'])
    expect(texts(siti)).toEqual(['Toyol stole a power-up!'])
    expect(texts(hafiz, stolen('along'))).toEqual(['Ah Long came to collect!'])
    expect(texts(siti, stolen('along'))).toEqual(['Ah Long came to collect!'])
  })
  it('the player who lost the card sees a personal line naming it', () => {
    expect(texts(chaser)).toContain('Toyol took your Mat Rempit!')
    expect(texts(chaser)).not.toContain('Toyol stole a power-up!')
    expect(texts(aina, stolen('along'))).toEqual(['Ah Long took your Mat Rempit!'])
  })
  it("the victim's own line buzzes and gets the needs-you outline; everyone else's stays plain", () => {
    expect(view(chaser, { events: [stolen('toyol')] }).feed[0]).toMatchObject({ text: 'Toyol took your Mat Rempit!', act: true })
    expect(view(aina, { events: [stolen('toyol')] }).feed[0]).toMatchObject({ act: false })
  })
  it('a taken card leaves the hand', () => {
    const c = (over: Partial<PowerUp>): PowerUp => ({ id: 'u9', game_id: 'g1', player_id: 'c1', kind: 'flare', station: 1, claimed_at: '', used_at: null, consumed_at: null, sealed: false, taken_at: null, offer: null, twin_of: null, spot: null, ...over })
    expect(view(chaser, { powerUps: [c({})] }).hand).toHaveLength(1)
    expect(view(chaser, { powerUps: [c({ taken_at: new Date(NOW).toISOString() })] }).hand).toEqual([])
  })
  it('a card row from before migration 0011 (no taken_at at all) still counts as in the hand', () => {
    const { taken_at: _, ...old } = { id: 'u9', game_id: 'g1', player_id: 'c1', kind: 'flare' as const, station: 1, claimed_at: '', used_at: null, consumed_at: null, sealed: false, taken_at: null, offer: null, twin_of: null, spot: null }
    expect(view(chaser, { powerUps: [old as PowerUp] }).hand).toHaveLength(1)
    // And a jailed holder of such a Dato Seri can still Settle.
    const holder = { ...aina, jailed: true }
    const dato = { ...old, player_id: 'r1', kind: 'dato' as const, station: null }
    expect(view(holder, { players: [chaser, holder, hafiz, wei, siti], powerUps: [dato as PowerUp] }).settle).not.toBeNull()
  })
})

describe('jail reason', () => {
  const jailedHafiz = { ...hafiz, jailed: true }
  it('says missed-checkins when my latest jailing was an auto-jail', () => {
    const v = view(jailedHafiz, { players: [chaser, aina, jailedHafiz, wei, siti], events: [event('auto-jailed', T0 + 15 * MIN, { target_id: 'r2' })] })
    expect(v.jailReason).toBe('missed-checkins')
  })
  it("says hijau when Mak Kau Hijau sent me, with no check-ins list", () => {
    const v = view(jailedHafiz, { players: [chaser, aina, jailedHafiz, wei, siti], events: [event('auto-jailed', T0 + 15 * MIN, { target_id: 'r2', data: { cause: 'hijau' } })] })
    expect(v.jailReason).toBe('hijau')
    expect(v.jailCheckins).toBeNull()
  })
  it('says caught when a chaser caught me', () => {
    const caught = { ...hafiz, jailed: true, caught_by: 'c1' }
    const v = view(caught, { players: [chaser, aina, caught, wei, siti], events: [event('caught', T0 + 12 * MIN, { actor_id: 'c1', target_id: 'r2' })] })
    expect(v.jailReason).toBe('caught')
  })
  it('is null while free', () => {
    expect(view(aina).jailReason).toBeNull()
  })
  it('an auto-jailed runner sees the check-ins it was judged on; nobody else does', () => {
    const checkins = [
      { revealAt: T0 + 10 * MIN, ok: true },
      { revealAt: T0 + 15 * MIN, ok: false },
    ]
    const events = [event('auto-jailed', T0 + 15 * MIN, { target_id: 'r2', data: { checkins } })]
    const players = [chaser, aina, jailedHafiz, wei, siti]
    expect(view(jailedHafiz, { players, events }).jailCheckins).toEqual([
      { at: T0 + 10 * MIN, ok: true },
      { at: T0 + 15 * MIN, ok: false },
    ])
    expect(view(aina, { players, events }).jailCheckins).toBeNull()
    const caught = { ...hafiz, jailed: true, caught_by: 'c1' }
    expect(view(caught, { players: [chaser, aina, caught, wei, siti], events }).jailCheckins).toBeNull()
  })
})

describe('feed wording', () => {
  const feedOf = (events: Parameters<typeof viewFor>[0]['events']) => view(siti, { events }).feed.map((f) => f.text)
  it('says one Dikejar for one', () => {
    expect(
      feedOf([
        event('ping', T0 + 10 * MIN, { data: { seen: 1 } }),
        event('jailbreak', T0 + 11 * MIN, { actor_id: 'r3', data: { freed: 1 } }),
      ]),
    ).toEqual(['Jailbreak! 1 Dikejar free.', 'Ping: 1 Dikejar seen.'])
  })
  it('announces pauses and resumes', () => {
    expect(feedOf([event('paused', T0 + 10 * MIN), event('resumed', T0 + 11 * MIN)])).toEqual([
      'Game resumed',
      'Game paused by a marshal',
    ])
  })
  it('announces an undone auto-jail', () => {
    expect(feedOf([event('auto-jail-undone', T0 + 16 * MIN, { target_id: 'r2' })])).toEqual(['#03 is back in the game (marshal)'])
  })
  it('announces the final whistle and an undone kejar (runner name only, never the tag)', () => {
    expect(feedOf([event('final-whistle', T0 + 16 * MIN)])).toEqual(['Last Dikejar caught! Results in 60 s.'])
    for (const cause of ['catch', 'auto-jail']) {
      expect(feedOf([event('final-whistle', T0 + 16 * MIN, { data: { cause } })])).toEqual(['Last Dikejar caught! Results in 60 s.'])
    }
    for (const cause of ['removed', 'luar-garisan']) {
      expect(feedOf([event('final-whistle', T0 + 16 * MIN, { data: { cause } })])).toEqual(['No Dikejar left free! Results in 60 s.'])
    }
    expect(feedOf([event('kejar-undone', T0 + 16 * MIN, { target_id: 'r2' })])).toEqual(['Catch undone. Hafiz is back in.'])
  })
  it("a marshal's roster offers Undo kejar on a runner still held by their latest catch, during the chase only", () => {
    const caught = { ...hafiz, jailed: true, caught_by: 'c1', caught_at: iso(T0 + 12 * MIN) }
    const catchEvent = event('caught', T0 + 12 * MIN, { actor_id: 'c1', target_id: 'r2' })
    const ps = [chaser, aina, caught, wei, siti]
    const undoId = (me: Player, over: Partial<Parameters<typeof viewFor>[0]> = {}) =>
      view(me, { players: ps, events: [catchEvent], ...over }).roster.find((p) => p.id === 'r2')!.undoKejarId
    expect(undoId(siti)).toBe(catchEvent.id)
    expect(undoId(organiserMe)).toBe(catchEvent.id)
    expect(undoId(siti, { now: T0 + 2 * MIN })).toBeNull()
    expect(undoId(siti, { players: [chaser, aina, { ...caught, freed_at: iso(T0 + 13 * MIN) }, wei, siti] })).toBeNull()
    expect(view(siti, { players: ps, events: [catchEvent] }).roster.find((p) => p.id === 'r1')!.undoKejarId).toBeNull()
  })
  it('announces an auto-jail', () => {
    expect(feedOf([event('auto-jailed', T0 + 15 * MIN, { target_id: 'r2' })])).toEqual(['#03 missed 2 check-ins in a row.'])
  })
  it('says how many Dikejar a ping saw', () => {
    expect(feedOf([event('ping', T0 + 10 * MIN, { data: { seen: 0 } })])).toEqual(['Ping: 0 Dikejar seen.'])
  })
})

describe('power-up effects', () => {
  const used = (id: string, playerId: string, kind: PowerUp['kind'], usedAt: number): PowerUp => ({
    id,
    game_id: 'g1',
    player_id: playerId,
    kind,
    station: 1,
    claimed_at: new Date(usedAt - MIN).toISOString(),
    used_at: new Date(usedAt).toISOString(),
    consumed_at: null,
    sealed: false,
    taken_at: null, offer: null, twin_of: null, spot: null,
  })

  it('cloaked runner is missing from the next reveal only', () => {
    const cloak = used('u1', 'r1', 'cloak', T0 + 14 * MIN)
    expect(view(chaser, { powerUps: [cloak] }).dots.find((d) => d.id === 'r1')).toBeUndefined()
    const later = [...pings, ping(3, T0 + 20 * MIN)]
    const ps = { ...positions, r1: [...positions.r1, pos(B.lat, B.lng, T0 + 19 * MIN)] }
    expect(
      view(chaser, { powerUps: [cloak], pings: later, positions: ps, now: T0 + 21 * MIN }).dots.find((d) => d.id === 'r1'),
    ).toBeDefined()
  })

  it('decoyed runner appears 120–180 m from their real spot at the next reveal', () => {
    const dot = view(chaser, { powerUps: [used('u1', 'r1', 'decoy', T0 + 14 * MIN)] }).dots.find((d) => d.id === 'r1')!
    const d = distanceM(dot, A)
    expect(d).toBeGreaterThanOrEqual(119)
    expect(d).toBeLessThanOrEqual(181)
  })

  it("decoy and ordinary fuzz are seeded with the game's secret seed, not just the public player id and ping number", () => {
    // Same player, same ping, same real position — only the game's secret seed differs.
    const decoyAt = (deck_seed: string) =>
      view(chaser, { game: { ...g, deck_seed }, powerUps: [used('u1', 'r1', 'decoy', T0 + 14 * MIN)] }).dots.find((d) => d.id === 'r1')
    expect(decoyAt('secret-one')).not.toEqual(decoyAt('secret-two'))
    expect(decoyAt('secret-one')).toEqual(decoyAt('secret-one'))

    const fuzzAt = (deck_seed: string) => view(chaser, { game: { ...g, deck_seed } }).dots.find((d) => d.id === 'r1')
    expect(fuzzAt('secret-one')).not.toEqual(fuzzAt('secret-two'))
    expect(fuzzAt('secret-one')).toEqual(fuzzAt('secret-one'))
  })

  it('focus shows nearby runners exactly at the next reveal', () => {
    const ps = { ...positions, c1: [pos(A.lat + 0.0005, A.lng, T0 + 14.8 * MIN)] } // ~56 m from Aina
    const dot = view(chaser, { positions: ps, powerUps: [used('u1', 'c1', 'focus', T0 + 14 * MIN)] }).dots.find(
      (d) => d.id === 'r1',
    )!
    expect(dot).toMatchObject({ lat: A.lat, lng: A.lng, exact: true })
    expect(dot.fuzzy).toBeUndefined()
  })

  it('a runner shown exactly because of Pak Guard carries revealedBy: focus', () => {
    const ps = { ...positions, c1: [pos(A.lat + 0.0005, A.lng, T0 + 14.8 * MIN)] } // ~56 m from Aina
    const dot = view(chaser, { positions: ps, powerUps: [used('u1', 'c1', 'focus', T0 + 14 * MIN)] }).dots.find(
      (d) => d.id === 'r1',
    )
    expect(dot?.revealedBy).toBe('focus')
  })

  it('an ordinarily-exact dot (a teammate) does not carry revealedBy', () => {
    const dot = view(aina, {}).dots.find((d) => d.kind === 'teammate')
    expect(dot?.revealedBy).toBeNull()
  })

  it('a flare reveal between scheduled pings becomes the last reveal', () => {
    const flare = ping(BONUS_SEQ_BASE, T0 + 16.5 * MIN)
    const v = view(chaser, { pings: [...pings, flare], now: T0 + 17 * MIN })
    expect(v.lastRevealAt).toBe(T0 + 16.5 * MIN)
    const dot = v.dots.find((d) => d.id === 'r1')!
    expect(distanceM(dot, B)).toBeLessThanOrEqual(15) // Aina's spot at 15.5 min, not the 15-min reveal
  })

  it('a scheduled reveal after a flare is the last reveal (ordered by time, not number)', () => {
    const flare = ping(BONUS_SEQ_BASE, T0 + 16.5 * MIN)
    const v = view(chaser, { pings: [...pings, flare, ping(3, T0 + 20 * MIN)], now: T0 + 21 * MIN })
    expect(v.lastRevealAt).toBe(T0 + 20 * MIN)
  })

  it('hand lists my unused power-ups only, and shows an active shield', () => {
    const mine = { ...used('u1', 'r1', 'decoy', T0), used_at: null }
    const v = view(aina, {
      powerUps: [mine, used('u2', 'r1', 'shield', T0 + 15 * MIN), { ...used('u3', 'c1', 'flare', T0), used_at: null }],
    })
    expect(v.hand.map((u) => u.id)).toEqual(['u1'])
    expect(v.shieldActive).toBe(true)
  })

  it('lists the stations with their numbers', () => {
    const S = { lat: 3.004, lng: 101.004 }
    const v = view(aina, { game: game({ arena: { ...g.arena, stations: [S] } }) })
    expect(v.stations).toEqual([{ n: 1, lat: S.lat, lng: S.lng, lockedUntil: null }])
  })

  describe('station locks', () => {
    const S1 = { lat: 3.003, lng: 101.003 }
    const S2 = { lat: 3.004, lng: 101.004 }
    const claim = (id: string, playerId: string, station: number, at: number): PowerUp => ({
      id, game_id: 'g1', player_id: playerId, kind: 'decoy', station,
      claimed_at: new Date(at).toISOString(), used_at: null, consumed_at: null, sealed: false,
      taken_at: null, offer: null, twin_of: null, spot: null,
    })
    const t = T0 + 6 * MIN
    const two = () => game({ arena: { ...g.arena, stations: [S1, S2] } })

    it('marks a station locked until STATION_LOCK_MS after its latest claim', () => {
      const v = view(aina, { game: two(), now: t + 20_000, powerUps: [claim('a', 'r1', 2, t), claim('b', 'r2', 2, t + 10_000)] })
      expect(v.stations[1].lockedUntil).toBe(new Date(t + 10_000 + STATION_LOCK_MS).toISOString())
      expect(v.stations[0].lockedUntil).toBeNull()
    })

    it('drops the lock once it has run out', () => {
      const v = view(aina, { game: two(), now: t + STATION_LOCK_MS, powerUps: [claim('a', 'r2', 2, t)] })
      expect(v.stations[1].lockedUntil).toBeNull()
    })

    it('a card that was used or taken still keeps its station locked', () => {
      const used = { ...claim('a', 'r2', 2, t), used_at: new Date(t + 5_000).toISOString() }
      const taken = { ...claim('b', 'r3', 1, t), taken_at: new Date(t + 5_000).toISOString() }
      const v = view(aina, { game: two(), now: t + 20_000, powerUps: [used, taken] })
      const until = new Date(t + STATION_LOCK_MS).toISOString()
      expect(v.stations.map((x) => x.lockedUntil)).toEqual([until, until])
    })

    it("never puts other players' claims in the hand", () => {
      const v = view(aina, { game: two(), now: t + 20_000, powerUps: [claim('a', 'r1', 1, t), claim('b', 'r2', 2, t)] })
      expect(v.hand.map((u) => u.id)).toEqual(['a'])
    })
  })

  it('feed announces pickups and chaser power-ups but not runner ones', () => {
    const feed = view(siti, {
      events: [
        event('powerup', T0 + 10 * MIN, { actor_id: 'r1' }),
        event('used', T0 + 11 * MIN, { actor_id: 'c1', data: { kind: 'flare' } }),
        event('used', T0 + 12 * MIN, { actor_id: 'c1', data: { kind: 'focus' } }),
        event('used', T0 + 13 * MIN, { actor_id: 'r1', data: { kind: 'cloak' } }),
        event('shielded', T0 + 14 * MIN, { target_id: 'r1' }),
      ],
    }).feed.map((f) => f.text)
    expect(feed).toEqual([
      '#07 blocked a catch with Durian.',
      'A Kejar used Pak Guard.',
      'A Kejar used Mat Rempit.',
      'Aina picked up a power-up',
    ])
  })
})

describe("Bomoh's team-wide reveal (jail design §2e)", () => {
  const bomohStash = (claimedAtMs: number | null) => ({
    lat: 3.004,
    lng: 101.004,
    claimedBy: claimedAtMs === null ? null : 'c1',
    claimedAt: claimedAtMs === null ? null : iso(claimedAtMs),
  })

  it('reveals every free runner exactly, regardless of distance from any chaser, once claimed', () => {
    const v = view(chaser, { game: { ...g, bomoh_stash: bomohStash(T0 + 12 * MIN) } })
    expect(v.dots.find((d) => d.id === 'r1')).toMatchObject({ lat: A.lat, lng: A.lng, exact: true, revealedBy: 'bomoh' })
    expect(v.dots.find((d) => d.id === 'r2')).toMatchObject({ exact: true, revealedBy: 'bomoh' })
  })

  it("tells a free Dikejar when Pontianak put them at their true spot this ping (for her jumpscare)", () => {
    const game = { ...g, bomoh_stash: bomohStash(T0 + 12 * MIN) }
    expect(view(aina, { game }).pingByPontianak).toBe(true)
    // Without her, an ordinary ping.
    expect(view(aina).pingByPontianak).toBe(false)
    // A Kejar never gets it; nor a Dikejar the ping didn't show.
    expect(view(chaser, { game }).pingByPontianak).toBe(false)
    expect(view(wei, { game }).pingByPontianak).toBe(false)
    // Gostan put the dot somewhere else: she didn't see the real them.
    const decoy: PowerUp = {
      id: 'u2', game_id: 'g1', player_id: 'r1', kind: 'decoy', station: 1,
      claimed_at: iso(T0 + 13 * MIN), used_at: iso(T0 + 14 * MIN),
      consumed_at: null, sealed: false, taken_at: null, offer: null, twin_of: null, spot: null,
    }
    expect(view(aina, { game, powerUps: [decoy] }).pingByPontianak).toBe(false)
  })

  it('stays active through exactly the second ping-reveal after the claim', () => {
    // Claimed before the chase's first reveal (10 min): both the 10 min and 15 min reveals count, so the
    // most recent (15 min, the 2nd since the claim) is still the card's last active reveal.
    const v = view(chaser, { game: { ...g, bomoh_stash: bomohStash(T0 + 9 * MIN) } })
    expect(v.dots.find((d) => d.id === 'r1')).toMatchObject({ exact: true, revealedBy: 'bomoh' })
  })

  it('reverts to the normal fuzzy/decoy treatment from the third reveal after the claim onward', () => {
    const pings3 = [...pings, ping(3, T0 + 20 * MIN)]
    const v = view(chaser, { game: { ...g, bomoh_stash: bomohStash(T0 + 9 * MIN) }, pings: pings3, now: T0 + 21 * MIN })
    const dot = v.dots.find((d) => d.id === 'r1')!
    expect(dot.revealedBy).toBeNull()
    expect(dot.exact).toBeUndefined()
    expect(dot.fuzzy).toBe(true)
  })

  it('an active Bomoh beats an active Focus on the same runner: revealedBy is bomoh, not focus', () => {
    const ps = { ...positions, c1: [pos(A.lat + 0.0005, A.lng, T0 + 14.8 * MIN)] } // ~56 m from Aina, inside FOCUS_M
    const focus: PowerUp = {
      id: 'uf',
      game_id: 'g1',
      player_id: 'c1',
      kind: 'focus',
      station: 1,
      claimed_at: iso(T0 + 13 * MIN),
      used_at: iso(T0 + 14 * MIN),
      consumed_at: null,
      sealed: false,
      taken_at: null,
      offer: null, twin_of: null, spot: null,
    }
    const v = view(chaser, { game: { ...g, bomoh_stash: bomohStash(T0 + 12 * MIN) }, positions: ps, powerUps: [focus] })
    const dot = v.dots.find((d) => d.id === 'r1')!
    expect(dot.exact).toBe(true)
    expect(dot.revealedBy).toBe('bomoh')
  })

  it('bomoh wins over focus wins over toll for revealedBy', () => {
    const near = { lat: A.lat + 0.0005, lng: A.lng } // ~56 m from Aina: inside focus, outside the toll radius
    const ps = { ...positions, c1: [pos(near.lat, near.lng, T0 + 14.8 * MIN)] }
    const card = (id: string, kind: PowerUp['kind'], spot: PowerUp['spot']): PowerUp => ({
      id,
      game_id: 'g1',
      player_id: 'c1',
      kind,
      station: 1,
      claimed_at: iso(T0 + 13 * MIN),
      used_at: iso(T0 + 14 * MIN),
      consumed_at: null,
      sealed: false,
      taken_at: null,
      offer: null,
      twin_of: null,
      spot,
    })
    const toll = card('ut', 'toll', { lat: A.lat + 0.0001, lng: A.lng }) // ~11 m from Aina
    const focus = card('uf', 'focus', null)
    const by = (powerUps: PowerUp[], game = g) =>
      view(chaser, { game, positions: ps, powerUps }).dots.find((d) => d.id === 'r1')!.revealedBy
    expect(by([toll])).toBe('toll')
    expect(by([toll, focus])).toBe('focus')
    expect(by([toll, focus], { ...g, bomoh_stash: bomohStash(T0 + 12 * MIN) })).toBe('bomoh')
    // Outside 40 m of the gate, the toll does nothing.
    expect(by([{ ...toll, spot: { lat: A.lat + 0.0005, lng: A.lng } }])).toBeNull()
  })

  it('an unclaimed bomoh_stash has no effect on any dot', () => {
    const v = view(chaser, { game: { ...g, bomoh_stash: bomohStash(null) } })
    const dot = v.dots.find((d) => d.id === 'r1')!
    expect(dot.revealedBy).toBeNull()
    expect(dot.exact).toBeUndefined()
    expect(dot.fuzzy).toBe(true)
  })

  it('a decoyed runner under an active Bomoh is shown exactly at the decoy spot, not their real one', () => {
    const decoy: PowerUp = {
      id: 'ud',
      game_id: 'g1',
      player_id: 'r1',
      kind: 'decoy',
      station: 1,
      claimed_at: iso(T0 + 13 * MIN),
      used_at: iso(T0 + 14 * MIN),
      consumed_at: null,
      sealed: false,
      taken_at: null,
      offer: null, twin_of: null, spot: null,
    }
    const dot = view(chaser, { game: { ...g, bomoh_stash: bomohStash(T0 + 12 * MIN) }, powerUps: [decoy] }).dots.find(
      (d) => d.id === 'r1',
    )!
    expect(dot.exact).toBe(true)
    expect(dot.fuzzy).toBeUndefined()
    expect(dot.revealedBy).toBe('bomoh')
    expect(distanceM(dot, A)).toBeGreaterThanOrEqual(119) // the decoy spot, not Aina's real one
  })
})

describe('power-up secrecy', () => {
  const used = (playerId: string, kind: PowerUp['kind'], usedAt: number): PowerUp => ({
    id: `${playerId}-${kind}`,
    game_id: 'g1',
    player_id: playerId,
    kind,
    station: 1,
    claimed_at: new Date(usedAt - MIN).toISOString(),
    used_at: new Date(usedAt).toISOString(),
    consumed_at: null,
    sealed: false,
    taken_at: null, offer: null, twin_of: null, spot: null,
  })

  it('a cloaked runner looks exactly like a runner who never checked in', () => {
    const v = view(chaser, { powerUps: [used('r1', 'cloak', T0 + 14 * MIN)] })
    expect(v.dots.find((d) => d.id === 'r1')).toBeUndefined()
    expect(v.feed.map((f) => f.text)).toContain('#07 never checked in')
  })

  it('a decoyed runner inside a Focus is shown exactly at the decoy spot, like the others', () => {
    const ps = { ...positions, c1: [pos(A.lat + 0.0005, A.lng, T0 + 14.8 * MIN)] }
    const dot = view(chaser, {
      positions: ps,
      powerUps: [used('r1', 'decoy', T0 + 14 * MIN), used('c1', 'focus', T0 + 14 * MIN)],
    }).dots.find((d) => d.id === 'r1')!
    expect(dot.exact).toBe(true)
    expect(dot.fuzzy).toBeUndefined()
    expect(distanceM(dot, A)).toBeGreaterThanOrEqual(119)
  })
})

describe('the chaser snapshot at check-in (checkins design §5)', () => {
  const on = game({ settings: { ...DEFAULT_SETTINGS, mode: 'full', chaserSnapshot: true } })
  /** Scheduled ping k reveals at +5 + 5k minutes; its alert (the snapshot moment) is 45 s before. */
  const alertAt = (k: number) => T0 + (5 + 5 * k) * MIN - SCHEDULED_ALERT_LEAD_MS
  const BEN_1 = { lat: 3.001, lng: 101.001 }
  const BEN_2 = { lat: 3.002, lng: 101.008 }
  const BEN_3 = { lat: 3.008, lng: 101.002 }
  const BEN_LATER = { lat: 3.008, lng: 101.008 }
  const benTrail = [
    pos(BEN_1.lat, BEN_1.lng, alertAt(1) - 3_000),
    pos(BEN_2.lat, BEN_2.lng, alertAt(2) - 5_000),
    pos(BEN_LATER.lat, BEN_LATER.lng, alertAt(2) + 20_000),
    pos(BEN_3.lat, BEN_3.lng, alertAt(3) - 2_000),
  ]
  const snap = (me: Player, aina: Position[], over: Partial<Parameters<typeof viewFor>[0]> = {}) =>
    view(me, { game: on, positions: { c1: benTrail, r1: aina }, ...over }).chaserSnapshot

  it("with the switch on, a runner who just checked in sees chasers as of that window's alert time, fuzzed to 30 m", () => {
    const s = snap(aina, [pos(A.lat, A.lng, alertAt(2) + 10_000)], { now: alertAt(2) + 20_000 })
    expect(s?.positions).toHaveLength(1)
    expect(s?.positions[0]).toMatchObject({ name: 'Ben', stale: false })
    expect(distanceM(s!.positions[0], BEN_2)).toBeLessThanOrEqual(CHASER_SNAPSHOT_FUZZ_M)
    expect(distanceM(s!.positions[0], BEN_LATER)).toBeGreaterThan(100)
  })

  it("is frozen: the circles don't move between polls while the chaser does", () => {
    const aina2 = [pos(A.lat, A.lng, alertAt(2) + 10_000)]
    const first = snap(aina, aina2, { now: alertAt(2) + 20_000 })
    expect(snap(aina, aina2, { now: alertAt(2) + 40_000 })).toEqual(first)
    expect(snap(aina, aina2, { now: T0 + 17 * MIN })).toEqual(first)
  })

  it("is fuzzed with the game's secret seed, so knowing the game and player ids can't undo it", () => {
    const aina2 = [pos(A.lat, A.lng, alertAt(2) + 10_000)]
    const at = (deck_seed: string) => snap(aina, aina2, { now: alertAt(2) + 20_000, game: { ...on, deck_seed } })!.positions[0]
    expect(at('secret-one')).not.toEqual(at('secret-two'))
    expect(at('secret-one')).toEqual(at('secret-one'))
  })

  it('a chaser whose last position is over 60 s old at the alert is marked stale', () => {
    const at = (ms: number) => snap(aina, [pos(A.lat, A.lng, alertAt(2) + 10_000)], { now: alertAt(2) + 20_000, positions: { c1: [pos(BEN_2.lat, BEN_2.lng, alertAt(2) - ms)], r1: [pos(A.lat, A.lng, alertAt(2) + 10_000)] } })
    expect(at(61_000)?.positions[0].stale).toBe(true)
    expect(at(59_000)?.positions[0].stale).toBe(false)
  })

  it('a chaser with no position at all before the alert is left out', () => {
    const s = snap(aina, [pos(A.lat, A.lng, alertAt(2) + 10_000)], {
      now: alertAt(2) + 20_000,
      positions: { c1: [pos(BEN_LATER.lat, BEN_LATER.lng, alertAt(2) + 1_000)], r1: [pos(A.lat, A.lng, alertAt(2) + 10_000)] },
    })
    expect(s).toEqual({ positions: [] })
  })

  it('a runner disqualified for Luar Garisan gets no chaser snapshot', () => {
    const out = { ...aina, disqualified_at: new Date(alertAt(2)).toISOString() }
    expect(snap(out, [pos(A.lat, A.lng, alertAt(2) + 10_000)], { now: alertAt(2) + 20_000 })).toBeNull()
  })

  it('the switch off means no chaser snapshot, even after checking in', () => {
    const v = view(aina, { positions: { c1: benTrail, r1: [pos(A.lat, A.lng, alertAt(2) + 10_000)] }, now: alertAt(2) + 20_000 })
    expect(v.chaserSnapshot).toBeNull()
  })

  it("missing this window keeps last window's snapshot showing, per design doc §5.4", () => {
    const missed3 = [pos(A.lat, A.lng, alertAt(2) + 10_000)]
    // Window 3 is open and she hasn't checked in yet, then it reveals without her.
    for (const now of [alertAt(3) + 10_000, T0 + 20.5 * MIN]) {
      const s = snap(aina, missed3, { now })
      expect(distanceM(s!.positions[0], BEN_2)).toBeLessThanOrEqual(CHASER_SNAPSHOT_FUZZ_M)
    }
    // The next check-in replaces it.
    const s = snap(aina, [...missed3, pos(A.lat, A.lng, alertAt(3) + 5_000)], { now: alertAt(3) + 10_000 })
    expect(distanceM(s!.positions[0], BEN_3)).toBeLessThanOrEqual(CHASER_SNAPSHOT_FUZZ_M)
  })

  it('before any check-in has ever succeeded, the chaser snapshot is null', () => {
    // One location before window 1, one after its reveal but before window 2's alert: neither is a check-in.
    expect(snap(aina, [pos(A.lat, A.lng, alertAt(1) - 60_000), pos(A.lat, A.lng, T0 + 12 * MIN)], { now: T0 + 16 * MIN })).toBeNull()
  })

  it('a Mat Rempit bonus ping never produces or updates a snapshot', () => {
    const bonus = ping(BONUS_SEQ_BASE, T0 + 17 * MIN)
    const ben = [...benTrail, pos(BEN_LATER.lat, BEN_LATER.lng, T0 + 16.5 * MIN - 1_000)]
    const inBonusOnly = [pos(A.lat, A.lng, T0 + 16.75 * MIN)]
    const over = { pings: [...pings, bonus], now: T0 + 17.5 * MIN }
    expect(view(aina, { game: on, positions: { c1: ben, r1: inBonusOnly }, ...over }).chaserSnapshot).toBeNull()
    const s = view(aina, { game: on, positions: { c1: ben, r1: [pos(A.lat, A.lng, alertAt(2) + 10_000), ...inBonusOnly] }, ...over }).chaserSnapshot
    expect(distanceM(s!.positions[0], BEN_2)).toBeLessThanOrEqual(CHASER_SNAPSHOT_FUZZ_M)
  })

  it('a check-in recorded at the reveal counts, even when the view no longer has that location', () => {
    const revealed = event('ping', T0 + 10 * MIN, { data: { seq: 1, seen: 1, missed: 0, checkedIn: ['r1'] } })
    const s = snap(aina, [pos(A.lat, A.lng, T0 + 12 * MIN)], { now: T0 + 16 * MIN, events: [revealed] })
    expect(distanceM(s!.positions[0], BEN_1)).toBeLessThanOrEqual(CHASER_SNAPSHOT_FUZZ_M)
  })

  it('a location sent while jailed is not a check-in for a runner freed afterwards', () => {
    const freed = { ...aina, freed_once: true, freed_at: iso(T0 + 15.5 * MIN) }
    const s = view(freed, { game: on, players: [chaser, freed, hafiz, wei, siti], positions: { c1: benTrail, r1: [pos(A.lat, A.lng, alertAt(2) + 10_000)] }, now: T0 + 16 * MIN })
    expect(s.chaserSnapshot).toBeNull()
  })

  it('jailed runners keep their spectator map; chasers and marshals never get a snapshot', () => {
    const jailed = { ...aina, jailed: true }
    const aina2 = [pos(A.lat, A.lng, alertAt(2) + 10_000)]
    const over = { now: alertAt(2) + 20_000, players: [chaser, jailed, hafiz, wei, siti] }
    expect(snap(jailed, aina2, over)).toBeNull()
    expect(snap(chaser, aina2, { now: alertAt(2) + 20_000 })).toBeNull()
    expect(snap(siti, aina2, { now: alertAt(2) + 20_000 })).toBeNull()
  })
})

describe("the snapshot marker on a chaser's own screen (checkins design §5.4)", () => {
  const on = game({ settings: { ...DEFAULT_SETTINGS, mode: 'full', chaserSnapshot: true } })
  const alertAt = (k: number) => T0 + (5 + 5 * k) * MIN - SCHEDULED_ALERT_LEAD_MS
  const SNAP = 'Snapshot taken. Dikejar can see where you were.'

  it('a chaser is snapshotted from a scheduled alert until that ping reveals', () => {
    expect(view(chaser, { game: on, now: alertAt(3) + 1_000 }).snapshotted).toBe(true)
    expect(view(chaser, { game: on, now: T0 + 20 * MIN - 1 }).snapshotted).toBe(true)
    expect(view(chaser, { game: on, now: T0 + 16 * MIN }).snapshotted).toBe(false)
  })

  it('a Mat Rempit bonus ping never snapshots anyone', () => {
    const bonus = ping(BONUS_SEQ_BASE, T0 + 17 * MIN, { revealed: false })
    expect(view(chaser, { game: on, pings: [...pings, bonus], now: T0 + 16.8 * MIN }).snapshotted).toBe(false)
  })

  it('with the switch off, or for anyone but a chaser, snapshotted is false', () => {
    expect(view(chaser, { now: alertAt(3) + 1_000 }).snapshotted).toBe(false)
    expect(view(aina, { game: on, now: alertAt(3) + 1_000 }).snapshotted).toBe(false)
    expect(view(siti, { game: on, now: alertAt(3) + 1_000 }).snapshotted).toBe(false)
  })

  it('the feed tells chasers and marshals in plain English, keeping only the latest alert line', () => {
    for (const me of [chaser, siti]) {
      const lines = view(me, { game: on }).feed.filter((f) => f.text === SNAP)
      expect(lines.map((f) => f.at)).toEqual([iso(alertAt(2))])
    }
  })

  it("runners never get the snapshot line in their feed (ruling R16)", () => {
    expect(view(aina, { game: on }).feed.some((f) => f.text === SNAP)).toBe(false)
  })

  it('a Core game ignores the switch: no snapshot, no marker, no feed line (rules §3)', () => {
    const core = game({ settings: { ...DEFAULT_SETTINGS, mode: 'core', chaserSnapshot: true } })
    expect(view(chaser, { game: core, now: alertAt(3) + 1_000 }).snapshotted).toBe(false)
    for (const me of [chaser, siti]) expect(view(me, { game: core }).feed.some((f) => f.text === SNAP)).toBe(false)
    const checkedIn = view(aina, { game: core, positions: { c1: [pos(3.002, 101.008, alertAt(2) - 5_000)], r1: [pos(A.lat, A.lng, alertAt(2) + 10_000)] }, now: alertAt(2) + 20_000 })
    expect(checkedIn.chaserSnapshot).toBeNull()
  })

  it('with 2-minute pings, snapshot lines never crowd catches out of the 20-line feed', () => {
    const fast = game({ settings: { ...DEFAULT_SETTINGS, mode: 'full', chaserSnapshot: true, pingMin: 2, lengthMin: 90 } })
    const catches = [0, 1, 2].map((k) => event('caught', T0 + (6 + k) * MIN, { actor_id: 'c1', target_id: 'r2' }))
    const feed = view(chaser, { game: fast, events: catches, pings: [], now: T0 + 60 * MIN }).feed
    expect(feed.filter((f) => f.text === SNAP)).toHaveLength(1)
    expect(feed.filter((f) => /caught/.test(f.text))).toHaveLength(3)
  })

  it('no snapshot lines with the switch off, for bonus pings, or after the game ended', () => {
    expect(view(chaser).feed.some((f) => f.text === SNAP)).toBe(false)
    const bonus = ping(BONUS_SEQ_BASE, T0 + 17 * MIN)
    expect(view(chaser, { game: on, pings: [...pings, bonus], now: T0 + 18 * MIN }).feed.filter((f) => f.text === SNAP).map((f) => f.at)).toEqual([iso(alertAt(2))])
    const ended = game({ settings: on.settings, ended_at: iso(T0 + 12 * MIN) })
    expect(view(chaser, { game: ended, now: T0 + 30 * MIN }).feed.filter((f) => f.text === SNAP).map((f) => f.at)).toEqual([iso(alertAt(1))])
  })
})

describe("Dato Seri's hint zone (jail design §4b)", () => {
  const stash = { lat: 3.004, lng: 101.004, claimedBy: null, claimedAt: null }
  const full = (id: string) => game({ id, settings: { ...DEFAULT_SETTINGS, mode: 'full' }, dato_stash: stash })

  it("a legacy card's code reaches no view, the organiser's included; the stash is the organiser's only (rules doc §9b)", () => {
    const g = { ...full('g1'), dato_stash: { ...stash, code: 'Secret-card-code-12345', card: { id: 'sc1', letter: 'B' } } }
    expect(view(organiserMe, { game: g })).not.toHaveProperty('datoCard')
    expect(JSON.stringify(view(organiserMe, { game: g }))).not.toContain('Secret-card-code-12345')
    expect(view(organiserMe, { game: g }).datoStash).toEqual(stash)
    expect(view(organiserMe, { game: g }).settings.legendaries).toEqual(g.settings.legendaries)
    for (const me of [siti, aina, chaser, { ...aina, jailed: true }]) {
      const v = view(me, { game: g })
      expect(v).not.toHaveProperty('datoCard')
      expect(v).not.toHaveProperty('datoStash')
      expect(v.settings).not.toHaveProperty('legendaries')
      expect(JSON.stringify(v)).not.toContain('Secret-card-code-12345')
    }
  })

  it('a legacy card not dropped yet has no zone, and no pin for the organiser', () => {
    const g = { ...full('g1'), dato_stash: { code: 'c0de', card: { id: 'sc1', letter: 'A' }, lat: null, lng: null, claimedBy: null, claimedAt: null } }
    expect(view(aina, { game: g })).not.toHaveProperty('legendaryZone')
    expect(view(organiserMe, { game: g }).datoStash).toBeNull()
  })

  it('Settle shows for a free holder too, with the Penjara count; never for chasers or a used card', () => {
    const free = { ...aina }
    const dato: PowerUp = { id: 'u1', game_id: 'g1', player_id: 'r1', kind: 'dato', station: null, claimed_at: iso(NOW), used_at: null, consumed_at: null, sealed: false, taken_at: null, offer: null, twin_of: null, spot: null }
    const two = { players: [chaser, free, { ...hafiz, jailed: true }, { ...wei, jailed: true }, siti], powerUps: [dato] }
    expect(view(free, two).settle).toEqual({ inside: 2 })
    expect(view(chaser, { ...two, powerUps: [{ ...dato, player_id: chaser.id }] }).settle).toBeNull()
    expect(view(free, { ...two, powerUps: [{ ...dato, used_at: iso(NOW) }] }).settle).toBeNull()
  })

  it("Settle works only during the chase; paused, hiding and PKP keep the card with the reason (fix 2026-12-11)", () => {
    const holder = { ...aina, jailed: true }
    const dato: PowerUp = { id: 'u1', game_id: 'g1', player_id: 'r1', kind: 'dato', station: null, claimed_at: iso(NOW), used_at: null, consumed_at: null, sealed: false, taken_at: null, offer: null, twin_of: null, spot: null }
    const over = { players: [chaser, holder, hafiz, wei, siti], powerUps: [dato] }
    expect(view(holder, over).settle).toEqual({ inside: 1 })
    expect(view(holder, { ...over, game: game({ paused_at: iso(NOW - MIN) }) }).settle).toEqual({ inside: 0, blocked: 'paused' })
    expect(view(holder, { ...over, game: game({ ended_at: iso(NOW - MIN) }) }).settle).toBeNull()
    expect(view(holder, { ...over, now: T0 + 2 * MIN }).settle).toEqual({ inside: 0, blocked: 'not-yet' })
    const pkp = game({ endgame: { kind: 'pkp', revealedAt: iso(NOW - MIN), wanted: null, bountyAt: null } })
    expect(view(holder, { ...over, game: pkp }).settle).toEqual({ inside: 0, blocked: 'pkp' })
  })

  it('is gone once claimed', () => {
    const claimed = game({ settings: { ...DEFAULT_SETTINGS, mode: 'full' }, dato_stash: { ...stash, claimedBy: 'r2', claimedAt: iso(NOW) } })
    expect(view(aina, { game: claimed })).not.toHaveProperty('legendaryZone')
  })
})

describe("Bomoh's hint zone (jail design §2e)", () => {
  const stash = { lat: 3.004, lng: 101.004, claimedBy: null, claimedAt: null }
  const full = (id: string) => game({ id, settings: { ...DEFAULT_SETTINGS, mode: 'full' }, dato_stash: stash, bomoh_stash: stash })

  it('the organiser gets the exact bomoh stash; a marshal gets none', () => {
    expect(view(organiserMe, { game: full('g1') }).bomohStash).toEqual(stash)
    expect(view(siti, { game: full('g1') })).not.toHaveProperty('bomohStash')
  })

  it("a legacy purple card's code reaches no view; the Bomoh stash is the organiser's only (rules doc §9b)", () => {
    const g = { ...full('g1'), bomoh_stash: { ...stash, code: 'Secret-purple-code-98765', card: { id: 'sc2', letter: 'A' } } }
    expect(view(organiserMe, { game: g })).not.toHaveProperty('bomohCard')
    expect(JSON.stringify(view(organiserMe, { game: g }))).not.toContain('Secret-purple-code-98765')
    expect(view(organiserMe, { game: g }).bomohStash).toEqual(stash)
    for (const me of [siti, aina, chaser, { ...aina, jailed: true }]) {
      const v = view(me, { game: g })
      expect(v).not.toHaveProperty('bomohCard')
      expect(v).not.toHaveProperty('bomohStash')
      expect(JSON.stringify(v)).not.toContain('Secret-purple-code-98765')
    }
  })
})

describe('Luar Garisan views', () => {
  const out = { ...hafiz, disqualified_at: iso(T0 + 12 * MIN) }

  it('a disqualified runner gets the delayed spectator dots a jailed runner gets', () => {
    const ps = { ...positions, c1: [pos(3.001, 101.001, NOW - 3 * MIN), pos(3.009, 101.009, NOW - 1 * MIN)] }
    const v = view(out, { players: [chaser, aina, out, wei, siti], positions: ps })
    expect(v.dots.find((d) => d.id === 'c1')).toMatchObject({ lat: 3.001, lng: 101.001 })
  })

  it('has no check-in, settle or jail reason, and is not caught', () => {
    const v = view(out, { players: [chaser, aina, out, wei, siti] })
    expect(v.checkin).toBeNull()
    expect(v.settle).toBeNull()
    expect(v.jailReason).toBeNull()
    expect(v.caughtBy).toBeNull()
  })

  it('outWarned is true for a warned player, and false once disqualified or when never warned', () => {
    const warned = { ...aina, out_warned_at: iso(T0 + 12 * MIN) }
    expect(view(warned, { players: [chaser, warned, wei, siti] }).outWarned).toBe(true)
    expect(view(aina, { players: [chaser, aina, wei, siti] }).outWarned).toBe(false)
    const gone = { ...warned, disqualified_at: iso(T0 + 13 * MIN) }
    expect(view(gone, { players: [chaser, gone, wei, siti] }).outWarned).toBe(false)
  })

  it('the marshal roster carries disqualified_at', () => {
    const v = view(siti, { players: [chaser, aina, out, wei, siti] })
    expect(v.roster.find((r) => r.id === 'r2')?.disqualified_at).toBe(out.disqualified_at)
    expect(v.roster.find((r) => r.id === 'r1')?.disqualified_at).toBeFalsy()
  })

  it('the marshal and organiser rosters say whether each person has push on; players never see it', () => {
    const pushy = { ...siti, push: { endpoint: 'https://push.test/x', keys: { p256dh: 'a', auth: 'b' } } as never }
    const players = [chaser, aina, wei, pushy]
    const ofMarshal = view(pushy, { players }).roster
    expect(ofMarshal.find((r) => r.id === 'm1')?.pushOn).toBe(true)
    expect(ofMarshal.find((r) => r.id === 'r1')?.pushOn).toBe(false)
    expect(view(organiserMe, { players }).roster.find((r) => r.id === 'm1')?.pushOn).toBe(true)
    const lobby = view(aina, { players, game: game({ started_at: null }) })
    expect(lobby.roster.length).toBeGreaterThan(0)
    expect(lobby.roster.every((r) => !('pushOn' in r))).toBe(true)
  })

  it('marshals get a luar-garisan alert', () => {
    const events = [event('luar-garisan', T0 + 12 * MIN, { actor_id: 'r2', data: { who: 'Hafiz #03' } })]
    const v = view(siti, { events })
    expect(v.alerts.map((a) => a.text)).toEqual(['Hafiz #03 is Luar Garisan (left the play area twice)'])
    expect(v.alerts[0].kind).toBe('luar-garisan')
  })
})

describe('Luar Garisan on the chasers and the feed', () => {
  const out = { ...aina, disqualified_at: iso(T0 + 12 * MIN) }
  const ps = [chaser, out, hafiz, wei, siti]

  it('a chaser sees no dot and no note for a disqualified runner', () => {
    const v = view(chaser, { players: ps })
    expect(v.dots.find((d) => d.id === 'r1')).toBeUndefined()
    expect(v.feed.map((f) => f.text).join('|')).not.toContain('#07 never checked in')
    // Still there for a free runner (Hafiz has a position; Wei never checked in).
    expect(v.dots.find((d) => d.id === 'r2')).toBeDefined()
  })

  it('counts them separately from Penjara', () => {
    const v = view(siti, { players: ps })
    expect(v.counts).toMatchObject({ runnersFree: 2, runnersJailed: 0, runnersLuarGarisan: 1 })
  })

  it('everyone gets a feed line when someone goes Luar Garisan, and none for the warning', () => {
    const events = [
      event('out-warned', T0 + 11 * MIN, { actor_id: 'r1', data: { who: 'Aina #07' } }),
      event('luar-garisan', T0 + 12 * MIN, { actor_id: 'r1', data: { who: 'Aina #07' } }),
    ]
    for (const me of [chaser, hafiz, siti]) {
      const lines = view(me, { players: ps, events }).feed
      const line = lines.find((f) => f.text.includes('Luar Garisan'))
      expect(line).toMatchObject({ text: '#07 is Luar Garisan. Out.', means: null, act: false })
      expect(lines.filter((f) => /outside|warn/i.test(f.text))).toEqual([])
    }
  })
})

describe('the packing list in organiser and marshal views', () => {
  const kitGame = () =>
    game({
      settings: { ...DEFAULT_SETTINGS, mode: 'full' },
      arena: { ...game().arena, stations: [{ lat: 3.001, lng: 101.001 }] },
      kit: { ticks: { tape: 'Tape, zip bags, power bank' }, placed: { 'station-1': true } },
    })
  const host: Player = { ...siti, id: 'host', name: 'Organiser' }
  const kitView = (me: Player) => view(me, { game: kitGame() })

  it("the organiser's view has the Tupperware line and its place", () => {
    const k = kitView(host).kit!
    expect(k.items.find((i) => i.id === 'tupperware')).toMatchObject({ label: '1 red Tupperware, 1 Dikejar slip', ticked: false })
    expect(k.items.find((i) => i.id === 'bring-home')).toMatchObject({ label: 'Bawa balik Tupperware Mak!', group: 'day' })
    expect(k.items.find((i) => i.id === 'tape')!.ticked).toBe(true)
    expect(k.placed).toEqual({ 'station-1': true })
    expect(k.places.map((p) => p.id)).toEqual(['station-1', 'penjara', 'tupper-dato'])
  })

  it("a marshal's view has the list without the Tupperware step or its place", () => {
    const v = kitView(siti)
    expect(v.kit!.places.map((p) => p.id)).toEqual(['station-1', 'penjara'])
    expect(JSON.stringify(v.kit)).not.toContain('Tupperware step')
  })

  describe('the Tupperware walk step (placed only once the box is really dropped)', () => {
    const boxGame = (over: object = {}, placed: Record<string, boolean> = {}) =>
      game({
        settings: { ...DEFAULT_SETTINGS, mode: 'full', legendaries: { dato: 'off', bomoh: 'stash', ring: 'off', hijau: 'off' } },
        arena: { ...game().arena, stations: [{ lat: 3.001, lng: 101.001 }] },
        kit: { ticks: {}, placed: { 'station-1': true, ...placed } },
        ...over,
      })
    const boxView = (g: ReturnType<typeof boxGame>) => view(host, { game: g }).kit!

    it('a saved flag with no dropped box is not placed', () => {
      const k = boxView(boxGame({}, { 'tupper-bomoh': true }))
      expect(k.places.map((p) => p.id)).toContain('tupper-bomoh')
      expect(k.placed['tupper-bomoh']).toBeUndefined()
    })

    const legacy = { code: 'legacy-card-code', card: { id: 'sc1', letter: 'A' }, lat: 3.002, lng: 101.002, claimedBy: null, claimedAt: null }
    const ringGame = (over: object = {}) => boxGame({ settings: { ...DEFAULT_SETTINGS, mode: 'full', legendaries: { dato: 'off', bomoh: 'off', ring: 'stash', hijau: 'off' } }, ring_stash: legacy, ...over })

    it('a lobby with a legacy colour card is not placed: the step is open and nothing is dropped', () => {
      const v = view(host, { game: ringGame({ started_at: null }) })
      expect(v.kit!.places.map((p) => p.id)).toContain('tupper-ring')
      expect(v.kit!.placed['tupper-ring']).toBeUndefined()
      expect(v.tupperware!.ring!.dropped).toBeNull()
    })

    it('a started game on a legacy card has no Tupperware step or pack line for that side', () => {
      const k = view(host, { game: ringGame({ started_at: iso(T0) }) }).kit!
      expect(k.places.map((p) => p.id)).not.toContain('tupper-ring')
      expect(k.items.map((i) => i.id)).not.toContain('tupperware')
      expect(k.items.map((i) => i.id)).not.toContain('bring-home')
    })

    it('a dropped box is placed even without the saved flag', () => {
      const k = boxView(boxGame({ bomoh_stash: { lat: 3.002, lng: 101.002, claimedBy: null, claimedAt: null } }))
      expect(k.placed['tupper-bomoh']).toBe(true)
    })
  })

  it('a runner or chaser has no kit at all', () => {
    for (const me of [aina, chaser]) {
      const v = kitView(me)
      expect(v).not.toHaveProperty('kit')
      expect(JSON.stringify(v)).not.toContain('Tupperware step')
    }
  })

  it('a removed marshal gets no kit', () => {
    expect(kitView({ ...siti, removed_at: '2026-01-01T00:00:00Z' }).kit).toBeUndefined()
  })
})

describe('the live rescue (rules §9a)', () => {
  const rescue = { by: 'r3', startedAt: iso(NOW - 7_000), heldMs: 0, holdSince: iso(NOW - 7_000), lastBeat: iso(NOW), releasedAt: null }
  it('every role sees who is breaking them out and how long the key has been held', () => {
    for (const me of [aina, hafiz, siti, organiserMe]) {
      expect(view(me, { game: { ...g, rescue } }).rescue).toEqual({
        by: 'r3',
        byName: 'Wei',
        heldMs: 7_000,
        holdSince: NOW,
        resetAt: null,
      })
    }
  })
  it('a chaser sees the progress, never who is breaking them out', () => {
    expect(view(chaser, { game: { ...g, rescue } }).rescue).toEqual({ heldMs: 7_000, holdSince: NOW, resetAt: null })
  })
  it('after a let go it shows the held time banked and when it resets', () => {
    const released = { ...rescue, heldMs: 7_000, holdSince: null, lastBeat: null, releasedAt: iso(NOW - 2_000) }
    expect(view(aina, { game: { ...g, rescue: released } }).rescue).toMatchObject({ heldMs: 7_000, holdSince: null, resetAt: NOW + 3_000 })
  })
  it('a thumb that went quiet counts as let go at its last beat', () => {
    const quiet = { ...rescue, lastBeat: iso(NOW - 4_500) }
    expect(view(aina, { game: { ...g, rescue: quiet } }).rescue).toMatchObject({ heldMs: 2_500, holdSince: null, resetAt: NOW - 4_500 + 5_000 })
  })
  it('reads an old record (no hold fields) as released at its start', () => {
    const old = { by: 'r3', startedAt: iso(NOW - 1_000) }
    expect(view(aina, { game: { ...g, rescue: old as typeof rescue } }).rescue).toMatchObject({ heldMs: 0, holdSince: null, resetAt: NOW + 4_000 })
  })
  it('is null with no rescue, and frozen while paused', () => {
    expect(view(aina).rescue).toBeNull()
    const paused = { ...g, rescue, paused_at: iso(NOW - 1_000) }
    expect(view(aina, { game: paused }).rescue).toMatchObject({ heldMs: 6_000, holdSince: NOW })
  })
  it('holdSince is the view time, so a phone adding (now - holdSince) never counts the stretch twice', () => {
    const r = view(aina, { game: { ...g, rescue } }).rescue!
    expect(r.holdSince).toBe(NOW)
    // The phone's count one second on: banked-and-live 7 s, plus that second. Not 7 + 7 + 1.
    expect(r.heldMs + (NOW + 1_000 - r.holdSince!)).toBe(8_000)
  })
  it('a chaser never sees another player\'s head start; a runner sees their own', () => {
    const freed = { ...aina, head_start_until: iso(NOW + 8_000) }
    expect(view(freed).me.head_start_until).toBe(iso(NOW + 8_000))
    expect(JSON.stringify(view(chaser, { players: [chaser, freed] }))).not.toContain('head_start_until')
  })
  it('is null for a removed player and once the game has ended', () => {
    expect(view({ ...aina, removed_at: iso(NOW) }, { game: { ...g, rescue } }).rescue).toBeNull()
    expect(view(aina, { game: { ...g, rescue, ended_at: iso(NOW - 1) } }).rescue).toBeNull()
  })
})

describe('5 minutes left (rules §2.7)', () => {
  it('shows one plain feed line to everyone', () => {
    const events = [event('five-left', T0 + 45 * MIN)]
    for (const me of [aina, chaser]) expect(view(me, { events }).feed.map((f) => f.text)).toContain('5 minutes left!')
  })
  it('sets fiveLeft once the game has warned, and not before', () => {
    expect(view(aina).fiveLeft).toBe(false)
    expect(view(aina, { game: game({ five_warned_at: iso(T0 + 45 * MIN) }) }).fiveLeft).toBe(true)
    expect(view(chaser, { game: game({ five_warned_at: iso(T0 + 45 * MIN) }) }).fiveLeft).toBe(true)
  })
})

describe('how to play: briefing view', () => {
  const lobby = (briefed: boolean) => game({ started_at: null, briefed_at: briefed ? iso(T0) : null })
  const late = player('r9', 'runner', { name: 'Late' })
  const all = [chaser, aina, hafiz, siti, late]
  const v = (me: Player, over: Partial<Parameters<typeof viewFor>[0]> = {}) =>
    viewFor({ game: lobby(true), me, players: all, positions: {}, pings: [], events: [], now: T0, results: null, powerUps: [], ...over })

  it('opens for a runner who joined after the briefing started', () => {
    expect(v(late).briefing).toEqual({ open: true, ready: false })
  })
  it('is not open before the briefing starts', () => {
    expect(v(aina, { game: lobby(false) }).briefing).toEqual({ open: false, ready: false })
  })
  it('closes once the player is ready', () => {
    const ready = player('r1', 'runner', { name: 'Aina', brief_ready_at: iso(T0) })
    expect(v(ready, { players: [chaser, ready, hafiz, siti] }).briefing).toEqual({ open: false, ready: true })
  })
  it('gives marshals null', () => {
    expect(v(siti).briefing).toBeNull()
  })
  it('gives the organiser the count and each status', () => {
    const a = player('r1', 'runner', { name: 'Aina', brief_ready_at: iso(T0), brief_opened_at: iso(T0) })
    const h = player('r2', 'runner', { name: 'Hafiz', brief_opened_at: iso(T0) })
    expect(v(organiserMe, { players: [chaser, a, h, siti] }).briefing).toEqual({
      started: true,
      ready: 1,
      total: 3,
      status: { c1: 'not opened', r1: 'ready', r2: 'reading' },
    })
  })
  it('tells the organiser it has not started yet', () => {
    expect(v(organiserMe, { game: lobby(false) }).briefing).toMatchObject({ started: false, ready: 0 })
  })
})

describe("Mak Kau Hijau's takeover view", () => {
  it('carries claimedAt, which names the run even after a resume shifted startsAt and deadline', () => {
    const run = {
      claimedBy: 'c1',
      claimedAt: iso(NOW - 60_000),
      // As after a pause and resume: both moved later, claimedAt didn't.
      startsAt: iso(NOW - 10_000),
      deadline: iso(NOW + 35_000),
      sentAt: iso(NOW - 10_000),
      settledAt: null,
      tapped: [],
      targets: [aina.id],
    }
    expect(view(aina, { game: game({ hijau: run }) }).hijau).toEqual({ claimedAt: NOW - 60_000, startsAt: NOW - 10_000, deadline: NOW + 35_000, tapped: false })
  })
})

describe("Mak Kau Hijau's tap reveal and Penjara's lock (owner, 2026-11-13)", () => {
  const TAP = { lat: 3.0011, lng: 101.0011 }
  const tappedAt = T0 + 15.5 * MIN
  const run = (over = {}) => ({
    claimedBy: 'c1',
    claimedAt: iso(T0 + 15.2 * MIN),
    startsAt: iso(T0 + 15.2 * MIN),
    deadline: iso(T0 + 15.2 * MIN + 20_000),
    sentAt: iso(T0 + 15.2 * MIN),
    settledAt: iso(T0 + 15.2 * MIN + 20_000),
    tapped: ['r1'],
    targets: ['r1', 'r2'],
    fixes: { r1: { ...TAP, at: iso(tappedAt) } },
    lockedUntil: iso(T0 + 15.2 * MIN + 20_000 + 3 * MIN),
    ...over,
  })

  it('a Kejar sees a tapper exactly where they tapped, ringed for Mak Kau Hijau', () => {
    const dot = view(chaser, { game: game({ hijau: run() }) }).dots.find((d) => d.id === 'r1')!
    expect(dot).toMatchObject({ kind: 'runner', lat: TAP.lat, lng: TAP.lng, exact: true, revealedBy: 'hijau', at: iso(tappedAt), label: '#07' })
    expect(dot.fuzzy).toBeUndefined()
  })

  it('shows even before the first ping reveal', () => {
    const early = { ...run(), settledAt: null, lockedUntil: null }
    const v = view(chaser, { game: game({ hijau: early }), pings: [], now: tappedAt + 1_000 })
    expect(v.dots.find((d) => d.id === 'r1')).toMatchObject({ revealedBy: 'hijau', lat: TAP.lat })
  })

  it('the next ping reveal replaces it', () => {
    const v = view(chaser, { game: game({ hijau: run() }), pings: [...pings, ping(3, T0 + 20 * MIN)], now: T0 + 21 * MIN })
    expect(v.dots.find((d) => d.id === 'r1')!.revealedBy).toBeNull()
  })

  it('a void run, a jailed tapper or one under house arrest shows nothing', () => {
    const voidRun = run({ lockedUntil: null })
    expect(view(chaser, { game: game({ hijau: voidRun }) }).dots.find((d) => d.id === 'r1')!.revealedBy).toBeNull()
    const late = run({ sentAt: iso(T0 + 15.2 * MIN + 6_000), settledAt: null, lockedUntil: null })
    expect(view(chaser, { game: game({ hijau: late }) }).dots.find((d) => d.id === 'r1')!.revealedBy).toBeNull()
    const jailed = { ...aina, jailed: true }
    expect(view(chaser, { game: game({ hijau: run() }), players: [chaser, jailed, hafiz, wei, siti] }).dots.find((d) => d.id === 'r1')).toBeUndefined()
    const arrest = { firedAt: iso(T0), route: 'hijau' as const, by: null, center: null, startedAt: null, ringId: 'u1', catchEventId: null }
    expect(view(chaser, { game: game({ hijau: run() }), players: [chaser, { ...aina, arrest }, hafiz, wei, siti] }).dots.find((d) => d.id === 'r1')).toBeUndefined()
  })

  it('runners never see it', () => {
    expect(view(hafiz, { game: game({ hijau: run() }) }).dots.some((d) => d.revealedBy === 'hijau')).toBe(false)
  })

  it("carries when Penjara's lock ends while it runs, frozen while paused", () => {
    const lockEnd = T0 + 15.2 * MIN + 20_000 + 3 * MIN
    expect(view(hafiz, { game: game({ hijau: run() }) }).penjaraLockedUntil).toBe(lockEnd)
    expect(view(hafiz, { game: game({ hijau: run() }), now: lockEnd }).penjaraLockedUntil).toBeNull()
    expect(view(hafiz, { game: game({ hijau: run({ lockedUntil: null }) }) }).penjaraLockedUntil).toBeNull()
    expect(view(hafiz).penjaraLockedUntil).toBeNull()
    const paused = game({ hijau: run(), paused_at: iso(NOW) })
    expect(view(hafiz, { game: paused, now: NOW + 5 * MIN }).penjaraLockedUntil).toBe(NOW + 5 * MIN + (lockEnd - NOW))
  })
})

describe("Super Ring's and Mak Kau Hijau's hint zones (Plan E2)", () => {
  const stash = { lat: 3.004, lng: 101.004, claimedBy: null, claimedAt: null }
  const full = (over: Partial<ReturnType<typeof game>> = {}) =>
    game({ id: 'g1', settings: { ...DEFAULT_SETTINGS, mode: 'full' }, ring_stash: stash, hijau_stash: stash, ...over })

  it('no hint zone reaches anybody any more: the Tupperware side quest replaced the ? zones', () => {
    const g = full({ dato_stash: stash, bomoh_stash: stash })
    for (const me of [aina, chaser, organiserMe, siti]) {
      const v = view(me, { game: g })
      for (const zone of ['legendaryZone', 'bomohZone', 'ringZone', 'hijauZone']) expect(v).not.toHaveProperty(zone)
    }
    expect(view(organiserMe, { game: full() }).ringStash).toEqual(stash)
  })
})

describe('what views carry once an endgame is revealed (Plan E3)', () => {
  const endgameGame = (kind: 'bomba' | 'hebat' | 'pkp', over: Partial<NonNullable<Game['endgame']>> = {}) =>
    game({ endgame: { kind, revealedAt: iso(T0 + 40 * MIN), wanted: null, bountyAt: null, ...over } })
  const hebat = endgameGame('hebat', { wanted: 'r1' })
  const everyone = [chaser, aina, hafiz, wei, siti]

  it('is null at 10:01 left and set after the reveal, for a runner, a chaser, a marshal and the organiser', () => {
    const before = { game: game({ endgame: { kind: 'bomba', revealedAt: null, wanted: null, bountyAt: null } }), now: T0 + 39.9 * MIN }
    const after = { game: endgameGame('bomba'), now: T0 + 40.5 * MIN }
    for (const me of [aina, chaser, siti, organiserMe]) {
      expect(view(me, before).endgame).toBeNull()
      expect(view(me, after).endgame).toEqual({ kind: 'bomba', revealedAt: T0 + 40 * MIN, wanted: null, bountyCaught: false })
    }
  })

  it('carries the wanted runner and the bounty for a jailed runner too, and is null for a Hang Hebat with nobody wanted', () => {
    const jailed = { ...hafiz, jailed: true }
    const v = view(jailed, { game: endgameGame('hebat', { wanted: 'r1', bountyAt: iso(T0 + 42 * MIN) }), now: T0 + 43 * MIN })
    expect(v.endgame).toMatchObject({ kind: 'hebat', wanted: { id: 'r1', label: '#07' }, bountyCaught: true })
    expect(view(aina, { game: endgameGame('hebat'), now: T0 + 43 * MIN }).endgame).toBeNull()
  })

  it('a removed player gets none of it', () => {
    expect(view({ ...aina, removed_at: iso(T0 + 41 * MIN) }, { game: endgameGame('bomba'), now: T0 + 42 * MIN }).endgame).toBeNull()
  })

  it("flags the wanted runner's dot for a chaser, a marshal and a spectator, and not for a free runner", () => {
    const now = T0 + 41 * MIN
    const spectator = { ...hafiz, jailed: true }
    const roster = everyone.map((p) => (p.id === 'r2' ? spectator : p))
    const wantedIn = (me: Player) => view(me, { game: hebat, now, players: roster }).dots.filter((d) => d.wanted).map((d) => d.id)
    expect(wantedIn(chaser)).toEqual(['r1'])
    expect(wantedIn(siti)).toEqual(['r1'])
    expect(wantedIn(spectator)).toEqual(['r1'])
    expect(wantedIn(wei)).toEqual([])
    expect(view(chaser, { game: endgameGame('hebat'), now }).dots.some((d) => d.wanted)).toBe(false)
  })

  describe('the last call', () => {
    const bomba = endgameGame('bomba')
    const times = pingTimes(bomba)
    const call = times.find((t) => t.lastCall)!
    const lastPings = times.map((t) => ping(t.seq, t.revealAt))
    const used = (kind: PowerUp['kind'], playerId: string, at: number): PowerUp => ({
      id: `u-${kind}`, game_id: 'g1', player_id: playerId, kind, station: 1, claimed_at: iso(at - MIN), used_at: iso(at), consumed_at: null, sealed: false, taken_at: null, offer: null, twin_of: null, spot: null,
    })
    const at = { game: bomba, pings: lastPings, now: call.revealAt + 5_000 }
    const spots = { ...positions, r1: [pos(A.lat, A.lng, call.revealAt - MIN)], r2: [pos(3.003, 101.003, call.revealAt - MIN)] }

    it('shows a cloaked runner exactly, as lastcall', () => {
      const v = view(chaser, { ...at, positions: spots, powerUps: [used('cloak', 'r1', call.revealAt - 0.5 * MIN)] })
      expect(v.dots.find((d) => d.id === 'r1')).toMatchObject({ lat: A.lat, lng: A.lng, exact: true, revealedBy: 'lastcall' })
      expect(v.dots.find((d) => d.id === 'r2')).toMatchObject({ exact: true, revealedBy: 'lastcall' })
    })
    it('still hides a runner under house arrest', () => {
      const arrest = { firedAt: iso(T0), route: 'hijau' as const, by: null, center: null, startedAt: null, ringId: 'u1', catchEventId: null }
      const v = view(chaser, { ...at, positions: spots, players: [chaser, { ...aina, arrest }, hafiz, wei, siti] })
      expect(v.dots.find((d) => d.id === 'r1')).toBeUndefined()
    })
    it('keeps a Gostan decoy moving the dot, exact', () => {
      const v = view(chaser, { ...at, positions: spots, powerUps: [used('decoy', 'r1', call.revealAt - 0.5 * MIN)] })
      const dot = v.dots.find((d) => d.id === 'r1')!
      expect(dot).toMatchObject({ exact: true, revealedBy: 'lastcall' })
      expect(distanceM(dot, A)).toBeGreaterThan(1)
    })
    it('is plain fuzz at the ping before it', () => {
      const earlier = times[times.length - 2]!
      const v = view(chaser, { game: bomba, pings: lastPings.slice(0, -1), now: earlier.revealAt + 5_000, positions: { ...spots, r1: [pos(A.lat, A.lng, earlier.revealAt - MIN)] } })
      expect(v.dots.find((d) => d.id === 'r1')).toMatchObject({ fuzzy: true, revealedBy: null })
    })
  })

  describe('feed lines', () => {
    const lines = (me: Player, events: GameEvent[], over: Partial<Parameters<typeof viewFor>[0]> = {}) => view(me, { events, now: T0 + 44 * MIN, ...over }).feed.map((f) => f.text)
    it('Mak kau hijau: a runner who painted her green reads that, in paint words (fix 2026-12-11)', () => {
      const run = { claimedBy: 'c1', claimedAt: iso(T0 + 41 * MIN), startsAt: iso(T0 + 41 * MIN), deadline: iso(T0 + 41 * MIN + 20_000), sentAt: iso(T0 + 41 * MIN), settledAt: iso(T0 + 41 * MIN + 20_000), tapped: ['r1'], targets: ['r1'], spots: {} }
      const done = [event('hijau-done', T0 + 41 * MIN + 20_000, { data: { jailed: 1 } })]
      expect(lines(aina, done, { game: game({ hijau: run as never }) })).toContain('Safe! You painted her green.')
    })

    it('says which endgame, for everyone', () => {
      for (const me of [aina, chaser]) {
        expect(lines(me, [event('endgame', T0 + 40 * MIN, { data: { kind: 'bomba' } })])).toContain('Endgame: Bomba.')
        expect(lines(me, [event('endgame', T0 + 40 * MIN, { data: { kind: 'pkp' } })])).toContain('Endgame: PKP.')
        expect(lines(me, [event('endgame', T0 + 40 * MIN, { target_id: 'r1', data: { kind: 'hebat', wanted: 'r1', who: '#07 Aina' } })])).toContain('Endgame: Hang Hebat. #07 Aina is wanted.')
      }
    })
    it('says who is now wanted', () => {
      expect(lines(chaser, [event('wanted', T0 + 42 * MIN, { target_id: 'r2', data: { who: '#12 Ravi' } })])).toContain('#12 Ravi is now wanted.')
    })
    it('calls the last call', () => {
      const e = event('ping', T0 + 49 * MIN, { data: { seen: 2, missed: 0, lastCall: true } })
      for (const me of [aina, chaser]) expect(lines(me, [e], { now: T0 + 49.5 * MIN })).toContain('Last call!')
    })
    it('words a Hang Hebat bounty whistle its own way', () => {
      expect(lines(chaser, [event('final-whistle', T0 + 44 * MIN, { data: { cause: 'bounty' } })])).toContain('Hang Hebat caught! Results in 60 s.')
    })
    it('drops the separate 5-left line in a revealed PKP game, but not otherwise', () => {
      const five = event('five-left', T0 + 45 * MIN)
      expect(lines(aina, [five], { game: endgameGame('pkp') })).not.toContain('5 minutes left!')
      expect(lines(aina, [five], { game: endgameGame('bomba') })).toContain('5 minutes left!')
      expect(lines(aina, [five])).toContain('5 minutes left!')
    })
  })

  describe('the switches stay with the organiser', () => {
    it('a runner, a chaser and a marshal see no `endgames` in settings, the organiser still does', () => {
      for (const me of [aina, chaser, siti]) expect(view(me).settings).not.toHaveProperty('endgames')
      expect(view(organiserMe).settings.endgames).toEqual(DEFAULT_SETTINGS.endgames)
    })
    it('endgameOn says only whether the game can roll an endgame', () => {
      const off = { bomba: 'off', hebat: 'off', pkp: 'off', banjir: 'off' } as const
      const only = game({ settings: { ...DEFAULT_SETTINGS, mode: 'full', endgames: { ...off, hebat: 'on' } } })
      expect(view(aina, { game: only }).endgameOn).toBe(true)
      // Core only rolls Bomba: its switch alone decides.
      const core = (endgames: NonNullable<typeof DEFAULT_SETTINGS.endgames>) => game({ settings: { ...DEFAULT_SETTINGS, mode: 'core', endgames } })
      expect(view(aina, { game: core({ ...off, hebat: 'on', pkp: 'on' }) }).endgameOn).toBe(false)
      expect(view(aina, { game: core({ ...off, bomba: 'on' }) }).endgameOn).toBe(true)
      expect(view(aina, { game: game({ settings: { ...DEFAULT_SETTINGS, endgames: off } }) }).endgameOn).toBe(false)
      const { endgames: _none, ...older } = DEFAULT_SETTINGS
      expect(view(aina, { game: game({ settings: older }) }).endgameOn).toBe(false)
    })
  })
})

describe('side quest flag (Tupperware task 5)', () => {
  const box = (claimedBy: string | null) => ({ lat: 3.004, lng: 101.004, claimedBy, claimedAt: null })
  const full = (over: Partial<Game> = {}) =>
    game({ settings: { ...DEFAULT_SETTINGS, mode: 'full', legendaries: { dato: 'stash', ring: 'off', bomoh: 'stash', hijau: 'off' } }, dato_stash: box(null), bomoh_stash: box(null), ...over })
  const awake = { ...aina, side_quest_at: iso(NOW - 1_000) }

  it('is true for the awake runner while the box is unclaimed, false for others', () => {
    expect(view(awake, { game: full() }).sideQuest).toBe(true)
    expect(view(aina, { game: full() }).sideQuest).toBe(false)
    expect(view(chaser, { game: full() }).sideQuest).toBe(false)
    expect(view({ ...chaser, side_quest_at: iso(NOW - 1_000) }, { game: full() }).sideQuest).toBe(true)
  })

  it('is false once the side box is claimed, in ended, and without a dropped box', () => {
    expect(view(awake, { game: full({ dato_stash: box('r2') }) }).sideQuest).toBe(false)
    expect(view(awake, { game: full({ ended_at: iso(NOW - MIN) }) }).sideQuest).toBe(false)
    expect(view(awake, { game: full({ dato_stash: null }) }).sideQuest).toBe(false)
  })
})

describe('Tupperware in the views (task 6)', () => {
  // A Tupperware's stash has no code: a stash with one is a legacy colour card, never a box (boxFor).
  const stash = (over: object = {}) => ({ lat: 3.00417, lng: 101.00583, claimedBy: null, claimedAt: null, ...over })
  const full = (over: Partial<Game> = {}) =>
    game({ settings: { ...DEFAULT_SETTINGS, mode: 'full', legendaries: { dato: 'stash', ring: 'off', bomoh: 'stash', hijau: 'off' } }, dato_stash: stash(), bomoh_stash: stash({ lat: 3.0071234 }), ...over })

  it("a player's view has no ? zones, no box spot and no side_quest_at", () => {
    const awake = { ...aina, side_quest_at: iso(NOW - 1_000) }
    for (const me of [awake, chaser]) {
      const v = view(me, { game: full() })
      for (const zone of ['legendaryZone', 'bomohZone', 'ringZone', 'hijauZone']) expect(v).not.toHaveProperty(zone)
      expect(v).not.toHaveProperty('tupperware')
      expect(v.me).not.toHaveProperty('side_quest_at')
      const json = JSON.stringify(v)
      expect(json).not.toContain('3.00417')
      expect(json).not.toContain('3.0071234')
      expect(json).not.toContain('side_quest_at')
    }
    expect(view({ ...aina, side_quest_at: iso(NOW - 1_000) }, { game: full() }).sideQuest).toBe(true)
  })

  it('no roster entry and no marshal view carries side_quest_at', () => {
    const awake = { ...aina, side_quest_at: iso(NOW - 1_000) }
    const v = view(siti, { game: full(), players: [awake, chaser, hafiz, wei, siti] })
    expect(v.roster.length).toBeGreaterThan(0)
    expect(JSON.stringify(v)).not.toContain('side_quest_at')
  })

  it("the organiser sees each side's legendary, the drop and a suggested spot inside the play area", () => {
    const before = view(organiserMe, { game: full({ dato_stash: null, bomoh_stash: null }) }).tupperware!
    expect(before.dato).toMatchObject({ legendary: 'dato', side: 'dikejar', dropped: null, claimed: false })
    expect(before.bomoh).toMatchObject({ legendary: 'bomoh', side: 'kejar', dropped: null, claimed: false })
    for (const kind of ['dato', 'bomoh'] as const) {
      const { lat, lng } = before[kind]!.suggested
      expect(lat).toBeGreaterThan(3.0)
      expect(lat).toBeLessThan(3.01)
      expect(lng).toBeGreaterThan(101.0)
      expect(lng).toBeLessThan(101.01)
    }
    const after = view(organiserMe, { game: full({ dato_stash: stash({ claimedBy: 'r1', claimedAt: iso(NOW) }) }) }).tupperware!
    expect(after.dato).toMatchObject({ dropped: { lat: 3.00417, lng: 101.00583 }, claimed: true })
    expect(after.bomoh).toMatchObject({ dropped: { lat: 3.0071234, lng: 101.00583 }, claimed: false })
  })

  it("leaves a side that is off out, and is null outside Full", () => {
    const one = view(organiserMe, { game: full({ settings: { ...DEFAULT_SETTINGS, mode: 'full', legendaries: { dato: 'off', ring: 'stash', bomoh: 'off', hijau: 'off' } } }) }).tupperware!
    expect(Object.keys(one)).toEqual(['ring'])
    expect(one.ring!.side).toBe('dikejar')
    expect(view(organiserMe, { game: game() }).tupperware).toBeNull()
  })

  it('stays in every phase for the organiser, including ended; marshals never get it', () => {
    for (const g of [full(), full({ started_at: null }), full({ ended_at: iso(NOW - MIN) })]) {
      expect(view(organiserMe, { game: g }).tupperware).not.toBeNull()
      expect(view(siti, { game: g })).not.toHaveProperty('tupperware')
    }
  })
})

describe('Woki Toki in the feed', () => {
  it('Dikejar see who opened it; Kejar only that the Dikejar are on the radio', () => {
    const e = event('used', T0 + 15 * MIN, { actor_id: 'r1', data: { kind: 'woki' } })
    expect(view(aina, { events: [e] }).feed.find((f) => f.kind === 'used')!.text).toBe('Aina opened Woki Toki')
    const k = view(chaser, { events: [e] }).feed.find((f) => f.kind === 'used')!
    expect(k.text).toBe('The Dikejar are on the radio')
    expect(k.who).toBeNull()
  })
})


describe('mamak', () => {
  const END = T0 + 30 * MIN
  const ended = game({ ended_at: iso(END) })
  const opts = [0, 1, 2].map((k) => ({ id: `node/${k}`, name: `Mamak ${k}`, at: { lat: 3, lng: 101 }, distM: 100, walkMin: 2, driveMin: 1, allDay: false }))
  const aina = player('aina', 'runner')
  const ben = player('ben', 'chaser')
  const siti = player('siti', 'marshal')
  const gone = player('gone', 'runner', { removed_at: iso(T0 + MIN) })
  const host = player('host', null)
  const players = [aina, ben, siti, gone]
  const vote = (who: string, option: number, at: number) => event('mamak-vote', at, { id: `v-${who}-${at}`, actor_id: who, data: { option } })
  const mk = (me: Player, events: GameEvent[], now = END + MIN, g: Game = ended) =>
    viewFor({ game: g, me, players, positions: {}, pings: [], events, now, results: null, powerUps: [] }).mamak

  it('is null before the end and after the 60-minute window', () => {
    expect(mk(aina, [], T0 + 10 * MIN, game())).toBeNull()
    expect(mk(aina, [], END + 61 * MIN)).toBeNull()
    expect(mk(aina, [])).toMatchObject({ options: null, closesAt: END + 60 * MIN })
  })

  it('the earliest mamak-options event wins', () => {
    const first = event('mamak-options', END + 1000, { data: { options: opts } })
    const later = event('mamak-options', END + 2000, { data: { options: opts.slice(0, 1) } })
    expect(mk(aina, [later, first])!.options).toHaveLength(3)
  })

  it('a player sees their own vote, voted and voters, and no counts', () => {
    const events = [event('mamak-options', END, { data: { options: opts } }), vote('aina', 1, END + 1000), vote('ben', 0, END + 2000)]
    expect(mk(aina, events)).toMatchObject({ myVote: 1, voted: 2, voters: 3, counts: null })
  })

  it('the organiser sees counts, and only each voter latest vote counts', () => {
    const events = [event('mamak-options', END, { data: { options: opts } }), vote('aina', 1, END + 1000), vote('aina', 2, END + 3000), vote('ben', 2, END + 2000), vote('siti', 0, END + 2500)]
    expect(mk(host, events)).toMatchObject({ myVote: null, voted: 3, voters: 3, counts: [1, 0, 2] })
  })

  it('coming is voters minus declined, and iDeclined is set for a player who declined', () => {
    const events = [event('mamak-declined', END + 1000, { actor_id: 'ben' })]
    expect(mk(ben, events)).toMatchObject({ coming: 2, declined: 1, iDeclined: true })
    expect(mk(aina, events)).toMatchObject({ iDeclined: false })
  })

  it('the latest mamak-locked wins', () => {
    const place = (name: string) => ({ name, at: { lat: 3, lng: 101 }, distM: 100, allDay: false })
    const events = [event('mamak-locked', END + 1000, { data: { place: place('A') } }), event('mamak-locked', END + 2000, { data: { place: place('B') } })]
    expect(mk(aina, events)!.locked!.name).toBe('B')
  })
})
