// @vitest-environment node
/**
 * Load (2026-12-10): a full 40-phone game mid-chase, every phone polling `state` every 3 s and sending a fix every
 * 10 s, through `handle` (rate limits included) on SupabaseStore against a local Supabase. Reports response times
 * per action and how many database calls each request makes, so the Supabase plan's limits can be checked.
 *
 * Skipped unless pointed at a database you can throw away:
 *   LIVE_SUPABASE_URL=http://127.0.0.1:54321 LIVE_SUPABASE_KEY=<local service role key> LOAD_SECONDS=90 \
 *     npx vitest run api/_lib/load.live.test.ts
 * Local Docker is closer than Vercel is to Supabase's servers: read the times as a floor, the call counts as exact.
 */
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { MIN } from '../../shared/fixtures.js'
import type { Role } from '../../shared/types.js'
import { actions, type ActionName } from './actions.js'
import { handle } from './handle.js'
import { hashToken } from './secrets.js'
import { SupabaseStore } from './supabaseStore.js'

const URL = process.env.LIVE_SUPABASE_URL
const KEY = process.env.LIVE_SUPABASE_KEY
const SECONDS = Number(process.env.LOAD_SECONDS ?? 90)
const POLL_MS = 3_000
const FIX_MS = 10_000

const CENTER = { lat: 3.0, lng: 101.0 }
const M_LAT = 1 / 111_195
const M_LNG = 1 / (111_195 * Math.cos((CENTER.lat * Math.PI) / 180))
const spot = (north: number, east = 0) => ({ lat: CENTER.lat + north * M_LAT, lng: CENTER.lng + east * M_LNG })

let dbCalls = 0
/** LOAD_RTT_MS adds that much to every database call, to stand in for the trip from Vercel to Supabase. */
const RTT_MS = Number(process.env.LOAD_RTT_MS ?? 0)
const counted: typeof fetch = async (input, init) => {
  dbCalls++
  if (RTT_MS) await new Promise((r) => setTimeout(r, RTT_MS))
  return fetch(input, init)
}

describe.skipIf(!URL || !KEY)('load: 40 phones on a real Postgres', () => {
  it(`holds up for ${SECONDS} s of polling`, async () => {
    const db = createClient(URL!, KEY!, { auth: { persistSession: false }, global: { fetch: counted } })
    const ctx = (now = Date.now()) => ({
      store: new SupabaseStore(db, () => now),
      now,
      rng: Math.random,
      push: async () => {},
      fetchJson: async () => ({}),
    })
    const run = <T = any>(action: ActionName, body: object) => actions[action](ctx(), body) as Promise<T>

    // A Full game, 6 Kejar, 33 Dikejar and a marshal: 40 phones, plus the organiser's.
    const t0 = Date.now()
    const org = await ctx().store.createOrganisation({ name: 'load', created_at: new Date(t0).toISOString() })
    const organiserToken = `load-${t0}`
    await ctx().store.createOrganiser({ organisation_id: org.id, name: 'Owner', created_at: new Date(t0).toISOString(), session_token_hash: hashToken(organiserToken), session_created_at: new Date(t0).toISOString() })
    const stations = [spot(100), spot(-100), spot(0, 100)]
    const { code } = await run('create', { arenaId: 'around-me', center: CENTER, settings: { mode: 'full' }, organiserToken, stations })
    const { inviteToken } = await run('createMarshalInvite', { code, organiserToken })
    const marshal = await run('redeemMarshalInvite', { code, inviteToken, name: 'Marshal' })
    const phones: { token: string; playerId: string; role: Role | 'marshal' }[] = [{ ...marshal, role: 'marshal' }]
    const roles: Record<string, Role> = {}
    for (let i = 0; i < 39; i++) {
      const r = await run('join', { code, name: `P${i}`, accepted: true })
      const role: Role = i < 6 ? 'chaser' : 'runner'
      roles[r.playerId] = role
      phones.push({ token: r.token, playerId: r.playerId, role })
    }
    await run('setRoles', { code, organiserToken, roles })
    let tag = 1
    for (const p of phones) if (p.role === 'runner') await run('linkTag', { code, token: p.token, tagId: tag++ })
    await run('start', { code, organiserToken })
    // Skip the hide: the chase is the busy part.
    const game = (await ctx().store.gameByCode(code))!
    await ctx().store.updateGame(game.id, { started_at: new Date(Date.now() - 7 * MIN).toISOString() })

    const times: Record<string, number[]> = {}
    const status: Record<string, number> = {}
    const callsPer: Record<string, number[]> = {}
    const hit = async (action: string, body: object, ip: string) => {
      const before = dbCalls
      const start = performance.now()
      const r = await handle({ action, code, ...body }, { ip, ctx: ctx() })
      ;(times[action] ??= []).push(performance.now() - start)
      ;(callsPer[action] ??= []).push(dbCalls - before)
      status[`${action} ${r.status}`] = (status[`${action} ${r.status}`] ?? 0) + 1
    }

    // Each phone on its own loop, started at a random offset so the polls spread out as real phones' would.
    const end = Date.now() + SECONDS * 1000
    const dbAtStart = dbCalls
    const phone = async (p: (typeof phones)[number], i: number) => {
      const ip = `10.0.${Math.floor(i / 250)}.${i % 250}`
      await new Promise((r) => setTimeout(r, Math.random() * POLL_MS))
      let nextFix = Date.now() + Math.random() * FIX_MS
      let north = 20 + (i % 20) * 3
      while (Date.now() < end) {
        const tick = Date.now()
        if (tick >= nextFix) {
          north += (Math.random() - 0.5) * 20
          await hit('location', { token: p.token, ...spot(north, (i % 7) * 5), accuracy_m: 10 }, ip)
          nextFix = tick + FIX_MS
        }
        await hit('state', { token: p.token }, ip)
        await new Promise((r) => setTimeout(r, Math.max(0, POLL_MS - (Date.now() - tick))))
      }
    }
    const organiser = async () => {
      while (Date.now() < end) {
        const tick = Date.now()
        await hit('state', { organiserToken }, '10.9.9.9')
        await new Promise((r) => setTimeout(r, Math.max(0, POLL_MS - (Date.now() - tick))))
      }
    }
    await Promise.all([...phones.map(phone), organiser()])

    const pct = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]
    const report: Record<string, string> = {}
    for (const [a, xs] of Object.entries(times)) {
      const calls = callsPer[a]
      report[a] =
        `${xs.length} requests, p50 ${pct(xs, 0.5).toFixed(0)} ms, p95 ${pct(xs, 0.95).toFixed(0)} ms, max ${Math.max(...xs).toFixed(0)} ms; ` +
        `db calls each: median ${pct(calls, 0.5)}, max ${Math.max(...calls)}`
    }
    const perMin = ((dbCalls - dbAtStart) / SECONDS) * 60
    console.log('LOAD', JSON.stringify({ report, status, dbCallsPerMinute: Math.round(perMin) }, null, 2))

    // Nothing failed or was rate-limited, and a poll stayed quick.
    expect(Object.keys(status).filter((k) => !k.endsWith(' 200'))).toEqual([])
    expect(pct(times.state, 0.95)).toBeLessThan(1500 + 40 * RTT_MS)
  }, (SECONDS + 120) * 1000)
})
