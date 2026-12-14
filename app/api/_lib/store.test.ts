// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../shared/types.js'
import { iso, MIN, T0 } from '../../shared/fixtures.js'
import { readFileSync } from 'node:fs'
import { MemoryStore, WIPE_EVENT_KEYS } from './store.js'

let now: number
let store: MemoryStore

beforeEach(() => {
  now = T0
  store = new MemoryStore(() => now)
})

async function startedGame(code = 'ABC234') {
  return store.createGame({
    code,
    arena: { id: 'a', name: 'a', boundary: [], jail: { lat: 0, lng: 0 }, start: { lat: 0, lng: 0 } },
    settings: { ...DEFAULT_SETTINGS },
    started_at: iso(T0),
    ended_at: null,
    winner: null,
    paused_at: null,
    pauses: [],
    final_whistle_at: null,
    rescue: null,
    wiped_at: null,
    organiser_id: 'test-organiser',
  })
}

const newPlayer = (gameId: string, name: string) =>
  store.addPlayer({
    game_id: gameId,
    name,
    role: 'runner',
    tag_id: null,
    accepted_at: iso(T0),
    caught_at: null,
    caught_by: null,
    jailed: false,
    freed_once: false,
    freed_at: null,
    push: null,
    removed_at: null,
    outside: false,
    left_start: false,
    reel_pulled_at: null,
    token_hash: `t-${name}`,
  })

describe('MemoryStore safety methods', () => {
  it('pauseGame is true once, then false while paused', async () => {
    const g = await startedGame()
    expect(await store.pauseGame(g.id)).toBe(true)
    expect(await store.pauseGame(g.id)).toBe(false)
    expect((await store.gameByCode('ABC234'))!.paused_at).toBe(iso(T0))
  })

  it('pauseGame refuses a game that has not started or has ended', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { started_at: null })
    expect(await store.pauseGame(g.id)).toBe(false)
    await store.updateGame(g.id, { started_at: iso(T0), ended_at: iso(T0) })
    expect(await store.pauseGame(g.id)).toBe(false)
  })

  it('claimPing alerted records alert_sent_at once; revealed leaves it alone', async () => {
    const g = await startedGame()
    await store.addPings([3, 4].map((seq) => ({ game_id: g.id, seq, alert_at: iso(T0), reveal_at: iso(T0 + MIN), alerted: false, revealed: false, alert_sent_at: null })))
    now = T0 + 20_000
    expect(await store.claimPing(g.id, 3, 'alerted')).toBe(true)
    expect((await store.pings(g.id)).find((p) => p.seq === 3)!.alert_sent_at).toBe(iso(T0 + 20_000))
    now = T0 + 40_000
    expect(await store.claimPing(g.id, 3, 'alerted')).toBe(false)
    expect((await store.pings(g.id)).find((p) => p.seq === 3)!.alert_sent_at).toBe(iso(T0 + 20_000))
    expect(await store.claimPing(g.id, 4, 'revealed')).toBe(true)
    expect((await store.pings(g.id)).find((p) => p.seq === 4)!.alert_sent_at).toBeNull()
  })

  it('resumeGame leaves the alert time of a ping that already alerted alone', async () => {
    const g = await startedGame()
    await store.addPings([
      { game_id: g.id, seq: 2, alert_at: iso(T0 + 9 * MIN), reveal_at: iso(T0 + 10 * MIN), alerted: true, revealed: false, alert_sent_at: iso(T0 + 9 * MIN) },
    ])
    await store.pauseGame(g.id)
    now = T0 + 90_000
    await store.resumeGame(g.id)
    const [p2] = await store.pings(g.id)
    expect(p2.alert_at).toBe(iso(T0 + 9 * MIN))
    expect(p2.reveal_at).toBe(iso(T0 + 10 * MIN + 90_000))
  })

  it('resumeGame shifts only unrevealed pings and records the pause', async () => {
    const g = await startedGame()
    await store.addPings([
      { game_id: g.id, seq: 1, alert_at: iso(T0 + 4 * MIN), reveal_at: iso(T0 + 5 * MIN), alerted: true, revealed: true },
      { game_id: g.id, seq: 2, alert_at: iso(T0 + 9 * MIN), reveal_at: iso(T0 + 10 * MIN), alerted: false, revealed: false },
    ])
    await store.pauseGame(g.id)
    now = T0 + 90_000
    expect(await store.resumeGame(g.id)).toBe(90_000)
    const [p1, p2] = await store.pings(g.id)
    expect(p1.reveal_at).toBe(iso(T0 + 5 * MIN))
    expect(p2.alert_at).toBe(iso(T0 + 9 * MIN + 90_000))
    expect(p2.reveal_at).toBe(iso(T0 + 10 * MIN + 90_000))
    const after = (await store.gameByCode('ABC234'))!
    expect(after.paused_at).toBeNull()
    expect(after.pauses).toEqual([{ from: iso(T0), to: iso(T0 + 90_000) }])
    expect(await store.resumeGame(g.id)).toBeNull()
  })

  it('setFlag reports only real changes', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    expect(await store.setFlag(p.id, 'outside', true)).toBe(true)
    expect(await store.setFlag(p.id, 'outside', true)).toBe(false)
    expect(await store.setFlag(p.id, 'outside', false)).toBe(true)
    expect(await store.setFlag(p.id, 'left_start', false)).toBe(false)
  })

  it('markOutside warns, then disqualifies, then changes nothing; clearOutWarning resets only a warning', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    const at1 = iso(T0 + MIN)
    const at2 = iso(T0 + 2 * MIN)
    expect(await store.markOutside(p.id, at1)).toBe('warned')
    expect((await store.players(g.id))[0].out_warned_at).toBe(at1)
    await store.clearOutWarning(p.id)
    expect((await store.players(g.id))[0].out_warned_at).toBeNull()
    expect(await store.markOutside(p.id, at1)).toBe('warned')
    expect(await store.markOutside(p.id, at2)).toBe('disqualified')
    expect((await store.players(g.id))[0].disqualified_at).toBe(at2)
    expect(await store.markOutside(p.id, iso(T0 + 3 * MIN))).toBe('unchanged')
    await store.clearOutWarning(p.id)
    const after = (await store.players(g.id))[0]
    expect(after.out_warned_at).toBe(at1)
    expect(after.disqualified_at).toBe(at2)
  })

  it('markOutside leaves a jailed player alone, and catchRunner refuses a disqualified one', async () => {
    const g = await startedGame()
    const jailed = await newPlayer(g.id, 'Aina')
    await store.updatePlayers([{ id: jailed.id, patch: { jailed: true } }])
    expect(await store.markOutside(jailed.id, iso(T0))).toBe('unchanged')
    expect((await store.players(g.id)).find((p) => p.id === jailed.id)!.out_warned_at).toBeFalsy()
    const dq = await newPlayer(g.id, 'Ben')
    await store.markOutside(dq.id, iso(T0))
    expect(await store.markOutside(dq.id, iso(T0 + 30_000))).toBe('disqualified')
    expect(await store.catchRunner(dq.id, null)).toBe(false)
    expect((await store.players(g.id)).find((p) => p.id === dq.id)!.jailed).toBe(false)
  })

  it('markOutside disqualifies only 30 s or more after the warning', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    expect(await store.markOutside(p.id, iso(T0))).toBe('warned')
    expect(await store.markOutside(p.id, iso(T0 + 1_000))).toBe('unchanged')
    expect(await store.markOutside(p.id, iso(T0 + 29_000))).toBe('unchanged')
    expect((await store.players(g.id))[0].disqualified_at).toBeFalsy()
    expect(await store.markOutside(p.id, iso(T0 + 30_000))).toBe('disqualified')
  })

  it('removed players vanish from players() but not from playerByToken()', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    await newPlayer(g.id, 'Ben')
    expect(await store.removePlayer(p.id)).toBe(true)
    expect(await store.removePlayer(p.id)).toBe(false)
    expect((await store.players(g.id)).map((x) => x.name)).toEqual(['Ben'])
    expect((await store.playerByToken(g.id, 't-Aina'))!.removed_at).toBe(iso(T0))
  })

  it('releaseCaught frees only for the catching chaser, leaves freed_once alone, and only the first call wins', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    await store.catchRunner(p.id, 'c1')
    await store.updatePlayers([{ id: p.id, patch: { freed_once: true } }])
    now = T0 + MIN
    expect(await store.releaseCaught(p.id, 'c2', iso(now))).toBe(false)
    expect((await store.players(g.id))[0].jailed).toBe(true)
    expect(await store.releaseCaught(p.id, 'c1', iso(now))).toBe(true)
    expect(await store.releaseCaught(p.id, 'c1', iso(now))).toBe(false)
    const after = (await store.players(g.id))[0]
    expect(after).toMatchObject({ jailed: false, caught_by: null, caught_at: null, freed_at: iso(now), freed_once: true })
  })

  it('releaseCaught never frees an auto-jailed runner', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    await store.catchRunner(p.id, null)
    expect(await store.releaseCaught(p.id, 'c1', iso(now))).toBe(false)
  })

  it('releaseCaught and releaseAutoJailed refuse once the game has ended', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    const q = await newPlayer(g.id, 'Ben')
    await store.catchRunner(p.id, 'c1')
    await store.catchRunner(q.id, null)
    await store.updateGame(g.id, { ended_at: iso(T0 + MIN) })
    expect(await store.releaseCaught(p.id, 'c1', iso(T0 + 2 * MIN))).toBe(false)
    expect(await store.releaseAutoJailed(q.id, iso(T0 + 2 * MIN))).toBe(false)
    expect((await store.players(g.id)).every((x) => x.jailed)).toBe(true)
  })

  it('resumeGame moves a pending final whistle by the pause, and leaves none alone', async () => {
    const g = await startedGame()
    await store.claimFinalWhistle(g.id, iso(T0 + MIN))
    now = T0 + 2 * MIN
    await store.pauseGame(g.id)
    now = T0 + 5 * MIN
    await store.resumeGame(g.id)
    expect((await store.gameByCode('ABC234'))!.final_whistle_at).toBe(iso(T0 + 4 * MIN))
    await store.clearFinalWhistle(g.id)
    now = T0 + 6 * MIN
    await store.pauseGame(g.id)
    now = T0 + 7 * MIN
    await store.resumeGame(g.id)
    expect((await store.gameByCode('ABC234'))!.final_whistle_at).toBeNull()
  })

  it('claimFinalWhistle is true only the first time, never once ended, and clearFinalWhistle re-arms it', async () => {
    const g = await startedGame()
    expect(await store.claimFinalWhistle(g.id, iso(T0 + MIN))).toBe(true)
    expect(await store.claimFinalWhistle(g.id, iso(T0 + 2 * MIN))).toBe(false)
    expect((await store.gameByCode('ABC234'))!.final_whistle_at).toBe(iso(T0 + MIN))
    await store.clearFinalWhistle(g.id)
    expect((await store.gameByCode('ABC234'))!.final_whistle_at).toBeNull()
    await store.claimEnd(g.id, 'runners')
    expect(await store.claimFinalWhistle(g.id, iso(T0 + 3 * MIN))).toBe(false)
  })

  it('startRescue is true for only one of two calls, writes the held-key shape, and endRescue needs the right startedAt', async () => {
    const g = await startedGame()
    const results = await Promise.all([store.startRescue(g.id, 'p1', iso(T0 + MIN)), store.startRescue(g.id, 'p2', iso(T0 + MIN))])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect((await store.gameByCode('ABC234'))!.rescue).toEqual({
      by: 'p1',
      startedAt: iso(T0 + MIN),
      heldMs: 0,
      holdSince: null,
      lastBeat: null,
      releasedAt: iso(T0 + MIN),
    })
    expect(await store.endRescue(g.id, iso(T0 + 2 * MIN))).toBe(false)
    expect((await store.gameByCode('ABC234'))!.rescue).not.toBeNull()
    expect(await store.endRescue(g.id, iso(T0 + MIN))).toBe(true)
    expect((await store.gameByCode('ABC234'))!.rescue).toBeNull()
    expect(await store.endRescue(g.id, iso(T0 + MIN))).toBe(false)
  })

  it('patchRescue applies only while startedAt still matches, and changes nothing otherwise', async () => {
    const g = await startedGame()
    expect(await store.patchRescue(g.id, iso(T0), { heldMs: 1 })).toBe(false)
    await store.startRescue(g.id, 'p1', iso(T0))
    expect(await store.patchRescue(g.id, iso(T0), { holdSince: iso(T0 + 1_000), lastBeat: iso(T0 + 1_000), releasedAt: null })).toBe(true)
    expect((await store.gameByCode('ABC234'))!.rescue).toMatchObject({ heldMs: 0, holdSince: iso(T0 + 1_000), lastBeat: iso(T0 + 1_000), releasedAt: null })
    const before = (await store.gameByCode('ABC234'))!.rescue
    expect(await store.patchRescue(g.id, iso(T0 + 5), { heldMs: 9_000 })).toBe(false)
    expect((await store.gameByCode('ABC234'))!.rescue).toEqual(before)
  })

  it('setHeadStart sets every named player and no one else', async () => {
    const g = await startedGame()
    const a = await newPlayer(g.id, 'a')
    const b = await newPlayer(g.id, 'b')
    const c = await newPlayer(g.id, 'c')
    await store.setHeadStart([a.id, b.id], iso(T0 + 10_000))
    const byId = Object.fromEntries((await store.players(g.id)).map((p) => [p.id, p.head_start_until ?? null]))
    expect(byId).toEqual({ [a.id]: iso(T0 + 10_000), [b.id]: iso(T0 + 10_000), [c.id]: null })
  })

  it('startRescue refuses an ended game', async () => {
    const g = await startedGame()
    await store.claimEnd(g.id, 'runners')
    expect(await store.startRescue(g.id, 'p1', iso(T0))).toBe(false)
  })

  it('resumeGame moves a live rescue and a running head start by the pause, and leaves a past head start alone', async () => {
    const g = await startedGame()
    const a = await newPlayer(g.id, 'a')
    const b = await newPlayer(g.id, 'b')
    await store.startRescue(g.id, 'p1', iso(T0 + MIN))
    await store.patchRescue(g.id, iso(T0 + MIN), { holdSince: iso(T0 + MIN + 1_000), lastBeat: iso(T0 + MIN + 3_000), releasedAt: iso(T0 + MIN + 3_000) })
    now = T0 + MIN + 4_000
    await store.setHeadStart([a.id], iso(T0 + MIN + 8_000))
    await store.setHeadStart([b.id], iso(T0 + MIN + 2_000))
    await store.pauseGame(g.id)
    now = T0 + MIN + 4_000 + 60_000
    await store.resumeGame(g.id)
    expect((await store.gameByCode('ABC234'))!.rescue).toEqual({
      by: 'p1',
      startedAt: iso(T0 + MIN + 60_000),
      heldMs: 0,
      holdSince: iso(T0 + MIN + 1_000 + 60_000),
      lastBeat: iso(T0 + MIN + 3_000 + 60_000),
      releasedAt: iso(T0 + MIN + 3_000 + 60_000),
    })
    const byId = Object.fromEntries((await store.players(g.id)).map((p) => [p.id, p.head_start_until]))
    expect(byId[a.id]).toBe(iso(T0 + MIN + 8_000 + 60_000))
    expect(byId[b.id]).toBe(iso(T0 + MIN + 2_000))
  })

  it('resumeGame keeps null rescue times null', async () => {
    const g = await startedGame()
    await store.startRescue(g.id, 'p1', iso(T0 + MIN))
    now = T0 + MIN + 1_000
    await store.pauseGame(g.id)
    now = T0 + MIN + 31_000
    await store.resumeGame(g.id)
    expect((await store.gameByCode('ABC234'))!.rescue).toMatchObject({ holdSince: null, lastBeat: null, releasedAt: iso(T0 + MIN + 30_000) })
  })

  it('addEvent returns the stored event', async () => {
    const g = await startedGame()
    const e = await store.addEvent({ game_id: g.id, type: 'sos', actor_id: null, target_id: null, data: {} })
    expect(e).toMatchObject({ type: 'sos', at: iso(T0) })
    expect((await store.events(g.id))[0].id).toBe(e.id)
  })
})

describe('organiser accounts', () => {
  it('creates an organisation and an organiser in it', async () => {
    const store = new MemoryStore(() => 1_000)
    const org = await store.createOrganisation({ name: 'kejar.', created_at: new Date(1_000).toISOString() })
    const organiser = await store.createOrganiser({
      organisation_id: org.id,
      name: 'Owner',
      created_at: new Date(1_000).toISOString(),
      session_token_hash: 'hash1',
      session_created_at: new Date(1_000).toISOString(),
    })
    expect(await store.organiserBySessionTokenHash('hash1')).toMatchObject({ id: organiser.id, name: 'Owner' })
    expect(await store.organiserBySessionTokenHash('nope')).toBeNull()
  })

  it('redeems an organiser invite once, creating a new organiser', async () => {
    const store = new MemoryStore(() => 1_000)
    const org = await store.createOrganisation({ name: 'kejar.', created_at: new Date(1_000).toISOString() })
    await store.createOrganiserInvite({
      organisation_id: org.id,
      organiser_id: null,
      name: 'Partner',
      token_hash: 'tok1',
      created_at: new Date(1_000).toISOString(),
      expires_at: new Date(2_000).toISOString(),
      redeemed_at: null,
    })
    const first = await store.redeemOrganiserInvite('tok1', 1_500, 'session1')
    expect(first.ok).toBe(true)
    const second = await store.redeemOrganiserInvite('tok1', 1_500, 'session2')
    expect(second).toEqual({ ok: false, reason: 'redeemed' })
  })

  it('refuses an expired organiser invite', async () => {
    const store = new MemoryStore(() => 1_000)
    const org = await store.createOrganisation({ name: 'kejar.', created_at: new Date(1_000).toISOString() })
    await store.createOrganiserInvite({
      organisation_id: org.id,
      organiser_id: null,
      name: 'Partner',
      token_hash: 'tok1',
      created_at: new Date(1_000).toISOString(),
      expires_at: new Date(2_000).toISOString(),
      redeemed_at: null,
    })
    expect(await store.redeemOrganiserInvite('tok1', 2_500, 'session1')).toEqual({ ok: false, reason: 'expired' })
  })

  it('refuses an unknown invite token', async () => {
    const store = new MemoryStore(() => 1_000)
    expect(await store.redeemOrganiserInvite('nope', 1_000, 'session1')).toEqual({ ok: false, reason: 'invalid' })
  })

  it('a re-link invite (organiser_id set) overwrites that organiser\'s session instead of creating a new one', async () => {
    const store = new MemoryStore(() => 1_000)
    const org = await store.createOrganisation({ name: 'kejar.', created_at: new Date(1_000).toISOString() })
    const organiser = await store.createOrganiser({
      organisation_id: org.id,
      name: 'Owner',
      created_at: new Date(1_000).toISOString(),
      session_token_hash: 'oldHash',
      session_created_at: new Date(1_000).toISOString(),
    })
    await store.createOrganiserInvite({
      organisation_id: org.id,
      organiser_id: organiser.id,
      name: 'Owner',
      token_hash: 'relink1',
      created_at: new Date(1_000).toISOString(),
      expires_at: new Date(2_000).toISOString(),
      redeemed_at: null,
    })
    const result = await store.redeemOrganiserInvite('relink1', 1_500, 'newHash')
    expect(result).toEqual({ ok: true, organiserId: organiser.id })
    expect(await store.organiserBySessionTokenHash('oldHash')).toBeNull()
    expect(await store.organiserBySessionTokenHash('newHash')).toMatchObject({ id: organiser.id })
  })

  it('redeems a marshal invite once', async () => {
    const store = new MemoryStore(() => 1_000)
    const org = await store.createOrganisation({ name: 'kejar.', created_at: new Date(1_000).toISOString() })
    const organiser = await store.createOrganiser({
      organisation_id: org.id,
      name: 'Owner',
      created_at: new Date(1_000).toISOString(),
      session_token_hash: 'h',
      session_created_at: new Date(1_000).toISOString(),
    })
    const game = await store.createGame({
      code: 'ABC234',
      arena: { id: 'a', name: 'A', boundary: [], jail: { lat: 0, lng: 0 }, start: { lat: 0, lng: 0 } },
      settings: { lengthMin: 45, hideMin: 5, pingMin: 5, spectatorDelayMin: 2, checkinMode: 'push' },
      started_at: null,
      ended_at: null,
      winner: null,
      paused_at: null,
      pauses: [],
      final_whistle_at: null,
      rescue: null,
      wiped_at: null,
      organiser_id: organiser.id,
    })
    await store.createMarshalInvite({
      game_id: game.id,
      token_hash: 'mtok1',
      created_at: new Date(1_000).toISOString(),
      expires_at: new Date(2_000).toISOString(),
      redeemed_at: null,
    })
    const first = await store.redeemMarshalInvite('mtok1', 1_500, game.id)
    expect(first).toEqual({ ok: true, gameId: game.id })
    expect(await store.redeemMarshalInvite('mtok1', 1_500, game.id)).toEqual({ ok: false, reason: 'redeemed' })
  })

  it('two concurrent phone-move redeems: only one wins, and the player keeps the winning token', async () => {
    const store = new MemoryStore(() => 1_000)
    const org = await store.createOrganisation({ name: 'kejar.', created_at: new Date(1_000).toISOString() })
    const organiser = await store.createOrganiser({
      organisation_id: org.id,
      name: 'Owner',
      created_at: new Date(1_000).toISOString(),
      session_token_hash: 'h',
      session_created_at: new Date(1_000).toISOString(),
    })
    const game = await store.createGame({
      code: 'ABC234',
      arena: { id: 'a', name: 'A', boundary: [], jail: { lat: 0, lng: 0 }, start: { lat: 0, lng: 0 } },
      settings: { lengthMin: 45, hideMin: 5, pingMin: 5, spectatorDelayMin: 2, checkinMode: 'push' },
      started_at: null,
      ended_at: null,
      winner: null,
      paused_at: null,
      pauses: [],
      final_whistle_at: null,
      rescue: null,
      wiped_at: null,
      organiser_id: organiser.id,
    })
    const player = await store.addPlayer({
      game_id: game.id, name: 'Aina', role: 'runner', tag_id: null, accepted_at: new Date(1_000).toISOString(),
      caught_at: null, caught_by: null, jailed: false, freed_once: false, freed_at: null,
      push: { endpoint: 'https://push/Aina' }, removed_at: null, outside: false, left_start: false, token_hash: 'old',
    })
    await store.createPhoneMove({
      game_id: game.id,
      player_id: player.id,
      token_hash: 'ptok1',
      created_at: new Date(1_000).toISOString(),
      expires_at: new Date(2_000).toISOString(),
      redeemed_at: null,
    })
    const results = await Promise.all([
      store.redeemPhoneMove('ptok1', 1_500, game.id, 'newA'),
      store.redeemPhoneMove('ptok1', 1_500, game.id, 'newB'),
    ])
    expect(results.filter((r) => r.ok)).toEqual([{ ok: true, playerId: player.id }])
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: 'redeemed' }])
    const winner = results[0].ok ? 'newA' : 'newB'
    expect(await store.playerByToken(game.id, 'old')).toBeNull()
    expect(await store.playerByToken(game.id, winner)).toMatchObject({ id: player.id, push: null })
    expect(await store.redeemPhoneMove('nope', 1_500, game.id, 'x')).toEqual({ ok: false, reason: 'invalid' })
    expect(await store.redeemPhoneMove('ptok1', 2_500, game.id, 'x')).toEqual({ ok: false, reason: 'redeemed' })
  })
})

describe('saved arenas', () => {
  const arena = { id: 'x', name: 'Park', boundary: [], jail: { lat: 0, lng: 0 }, start: { lat: 0, lng: 0 } }
  const draft = {
    name: 'Park', source: 'circle' as const, osmRef: null, outline: null, circle: { center: { lat: 0, lng: 0 }, radiusM: 200 },
    water: [], toilets: [], waterChecked: true, jail: null, start: null, stations: [],
  }
  const add = (org: string, name: string) => store.addArena({ organisation_id: org, name, draft, arena, water_checked: true })

  it('arenas are listed per organisation, newest first', async () => {
    await add('o1', 'KLCC')
    now += MIN
    const b = await add('o1', 'Titiwangsa')
    await add('o2', 'Elsewhere')
    expect((await store.arenasFor('o1')).map((a) => a.name)).toEqual(['Titiwangsa', 'KLCC'])
    expect((await store.arenaById(b.id))!.organisation_id).toBe('o1')
    await store.deleteArena(b.id)
    expect(await store.arenaById(b.id)).toBeNull()
  })

  it('updateArena bumps updated_at', async () => {
    const a = await add('o1', 'KLCC')
    now += 5 * MIN
    await store.updateArena(a.id, { name: 'KLCC Park', water_checked: false })
    const after = (await store.arenaById(a.id))!
    expect(after).toMatchObject({ name: 'KLCC Park', water_checked: false, created_at: iso(T0), updated_at: iso(T0 + 5 * MIN) })
  })

  it('osm cache returns nothing once older than maxAge', async () => {
    await store.osmCachePut('k', { hits: 1 })
    now += 10_000
    expect(await store.osmCacheGet('k', 60_000)).toEqual({ hits: 1 })
    now += 60_000
    expect(await store.osmCacheGet('k', 60_000)).toBeNull()
    await store.osmCachePut('k', { hits: 2 })
    expect(await store.osmCacheGet('k', 60_000)).toEqual({ hits: 2 })
  })
})

describe('drawCard', () => {
  it("counts each side's draws separately, starting at 0", async () => {
    const g = await startedGame()
    expect(await store.drawCard(g.id, 'runner')).toBe(0)
    expect(await store.drawCard(g.id, 'runner')).toBe(1)
    expect(await store.drawCard(g.id, 'chaser')).toBe(0)
  })

  it('never hands two simultaneous draws the same number', async () => {
    const g = await startedGame()
    const got = await Promise.all(Array.from({ length: 5 }, () => store.drawCard(g.id, 'runner')))
    expect([...got].sort()).toEqual([0, 1, 2, 3, 4])
  })
})

describe('Abang Grab', () => {
  async function grab() {
    const g = await startedGame()
    const u = await store.addPowerUp({ game_id: g.id, player_id: 'p1', kind: 'grab', station: 1 })
    return { g, u }
  }

  it('reserves n draws at once and returns the first, once per Grab', async () => {
    const { g, u } = await grab()
    await store.drawCard(g.id, 'runner')
    expect(await store.openGrab(u.id, 'runner', 3)).toEqual({ first: 1, offer: null })
    await store.updatePowerUp(u.id, { offer: ['shield', 'cloak', 'decoy'] })
    expect(await store.openGrab(u.id, 'runner', 3)).toEqual({ first: 1, offer: ['shield', 'cloak', 'decoy'] })
    expect(await store.drawCard(g.id, 'runner')).toBe(4)
  })

  it('two simultaneous opens reserve once', async () => {
    const { g, u } = await grab()
    const [a, b] = await Promise.all([store.openGrab(u.id, 'chaser', 3), store.openGrab(u.id, 'chaser', 3)])
    expect(a).toEqual(b)
    expect(await store.drawCard(g.id, 'chaser')).toBe(3)
  })

  it('a pick on a Grab that Toyol or Ah Long took says taken', async () => {
    const { u } = await grab()
    await store.updatePowerUp(u.id, { offer: ['shield', 'cloak', 'decoy'], taken_at: iso(T0) })
    expect(await store.pickGrab(u.id, 'p1', 0)).toEqual({ ok: false, reason: 'taken' })
  })

  it("won't open a Grab that was used or taken", async () => {
    const { u } = await grab()
    await store.updatePowerUp(u.id, { taken_at: iso(T0) })
    expect(await store.openGrab(u.id, 'runner', 3)).toBeNull()
  })

  it('a pick marks the Grab used and adds the sealed, station-less card; a second pick is refused', async () => {
    const { g, u } = await grab()
    await store.updatePowerUp(u.id, { offer: ['shield', 'cloak', 'decoy'] })
    expect(await store.pickGrab(u.id, 'p2', 0)).toEqual({ ok: false, reason: 'not-yours' })
    expect(await store.pickGrab(u.id, 'p1', 3)).toEqual({ ok: false, reason: 'bad-choice' })
    const r = await store.pickGrab(u.id, 'p1', 2)
    expect(r).toMatchObject({ ok: true, powerUp: { player_id: 'p1', kind: 'decoy', sealed: true, station: null, used_at: null } })
    expect(await store.pickGrab(u.id, 'p1', 1)).toEqual({ ok: false, reason: 'already-used' })
    const rows = await store.powerUps(g.id)
    expect(rows.find((x) => x.id === u.id)!.used_at).not.toBeNull()
    expect(rows).toHaveLength(2)
  })
})

describe('MemoryStore.hitRateLimit', () => {
  it('allows the 120th call in a window and refuses the 121st', async () => {
    for (let i = 1; i <= 120; i++) expect(await store.hitRateLimit('k', 60_000, 120)).toBe(true)
    expect(await store.hitRateLimit('k', 60_000, 120)).toBe(false)
  })

  it('starts again at 1 in a new window', async () => {
    for (let i = 0; i < 121; i++) await store.hitRateLimit('k', 60_000, 120)
    now += 60_000
    expect(await store.hitRateLimit('k', 60_000, 1)).toBe(true)
    expect(await store.hitRateLimit('k', 60_000, 1)).toBe(false)
  })

  it('counts different keys separately', async () => {
    expect(await store.hitRateLimit('a', 60_000, 1)).toBe(true)
    expect(await store.hitRateLimit('a', 60_000, 1)).toBe(false)
    expect(await store.hitRateLimit('b', 60_000, 1)).toBe(true)
  })
})

describe('MemoryStore.addPosition gap', () => {
  const pos = { lat: 3, lng: 101, accuracy_m: 5 }
  it('refuses a second fix inside the gap, accepts one after it, and always accepts with no gap', async () => {
    expect(await store.addPosition('g', 'p', pos, 2_000)).toBe(true)
    now += 1_000
    expect(await store.addPosition('g', 'p', pos, 2_000)).toBe(false)
    expect(await store.addPosition('g', 'p', pos)).toBe(true)
    now += 2_000
    expect(await store.addPosition('g', 'p', pos, 2_000)).toBe(true)
  })

  it('lets two simultaneous calls through only once', async () => {
    const r = await Promise.all([store.addPosition('g', 'p', pos, 2_000), store.addPosition('g', 'p', pos, 2_000)])
    expect(r.filter(Boolean)).toHaveLength(1)
  })

  it('only counts rows at or after `since` against the gap', async () => {
    const t0 = now
    expect(await store.addPosition('g', 'p', pos, 2_000)).toBe(true)
    now += 1_000
    // The earlier row is before `since`, so it doesn't block this one.
    expect(await store.addPosition('g', 'p', pos, 2_000, t0 + 500)).toBe(true)
    now += 500
    // Now a row sits at or after `since`, so the gap applies again.
    expect(await store.addPosition('g', 'p', pos, 2_000, t0 + 500)).toBe(false)
    // A row exactly at `since` counts too.
    expect(await store.addPosition('g', 'p', pos, 2_000, t0 + 1_000)).toBe(false)
  })
})

describe('MemoryStore.setKitKey', () => {
  it('sets and removes one key, keeping the rest, even with no kit yet', async () => {
    const g = await startedGame()
    await store.setKitKey(g.id, 'ticks', 'tape', 'Tape')
    await store.setKitKey(g.id, 'placed', 'station-1', true)
    await store.setKitKey(g.id, 'ticks', 'penjara', 'Penjara card')
    expect((await store.gameByCode('ABC234'))!.kit).toEqual({ ticks: { tape: 'Tape', penjara: 'Penjara card' }, placed: { 'station-1': true } })
    await store.setKitKey(g.id, 'ticks', 'tape', null)
    await store.setKitKey(g.id, 'placed', 'nope', null)
    expect((await store.gameByCode('ABC234'))!.kit).toEqual({ ticks: { penjara: 'Penjara card' }, placed: { 'station-1': true } })
  })
})

describe('MemoryStore.claimBomoh', () => {
  const dropped = { code: 'bomoh-code', lat: 1, lng: 2, claimedBy: null, claimedAt: null }

  it('goes to one of two simultaneous claims, stamps the stash, and inserts no powerups row', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { bomoh_stash: dropped })
    const results = await Promise.all([store.claimBomoh(g.id, 'p1', new Date(now)), store.claimBomoh(g.id, 'p2', new Date(now))])
    expect(results.filter((r) => r === true)).toHaveLength(1)
    const stash = (await store.gameByCode('ABC234'))!.bomoh_stash!
    expect(['p1', 'p2']).toContain(stash.claimedBy)
    expect(stash.claimedAt).toBe(iso(T0))
    expect(await store.powerUps(g.id)).toEqual([])
  })

  it('refuses a stash that was never dropped, is already claimed, or belongs to no game', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { bomoh_stash: { ...dropped, lat: null, lng: null } })
    expect(await store.claimBomoh(g.id, 'p1', new Date(now))).toBe(false)
    await store.updateGame(g.id, { bomoh_stash: { ...dropped, claimedBy: 'p0', claimedAt: iso(T0) } })
    expect(await store.claimBomoh(g.id, 'p1', new Date(now))).toBe(false)
    expect(await store.claimBomoh('no-such-game', 'p1', new Date(now))).toBe(false)
  })
})

describe('wiping a game', () => {
  const NAMES = ['Aina', 'Hafiz', 'Ben', 'Siti']
  async function playedGame() {
    const g = await startedGame()
    const mk = async (name: string, role: 'runner' | 'chaser' | 'marshal') => {
      const p = await store.addPlayer({ ...(await newPlayerRow(g.id, name)), role, push: { endpoint: `https://push/${name}` } })
      await store.addPosition(g.id, p.id, { lat: 3.1, lng: 101.1, accuracy_m: 5 })
      return p
    }
    const aina = await mk('Aina', 'runner')
    const hafiz = await mk('Hafiz', 'runner')
    const ben = await mk('Ben', 'chaser')
    const siti = await mk('Siti', 'marshal')
    const ev = (type: string, data: Record<string, unknown>, actor: string | null = null, target: string | null = null) =>
      store.addEvent({ game_id: g.id, type, actor_id: actor, target_id: target, data })
    await ev('caught', { flagged: false, who: 'Aina #07', chaser: 'Ben' }, ben.id, aina.id)
    await ev('caught', { flagged: false, who: 'Hafiz #03', chaser: 'Ben' }, ben.id, hafiz.id)
    await ev('sos', { who: 'Aina', lat: 3.1, lng: 101.1, text: 'a man is following me' }, aina.id)
    await ev('report', { name: 'Aina', targetName: 'Ben', reason: 'rude', note: 'shouted at me' }, aina.id, ben.id)
    await ev('out-warned', { who: 'Hafiz' }, hafiz.id)
    await ev('handled', { eventId: 'e1', name: 'Siti', outcome: 'ok' }, siti.id)
    await ev('removed', { name: 'Ben' }, siti.id, ben.id)
    await ev('ended', { winner: 'chasers' })
    await store.addSafetyRecord({
      game_id: g.id, type: 'sos', player_id: aina.id, target_id: null, lat: 3.1, lng: 101.1,
      data: { game_code: 'ABC234', name: 'Aina', note: 'a man is following me' },
    })
    await store.addPowerUp({ game_id: g.id, player_id: aina.id, kind: 'shield', station: 1 })
    await store.addPings([{ game_id: g.id, seq: 1, alert_at: iso(T0), reveal_at: iso(T0), alerted: true, revealed: true } as never])
    await store.createPhoneMove({ game_id: g.id, player_id: aina.id, token_hash: 'pm-secret', created_at: iso(T0), expires_at: iso(T0 + MIN), redeemed_at: null })
    await store.createMarshalInvite({ game_id: g.id, token_hash: 'mi-secret', created_at: iso(T0), expires_at: iso(T0 + MIN), redeemed_at: null })
    await store.updateGame(g.id, { ended_at: iso(T0 + 45 * MIN), winner: 'chasers', host_push: { endpoint: 'https://push/host' } })
    return g
  }
  const newPlayerRow = async (gameId: string, name: string) => ({
    game_id: gameId, name, role: 'runner' as const, tag_id: null, accepted_at: iso(T0), caught_at: null, caught_by: null,
    jailed: false, freed_once: false, freed_at: null, push: null, removed_at: null, outside: false, left_start: false, token_hash: `t-${name}`,
  })
  const dump = async (id: string) => {
    const s = store as unknown as Record<string, unknown>
    return JSON.stringify([
      await store.players(id), await store.events(id), await store.powerUps(id), await store.pings(id),
      (await store.gameByCode('ABC234')), s.locs, s.safetyRows, s.phoneMoveRows, s.marshalInviteRows, s.playerRows, s.games,
    ])
  }

  it('leaves no name, SOS text, token or location behind, numbers players by join order, and only runs once', async () => {
    const g = await playedGame()
    expect(await dump(g.id)).toContain('a man is following me')
    expect(await store.wipeGame(g.id)).toBe(true)
    const left = await dump(g.id)
    for (const secret of [...NAMES, 'following me', 'shouted', 'pm-secret', 'mi-secret', 'https://push', 't-Aina', '3.1,']) {
      expect(left, secret).not.toContain(secret)
    }
    expect((await store.players(g.id)).map((p) => p.name)).toEqual(['Dikejar 1', 'Dikejar 2', 'Kejar 1', 'Marshal 1'])
    // Safety records stay as anonymous counts: no text, names or position survive.
    expect((store as unknown as { safetyRows: unknown[] }).safetyRows).toEqual([
      expect.objectContaining({ game_id: g.id, type: 'sos', data: {}, lat: null, lng: null }),
    ])
    expect((await store.gameByCode('ABC234'))!.wiped_at).toBe(iso(T0))
    expect((await store.events(g.id)).find((e) => e.type === 'ended')!.data).toEqual({ winner: 'chasers' })
    expect((await store.events(g.id)).find((e) => e.type === 'caught')!.data).toEqual({ flagged: false })
    expect(await store.wipeGame(g.id)).toBe(false)
  })

  it("clears a Tee And Gee gate's position", async () => {
    const g = await playedGame()
    const gate = await store.addPowerUp({ game_id: g.id, player_id: 'p1', kind: 'toll', station: null })
    await store.updatePowerUp(gate.id, { spot: { lat: 3.1, lng: 101.6 } })
    expect((await store.powerUps(g.id)).find((u) => u.id === gate.id)!.spot).not.toBeNull()
    await store.wipeGame(g.id)
    expect((await store.powerUps(g.id)).find((u) => u.id === gate.id)!.spot).toBeNull()
  })

  it('clears when each player got the Tupperware side quest: it says where they were at a ping', async () => {
    const g = await playedGame()
    const [p] = await store.players(g.id)
    expect(await store.setSideQuest(p.id, iso(T0))).toBe(true)
    await store.wipeGame(g.id)
    expect((await store.players(g.id)).find((x) => x.id === p.id)!.side_quest_at).toBeNull()
  })

  it('gives every player a fresh token, so an old session link no longer works', async () => {
    const g = await playedGame()
    await store.wipeGame(g.id)
    expect(await store.playerByToken(g.id, 't-Aina')).toBeNull()
  })

  it('gamesToWipe lists ended, unwiped games older than the cut-off, oldest first, up to the limit', async () => {
    const old = await playedGame()
    const young = await startedGame('YNG234')
    await store.updateGame(young.id, { ended_at: iso(T0 + 20 * MIN) })
    const never = await startedGame('NVR234')
    expect(await store.gamesToWipe(iso(T0 + 30 * MIN), iso(T0 - MIN), 5)).toEqual([young.id])
    expect(await store.gamesToWipe(iso(T0 + 60 * MIN), iso(T0 - MIN), 5)).toEqual([young.id, old.id])
    expect(await store.gamesToWipe(iso(T0 + 60 * MIN), iso(T0 - MIN), 1)).toEqual([young.id])
    await store.wipeGame(young.id)
    expect(await store.gamesToWipe(iso(T0 + 60 * MIN), iso(T0 - MIN), 5)).toEqual([old.id])
    // A game with no end recorded is swept by age since it was made; one made after the cut-off is not.
    expect(await store.gamesToWipe(iso(T0 + 60 * MIN), iso(T0 + MIN), 5)).toContain(never.id)
    expect(await store.gamesToWipe(iso(T0 + 60 * MIN), iso(T0 - MIN), 5)).not.toContain(never.id)
  })

  it('migration 0016 sets the safety_records type check once, with every value, so a re-run is safe', () => {
    const sql = readFileSync(new URL('../../../supabase/migrations/0016_fair_play.sql', import.meta.url), 'utf8')
    expect(sql.match(/add constraint safety_records_type_check/g)).toHaveLength(1)
    const check = sql.slice(sql.indexOf('add constraint safety_records_type_check'))
    for (const t of ['sos', 'report', 'removed', 'auto-jail-undone', 'kejar-undone', 'phone-move']) expect(check.slice(0, 300)).toContain(`'${t}'`)
  })

  it('strips the same event keys in the SQL as in the store', () => {
    const sql = readFileSync(new URL('../../../supabase/migrations/0016_fair_play.sql', import.meta.url), 'utf8')
    const body = sql.slice(sql.indexOf('function wipe_game'))
    const listed = [...body.matchAll(/array\[([^\]]+)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((k) => k[1]))
    expect([...listed].sort()).toEqual([...WIPE_EVENT_KEYS].sort())
  })
})

describe('MemoryStore.pullReel', () => {
  it('two concurrent pulls give one true', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    await store.catchRunner(p.id, 'c1')
    now += MIN
    const results = await Promise.all([store.pullReel(p.id, iso(now)), store.pullReel(p.id, iso(now))])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect((await store.players(g.id))[0].reel_pulled_at).toBe(iso(now))
  })

  it('refuses a runner who is not jailed', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    expect(await store.pullReel(p.id, iso(now))).toBe(false)
  })

  it('allows a new pull after a fresh catch', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    await store.catchRunner(p.id, 'c1')
    now += MIN
    expect(await store.pullReel(p.id, iso(now))).toBe(true)
    await store.updatePlayers([{ id: p.id, patch: { jailed: false } }])
    now += MIN
    await store.catchRunner(p.id, 'c1')
    expect(await store.pullReel(p.id, iso(now))).toBe(true)
  })
})

describe('MemoryStore briefing', () => {
  it('setBriefedAt is true only once and keeps the first time', async () => {
    const g = await startedGame()
    expect(await store.setBriefedAt(g.id, iso(T0))).toBe(true)
    expect(await store.setBriefedAt(g.id, iso(T0 + MIN))).toBe(false)
    expect((await store.gameByCode('ABC234'))!.briefed_at).toBe(iso(T0))
  })

  it('markBrief sets a null field once and leaves a set one alone', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    await store.markBrief(p.id, 'brief_opened_at', iso(T0))
    await store.markBrief(p.id, 'brief_opened_at', iso(T0 + MIN))
    await store.markBrief(p.id, 'brief_ready_at', iso(T0 + MIN))
    const [row] = await store.players(g.id)
    expect(row.brief_opened_at).toBe(iso(T0))
    expect(row.brief_ready_at).toBe(iso(T0 + MIN))
  })
})

describe('MemoryStore new deck cards', () => {
  it('freezeChaser lands once, then refuses until the freeze ends', async () => {
    const g = await startedGame()
    const c = await newPlayer(g.id, 'chaser')
    expect(await store.freezeChaser(c.id, iso(T0 + 3 * MIN))).toBe(true)
    expect(await store.freezeChaser(c.id, iso(T0 + 4 * MIN))).toBe(false)
    now = T0 + 3 * MIN
    expect(await store.freezeChaser(c.id, iso(T0 + 6 * MIN))).toBe(true)
  })

  it('applyCombo consumes the ready combo and adds a twin, once', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'runner')
    const combo = await store.addPowerUp({ game_id: g.id, player_id: p.id, kind: 'combo', station: 1 })
    await store.markUsed(combo.id)
    const card = await store.addPowerUp({ game_id: g.id, player_id: p.id, kind: 'decoy', station: 2 })
    const twin = await store.applyCombo(p.id, card.id)
    expect(twin).toMatchObject({ kind: 'decoy', twin_of: card.id, station: null, used_at: null, game_id: g.id, player_id: p.id })
    expect((await store.powerUps(g.id)).find((u) => u.id === combo.id)!.consumed_at).toBe(iso(T0))
    expect(await store.applyCombo(p.id, card.id)).toBeNull()
  })

  it('applyCombo needs a used combo of the same player', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'runner')
    const q = await newPlayer(g.id, 'other')
    const card = await store.addPowerUp({ game_id: g.id, player_id: p.id, kind: 'decoy', station: 2 })
    await store.addPowerUp({ game_id: g.id, player_id: p.id, kind: 'combo', station: 1 })
    expect(await store.applyCombo(p.id, card.id)).toBeNull() // combo not used yet
    const theirs = await store.addPowerUp({ game_id: g.id, player_id: q.id, kind: 'combo', station: 3 })
    await store.markUsed(theirs.id)
    expect(await store.applyCombo(p.id, card.id)).toBeNull()
  })

  it('addTwin makes a twin of a card without a combo, once', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'runner')
    const card = await store.addPowerUp({ game_id: g.id, player_id: p.id, kind: 'decoy', station: 2 })
    const twin = await store.addTwin(card.id)
    expect(twin).toMatchObject({ kind: 'decoy', twin_of: card.id, station: null, used_at: null, game_id: g.id, player_id: p.id })
    expect(await store.addTwin(card.id)).toBeNull()
    expect(await store.addTwin('nope')).toBeNull()
  })

  it('claimEndgameReveal reveals once, and only with an endgame on a game that is still on', async () => {
    const g = await startedGame()
    expect(await store.claimEndgameReveal(g.id, iso(T0), null)).toBe(false) // no endgame rolled
    await store.updateGame(g.id, { endgame: { kind: 'hebat', revealedAt: null, wanted: null, bountyAt: null } })
    expect(await store.claimEndgameReveal(g.id, iso(T0), 'p1')).toBe(true)
    expect(await store.claimEndgameReveal(g.id, iso(T0 + MIN), 'p2')).toBe(false)
    expect((await store.gameByCode(g.code))!.endgame).toEqual({ kind: 'hebat', revealedAt: iso(T0), wanted: 'p1', bountyAt: null })
  })

  it('claimEndgameReveal does nothing after the game has ended', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { endgame: { kind: 'bomba', revealedAt: null, wanted: null, bountyAt: null }, ended_at: iso(T0) })
    expect(await store.claimEndgameReveal(g.id, iso(T0), null)).toBe(false)
  })

  it('claimBounty gives true once, and again after clearBounty; setWanted names the runner', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { endgame: { kind: 'hebat', revealedAt: iso(T0), wanted: 'p1', bountyAt: null } })
    expect(await store.claimBounty(g.id, iso(T0))).toBe(true)
    expect(await store.claimBounty(g.id, iso(T0 + MIN))).toBe(false)
    await store.clearBounty(g.id)
    expect((await store.gameByCode(g.code))!.endgame!.bountyAt).toBeNull()
    expect(await store.claimBounty(g.id, iso(T0 + MIN))).toBe(true)
    await store.setWanted(g.id, 'p2')
    expect((await store.gameByCode(g.code))!.endgame).toMatchObject({ wanted: 'p2', bountyAt: iso(T0 + MIN) })
    await store.setWanted(g.id, null)
    expect((await store.gameByCode(g.code))!.endgame!.wanted).toBeNull()
  })

  it('addPowerUp defaults twin_of and spot to null', async () => {
    const g = await startedGame()
    const u = await store.addPowerUp({ game_id: g.id, player_id: 'p1', kind: 'toll', station: 1 })
    expect(u).toMatchObject({ twin_of: null, spot: null })
  })

  it('resumeGame moves a running freeze later by the pause, and leaves an ended one alone', async () => {
    const g = await startedGame()
    const c = await newPlayer(g.id, 'chaser')
    const d = await newPlayer(g.id, 'old')
    await store.freezeChaser(c.id, iso(T0 + 5 * MIN))
    await store.freezeChaser(d.id, iso(T0 + MIN))
    now = T0 + 2 * MIN
    await store.pauseGame(g.id)
    now = T0 + 4 * MIN
    await store.resumeGame(g.id)
    const rows = await store.players(g.id)
    expect(rows.find((x) => x.id === c.id)!.frozen_until).toBe(iso(T0 + 7 * MIN))
    expect(rows.find((x) => x.id === d.id)!.frozen_until).toBe(iso(T0 + MIN))
  })
})

describe('MemoryStore legendaries: Super Ring and Mak Kau Hijau', () => {
  const stash = (over = {}) => ({ lat: 3.1, lng: 101.6, claimedBy: null, claimedAt: null, ...over })
  const arrestOf = (over = {}) => ({
    firedAt: iso(T0), route: 'catch' as const, by: 'c1', center: null, startedAt: null, ringId: 'u1', catchEventId: null, ...over,
  })
  const runOf = (over = {}) => ({ startsAt: iso(T0 + 10_000), deadline: iso(T0 + 55_000), ...over })

  it('claimRing hands the claimer a ring card once, and nothing when no stash is dropped', async () => {
    const g = await startedGame()
    expect(await store.claimRing(g.id, 'p1')).toBeNull()
    await store.updateGame(g.id, { ring_stash: stash() })
    const card = await store.claimRing(g.id, 'p1')
    expect(card).toMatchObject({ kind: 'ring', player_id: 'p1', game_id: g.id, sealed: false, used_at: null })
    expect((await store.gameByCode('ABC234'))!.ring_stash).toMatchObject({ claimedBy: 'p1', claimedAt: iso(T0) })
    expect(await store.claimRing(g.id, 'p2')).toBeNull()
    expect((await store.powerUps(g.id)).filter((u) => u.kind === 'ring')).toHaveLength(1)
  })

  it('claimHijau lets one caller win, marks the stash and writes the run', async () => {
    const g = await startedGame()
    expect(await store.claimHijau(g.id, 'p1', runOf())).toBe(false)
    await store.updateGame(g.id, { hijau_stash: stash() })
    const results = await Promise.all([store.claimHijau(g.id, 'p1', runOf()), store.claimHijau(g.id, 'p2', runOf())])
    expect(results.filter(Boolean)).toHaveLength(1)
    const row = (await store.gameByCode('ABC234'))!
    expect(row.hijau_stash).toMatchObject({ claimedBy: 'p1', claimedAt: iso(T0) })
    expect(row.hijau).toEqual({
      claimedBy: 'p1', claimedAt: iso(T0), startsAt: iso(T0 + 10_000), deadline: iso(T0 + 55_000), sentAt: null, settledAt: null, tapped: [], targets: [],
      fixes: {}, lockedUntil: null,
    })
  })

  it('claimHijauPush sets sentAt and the targets once', async () => {
    const g = await startedGame()
    expect(await store.claimHijauPush(g.id, iso(T0), ['r1'])).toBe(false) // no run yet
    await store.updateGame(g.id, { hijau_stash: stash() })
    await store.claimHijau(g.id, 'p1', runOf())
    expect(await store.claimHijauPush(g.id, iso(T0 + 11_000), ['r1', 'r2'])).toBe(true)
    expect(await store.claimHijauPush(g.id, iso(T0 + 12_000), ['r3'])).toBe(false)
    expect((await store.gameByCode('ABC234'))!.hijau).toMatchObject({ sentAt: iso(T0 + 11_000), targets: ['r1', 'r2'] })
  })

  it('tapHijau is false once the run has settled, even before the deadline', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { hijau_stash: stash() })
    await store.claimHijau(g.id, 'p1', runOf())
    await store.claimHijauSettle(g.id, iso(T0 + 30_000))
    expect(await store.tapHijau(g.id, 'c1', iso(T0 + 30_000))).toBe(false)
    expect((await store.gameByCode('ABC234'))!.hijau!.tapped).toEqual([])
  })

  it('tapHijau counts a player once and only before the deadline', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { hijau_stash: stash() })
    await store.claimHijau(g.id, 'p1', runOf())
    expect(await store.tapHijau(g.id, 'c1', iso(T0 + 20_000))).toBe(true)
    expect(await store.tapHijau(g.id, 'c1', iso(T0 + 21_000))).toBe(false)
    expect(await store.tapHijau(g.id, 'c2', iso(T0 + 55_000))).toBe(false) // at the deadline
    expect(await store.tapHijau(g.id, 'c3', iso(T0 + 56_000))).toBe(false) // after it
    expect(await store.tapHijau(g.id, 'c4', iso(T0 + 54_999))).toBe(true)
    expect((await store.gameByCode('ABC234'))!.hijau!.tapped).toEqual(['c1', 'c4'])
  })

  it('tapHijau keeps where the runner tapped, when the tap carries a fix', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { hijau_stash: stash() })
    await store.claimHijau(g.id, 'p1', runOf())
    const fix = { lat: 3.2, lng: 101.7, at: iso(T0 + 20_000) }
    expect(await store.tapHijau(g.id, 'c1', iso(T0 + 20_000), fix)).toBe(true)
    expect(await store.tapHijau(g.id, 'c2', iso(T0 + 21_000))).toBe(true)
    // A repeat tap never moves the spot.
    expect(await store.tapHijau(g.id, 'c1', iso(T0 + 22_000), { lat: 9, lng: 9, at: iso(T0 + 22_000) })).toBe(false)
    expect((await store.gameByCode('ABC234'))!.hijau).toMatchObject({ tapped: ['c1', 'c2'], fixes: { c1: fix } })
  })

  it('tapHijau is false when there is no run', async () => {
    const g = await startedGame()
    expect(await store.tapHijau(g.id, 'c1', iso(T0))).toBe(false)
  })

  it('claimHijauSettle returns the run once, then null', async () => {
    const g = await startedGame()
    expect(await store.claimHijauSettle(g.id, iso(T0))).toBeNull()
    await store.updateGame(g.id, { hijau_stash: stash() })
    await store.claimHijau(g.id, 'p1', runOf())
    await store.tapHijau(g.id, 'c1', iso(T0 + 20_000))
    const run = await store.claimHijauSettle(g.id, iso(T0 + 60_000), iso(T0 + 55_000 + 3 * MIN))
    expect(run).toMatchObject({ claimedBy: 'p1', tapped: ['c1'], settledAt: iso(T0 + 60_000), lockedUntil: iso(T0 + 55_000 + 3 * MIN) })
    expect((await store.gameByCode('ABC234'))!.hijau!.lockedUntil).toBe(iso(T0 + 55_000 + 3 * MIN))
    expect(await store.claimHijauSettle(g.id, iso(T0 + 61_000), null)).toBeNull()
  })

  it('startArrest only works when not arrested and not jailed', async () => {
    const g = await startedGame()
    const r = await newPlayer(g.id, 'runner')
    const jailed = await newPlayer(g.id, 'jailed')
    await store.updatePlayers([{ id: jailed.id, patch: { jailed: true } }])
    expect(await store.startArrest(jailed.id, arrestOf())).toBe(false)
    expect(await store.startArrest(r.id, arrestOf())).toBe(true)
    expect(await store.startArrest(r.id, arrestOf({ firedAt: iso(T0 + MIN) }))).toBe(false)
    expect((await store.players(g.id)).find((p) => p.id === r.id)!.arrest).toEqual(arrestOf())
    expect(await store.startArrest('nobody', arrestOf())).toBe(false)
  })

  it('updateArrest patches an arrest, and does nothing without one', async () => {
    const g = await startedGame()
    const r = await newPlayer(g.id, 'runner')
    await store.updateArrest(r.id, { startedAt: iso(T0 + MIN) })
    expect((await store.players(g.id))[0].arrest ?? null).toBeNull()
    await store.startArrest(r.id, arrestOf())
    await store.updateArrest(r.id, { center: { lat: 3.1, lng: 101.6 }, startedAt: iso(T0 + MIN) })
    expect((await store.players(g.id))[0].arrest).toEqual(arrestOf({ center: { lat: 3.1, lng: 101.6 }, startedAt: iso(T0 + MIN) }))
  })

  it('endArrest clears only a matching arrest, once', async () => {
    const g = await startedGame()
    const r = await newPlayer(g.id, 'runner')
    await store.startArrest(r.id, arrestOf())
    expect(await store.endArrest(r.id, iso(T0 - MIN))).toBe(false) // stale firedAt
    expect((await store.players(g.id))[0].arrest).not.toBeNull()
    const results = await Promise.all([store.endArrest(r.id, iso(T0)), store.endArrest(r.id, iso(T0))])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect((await store.players(g.id))[0].arrest).toBeNull()
  })

  it('endArrest with waiting clears only an arrest that has not started (a no-show never beats an opening fix)', async () => {
    const g = await startedGame()
    const r = await newPlayer(g.id, 'runner')
    await store.startArrest(r.id, arrestOf({ center: null, startedAt: null }))
    await store.updateArrest(r.id, { center: { lat: 3.1, lng: 101.6 }, startedAt: iso(T0 + 30_000) })
    expect(await store.endArrest(r.id, iso(T0), { waiting: true })).toBe(false)
    expect((await store.players(g.id))[0].arrest).not.toBeNull()
    expect(await store.endArrest(r.id, iso(T0))).toBe(true)
    await store.startArrest(r.id, arrestOf({ center: null, startedAt: null }))
    expect(await store.endArrest(r.id, iso(T0), { waiting: true })).toBe(true)
    expect((await store.players(g.id))[0].arrest).toBeNull()
  })

  it('stealFrom never takes a Super Ring, just as it never takes Dato Seri', async () => {
    const g = await startedGame()
    const r = await newPlayer(g.id, 'runner')
    await store.addPowerUp({ game_id: g.id, player_id: r.id, kind: 'ring', station: null })
    await store.addPowerUp({ game_id: g.id, player_id: r.id, kind: 'dato', station: null })
    expect(await store.stealFrom(g.id, 'runner')).toBeNull()
    const decoy = await store.addPowerUp({ game_id: g.id, player_id: r.id, kind: 'decoy', station: 1 })
    expect(await store.stealFrom(g.id, 'runner')).toMatchObject({ kind: 'decoy', powerupId: decoy.id })
  })

  it('resumeGame moves an arrest that started before the pause later by it', async () => {
    const g = await startedGame()
    const a = await newPlayer(g.id, 'a')
    const b = await newPlayer(g.id, 'b')
    const c = await newPlayer(g.id, 'c')
    await store.startArrest(a.id, arrestOf({ firedAt: iso(T0), startedAt: iso(T0 + MIN), center: { lat: 1, lng: 1 } }))
    await store.startArrest(b.id, arrestOf({ firedAt: iso(T0 + 2.5 * MIN) })) // waiting, fired during the pause
    await store.startArrest(c.id, arrestOf({ firedAt: iso(T0 + 30_000) })) // waiting, fired before the pause
    now = T0 + 2 * MIN
    await store.pauseGame(g.id)
    now = T0 + 3 * MIN
    await store.resumeGame(g.id)
    const rows = await store.players(g.id)
    expect(rows.find((p) => p.id === a.id)!.arrest!.startedAt).toBe(iso(T0 + 2 * MIN))
    expect(rows.find((p) => p.id === a.id)!.arrest!.firedAt).toBe(iso(T0)) // not waiting, so it stays
    // fired during the pause: it counts from the resume
    expect(rows.find((p) => p.id === b.id)!.arrest!.firedAt).toBe(iso(T0 + 3 * MIN))
    expect(rows.find((p) => p.id === c.id)!.arrest!.firedAt).toBe(iso(T0 + 30_000 + MIN))
  })

  it('resumeGame moves a running Mak Kau Hijau window by the pause, and leaves a finished one alone', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { hijau_stash: stash() })
    await store.claimHijau(g.id, 'p1', { startsAt: iso(T0 + 1 * MIN), deadline: iso(T0 + 3 * MIN) })
    now = T0 + 2 * MIN
    await store.pauseGame(g.id)
    now = T0 + 3 * MIN
    await store.resumeGame(g.id)
    const run = (await store.gameByCode('ABC234'))!.hijau!
    expect(run.startsAt).toBe(iso(T0 + 2 * MIN))
    expect(run.deadline).toBe(iso(T0 + 4 * MIN))
    // A window that closed before the next pause is not moved.
    now = T0 + 5 * MIN
    await store.pauseGame(g.id)
    now = T0 + 6 * MIN
    await store.resumeGame(g.id)
    expect((await store.gameByCode('ABC234'))!.hijau).toMatchObject({ startsAt: iso(T0 + 2 * MIN), deadline: iso(T0 + 4 * MIN) })
  })

  it("resumeGame moves Penjara's lock by the pause while it runs, and leaves an expired one alone", async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { hijau_stash: stash() })
    await store.claimHijau(g.id, 'p1', { startsAt: iso(T0), deadline: iso(T0 + MIN) })
    await store.claimHijauSettle(g.id, iso(T0 + MIN), iso(T0 + 4 * MIN))
    now = T0 + 2 * MIN
    await store.pauseGame(g.id)
    now = T0 + 3 * MIN
    await store.resumeGame(g.id)
    expect((await store.gameByCode('ABC234'))!.hijau).toMatchObject({ deadline: iso(T0 + MIN), lockedUntil: iso(T0 + 5 * MIN) })
    now = T0 + 6 * MIN
    await store.pauseGame(g.id)
    now = T0 + 7 * MIN
    await store.resumeGame(g.id)
    expect((await store.gameByCode('ABC234'))!.hijau!.lockedUntil).toBe(iso(T0 + 5 * MIN))
  })

  it('wiping a game clears every arrest centre', async () => {
    const g = await startedGame()
    const r = await newPlayer(g.id, 'runner')
    await store.startArrest(r.id, arrestOf({ center: { lat: 3.123, lng: 101.456 }, startedAt: iso(T0) }))
    await store.wipeGame(g.id)
    expect((await store.players(g.id))[0].arrest ?? null).toBeNull()
    expect(JSON.stringify((store as unknown as { playerRows: unknown[] }).playerRows)).not.toContain('3.123')
  })

  it("wiping a game clears Mak Kau Hijau's tap spots (runners' exact positions) and keeps the rest of the run", async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { hijau_stash: stash() })
    await store.claimHijau(g.id, 'p1', runOf())
    await store.tapHijau(g.id, 'c1', iso(T0 + 20_000), { lat: 3.987, lng: 101.654, at: iso(T0 + 20_000) })
    await store.wipeGame(g.id)
    const run = (await store.gameByCode('ABC234'))!.hijau!
    expect(run.fixes).toBeUndefined()
    expect(run.tapped).toEqual(['c1'])
    expect(JSON.stringify(run)).not.toContain('3.987')
  })
})

describe('MemoryStore Tupperware slips', () => {
  it('makes sheets of 10 + 10 whose numbers continue, per organisation', async () => {
    await store.makeSlipSheet('org1')
    await store.makeSlipSheet('org1')
    const all = await store.slips('org1')
    expect(all).toHaveLength(40)
    const nums = (side: string) => all.filter((s) => s.side === side).map((s) => s.number).sort((a, b) => a - b)
    const one20 = Array.from({ length: 20 }, (_, i) => i + 1)
    expect(nums('dikejar')).toEqual(one20)
    expect(nums('kejar')).toEqual(one20)
    expect(new Set(all.map((s) => s.token)).size).toBe(40)
    expect(await store.slips('org2')).toEqual([])
  })

  it('finds a slip by token across organisations, or null', async () => {
    const [s] = await store.makeSlipSheet('org1')
    expect((await store.slipByToken(s.token))!.id).toBe(s.id)
    expect(await store.slipByToken('nope')).toBeNull()
  })

  it('binds a slip to the first game only', async () => {
    const [s] = await store.makeSlipSheet('org1')
    expect(await store.bindSlip(s.id, 'g1', iso(T0))).toBe('g1')
    expect(await store.bindSlip(s.id, 'g2', iso(T0))).toBe('g1')
    expect((await store.slipByToken(s.token))!.bound_at).toBe(iso(T0))
  })

  it('lets one player use a slip', async () => {
    const [s] = await store.makeSlipSheet('org1')
    expect(await store.useSlip(s.id, 'p1', iso(T0))).toBe(true)
    expect(await store.useSlip(s.id, 'p2', iso(T0))).toBe(false)
    expect((await store.slipByToken(s.token))!.used_by).toBe('p1')
  })

  it('starts a side quest once', async () => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'ali')
    expect(await store.setSideQuest(p.id, iso(T0))).toBe(true)
    expect(await store.setSideQuest(p.id, iso(T0 + MIN))).toBe(false)
    const row = (await store.players(g.id)).find((x) => x.id === p.id)!
    expect(row.side_quest_at).toBe(iso(T0))
  })
})

describe('claimStation and the hand (security follow-up 2026-11-30)', () => {
  it("refuses a claim as hand-full when the player's cards changed since the claim was judged (two stations at once)", async () => {
    const s = new MemoryStore(() => T0)
    const row = (station: number) => ({ game_id: 'g1', player_id: 'p1', kind: 'shield' as const, station })
    // Both requests judged the hand when it was empty (known: 0); the first wins, the second is refused.
    expect(await s.claimStation(row(1), 60_000, 0)).toMatchObject({ ok: true })
    expect(await s.claimStation(row(2), 60_000, 0)).toEqual({ ok: false, reason: 'hand-full' })
    // A claim judged with the hand as it is now goes through, and no count still means no check.
    expect(await s.claimStation(row(3), 60_000, 1)).toMatchObject({ ok: true })
    expect(await s.claimStation(row(4), 60_000)).toMatchObject({ ok: true })
  })

  it('the migration checks the same count under a per-player lock', () => {
    const sql = readFileSync(new URL('../../../supabase/migrations/0028_claim_hand_check.sql', import.meta.url), 'utf8')
    expect(sql).toMatch(/p_known int/)
    expect(sql).toMatch(/pg_advisory_xact_lock\(hashtext\(p_game::text \|\| ':player:' \|\| p_player::text\)\)/)
    expect(sql).toMatch(/'hand-full'/)
  })
})

describe('security follow-ups, run 2', () => {
  it.each(['dato', 'ring'] as const)('lead 9, %s: a claim judged with a hand that has changed since takes nothing and leaves the box', async (kind) => {
    const g = await startedGame()
    const p = await newPlayer(g.id, 'Aina')
    const field = kind === 'dato' ? 'dato_stash' : 'ring_stash'
    await store.updateGame(g.id, { [field]: { lat: 3, lng: 101, claimedBy: null, claimedAt: null } })
    await store.addPowerUp({ game_id: g.id, player_id: p.id, kind: 'shield', station: 1 })
    const claim = (known?: number) => (kind === 'dato' ? store.claimDato(g.id, p.id, known) : store.claimRing(g.id, p.id, known))
    expect(await claim(0)).toBeNull()
    expect((await store.gameByCode('ABC234'))![field]?.claimedBy).toBeNull()
    expect(await claim(1)).toMatchObject({ kind, player_id: p.id })
  })

  it('takeCooldown: free once, then taken until the time is up, per key', async () => {
    expect(await store.takeCooldown('outside:p1', 120_000)).toBe(true)
    expect(await store.takeCooldown('outside:p1', 120_000)).toBe(false)
    expect(await store.takeCooldown('outside:p2', 120_000)).toBe(true)
    now += 119_999
    expect(await store.takeCooldown('outside:p1', 120_000)).toBe(false)
    now += 1
    expect(await store.takeCooldown('outside:p1', 120_000)).toBe(true)
  })

  it('dropOlderEvents removes only that player\'s earlier events of that type', async () => {
    const g = await startedGame()
    const add = (type: 'rated' | 'report', actor: string) => store.addEvent({ game_id: g.id, type, actor_id: actor, target_id: null, data: {} })
    await add('rated', 'p1')
    await add('rated', 'p2')
    await add('report', 'p1')
    now += 1_000
    const keep = await add('rated', 'p1')
    await store.dropOlderEvents(g.id, 'rated', 'p1', keep.at)
    expect((await store.events(g.id)).map((e) => [e.type, e.actor_id])).toEqual([
      ['rated', 'p2'],
      ['report', 'p1'],
      ['rated', 'p1'],
    ])
  })
})

describe('Woki Toki member writes (audit run 3, lead 3)', () => {
  const rec = (sessionId: string) => ({ sessionId, trackName: 'p1', mid: '0', joinedAt: 1 })

  it('setWokiMember returns the record it replaced, and null when there was none', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { woki: { endsAt: 9e15, members: {} } } as never)
    expect(await store.setWokiMember(g.id, 'p1', rec('s1'))).toBeNull()
    expect(await store.setWokiMember(g.id, 'p1', rec('s2'))).toMatchObject({ sessionId: 's1' })
    expect(await store.setWokiMember(g.id, 'p1', null)).toMatchObject({ sessionId: 's2' })
  })

  it('addWokiPulled adds only while the record still names that session', async () => {
    const g = await startedGame()
    await store.updateGame(g.id, { woki: { endsAt: 9e15, members: {} } } as never)
    await store.setWokiMember(g.id, 'p1', rec('s1'))
    expect(await store.addWokiPulled(g.id, 'p1', 's1', ['1'])).toBe(true)
    expect(await store.addWokiPulled(g.id, 'p1', 's9', ['2'])).toBe(false)
    expect((await store.gameByCode(g.code))!.woki!.members.p1.pulled).toEqual(['1'])
  })

  it('the migration locks the row, returns the replaced record, and checks the session before adding', () => {
    const sql = readFileSync(new URL('../../../supabase/migrations/0033_woki_swap.sql', import.meta.url), 'utf8')
    expect(sql).toMatch(/function woki_swap\(p_game uuid, p_player text, p_member jsonb\) returns jsonb/)
    expect(sql).toMatch(/function woki_add_pulled\(p_game uuid, p_player text, p_session text, p_mids jsonb\) returns boolean/)
    expect(sql.match(/for update/g)).toHaveLength(2)
    expect(sql).toMatch(/is distinct from p_session/)
    expect(sql.match(/from public, anon, authenticated/g)).toHaveLength(2)
  })
})
