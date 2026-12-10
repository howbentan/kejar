// @vitest-environment node
/**
 * The power-up and edge-case sweep (2026-12-10). Three parts, all through the real actions on a MemoryStore:
 * 1. every card in every state where using it must be refused, and refused cleanly (nothing spent, nothing changed);
 * 2. every card used once where it should work, then used again;
 * 3. whole games played out by seeded random players, checking after every step that nothing crashed and that the
 *    rules the game promises still hold.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { MIN, T0 } from '../../shared/fixtures.js'
import { JAIL_QR, slipQr, stationQr, tagQr } from '../../shared/ids.js'
import { slotCapacity, slotsUsed } from '../../shared/powerups.js'
import { seeded } from '../../shared/testing.js'
import type { LegendaryKind, PowerUpKind, Role } from '../../shared/types.js'
import type { View } from '../../shared/views.js'
import { ActionError, actions, type ActionName } from './actions.js'
import { hashToken } from './secrets.js'
import { MemoryStore } from './store.js'

const CENTER = { lat: 3.0, lng: 101.0 }
const M_LAT = 1 / 111_195
const M_LNG = 1 / (111_195 * Math.cos((CENTER.lat * Math.PI) / 180))
const spot = (north: number, east = 0) => ({ lat: CENTER.lat + north * M_LAT, lng: CENTER.lng + east * M_LNG })
const STATIONS = [spot(100), spot(-100), spot(0, 100)]
const fix = (north: number, east = 0) => ({ ...spot(north, east), accuracy_m: 8 })

let now: number
let store: MemoryStore
let rng: () => number
let seq = 0

const run = <T = any>(action: ActionName, body: object) =>
  actions[action]({ store, now, rng, push: async () => {}, fetchJson: async () => { throw new Error('offline') } }, body) as Promise<T>

beforeEach(() => {
  now = T0
  store = new MemoryStore(() => now)
  rng = seeded(7)
})

type P = { name: string; token: string; playerId: string; role: Role; tagId?: number }

/** A Full (or Core) game: Ben, Kim and Lee chase; Aina #07, Hafiz #03 and Wei #09 run; Siti marshals. Not started. */
async function lobby(mode: 'core' | 'full' = 'full', settings: object = {}) {
  const org = await store.createOrganisation({ name: 'kejar.', created_at: new Date(now).toISOString() })
  const organiserToken = `sweep-organiser-${++seq}`
  await store.createOrganiser({
    organisation_id: org.id,
    name: 'Owner',
    created_at: new Date(now).toISOString(),
    session_token_hash: hashToken(organiserToken),
    session_created_at: new Date(now).toISOString(),
  })
  const { code } = await run('create', { arenaId: 'around-me', center: CENTER, settings: { mode, ...settings }, organiserToken, stations: STATIONS })
  const people: P[] = []
  const roles: Record<string, Role> = {}
  for (const [name, role, tagId] of [
    ['Ben', 'chaser'],
    ['Kim', 'chaser'],
    ['Lee', 'chaser'],
    ['Aina', 'runner', 7],
    ['Hafiz', 'runner', 3],
    ['Wei', 'runner', 9],
  ] as [string, Role, number?][]) {
    const r = await run('join', { code, name, accepted: true })
    people.push({ name, token: r.token, playerId: r.playerId, role, tagId })
    roles[r.playerId] = role
  }
  await run('setRoles', { code, organiserToken, roles })
  for (const p of people) if (p.tagId) await run('linkTag', { code, token: p.token, tagId: p.tagId })
  const { inviteToken } = await run('createMarshalInvite', { code, organiserToken })
  const siti = await run('redeemMarshalInvite', { code, inviteToken, name: 'Siti' })
  const gameId = (await store.gameByCode(code))!.id
  const by = (name: string) => people.find((p) => p.name === name)!
  return { code, organiserToken, gameId, people, by, siti: { name: 'Siti', token: siti.token as string, playerId: siti.playerId as string } }
}
type G = Awaited<ReturnType<typeof lobby>>

/** The same game, started, at +7 min (the chase), everyone checked in near the middle. */
async function chasing() {
  const g = await lobby()
  await run('start', { code: g.code, organiserToken: g.organiserToken })
  now = T0 + 7 * MIN
  await run('state', { code: g.code, organiserToken: g.organiserToken })
  for (const [i, p] of g.people.entries()) await run('location', { code: g.code, token: p.token, ...fix(10 + i * 5) })
  return g
}

const RUNNER_KINDS: PowerUpKind[] = ['decoy', 'shield', 'cloak', 'toyol', 'grab', 'cheese', 'combo', 'woki', 'dato', 'ring']
const CHASER_KINDS: PowerUpKind[] = ['flare', 'focus', 'along', 'grab', 'toll', 'combo']
const CARDS = [...RUNNER_KINDS.map((k) => ({ kind: k, side: 'runner' as const })), ...CHASER_KINDS.map((k) => ({ kind: k, side: 'chaser' as const }))]
const holderOf = (g: G, side: 'runner' | 'chaser') => g.by(side === 'runner' ? 'Aina' : 'Ben')
const give = (g: G, playerId: string, kind: PowerUpKind) => store.addPowerUp({ game_id: g.gameId, player_id: playerId, kind, station: null })

/** Everything a refused use must leave alone. */
async function snapshot(g: G) {
  const game = (await store.gameByCode(g.code))!
  return {
    cards: (await store.powerUps(g.gameId)).map((u) => ({ id: u.id, used_at: u.used_at, taken_at: u.taken_at, player_id: u.player_id })),
    events: (await store.events(g.gameId)).filter((e) => ['used', 'stolen', 'frozen'].includes(e.type)).length,
    pings: (await store.pings(g.gameId)).length,
    frozen: (await store.players(g.gameId)).map((p) => p.frozen_until ?? null),
    woki: game.woki ?? null,
  }
}

/** A refusal is `{ ok: false, reason }` or a 4xx ActionError; anything else (a 500, a crash, ok: true) fails. */
async function refused(p: Promise<unknown>): Promise<string> {
  try {
    const r = (await p) as { ok?: boolean; reason?: string }
    expect(r?.ok, `expected a refusal, got ${JSON.stringify(r)}`).toBe(false)
    expect(typeof r.reason).toBe('string')
    return r.reason!
  } catch (e) {
    if (!(e instanceof ActionError)) throw e
    expect(e.status).toBeGreaterThanOrEqual(400)
    expect(e.status).toBeLessThan(500)
    return `http-${e.status}`
  }
}

describe('sweep 1: every card in every state where it must be refused, cleanly', () => {
  type Setup = (g: G, cardId: string, holder: P) => Promise<{ token?: string; powerupId?: string } | void>
  const STATES: [string, 'lobby' | 'chasing', Setup, ('runner' | 'chaser')?][] = [
    ['in the lobby', 'lobby', async () => {}],
    ['in the hiding phase', 'lobby', async (g) => {
      await run('start', { code: g.code, organiserToken: g.organiserToken })
      now = T0 + 1 * MIN
    }],
    ['while paused', 'chasing', async (g) => void (await run('pause', { code: g.code, organiserToken: g.organiserToken }))],
    ['after the game ended', 'chasing', async () => void (now = T0 + 60 * MIN)],
    ['after the game was cancelled', 'chasing', async (g) => void (await run('cancelGame', { code: g.code, organiserToken: g.organiserToken }))],
    ['from Penjara', 'chasing', async (g, _id, h) => store.updatePlayers([{ id: h.playerId, patch: { jailed: true, caught_at: new Date(now).toISOString() } }]), 'runner'],
    ['disqualified', 'chasing', async (g, _id, h) => store.updatePlayers([{ id: h.playerId, patch: { disqualified_at: new Date(now).toISOString() } }])],
    ['removed from the game', 'chasing', async (g, _id, h) => void (await run('removePlayer', { code: g.code, organiserToken: g.organiserToken, playerId: h.playerId }))],
    ['frozen by Cheese Ais', 'chasing', async (g, _id, h) => store.updatePlayers([{ id: h.playerId, patch: { frozen_until: new Date(now + MIN).toISOString() } }]), 'chaser'],
    ['by someone else in the game', 'chasing', async (g, _id, h) => ({ token: g.people.find((p) => p.role === h.role && p !== h)!.token })],
    ['by a marshal', 'chasing', async (g) => ({ token: g.siti.token })],
    ['with a made-up token', 'chasing', async () => ({ token: 'made-up' })],
    ['with a made-up card id', 'chasing', async () => ({ powerupId: 'u-nope' })],
    ['already used', 'chasing', async (g, id) => store.updatePowerUp(id, { used_at: new Date(now - 1_000).toISOString() })],
    ['taken by Toyol or Ah Long', 'chasing', async (g, id) => store.updatePowerUp(id, { taken_at: new Date(now).toISOString() })],
    ['still waiting for its pick', 'chasing', async (g, id) =>
      store.updatePowerUp(id, { deal: { cards: ['shield', 'cloak', 'decoy', 'sike', 'sike'], backs: ['common', 'common', 'common', 'common', 'common'], auto: 0 } as never })],
  ]
  const cases = CARDS.flatMap((c) => STATES.filter(([, , , only]) => !only || only === c.side).map(([label, start, setup]) => ({ ...c, label, start, setup })))

  it.each(cases)('$kind ($side) $label', async ({ kind, side, start, setup }) => {
    const g = start === 'lobby' ? await lobby() : await chasing()
    const holder = holderOf(g, side)
    const card = await give(g, holder.playerId, kind)
    const over = (await setup(g, card.id, holder)) ?? {}
    const before = await snapshot(g)
    const target = g.by('Kim').playerId
    await refused(run('usePowerup', { code: g.code, token: over.token ?? holder.token, powerupId: over.powerupId ?? card.id, targetId: target }))
    expect(await snapshot(g)).toEqual(before)
  })
})

describe('sweep 2: every card used where it should work, then again', () => {
  it.each(CARDS)('$kind ($side)', async ({ kind, side }) => {
    const g = await chasing()
    const holder = holderOf(g, side)
    // Something for Toyol and Ah Long to take.
    await give(g, g.by('Kim').playerId, 'focus')
    await give(g, g.by('Hafiz').playerId, 'cloak')
    const card = await give(g, holder.playerId, kind)
    const body = { code: g.code, token: holder.token, powerupId: card.id, targetId: g.by('Kim').playerId }
    const first = await run('usePowerup', body)
    if (kind === 'dato') expect(first).toEqual({ ok: false, reason: 'settle-at-penjara' })
    else if (kind === 'ring') expect(first).toEqual({ ok: false, reason: 'automatic' })
    else expect(first).toMatchObject({ ok: true, kind })

    const game = (await store.gameByCode(g.code))!
    const events = await store.events(g.gameId)
    const players = await store.players(g.gameId)
    if (kind === 'grab') {
      expect(first.offer).toHaveLength(3)
      expect(await run('grabPick', { code: g.code, token: holder.token, powerupId: card.id, choice: 0 })).toMatchObject({ ok: true })
      expect(await refused(run('grabPick', { code: g.code, token: holder.token, powerupId: card.id, choice: 1 }))).toBeTruthy()
    }
    if (kind === 'cheese') expect(players.find((p) => p.id === g.by('Kim').playerId)!.frozen_until).toBeTruthy()
    if (kind === 'toyol') expect(events.filter((e) => e.type === 'stolen')).toHaveLength(1)
    if (kind === 'along') expect(events.filter((e) => e.type === 'stolen')).toHaveLength(1)
    if (kind === 'flare') expect((await store.pings(g.gameId)).some((p) => p.seq >= 1000)).toBe(true)
    if (kind === 'woki') expect(game.woki).toBeTruthy()
    if (kind === 'toll') expect((await store.powerUps(g.gameId)).find((u) => u.id === card.id)!.spot).toBeTruthy()
    if (kind === 'shield') expect((await run<View>('state', { code: g.code, token: holder.token })).shieldActive).toBe(true)

    // A second tap never spends or does anything twice.
    if (kind !== 'grab') {
      const before = await snapshot(g)
      await refused(run('usePowerup', body))
      expect(await snapshot(g)).toEqual(before)
    }
    // Everyone's screen still renders.
    for (const p of [...g.people, g.siti]) await run<View>('state', { code: g.code, token: p.token })
    await run<View>('state', { code: g.code, organiserToken: g.organiserToken })
  })
})

/** Seeded random players through a whole game. Returns what went wrong, if anything. */
/** One seeded random game. `slow`: Full, and Kejar mostly hold back from catching, so the game reaches its endgame. */
async function playOut(seed: number, slow = false) {
  const dice = seeded(seed)
  const pick = <T>(xs: T[]) => xs[Math.floor(dice() * xs.length)]
  const mode = slow || seed % 2 ? 'full' : 'core'
  // Full games take each endgame in turn (the roll draws from one seeded source, so left to it they'd all match).
  const endgame = (['hebat', 'pkp', 'banjir', 'bomba'] as const)[(slow ? seed : Math.floor(seed / 2)) % 4]
  const endgames = { bomba: 'off', hebat: 'off', pkp: 'off', banjir: 'off', [endgame]: 'on' }
  const g = await lobby(mode, mode === 'full' ? { legendaries: { dato: 'stash', bomoh: 'stash', ring: 'stash', hijau: 'stash' }, endgames } : {})
  // Full games hide all four legendaries, one Tupperware each, a little way out from the middle.
  const boxes = new Map<LegendaryKind, { n: number; e: number; qr: string }>()
  if (mode === 'full') {
    const game = (await store.gameByCode(g.code))!
    const org = (await store.organiserById(game.organiser_id))!.organisation_id
    const spots: [LegendaryKind, number, number][] = [['dato', 60, 60], ['ring', -60, 60], ['bomoh', 60, -60], ['hijau', -60, -60]]
    for (const [kind, n, e] of spots) {
      const side = kind === 'dato' || kind === 'ring' ? 'dikejar' : 'kejar'
      const taken = new Set([...boxes.values()].map((b) => b.qr))
      let free = (await store.slips(org)).filter((x) => x.side === side && !x.used_at && !x.bound_game_id && !taken.has(slipQr(x.token)))
      if (!free.length) {
        await store.makeSlipSheet(org)
        free = (await store.slips(org)).filter((x) => x.side === side && !x.used_at && !x.bound_game_id && !taken.has(slipQr(x.token)))
      }
      const at = spot(n, e)
      await store.updateGame(game.id, { [`${kind}_stash`]: { lat: at.lat, lng: at.lng, claimedBy: null, claimedAt: null } })
      boxes.set(kind, { n, e, qr: slipQr(free[0].token) })
    }
  }
  const problems: string[] = []
  const where = new Map<string, { n: number; e: number }>()
  for (const [i, p] of g.people.entries()) where.set(p.playerId, { n: 20 + i * 5, e: 0 })
  where.set(g.siti.playerId, { n: 0, e: 0 })

  let lastAction = ''
  const call = async (action: ActionName, body: object) => {
    lastAction = `${action} ${JSON.stringify(body)}`
    try {
      return await run(action, body)
    } catch (e) {
      if (e instanceof ActionError && e.status < 500) return null
      problems.push(`seed ${seed} at +${((now - T0) / 1000).toFixed(0)} s: ${lastAction} threw ${(e as Error)?.stack ?? e}`)
      return null
    }
  }
  /** Walk up to `speed` m/s for `dt` s, toward a point or at random, staying inside 150 m of the middle. */
  const walk = (id: string, dt: number, toward?: { n: number; e: number }) => {
    const p = where.get(id)!
    const step = Math.min(4 * dt, toward ? Math.hypot(toward.n - p.n, toward.e - p.e) : Infinity)
    const angle = toward ? Math.atan2(toward.e - p.e, toward.n - p.n) : dice() * 2 * Math.PI
    let n = p.n + step * Math.cos(angle)
    let e = p.e + step * Math.sin(angle)
    const r = Math.hypot(n, e)
    if (r > 150) [n, e] = [(n * 150) / r, (e * 150) / r]
    where.set(id, { n, e })
    return fix(n, e)
  }
  const stationsNE = STATIONS.map((s) => ({ n: (s.lat - CENTER.lat) / M_LAT, e: (s.lng - CENTER.lng) / M_LNG }))
  const offers = new Map<string, string>() // grab card id -> holder token

  await call('start', { code: g.code, organiserToken: g.organiserToken })
  let ended = false
  let paused = false
  for (let step = 0; step < 700 && !(ended && step > 0); step++) {
    const dt = 1 + Math.floor(dice() * 12)
    now += dt * 1000
    const p = pick(g.people)
    const me = (await store.players(g.gameId)).find((x) => x.id === p.playerId)
    const roll = dice()
    if (roll < 0.3) {
      // Runners mostly run away from the nearest chaser; everyone else wanders.
      const mine = where.get(p.playerId)!
      const chasers = g.people.filter((x) => x.role === 'chaser').map((x) => where.get(x.playerId)!)
      const near = chasers.sort((a, b) => Math.hypot(a.n - mine.n, a.e - mine.e) - Math.hypot(b.n - mine.n, b.e - mine.e))[0]
      const away = p.role === 'runner' && dice() < 0.7 ? { n: mine.n + (mine.n - near.n) * 3, e: mine.e + (mine.e - near.e) * 3 } : undefined
      await call('location', { code: g.code, token: p.token, ...walk(p.playerId, dt, away) })
    } else if (roll < 0.42 && p.role === 'chaser') {
      const prey = pick(g.people.filter((x) => x.role === 'runner'))
      const at = walk(p.playerId, dt, where.get(prey.playerId))
      const d = Math.hypot(where.get(prey.playerId)!.n - where.get(p.playerId)!.n, where.get(prey.playerId)!.e - where.get(p.playerId)!.e)
      if (d < 15 && !(slow && dice() < 0.85)) await call('catch', { code: g.code, token: p.token, tagQr: tagQr(prey.tagId!), ...at })
      else await call('location', { code: g.code, token: p.token, ...at })
    } else if (roll < 0.6) {
      const s = pick(stationsNE)
      const at = walk(p.playerId, dt, s)
      const d = Math.hypot(s.n - where.get(p.playerId)!.n, s.e - where.get(p.playerId)!.e)
      if (d < 20) {
        const r = await call('claim', { code: g.code, token: p.token, qr: stationQr(stationsNE.indexOf(s) + 1), ...at })
        if (r?.ok && r.deal) await call('pickCard', { code: g.code, token: p.token, dealId: r.deal.id, index: Math.floor(dice() * 5) })
      } else await call('location', { code: g.code, token: p.token, ...at })
    } else if (roll < 0.74) {
      const hand = (await store.powerUps(g.gameId)).filter((u) => u.player_id === p.playerId && !u.used_at && !u.taken_at && !u.deal)
      if (hand.length) {
        const u = pick(hand)
        const target = pick(g.people.filter((x) => x.role === 'chaser'))
        const r = await call('usePowerup', { code: g.code, token: p.token, powerupId: u.id, targetId: target.playerId })
        if (r?.ok && r.offer) offers.set(u.id, p.token)
      }
    } else if (roll < 0.75 && offers.size) {
      const [id, token] = pick([...offers.entries()])
      offers.delete(id)
      await call('grabPick', { code: g.code, token, powerupId: id, choice: Math.floor(dice() * 3) })
    } else if (roll < 0.82 && p.role === 'runner') {
      // Head for Penjara: a free runner rescues, a jailed one pulls the reel.
      const at = walk(p.playerId, dt, { n: 0, e: 0 })
      const d = Math.hypot(where.get(p.playerId)!.n, where.get(p.playerId)!.e)
      if (d < 20 && me?.jailed) await call('pullReel', { code: g.code, token: p.token, ...at })
      else if (d < 20) {
        const r = await call('jailbreak', { code: g.code, token: p.token, qr: JAIL_QR, ...at })
        if (r?.ok) {
          // Hold for the full 20 s (a beat every 1.5 s), sometimes letting go or wandering off part way.
          await call('rescueHold', { code: g.code, token: p.token, down: true, ...at })
          for (let t = 0; t < 15; t++) {
            now += 1_500
            const slip = dice()
            if (slip < 0.03) await call('rescueHold', { code: g.code, token: p.token, down: false, ...at })
            else if (slip < 0.05) await call('location', { code: g.code, token: p.token, ...walk(p.playerId, 1.5) })
            else await call('location', { code: g.code, token: p.token, ...at, holding: true })
          }
          await call('state', { code: g.code, token: p.token })
        }
      } else await call('location', { code: g.code, token: p.token, ...at })
    } else if (roll < 0.86) {
      await call('rescueHold', { code: g.code, token: p.token, down: dice() < 0.7, ...fix(where.get(p.playerId)!.n, where.get(p.playerId)!.e) })
    } else if (roll < 0.88) {
      await call(paused ? 'resume' : 'pause', { code: g.code, organiserToken: g.organiserToken })
      paused = !paused
    } else if (roll < 0.89) {
      await call('sos', { code: g.code, token: p.token, ...fix(where.get(p.playerId)!.n, where.get(p.playerId)!.e) })
    } else if (roll < 0.9) {
      await call('report', { code: g.code, token: p.token, targetId: pick(g.people).playerId, reason: 'unsafe', note: '' })
    } else if (roll < 0.905) {
      // Undo the latest catch, as a marshal would after a dispute.
      const last = (await store.events(g.gameId)).filter((e) => e.type === 'caught').pop()
      await call('undoKejar', { code: g.code, token: g.siti.token, playerId: last?.target_id ?? pick(g.people).playerId, eventId: last?.id })
    } else if (roll < 0.91) {
      const last = (await store.events(g.gameId)).filter((e) => e.type === 'auto-jailed').pop()
      await call('undoAutoJail', { code: g.code, token: g.siti.token, playerId: last?.target_id ?? last?.actor_id ?? pick(g.people).playerId, eventId: last?.id })
    } else if (roll < 0.913) {
      // A marshal removes someone, and usually puts them back a little later.
      const who = pick(g.people)
      await call('removePlayer', { code: g.code, token: g.siti.token, playerId: who.playerId })
      if (dice() < 0.7) {
        now += 20_000
        await call('restorePlayer', { code: g.code, token: g.siti.token, playerId: who.playerId })
      }
    } else if (roll < 0.96 && boxes.size) {
      // Go for a Tupperware: Dikejar for Dato Seri and Super Ring, Kejar for Bomoh and Mak Kau Hijau. Walk the whole
      // way, a fix every 5 s, then scan the slip.
      const mine = [...boxes.entries()].filter(([k]) => (k === 'dato' || k === 'ring') === (p.role === 'runner'))
      const [, box] = pick(mine)
      let at = walk(p.playerId, dt, box)
      for (let t = 0; t < 12 && Math.hypot(box.n - where.get(p.playerId)!.n, box.e - where.get(p.playerId)!.e) >= 10; t++) {
        await call('location', { code: g.code, token: p.token, ...at })
        now += 5_000
        at = walk(p.playerId, 5, box)
      }
      const r = await call('claim', { code: g.code, token: p.token, qr: box.qr, ...at })
      if (r?.ok && r.deal) await call('pickCard', { code: g.code, token: p.token, dealId: r.deal.id, index: 0 })
    } else if (roll < 0.99 && p.role === 'runner') {
      // Dato Seri: settle at Penjara for up to two of the jailed; Mak Kau Hijau: tap green while it runs.
      const game = (await store.gameByCode(g.code))!
      const here = where.get(p.playerId)!
      if (game.hijau && dice() < 0.8) await call('touchGreen', { code: g.code, token: p.token, ...fix(here.n, here.e) })
      else {
        // Walk all the way to Penjara, a fix every 5 s, then settle.
        let at = walk(p.playerId, dt, { n: 0, e: 0 })
        for (let t = 0; t < 12 && Math.hypot(where.get(p.playerId)!.n, where.get(p.playerId)!.e) >= 10; t++) {
          await call('location', { code: g.code, token: p.token, ...at })
          now += 5_000
          at = walk(p.playerId, 5, { n: 0, e: 0 })
        }
        const jailed = (await store.players(g.gameId)).filter((x) => x.jailed && x.id !== p.playerId).map((x) => x.id)
        await call('settle', { code: g.code, token: p.token, qr: JAIL_QR, targetIds: jailed.slice(0, Math.floor(dice() * 4)), ...at })
      }
    } else {
      await call('state', { code: g.code, token: p.token })
    }
    // A pause never lasts long: the organiser resumes.
    if (paused && dice() < 0.3) {
      await call('resume', { code: g.code, organiserToken: g.organiserToken })
      paused = false
    }

    // What must always hold.
    const game = (await store.gameByCode(g.code))!
    const players = await store.players(g.gameId)
    const cards = await store.powerUps(g.gameId)
    const pings = await store.pings(g.gameId)
    const ctxNote = `seed ${seed} at +${((now - T0) / 1000).toFixed(0)} s after ${lastAction}`
    for (const x of players) {
      if (x.role === 'chaser' && x.jailed) problems.push(`${ctxNote}: chaser ${x.name} is in Penjara`)
      const used = slotsUsed(cards, x.id, pings, now, x)
      if (used > slotCapacity(mode)) problems.push(`${ctxNote}: ${x.name} fills ${used} slots of ${slotCapacity(mode)}`)
      if (x.role === 'marshal' && cards.some((u) => u.player_id === x.id)) problems.push(`${ctxNote}: marshal ${x.name} holds a card`)
    }
    const v = await call('state', { code: g.code, organiserToken: g.organiserToken })
    if (!v) problems.push(`${ctxNote}: the organiser's state failed`)
    if (ended && v && v.phase !== 'ended') problems.push(`${ctxNote}: the game came back from ended (${v.phase})`)
    if (v?.phase === 'ended') {
      if (!v.results) problems.push(`${ctxNote}: ended with no results`)
      ended = true
    }
    if (game.ended_at && v && v.phase !== 'ended') problems.push(`${ctxNote}: ended_at set but phase ${v.phase}`)
    if (problems.length) break
  }
  // Everyone's last screen renders.
  if (!problems.length) for (const x of [...g.people, g.siti]) await call('state', { code: g.code, token: x.token })
  if (!problems.length && !ended) problems.push(`seed ${seed}: the game never ended`)
  if (process.env.SWEEP_STATS) {
    const tally: Record<string, number> = {}
    for (const e of await store.events(g.gameId)) {
      const k = e.type === 'endgame' || e.type === 'legendary' ? `${e.type}:${e.data.kind}` : e.type
      tally[k] = (tally[k] ?? 0) + 1
    }
    const kinds: Record<string, number> = {}
    for (const u of await store.powerUps(g.gameId)) if (u.used_at) kinds[u.kind] = (kinds[u.kind] ?? 0) + 1
    const game = (await store.gameByCode(g.code))! as unknown as Record<string, { claimedBy?: string | null } | null>
    const claimed = [...boxes.keys()].filter((k) => game[`${k}_stash`]?.claimedBy)
    console.log(`seed ${seed} ${((now - T0) / MIN).toFixed(0)}min`, JSON.stringify(tally), 'used', JSON.stringify(kinds), 'claimed', claimed.join(','))
  }
  return problems
}

describe('sweep 3: whole games played out by random players', () => {
  it.each(Array.from({ length: Number(process.env.SWEEP_SEEDS ?? 30) }, (_, i) => i + 1))('seed %i: nothing crashes and the rules hold', async (seed) => {
    expect(await playOut(seed)).toEqual([])
  }, 60_000)
})

describe('sweep 4: slow Full games that reach their endgame, all four legendaries hidden', () => {
  it.each(Array.from({ length: Number(process.env.SWEEP_SEEDS ?? 12) }, (_, i) => i + 101))('seed %i: nothing crashes and the rules hold', async (seed) => {
    expect(await playOut(seed, true)).toEqual([])
  }, 120_000)
})
