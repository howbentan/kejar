// @vitest-environment node
/**
 * Races on a real Postgres (2026-12-10): the same actions as the sweep, but on SupabaseStore against a local Supabase,
 * with requests fired at the same moment. The MemoryStore runs one request at a time, so only a real database can show
 * whether the row locks, conditional updates and RPCs hold when phones collide.
 *
 * Skipped unless pointed at a database you can throw away:
 *   LIVE_SUPABASE_URL=http://127.0.0.1:54321 LIVE_SUPABASE_KEY=<local service role key> npx vitest run api/_lib/races.live.test.ts
 * Never point it at the live project: it creates games and players.
 */
import { createClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it } from 'vitest'
import { MIN } from '../../shared/fixtures.js'
import { JAIL_QR, stationQr, tagQr } from '../../shared/ids.js'
import { slotCapacity, slotsUsed } from '../../shared/powerups.js'
import type { PowerUpKind, Role } from '../../shared/types.js'
import { ActionError, actions, type ActionName } from './actions.js'
import { hashToken } from './secrets.js'
import { SupabaseStore } from './supabaseStore.js'

const URL = process.env.LIVE_SUPABASE_URL
const KEY = process.env.LIVE_SUPABASE_KEY
const BURST = Number(process.env.RACE_BURST ?? 6)

const CENTER = { lat: 3.0, lng: 101.0 }
const M_LAT = 1 / 111_195
const M_LNG = 1 / (111_195 * Math.cos((CENTER.lat * Math.PI) / 180))
const spot = (north: number, east = 0) => ({ lat: CENTER.lat + north * M_LAT, lng: CENTER.lng + east * M_LNG })
const STATIONS = [spot(100), spot(-100), spot(0, 100)]
const fix = (north: number, east = 0) => ({ ...spot(north, east), accuracy_m: 8 })

let now: number
let store: SupabaseStore
let n = 0

const ctx = () => ({ store, now, rng: Math.random, push: async () => {}, fetchJson: async () => ({}) })
const run = <T = any>(action: ActionName, body: object) => actions[action](ctx(), body) as Promise<T>
/** Several identical requests at once; each settles to its result, or the ActionError's status. */
const burst = (count: number, make: (i: number) => Promise<unknown>) =>
  Promise.all(Array.from({ length: count }, (_, i) => make(i).catch((e) => (e instanceof ActionError ? { status: e.status } : Promise.reject(e)))))
const oks = (rs: unknown[]) => rs.filter((r) => (r as { ok?: boolean }).ok === true).length

type P = { name: string; token: string; playerId: string }

/** Ben and Kim chase; Aina #07, Hafiz #03 and Wei #09 run. Started and at the chase, everyone near the middle. */
async function chasing(mode: 'core' | 'full' = 'full') {
  const org = await store.createOrganisation({ name: `races ${++n}`, created_at: new Date(now).toISOString() })
  const organiserToken = `races-${Date.now()}-${n}`
  await store.createOrganiser({
    organisation_id: org.id,
    name: 'Owner',
    created_at: new Date(now).toISOString(),
    session_token_hash: hashToken(organiserToken),
    session_created_at: new Date(now).toISOString(),
  })
  const { code } = await run('create', { arenaId: 'around-me', center: CENTER, settings: { mode }, organiserToken, stations: STATIONS })
  const people: Record<string, P> = {}
  const roles: Record<string, Role> = {}
  for (const [name, role] of [
    ['Ben', 'chaser'],
    ['Kim', 'chaser'],
    ['Aina', 'runner'],
    ['Hafiz', 'runner'],
    ['Wei', 'runner'],
  ] as [string, Role][]) {
    const r = await run('join', { code, name, accepted: true })
    people[name] = { name, token: r.token, playerId: r.playerId }
    roles[r.playerId] = role
  }
  await run('setRoles', { code, organiserToken, roles })
  for (const [name, tagId] of [['Aina', 7], ['Hafiz', 3], ['Wei', 9]] as const) await run('linkTag', { code, token: people[name].token, tagId })
  await run('start', { code, organiserToken })
  now += 7 * MIN
  await run('state', { code, organiserToken })
  for (const p of Object.values(people)) await run('location', { code, token: p.token, ...fix(10) })
  const gameId = (await store.gameByCode(code))!.id
  const give = (who: string, kind: PowerUpKind) => store.addPowerUp({ game_id: gameId, player_id: people[who].playerId, kind, station: null })
  return { code, organiserToken, gameId, people, give }
}

describe.skipIf(!URL || !KEY)('races on a real Postgres', () => {
  beforeEach(() => {
    store = new SupabaseStore(createClient(URL!, KEY!, { auth: { persistSession: false } }), () => now)
    now = Date.now()
  })

  it('two Kejar scanning the same Dikejar at once make one catch', async () => {
    const g = await chasing()
    const rs = await burst(BURST, (i) => run('catch', { code: g.code, token: g.people[i % 2 ? 'Kim' : 'Ben'].token, tagQr: tagQr(7), ...fix(10) }))
    expect(oks(rs)).toBe(1)
    expect((await store.events(g.gameId)).filter((e) => e.type === 'caught')).toHaveLength(1)
  })

  it('a card tapped several times at once is used once', async () => {
    const g = await chasing()
    const card = await g.give('Aina', 'shield')
    const rs = await burst(BURST, () => run('usePowerup', { code: g.code, token: g.people.Aina.token, powerupId: card.id }))
    expect(oks(rs)).toBe(1)
    expect((await store.events(g.gameId)).filter((e) => e.type === 'used')).toHaveLength(1)
  })

  it("two Dikejar's Toyol on the same Kejar take one card, and it lands in one hand", async () => {
    const g = await chasing()
    const flare = await g.give('Ben', 'flare')
    const toyols = [await g.give('Aina', 'toyol'), await g.give('Hafiz', 'toyol')]
    const rs = await burst(2, (i) => run('usePowerup', { code: g.code, token: g.people[i ? 'Hafiz' : 'Aina'].token, powerupId: toyols[i].id, targetId: g.people.Ben.playerId }))
    expect(oks(rs)).toBeGreaterThanOrEqual(1)
    const cards = await store.powerUps(g.gameId)
    // The flare is held by exactly one player, never copied, and Ben no longer has it.
    const flares = cards.filter((u) => u.kind === 'flare' && !u.taken_at && !u.used_at)
    expect(flares.length).toBeLessThanOrEqual(1)
    expect(cards.filter((u) => u.kind === 'flare' && u.player_id === g.people.Ben.playerId && !u.taken_at)).toHaveLength(0)
    expect((await store.events(g.gameId)).filter((e) => e.type === 'stolen')).toHaveLength(1)
    void flare
  })

  it('a Durian absorbs exactly one of two catches landing together', async () => {
    const g = await chasing()
    const shield = await g.give('Aina', 'shield')
    await run('usePowerup', { code: g.code, token: g.people.Aina.token, powerupId: shield.id })
    now += 20_000
    for (const p of ['Ben', 'Kim', 'Aina']) await run('location', { code: g.code, token: g.people[p].token, ...fix(12) })
    await burst(2, (i) => run('catch', { code: g.code, token: g.people[i ? 'Kim' : 'Ben'].token, tagQr: tagQr(7), ...fix(12) }))
    const events = await store.events(g.gameId)
    expect(events.filter((e) => e.type === 'shielded')).toHaveLength(1)
    expect(events.filter((e) => e.type === 'caught').length).toBeLessThanOrEqual(1)
  })

  it('two Dikejar starting a rescue at once: one rescuer', async () => {
    const g = await chasing()
    await run('catch', { code: g.code, token: g.people.Ben.token, tagQr: tagQr(7), ...fix(10) })
    for (const p of ['Hafiz', 'Wei']) await run('location', { code: g.code, token: g.people[p].token, ...fix(0) })
    const rs = await burst(2, (i) => run('jailbreak', { code: g.code, token: g.people[i ? 'Wei' : 'Hafiz'].token, qr: JAIL_QR, ...fix(0) }))
    expect(oks(rs)).toBe(1)
    expect((await store.events(g.gameId)).filter((e) => e.type === 'rescue-started')).toHaveLength(1)
  })

  it('SOS taps landing together raise one alert', async () => {
    const g = await chasing()
    await burst(BURST, () => run('sos', { code: g.code, token: g.people.Aina.token, ...fix(10) }))
    const v = await run<{ alerts: { kind: string }[] }>('state', { code: g.code, organiserToken: g.organiserToken })
    expect(v.alerts.filter((a) => a.kind === 'sos')).toHaveLength(1)
  })

  it('a station double-tapped deals once, and claims at every station never overfill the hand', async () => {
    const g = await chasing()
    now += 30_000 // a believable walk to the station, or the jump check ignores the fix
    await run('location', { code: g.code, token: g.people.Aina.token, ...fix(100) })
    const rs = await burst(BURST, () => run('claim', { code: g.code, token: g.people.Aina.token, qr: stationQr(1), ...fix(100) }))
    expect(rs.filter((r) => (r as { deal?: unknown }).deal).length).toBe(1)
    // Pick the deal, then claim two more stations at the same moment: the hand never goes past its slots.
    const deal = (rs.find((r) => (r as { deal?: unknown }).deal) as { deal: { id: string } }).deal
    await run('pickCard', { code: g.code, token: g.people.Aina.token, dealId: deal.id, index: 0 })
    now += 2 * MIN
    await burst(2, (i) => run('claim', { code: g.code, token: g.people.Aina.token, qr: stationQr(i + 2), ...fix(100) }))
    const game = (await store.gameByCode(g.code))!
    const mine = (await store.powerUps(g.gameId)).filter((u) => u.player_id === g.people.Aina.playerId)
    expect(slotsUsed(mine)).toBeLessThanOrEqual(slotCapacity(game.settings.mode ?? 'full'))
  })

  it('a full lobby turns away everyone past 40, even all at once', async () => {
    const org = await store.createOrganisation({ name: `races ${++n}`, created_at: new Date(now).toISOString() })
    const organiserToken = `races-lobby-${Date.now()}`
    await store.createOrganiser({ organisation_id: org.id, name: 'Owner', created_at: new Date(now).toISOString(), session_token_hash: hashToken(organiserToken), session_created_at: new Date(now).toISOString() })
    const { code } = await run('create', { arenaId: 'around-me', center: CENTER, settings: { mode: 'core' }, organiserToken, stations: STATIONS })
    const rs = await burst(46, (i) => run('join', { code, name: `P${i}`, accepted: true }))
    const game = (await store.gameByCode(code))!
    expect((await store.players(game.id)).length).toBe(40)
    expect(rs.filter((r) => (r as { status?: number }).status === 409)).toHaveLength(6)
  })

  it('a grab picked several times at once gives one card', async () => {
    const g = await chasing()
    const grab = await g.give('Aina', 'grab')
    await run('usePowerup', { code: g.code, token: g.people.Aina.token, powerupId: grab.id })
    const rs = await burst(BURST, (i) => run('grabPick', { code: g.code, token: g.people.Aina.token, powerupId: grab.id, choice: i % 3 }))
    expect(oks(rs)).toBe(1)
  })

  it('the Penjara reel pulled several times at once pulls once', async () => {
    const g = await chasing()
    await run('catch', { code: g.code, token: g.people.Ben.token, tagQr: tagQr(7), ...fix(10) })
    now += 61_000 // the reel opens a minute after the catch
    await run('location', { code: g.code, token: g.people.Aina.token, ...fix(0) })
    const rs = await burst(BURST, () => run('pullReel', { code: g.code, token: g.people.Aina.token, ...fix(0) }))
    expect(oks(rs)).toBe(1)
  })
  it('pause tapped several times at once pauses once, and resume resumes once', async () => {
    const g = await chasing()
    await burst(BURST, () => run('pause', { code: g.code, organiserToken: g.organiserToken }))
    expect((await store.events(g.gameId)).filter((e) => e.type === 'paused')).toHaveLength(1)
    await burst(BURST, () => run('resume', { code: g.code, organiserToken: g.organiserToken }))
    expect((await store.events(g.gameId)).filter((e) => e.type === 'resumed')).toHaveLength(1)
  })

  it('an undo tapped several times at once frees the Dikejar once', async () => {
    const g = await chasing()
    await run('catch', { code: g.code, token: g.people.Ben.token, tagQr: tagQr(7), ...fix(10) })
    const caught = (await store.events(g.gameId)).find((e) => e.type === 'caught')!
    const rs = await burst(BURST, () => run('undoKejar', { code: g.code, organiserToken: g.organiserToken, eventId: caught.id }))
    expect(oks(rs)).toBe(1)
    const aina = (await store.players(g.gameId)).find((p) => p.id === g.people.Aina.playerId)!
    expect(aina.caught_at).toBeNull()
    expect(aina.freed_once).toBe(false)
  })

  it("two Kejar's Ah Long on the same Dikejar's only card: it lands in one hand", async () => {
    const g = await chasing()
    await g.give('Aina', 'decoy')
    const longs = [await g.give('Ben', 'along'), await g.give('Kim', 'along')]
    await burst(2, (i) => run('usePowerup', { code: g.code, token: g.people[i ? 'Kim' : 'Ben'].token, powerupId: longs[i].id, targetId: g.people.Aina.playerId }))
    const cards = await store.powerUps(g.gameId)
    expect(cards.filter((u) => u.kind === 'decoy' && !u.taken_at && !u.used_at && u.player_id === g.people.Aina.playerId)).toHaveLength(0)
    expect(cards.filter((u) => u.kind === 'decoy' && !u.taken_at && !u.used_at).length).toBeLessThanOrEqual(1)
  })

  it('a catch and a jailbreak by the same Dikejar at once leave one story', async () => {
    const g = await chasing()
    await run('catch', { code: g.code, token: g.people.Ben.token, tagQr: tagQr(7), ...fix(10) })
    now += 20_000
    for (const p of ['Kim', 'Hafiz']) await run('location', { code: g.code, token: g.people[p].token, ...fix(0) })
    await Promise.allSettled([
      run('jailbreak', { code: g.code, token: g.people.Hafiz.token, qr: JAIL_QR, ...fix(0) }),
      run('catch', { code: g.code, token: g.people.Kim.token, tagQr: tagQr(3), ...fix(0) }),
    ])
    // Each can pass its own check before the other lands, so for a moment the rescuer may be caught. The next poll
    // must settle it: caught and still the rescuer is never what a phone sees.
    await run('state', { code: g.code, organiserToken: g.organiserToken })
    const hafiz = (await store.players(g.gameId)).find((p) => p.id === g.people.Hafiz.playerId)!
    const game = (await store.gameByCode(g.code))!
    if (hafiz.caught_at) expect(game.rescue?.by ?? null).not.toBe(hafiz.id)
    expect(hafiz.freed_once).toBe(false)
  })
})
