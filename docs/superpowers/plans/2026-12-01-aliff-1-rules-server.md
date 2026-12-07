# ALIFF 1: rules, data and server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A whole ALIFF game can be set up, played and won through the API: tables, the order, station cards, tagging, passing, spares, the order hold at the mamak, and the time-out winner, with a `state` view each phone can draw from.

**Architecture:** The pure rules live in a new `app/shared/aliff.ts`. The server side lives in a new `app/api/_lib/aliff.ts` that builds its actions from helpers `actions.ts` hands it (no circular import); `actions.ts` registers them and branches into them at `setRoles`, `start`, `advance`, `claim`, `catchAction` and `state`. Cards are rows in a new `aliff_cards` table, changed only by conditional updates, so two phones at once can never both win a card. The order hold reuses the rescue hold's math from `shared/penjara.ts`.

**Tech Stack:** TypeScript (erasableSyntaxOnly), vitest, Supabase Postgres (migrations + RPCs), the in-memory `MemoryStore` for tests.

**Spec:** `docs/superpowers/specs/2026-12-01-aliff-mode-design.md`

This is plan 1 of 4. Plan 2 is the phone screens (reveal, guide, hand, pass, tag, mamak), plan 3 the food card art, plan 4 organiser setup, marshal view and results. Nothing here draws a screen.

## Global Constraints

- ALIFF is a third `GameMode`, `'aliff'`; Core and Full behave exactly as before. Every existing test must still pass.
- Tables: 6 to 15 players → 2 tables, 16 to 23 → 3, 24 to 40 → 4. Fewer than 6 players can't start.
- Orders (spaces dropped, lowercase in code), by difficulty: easy `toyol gostan durian ahlong ponteng`; medium `datoseri pakguard wokitoki abanggrab cheeseais matrempit pontianak superring teeandgee`; hard `makkauhijau nasilemakkfc`. Sike is never an order.
- Wild letters are `q`, `x`, `z`; each counts as any one letter.
- Station refill 3 minutes (`180_000` ms). Wild chance at a refill 1 in 8.
- Pass: 5 s (`5_000` ms) handover, phones within 10 m (plus GPS slack) of each other; an offer lasts 60 s.
- Tag takes one card at random (the card being passed, if the tagged player is in a handover); the tagged player is kenyang for 60 s (`60_000` ms). No tagging during hide time.
- Spares: two spares → one card the table still needs, only at the mamak.
- Order: the carrier holds every letter, at the mamak (the Penjara spot, `JAIL_RADIUS_M` = 30 m), with at least 2 teammates within 30 m, and holds for 15 s (`15_000` ms) of confirmed holding. A tag on the carrier ends the order.
- Time out: most cards wins; a tie is a draw between the tied tables.
- Power-ups, legendaries, Penjara (jailbreak, reel, Settle), endgames, Woki Toki and Tupperware are off in ALIFF.
- Every new table has row-level security on and every new function is revoked from `public, anon, authenticated` and granted to `service_role`, like every migration before it.
- Files with mixed line endings: keep each file's own line ending when editing.

## Review Focus

1. Two tables' players tag each other at the same moment: each card moves once, never duplicated or lost.
2. A card is mid-handover when the passer is removed from the game: the handover ends, and the card goes with their others.
3. The carrier is tagged in the last second of the order hold: the order ends, no win.
4. Both tables finish an order in the same poll: exactly one `claimAliffEnd` wins and the result names one table.
5. An ALIFF game hits a Core-only action (jailbreak, usePowerup, woki): 409, nothing changes.

Each line is pinned by a test in the task that owns it (marked "Review Focus n").

---

### Task 1: The rules (`shared/aliff.ts`)

**Files:**
- Create: `app/shared/aliff.ts`
- Test: `app/shared/aliff.test.ts`

**Interfaces:**
- Produces:
  - `type AliffDifficulty = 'easy' | 'medium' | 'hard'`
  - `const ALIFF_ORDERS: Record<AliffDifficulty, readonly string[]>` (values from Global Constraints)
  - `const WILD_LETTERS: readonly string[]` = `['q', 'x', 'z']`
  - `const FOOD: Record<string, { name: string; kind: 'makan' | 'minum' | 'kuih' | 'wild'; price: string; colour: string }>` for all 26 letters, from the spec's menu table (`colour` as a hex: teal `#2EC4B6`, yellow `#FFD60A`, red `#E63946`, purple `#B57FD9`, blue `#4FB7E8`, pink `#F78FB3`, orange `#FF8A3D`, green `#3FA86B`; wild `name` is `apa-apa pun boleh`, price `RM?.??`)
  - constants `ALIFF_MIN_PLAYERS = 6`, `STATION_REFILL_MS = 180_000`, `WILD_CHANCE = 1 / 8`, `PASS_HOLD_MS = 5_000`, `PASS_RADIUS_M = 10`, `OFFER_TTL_MS = 60_000`, `KENYANG_MS = 60_000`, `ORDER_HOLD_MS = 15_000`, `ORDER_HELPERS = 2`
  - `tableCount(players: number): 2 | 3 | 4 | null` (null below 6 or above 40)
  - `dealTables(ids: string[], rng: () => number): Record<string, number>` (tables 1..n, sizes differ by at most one)
  - `pickOrder(s: { difficulty: AliffDifficulty; order: string | null }, rng: () => number): string`
  - `orderStatus(word: string, cards: { id: string; letter: string }[]): { complete: boolean; missing: Record<string, number>; spareIds: string[] }`
  - `nextStationLetter(word: string, atStations: string[], rng: () => number): string`
  - `timeoutResult(counts: Record<number, number>): { table: number | null; tied: number[] }`

- [ ] **Step 1: Write the failing tests**

```ts
describe('tableCount', () => {
  it('splits by headcount', () => {
    expect([5, 6, 15, 16, 23, 24, 40, 41].map(tableCount)).toEqual([null, 2, 2, 3, 3, 4, 4, null])
  })
})
describe('dealTables', () => {
  it('deals 7 players to 2 tables of 4 and 3', () => {
    const t = dealTables(['a', 'b', 'c', 'd', 'e', 'f', 'g'], seeded(1))
    const sizes = [1, 2].map((m) => Object.values(t).filter((x) => x === m).length).sort()
    expect(sizes).toEqual([3, 4])
  })
})
describe('pickOrder', () => {
  it('keeps a chosen order and draws within the difficulty for surprise me', () => {
    expect(pickOrder({ difficulty: 'hard', order: 'nasilemakkfc' }, seeded(1))).toBe('nasilemakkfc')
    for (let s = 0; s < 20; s++) expect(ALIFF_ORDERS.easy).toContain(pickOrder({ difficulty: 'easy', order: null }, seeded(s)))
  })
  it('never offers sike', () => {
    expect(Object.values(ALIFF_ORDERS).flat()).not.toContain('sike')
  })
})
describe('orderStatus', () => {
  const c = (letters: string) => letters.split('').map((letter, i) => ({ id: `c${i}`, letter }))
  it('needs two o for toyol', () => {
    expect(orderStatus('toyol', c('toyl'))).toEqual({ complete: false, missing: { o: 1 }, spareIds: [] })
  })
  it('fills a gap with a wild card', () => {
    expect(orderStatus('toyol', c('toylq')).complete).toBe(true)
  })
  it('names the spares: a third o, and a wild that is not needed', () => {
    expect(orderStatus('toyol', c('toyoloq')).spareIds.sort()).toEqual(['c5', 'c6'])
  })
})
describe('nextStationLetter', () => {
  it('puts a letter of the word that no station holds', () => {
    // durian: d u r i a n; stations hold d u r i a, so n is the only one missing.
    const draws = Array.from({ length: 10 }, (_, s) => nextStationLetter('durian', ['d', 'u', 'r', 'i', 'a'], seeded(s + 100)))
    expect(draws.filter((l) => l !== 'n' && !WILD_LETTERS.includes(l))).toEqual([])
  })
  it('gives a wild card about 1 in 8 when nothing is missing', () => {
    const rolls = Array.from({ length: 800 }, (_, s) => nextStationLetter('toyol', ['t', 'o', 'y', 'l'], seeded(s)))
    const wild = rolls.filter((l) => WILD_LETTERS.includes(l)).length
    expect(wild).toBeGreaterThan(60)
    expect(wild).toBeLessThan(140)
  })
})
describe('timeoutResult', () => {
  it('names the table with most cards, or a draw', () => {
    expect(timeoutResult({ 1: 4, 2: 6 })).toEqual({ table: 2, tied: [] })
    expect(timeoutResult({ 1: 5, 2: 5, 3: 1 })).toEqual({ table: null, tied: [1, 2] })
  })
})
it('has a food for every letter', () => {
  expect(Object.keys(FOOD).sort().join('')).toBe('abcdefghijklmnopqrstuvwxyz')
  expect(FOOD.t).toEqual({ name: 'teh tarik', kind: 'minum', price: 'RM2.20', colour: '#E63946' })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd app && npx vitest run shared/aliff.test.ts`
Expected: FAIL, cannot import `./aliff.js`.

- [ ] **Step 3: Implement `shared/aliff.ts`**

`nextStationLetter`: letters of the word not held by any station first (pick one at random); when none are missing, `rng() < WILD_CHANCE` gives a random wild letter, otherwise a random letter of the word, weighted by how many the word needs. `orderStatus`: count need per letter, match plain cards first, then wild cards against what is still missing; every card left over is a spare.

- [ ] **Step 4: Run them to see them pass**

Run: `cd app && npx vitest run shared/aliff.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/shared/aliff.ts app/shared/aliff.test.ts
git commit -m "feat: ALIFF rules: tables, orders, food menu, order status, station letters"
```

---

### Task 2: Types, settings and the database

**Files:**
- Modify: `app/shared/types.ts` (GameMode, Settings, Game, Player, GameEvent types)
- Modify: `app/shared/penjara.ts` (`confirmedHeldMs`, `rescueSuccessAt` take a hold length; `holdPatch` moves here from `actions.ts`)
- Modify: `app/shared/ids.ts` (pass QR)
- Create: `supabase/migrations/0032_aliff.sql`
- Modify: `app/api/_lib/store.ts`, `app/api/_lib/supabaseStore.ts`
- Test: `app/api/_lib/store.test.ts`, `app/api/_lib/supabaseStore.test.ts`, `app/shared/penjara.test.ts`, `app/shared/ids.test.ts`

**Interfaces:**
- Consumes: `AliffDifficulty` (Task 1).
- Produces:
  - `GameMode = 'core' | 'full' | 'aliff'`
  - `Settings.aliff?: { difficulty: AliffDifficulty; order: string | null }`
  - `interface AliffOrder extends RescueRecord { meja: number }`
  - `interface AliffResult { table: number | null; tied: number[]; word: string; by: string | null; reason: 'order' | 'time'; at: string }`
  - `Game.aliff?: { word: string; tables: number; orders: Record<string, AliffOrder>; result: AliffResult | null } | null`
  - `Player.meja?: number | null`, `Player.kenyang_until?: string | null`
  - `interface AliffCard { id: string; game_id: string; letter: string; station: number | null; holder: string | null; from_station: number | null; taken_at: string | null; pass_to: string | null; pass_since: string | null; offer_code: string | null; offer_at: string | null; spent_at: string | null }`
  - Event types added to `GameEvent['type']`: `'aliff-ping' | 'aliff-tagged' | 'aliff-passed' | 'aliff-pass-failed' | 'aliff-swapped' | 'aliff-order-started' | 'aliff-order-ended' | 'aliff-won'`
  - `holdPatch(r: RescueRecord, now: number, down: boolean): Partial<RescueRecord> | null` exported from `shared/penjara.ts` (same body as today's, `actions.ts` imports it)
  - `confirmedHeldMs(r, now, holdMs = RESCUE_HOLD_MS)` and `rescueSuccessAt(r, now, holdMs = RESCUE_HOLD_MS)`
  - `aliffPassQr(code: string): string` (`KEJAR:PASS:<code>`) and `passCodeFromQr(text: string): string | null` in `shared/ids.ts`
  - `GameStore` methods (both stores):
    - `aliffCards(gameId: string): Promise<AliffCard[]>`: unspent cards
    - `aliffRefill(gameId: string, station: number, letter: string): Promise<boolean>`: adds a card at the station only if none is there
    - `aliffTakeStation(gameId: string, station: number, playerId: string, atIso: string): Promise<AliffCard | null>`
    - `aliffMove(cardId: string, from: string, to: string): Promise<boolean>`: only if `holder = from`; clears pass and offer fields
    - `aliffPatchCard(cardId: string, holder: string, patch: Partial<AliffCard>): Promise<boolean>`: only if `holder = holder`
    - `aliffAddCard(c: Omit<AliffCard, 'id'>): Promise<AliffCard>`
    - `aliffSpend(cardIds: string[], holder: string, atIso: string): Promise<boolean>`: all or nothing, only cards `holder` holds
    - `aliffDrop(playerId: string, atIso: string): Promise<void>`: spends every card the player holds and ends any handover they're in
    - `aliffStartOrder(gameId: string, o: AliffOrder): Promise<boolean>`: only if that table has no live order
    - `aliffPatchOrder(gameId: string, meja: number, startedAt: string, patch: Partial<AliffOrder>): Promise<boolean>`
    - `aliffEndOrder(gameId: string, meja: number, startedAt: string): Promise<boolean>`
    - `claimAliffEnd(gameId: string, result: AliffResult): Promise<boolean>`: sets `ended_at = result.at` and `aliff.result` only if not ended

- [ ] **Step 1: Write the failing tests**

`store.test.ts` (MemoryStore):

```ts
it('aliffTakeStation gives the station card to one scanner only', async () => {
  await s.aliffRefill(g.id, 1, 't')
  const [a, b] = await Promise.all([s.aliffTakeStation(g.id, 1, 'p1', iso(T0)), s.aliffTakeStation(g.id, 1, 'p2', iso(T0))])
  expect([a, b].filter(Boolean)).toHaveLength(1)
  expect(await s.aliffRefill(g.id, 1, 'o')).toBe(true)
  expect(await s.aliffRefill(g.id, 1, 'y')).toBe(false) // one card per station
})
it('aliffMove only moves a card its holder still has (Review Focus 1)', async () => {
  const c = await s.aliffAddCard({ ...blankCard(g.id), letter: 'o', holder: 'p1' })
  const results = await Promise.all([s.aliffMove(c.id, 'p1', 'p2'), s.aliffMove(c.id, 'p1', 'p3')])
  expect(results.filter(Boolean)).toHaveLength(1)
  expect((await s.aliffCards(g.id)).filter((x) => x.id === c.id)).toHaveLength(1)
})
it('claimAliffEnd ends the game once (Review Focus 4)', async () => {
  const r = (table: number) => ({ table, tied: [], word: 'toyol', by: 'p1', reason: 'order' as const, at: iso(T0) })
  expect(await Promise.all([s.claimAliffEnd(g.id, r(1)), s.claimAliffEnd(g.id, r(2))])).toEqual([true, false])
  expect((await s.gameByCode(g.code))!.aliff!.result!.table).toBe(1)
})
it('aliffDrop spends a removed player’s cards and ends their handover (Review Focus 2)', async () => {
  const c = await s.aliffAddCard({ ...blankCard(g.id), letter: 'o', holder: 'p1', pass_to: 'p2', pass_since: iso(T0) })
  await s.aliffDrop('p1', iso(T0))
  expect(await s.aliffCards(g.id)).toEqual([])
  expect(c.id).toBeTruthy()
})
```

(`blankCard(gameId)` is a test helper returning an `Omit<AliffCard, 'id'>` with every field null except `game_id` and `letter: 'a'`.)

`supabaseStore.test.ts`, in the file's existing style of asserting the RPC name and arguments:
- `aliffTakeStation` calls RPC `aliff_take_station` with `{ p_game, p_station, p_player, p_at }`
- `aliffRefill` calls `aliff_refill` with `{ p_game, p_station, p_letter }`
- `aliffMove` calls `aliff_move` with `{ p_card, p_from, p_to }`
- `aliffSpend` calls `aliff_spend` with `{ p_cards, p_holder, p_at }`
- `aliffStartOrder`, `aliffPatchOrder`, `aliffEndOrder`, `claimAliffEnd` call `aliff_start_order`, `aliff_patch_order`, `aliff_end_order`, `claim_aliff_end`
- `aliffCards` selects from `aliff_cards` where `game_id` matches and `spent_at` is null

`penjara.test.ts`: `rescueSuccessAt(r, now, 15_000)` returns the 15 s moment for a record held 16 s straight; with no third argument the 20 s rule is unchanged.

`ids.test.ts`: `passCodeFromQr(aliffPassQr('ab12cd34'))` is `'ab12cd34'`; `passCodeFromQr('KEJAR:JAIL')` is `null`.

- [ ] **Step 2: Run them to see them fail**

Run: `cd app && npx vitest run api/_lib/store.test.ts api/_lib/supabaseStore.test.ts shared/penjara.test.ts shared/ids.test.ts`
Expected: FAIL on the new tests (missing methods and exports).

- [ ] **Step 3: Write `supabase/migrations/0032_aliff.sql`**

- `games.aliff jsonb`, `players.meja smallint`, `players.kenyang_until timestamptz`.
- Table `aliff_cards` with the `AliffCard` columns; `game_id` references `games(id) on delete cascade`; `letter` checked against `^[a-z]$`; a unique index on `(game_id, station) where station is not null`; row-level security on, no policies.
- RPCs, each a single conditional `UPDATE` or `INSERT … ON CONFLICT DO NOTHING` returning whether it changed a row (the pattern of `start_rescue`, `patch_rescue` and `end_rescue` in `0026_hold_rescue.sql`): `aliff_take_station`, `aliff_refill`, `aliff_move`, `aliff_spend` (updates only when every listed card is held by `p_holder`), `aliff_start_order`, `aliff_patch_order`, `aliff_end_order`, `claim_aliff_end`.
- Recreate `wipe_game(uuid)` with the body from its latest definition (`0025_wipe_side_quest.sql`) plus `delete from aliff_cards where game_id = p_game;`.
- Revoke every new function from `public, anon, authenticated`; grant to `service_role`.

- [ ] **Step 4: Implement the types, the moved `holdPatch`, the hold-length parameter, the pass QR, and the store methods**

Add `meja, kenyang_until` to `PLAYER_COLUMNS` and `aliff` to the games columns in `supabaseStore.ts`. `settingsFrom` in `actions.ts` accepts `mode: 'aliff'`; when the mode is `aliff`, `aliff` defaults to `{ difficulty: 'easy', order: null }`, and a given order must be one of `ALIFF_ORDERS[difficulty]` (400 `"Pick an order from that difficulty"`). Chaser snapshot is forced off in ALIFF as in Core.

- [ ] **Step 5: Run the tests to see them pass, then the whole suite**

Run: `cd app && npx vitest run api/_lib/store.test.ts api/_lib/supabaseStore.test.ts shared/penjara.test.ts shared/ids.test.ts && npx vitest run && npm run -s typecheck`
Expected: PASS; full suite green; no type errors.

- [ ] **Step 6: Commit**

```bash
git add app/shared/types.ts app/shared/penjara.ts app/shared/penjara.test.ts app/shared/ids.ts app/shared/ids.test.ts supabase/migrations/0032_aliff.sql app/api/_lib/store.ts app/api/_lib/store.test.ts app/api/_lib/supabaseStore.ts app/api/_lib/supabaseStore.test.ts app/api/_lib/actions.ts
git commit -m "feat: ALIFF data: mode setting, cards table, store methods, hold length"
```

---

### Task 3: The lobby: tables, tags and the start

**Files:**
- Create: `app/api/_lib/aliff.ts`
- Create: `app/api/_lib/errors.ts` (moves `ActionError` out of `actions.ts`; `actions.ts` re-exports it so every import keeps working)
- Modify: `app/api/_lib/actions.ts` (`setRoles`, `start`)
- Test: `app/api/_lib/aliff.test.ts` (new file; copy the `run`, `createOrganiser`, `rejects` and `beforeEach` harness from the top of `actions.test.ts`)

**Interfaces:**
- Consumes: Task 1's `tableCount`, `dealTables`, `pickOrder`, `nextStationLetter`; Task 2's store methods.
- Produces:
  - `aliffTables(ctx: Ctx, game: GameRow, players: Player[]): Promise<Record<string, number>>`: deals tables, sets every non-marshal to `role: 'runner'` with their `meja`
  - `aliffStart(ctx: Ctx, game: GameRow, players: Player[]): Promise<{ problems: string[] }>`: checks, picks the word, seeds one card per station, writes `game.aliff = { word, tables, orders: {}, result: null }`
  - a test helper in `aliff.test.ts`: `aliffGame(n = 6, settings = {})` returning `{ code, organiserToken, players: { token, playerId, name }[] }` with tables drawn and tags `1..n` linked, not started

- [ ] **Step 1: Write the failing tests** (in `aliff.test.ts`)

```ts
it('draws tables instead of sides in an ALIFF lobby', async () => {
  const g = await aliffGame(7)
  const ps = await store.players((await store.gameByCode(g.code))!.id)
  expect(new Set(ps.map((p) => p.role))).toEqual(new Set(['runner']))
  expect(ps.map((p) => p.meja).sort()).toEqual([1, 1, 1, 1, 2, 2, 2].sort())
})
it('will not start below 6 players', async () => {
  const g = await aliffGame(5)
  await rejects(run('start', { code: g.code, organiserToken: g.organiserToken }), 409, 'ALIFF needs at least 6 players')
})
it('starts with the chosen order and a card at every station', async () => {
  const g = await aliffGame(6, { mode: 'aliff', aliff: { difficulty: 'easy', order: 'toyol' } })
  await run('start', { code: g.code, organiserToken: g.organiserToken })
  const game = (await store.gameByCode(g.code))!
  expect(game.aliff).toMatchObject({ word: 'toyol', tables: 2, orders: {}, result: null })
  const cards = await store.aliffCards(game.id)
  expect(cards.map((c) => c.station).sort()).toEqual(game.arena.stations!.map((_, i) => i + 1))
  expect(game.endgame ?? null).toBeNull()
  expect(game.runner_sets ?? null).toBeNull()
})
it('refuses an order from another difficulty', async () => {
  await rejects(aliffGame(6, { mode: 'aliff', aliff: { difficulty: 'easy', order: 'nasilemakkfc' } }), 400, 'Pick an order from that difficulty')
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

In `setRoles`, when `game.settings.mode === 'aliff'`, a `draw` calls `aliffTables` and answers `{ tables }`; picking sides one by one is refused (400 `"ALIFF tables are drawn"`). In `start`, when the mode is `aliff`, run `aliffStart` instead of the side checks, decks and endgame roll; problems are `"ALIFF needs at least 6 players"`, `"<name> has no table"` and `"<name> has no tag"`. The ping rows are still added as today. `linkTag` already allows runners, so it needs no change.

- [ ] **Step 4: Run them to see them pass**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts api/_lib/actions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/api/_lib/aliff.ts app/api/_lib/aliff.test.ts app/api/_lib/errors.ts app/api/_lib/actions.ts
git commit -m "feat: ALIFF lobby: drawn tables, order picked at start, stations seeded"
```

---

### Task 4: Station scans and refills

**Files:**
- Modify: `app/api/_lib/aliff.ts`, `app/api/_lib/actions.ts` (`claim`, `advance`)
- Test: `app/api/_lib/aliff.test.ts`

**Interfaces:**
- Consumes: Task 3's started game; `stationFromQr`, `stationQr` (`shared/ids.ts`).
- Produces:
  - `aliffClaim(ctx: Ctx, game: Game, me: Player, station: number | null): Promise<{ ok: true; card: { id: string; letter: string } } | { ok: false; reason: 'not-running' | 'no-station' | 'empty'; readyInMs?: number }>`
  - `advanceAliff(ctx: Ctx, game: Game): Promise<void>`: refills, settles handovers (Task 6) and orders (Task 8), reveals pings, ends on time (Task 8). `advance` calls it first and returns when the mode is `aliff`.
  - a test helper `startedAliff(n = 6, order = 'toyol')`

- [ ] **Step 1: Write the failing tests**

```ts
it('a station scan gives that station’s card, and the station refills after 3 minutes', async () => {
  const g = await startedAliff()
  const p = g.players[0]
  const r = await run('claim', { code: g.code, token: p.token, qr: stationQr(1), ...at(0) })
  expect(r).toMatchObject({ ok: true, card: { letter: expect.stringMatching(/^[a-z]$/) } })
  expect(await run('claim', { code: g.code, token: g.players[1].token, qr: stationQr(1), ...at(0) })).toMatchObject({ ok: false, reason: 'empty' })
  now += 3 * MIN
  await run('state', { code: g.code, token: p.token })
  expect(await run('claim', { code: g.code, token: g.players[1].token, qr: stationQr(1), ...at(0) })).toMatchObject({ ok: true })
})
it('keeps every letter of the order at some station', async () => {
  const g = await startedAliff(6, 'toyol')
  const id = (await store.gameByCode(g.code))!.id
  const atStations = (await store.aliffCards(id)).filter((c) => c.station).map((c) => c.letter)
  for (const l of 'toyl') expect(atStations).toContain(l)
})
```

(The around-me test arena must have at least 4 stations for the second test; pass four station points in `aliffGame`'s create call.)

- [ ] **Step 2: Run them to see them fail**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

`claim` hands an ALIFF game to `aliffClaim` right after the pause check. Refill in `advanceAliff`: for every station with no card whose last `taken_at` is 3 minutes ago or more, `aliffRefill` with `nextStationLetter(word, letters now at stations, ctx.rng)`. Scans are allowed in hiding and chasing.

- [ ] **Step 4: Run them to see them pass**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/api/_lib/aliff.ts app/api/_lib/aliff.test.ts app/api/_lib/actions.ts
git commit -m "feat: ALIFF station scans and refills"
```

---

### Task 5: Tagging

**Files:**
- Modify: `app/api/_lib/aliff.ts`, `app/api/_lib/actions.ts` (`catchAction`)
- Test: `app/api/_lib/aliff.test.ts`

**Interfaces:**
- Consumes: `tagIdFromQr`, `tagQr`; Task 2's `aliffMove`, `aliffEndOrder`.
- Produces: `aliffTag(ctx: Ctx, game: Game, me: Player, tagId: number | null): Promise<{ ok: true; letter: string; name: string } | { ok: false; reason: 'hiding' | 'not-found' | 'teammate' | 'kenyang' | 'empty' | 'try-again'; name?: string; untilMs?: number }>`

- [ ] **Step 1: Write the failing tests**

```ts
it('a tag takes one random card from a rival and makes them kenyang for 60 s', async () => {
  const g = await startedAliff()
  const [a, b] = rivals(g) // helper: one player from table 1, one from table 2
  await giveCards(g, b, 'to') // helper: aliffAddCard held by b
  now += 5 * MIN // past hide time
  const r = await run('catch', { code: g.code, token: a.token, tagQr: tagQr(b.tag), ...at(0) })
  expect(r).toMatchObject({ ok: true, name: b.name })
  expect(await handOf(g, a)).toHaveLength(1)
  expect(await run('catch', { code: g.code, token: a.token, tagQr: tagQr(b.tag), ...at(0) })).toMatchObject({ ok: false, reason: 'kenyang' })
  now += 60_000
  expect(await run('catch', { code: g.code, token: a.token, tagQr: tagQr(b.tag), ...at(0) })).toMatchObject({ ok: true })
})
it('no tags during hide time, none on a teammate, nothing from an empty hand', async () => {
  const g = await startedAliff()
  const [a, b] = rivals(g)
  await giveCards(g, b, 't')
  expect(await run('catch', { code: g.code, token: a.token, tagQr: tagQr(b.tag), ...at(0) })).toMatchObject({ ok: false, reason: 'hiding' })
  now += 5 * MIN
  expect(await run('catch', { code: g.code, token: a.token, tagQr: tagQr(teammateOf(g, a).tag), ...at(0) })).toMatchObject({ ok: false, reason: 'teammate' })
  expect(await run('catch', { code: g.code, token: b.token, tagQr: tagQr(a.tag), ...at(0) })).toMatchObject({ ok: false, reason: 'empty' })
})
it('two rivals tagging each other at once each take one card, none lost (Review Focus 1)', async () => {
  const g = await startedAliff()
  const [a, b] = rivals(g)
  await giveCards(g, a, 'o'); await giveCards(g, b, 't')
  now += 5 * MIN
  await Promise.all([
    run('catch', { code: g.code, token: a.token, tagQr: tagQr(b.tag), ...at(0) }),
    run('catch', { code: g.code, token: b.token, tagQr: tagQr(a.tag), ...at(0) }),
  ])
  const id = (await store.gameByCode(g.code))!.id
  expect((await store.aliffCards(id)).filter((c) => c.holder).map((c) => c.letter).sort()).toEqual(['o', 't'])
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

`catchAction` hands an ALIFF game to `aliffTag` after the pause check. The card taken is the one in a live handover when the tagged player is its passer or receiver, else one of their cards picked with `ctx.rng`. After a successful move: set the tagged player's `kenyang_until`, end their table's live order if they are its carrier (event `aliff-order-ended` with `reason: 'tagged'`), and add `aliff-tagged` with `{ letter, meja }`.

- [ ] **Step 4: Run them to see them pass**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/api/_lib/aliff.ts app/api/_lib/aliff.test.ts app/api/_lib/actions.ts
git commit -m "feat: ALIFF tagging takes a card, kenyang after"
```

---

### Task 6: Passing

**Files:**
- Modify: `app/api/_lib/aliff.ts`, `app/api/_lib/actions.ts` (register actions)
- Test: `app/api/_lib/aliff.test.ts`

**Interfaces:**
- Consumes: Task 2's `aliffPatchCard`, `aliffMove`, `aliffPassQr`, `passCodeFromQr`.
- Produces actions:
  - `aliffOffer` `{ code, token, cardId }` → `{ ok: true; qr: string; expiresAt: string }`: the offer code is 8 characters from `ctx.rng` over `[a-z0-9]`
  - `aliffReceive` `{ code, token, qr, lat?, lng?, accuracy_m? }` → `{ ok: true; endsAt: string } | { ok: false; reason: 'no-offer' | 'expired' | 'not-teammate' | 'own-card' | 'busy' }`
  - settlement inside `advanceAliff`: `settleHandovers(ctx: Ctx, game: Game): Promise<void>`

- [ ] **Step 1: Write the failing tests**

```ts
it('a pass completes after 5 s when both phones stay close', async () => {
  const g = await startedAliff()
  const [a, mate] = teammates(g)
  const [card] = await giveCards(g, a, 'o')
  const { qr } = await run('aliffOffer', { code: g.code, token: a.token, cardId: card.id })
  expect(await run('aliffReceive', { code: g.code, token: mate.token, qr, ...at(0) })).toMatchObject({ ok: true })
  await run('location', { code: g.code, token: a.token, ...at(3) })
  now += 5_000
  await run('state', { code: g.code, token: a.token })
  expect(await handOf(g, mate)).toEqual(['o'])
})
it('a pass fails when the phones end up far apart', async () => {
  const g = await startedAliff()
  const [a, mate] = teammates(g)
  const [card] = await giveCards(g, a, 'o')
  const { qr } = await run('aliffOffer', { code: g.code, token: a.token, cardId: card.id })
  await run('aliffReceive', { code: g.code, token: mate.token, qr, ...at(0) })
  now += 2_500
  await run('location', { code: g.code, token: a.token, ...at(60) })
  now += 2_500
  await run('state', { code: g.code, token: a.token })
  expect(await handOf(g, a)).toEqual(['o'])
})
it('a rival cannot receive, and an offer expires after 60 s', async () => {
  const g = await startedAliff()
  const [a, b] = rivals(g)
  const [card] = await giveCards(g, a, 'o')
  const { qr } = await run('aliffOffer', { code: g.code, token: a.token, cardId: card.id })
  expect(await run('aliffReceive', { code: g.code, token: b.token, qr, ...at(0) })).toMatchObject({ ok: false, reason: 'not-teammate' })
  now += 61_000
  expect(await run('aliffReceive', { code: g.code, token: teammateOf(g, a).token, qr, ...at(0) })).toMatchObject({ ok: false, reason: 'expired' })
})
it('a tag on the receiver mid-handover takes the card being passed', async () => {
  const g = await startedAliff()
  const [a, mate] = teammates(g)
  const rival = rivalOf(g, a)
  const [o] = await giveCards(g, a, 'ot')
  now += 5 * MIN
  const { qr } = await run('aliffOffer', { code: g.code, token: a.token, cardId: o.id })
  await run('aliffReceive', { code: g.code, token: mate.token, qr, ...at(0) })
  now += 2_000
  expect(await run('catch', { code: g.code, token: rival.token, tagQr: tagQr(mate.tag), ...at(0) })).toMatchObject({ ok: true, letter: 'o' })
  expect(await handOf(g, a)).toEqual(['t'])
  expect(await handOf(g, rival)).toEqual(['o'])
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

At settlement, compare each phone's latest fix taken at or after `pass_since`; together means `distanceM ≤ PASS_RADIUS_M + slack` (reuse the GPS slack `atJail` uses). A phone with no fix in that time counts as together. Success: `aliffMove` plus event `aliff-passed`; failure: clear the pass fields with `aliffPatchCard` plus `aliff-pass-failed`. Offers and handovers work in hiding and chasing.

- [ ] **Step 4: Run them to see them pass**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/api/_lib/aliff.ts app/api/_lib/aliff.test.ts app/api/_lib/actions.ts
git commit -m "feat: ALIFF passing between teammates"
```

---

### Task 7: Spares

**Files:**
- Modify: `app/api/_lib/aliff.ts`, `app/api/_lib/actions.ts` (register)
- Test: `app/api/_lib/aliff.test.ts`

**Interfaces:**
- Consumes: `orderStatus` (Task 1), `atJail` (`shared/catch.ts`), `aliffSpend`, `aliffAddCard`.
- Produces action `aliffSwap` `{ code, token, cardIds: [string, string], want: string, lat, lng, accuracy_m }` → `{ ok: true; card: { id: string; letter: string } } | { ok: false; reason: 'not-at-mamak' | 'not-spares' | 'not-needed' | 'try-again' }`

- [ ] **Step 1: Write the failing tests**

```ts
it('two spares become one needed card at the mamak', async () => {
  const g = await startedAliff(6, 'toyol')
  const [a] = teammates(g)
  // toyol needs t o y o l. Holding t y l l l: missing o, o; the two extra l are spares.
  const [t, , , l2, l3] = await giveCards(g, a, 'tylll')
  now += 5 * MIN
  const swap = (cardIds: string[], want: string, where = jailAt(0)) => run('aliffSwap', { code: g.code, token: a.token, cardIds, want, ...where })
  expect(await swap([l2.id, l3.id], 'o', at(400))).toMatchObject({ ok: false, reason: 'not-at-mamak' })
  expect(await swap([t.id, l3.id], 'o')).toMatchObject({ ok: false, reason: 'not-spares' })
  expect(await swap([l2.id, l3.id], 'z')).toMatchObject({ ok: false, reason: 'not-needed' })
  expect(await swap([l2.id, l3.id], 'o')).toMatchObject({ ok: true, card: { letter: 'o' } })
  expect((await handOf(g, a)).sort()).toEqual(['l', 'o', 't', 'y'])
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Spares and missing letters are judged on the whole table's cards (`orderStatus(word, every card held by my table)`), but the two cards must be in my own hand. The new card is added with `holder: me`, `from_station: null`; event `aliff-swapped`.

- [ ] **Step 4: Run them to see them pass**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/api/_lib/aliff.ts app/api/_lib/aliff.test.ts app/api/_lib/actions.ts
git commit -m "feat: ALIFF spares swap at the mamak"
```

---

### Task 8: The order, winning, and switching the rest off

**Files:**
- Modify: `app/api/_lib/aliff.ts`, `app/api/_lib/actions.ts` (register; refuse Core-only actions in ALIFF; `removePlayer` drops cards)
- Test: `app/api/_lib/aliff.test.ts`

**Interfaces:**
- Consumes: `holdPatch`, `rescueProgress`, `rescueSuccessAt(r, now, ORDER_HOLD_MS)`, `RESCUE_RESET_MS` (`shared/penjara.ts`), `atJail`, `JAIL_QR`, `timeoutResult`, Task 2's order RPC methods and `claimAliffEnd`.
- Produces actions:
  - `aliffOrder` `{ code, token, qr, lat, lng, accuracy_m }` → `{ ok: true } | { ok: false; reason: 'not-chasing' | 'not-at-mamak' | 'incomplete' | 'helpers'; near?: number }`
  - `aliffHold` `{ code, token, down, lat?, lng?, accuracy_m? }` → `{ ok: true; heldMs: number; holding: boolean } | { ok: false; reason: 'no-order' | 'paused' }`
  - `settleOrders(ctx: Ctx, game: Game): Promise<void>` and the time-out end, both inside `advanceAliff`

- [ ] **Step 1: Write the failing tests**

```ts
it('a full order held 15 s at the mamak with two teammates near wins the game', async () => {
  const g = await startedAliff(6, 'toyol')
  const [carrier, m1, m2] = tableOf(g, 1)
  await giveCards(g, carrier, 'toyol')
  now += 5 * MIN
  for (const p of [m1, m2]) await run('location', { code: g.code, token: p.token, ...at(5) })
  expect(await run('aliffOrder', { code: g.code, token: carrier.token, qr: JAIL_QR, ...jailAt(0) })).toMatchObject({ ok: true })
  await holdOrder(g, carrier, 15_000) // helper like holdKey: aliffHold down every 1.5 s
  await run('state', { code: g.code, token: carrier.token })
  const game = (await store.gameByCode(g.code))!
  expect(game.aliff!.result).toMatchObject({ table: 1, word: 'toyol', reason: 'order', by: carrier.playerId })
  expect(game.ended_at).not.toBeNull()
})
it('refuses an order with a letter missing, or without two teammates near', async () => {
  // giveCards 'toyl' → reason 'incomplete'; full order with one teammate near → reason 'helpers', near: 1
})
it('a tag on the carrier in the last second ends the order, no win (Review Focus 3)', async () => {
  // as the first test, hold 14 s, a rival tags the carrier, hold 2 s more: result stays null, order gone
})
it('both tables finishing in the same poll give one winner (Review Focus 4)', async () => {
  // two carriers, one per table, each held 15 s, settled by one state call: result.table is 1 or 2, exactly one aliff-won event
})
it('at time out the table with most cards wins; a tie is a draw', async () => {
  // give table 1 three cards, table 2 two; now past lengthMin; state → result { table: 1, reason: 'time' }
})
it('Core-only actions answer 409 in ALIFF (Review Focus 5)', async () => {
  const g = await startedAliff()
  for (const action of ['jailbreak', 'pullReel', 'settle', 'usePowerup', 'pickCard', 'grabPick', 'rescueHold', 'touchGreen', 'dropTupperware', 'wokiJoin'] as const) {
    await rejects(run(action, { code: g.code, token: g.players[0].token }), 409, 'Not in ALIFF')
  }
})
it('a removed player’s cards leave the game (Review Focus 2)', async () => {
  // a holds 'o' mid-handover; the organiser removes a; aliffCards no longer has it and no handover is live
})
```

(Write each commented body in the first test's style. `jailAt(dM)` is `at(dM)` measured from the arena's jail point.)

- [ ] **Step 2: Run them to see them fail**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

`aliffOrder` starts the table's order with `holdSince: now, lastBeat: now` (the scan counts as the thumb going down). `settleOrders` judges each live order: reset once the thumb has been off `RESCUE_RESET_MS`; at `rescueSuccessAt(…, ORDER_HOLD_MS)` re-check that the carrier still holds a complete order, their latest fix is `atJail`, and at least `ORDER_HELPERS` teammates' latest fixes are `atJail`. Then `claimAliffEnd` with `reason: 'order'`, and event `aliff-won` only for the caller whose claim won. A failed re-check ends the order (`aliff-order-ended` with the reason). On a time-out end, count every held card per table and `claimAliffEnd` with `timeoutResult`. Wrap each Core-only action in a guard that loads the game by code and throws `ActionError(409, 'Not in ALIFF')` for an ALIFF game. `removePlayer` calls `aliffDrop` for an ALIFF game. (The spec says a leaver's cards go back to the stations; spending them does the same job, because refills keep every letter of the order on offer.)

- [ ] **Step 4: Run them to see them pass, then the whole suite**

Run: `cd app && npx vitest run api/_lib/aliff.test.ts && npx vitest run && npm run -s typecheck`
Expected: PASS; full suite green.

- [ ] **Step 5: Commit**

```bash
git add app/api/_lib/aliff.ts app/api/_lib/aliff.test.ts app/api/_lib/actions.ts
git commit -m "feat: ALIFF order hold, winning, time out, Core-only actions off"
```

---

### Task 9: What each phone sees

**Files:**
- Create: `app/shared/aliffView.ts`
- Modify: `app/shared/views.ts` (`View.aliff?: AliffView`), `app/api/_lib/actions.ts` (`state`), `app/api/_lib/aliff.ts` (ping reveal in `advanceAliff`)
- Test: `app/shared/aliffView.test.ts`, `app/api/_lib/aliff.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces:
  - ```ts
    interface AliffView {
      word: string
      tables: { meja: number; count: number }[]
      myMeja: number | null
      myCards: { id: string; letter: string }[]
      team: { playerId: string; name: string; cards: { id: string; letter: string }[] }[]
      status: { complete: boolean; missing: Record<string, number>; spareIds: string[] } | null
      kenyangUntil: string | null
      topHolders: { meja: number; playerId: string; name: string; count: number; lat: number; lng: number; at: string }[]
      stations: { n: number; ready: boolean; readyAt: string | null }[]
      orders: { meja: number; by: string; heldMs: number; holding: boolean }[]
      offer: { cardId: string; qr: string; expiresAt: string } | null
      handover: { cardId: string; letter: string; withName: string; endsAt: string } | null
      result: AliffResult | null
    }
    ```
  - `aliffViewFor(i: { game: Game; me: Player; players: Player[]; cards: AliffCard[]; events: GameEvent[]; now: number }): AliffView`
  - each scheduled ping reveal in `advanceAliff` claims the ping (`claimPing`) and adds `aliff-ping` with `{ holders: [{ meja, playerId, count, lat, lng, at }] }`: each table's top holders (ties: all of them) at their latest fix

- [ ] **Step 1: Write the failing tests**

`aliffView.test.ts`:

```ts
it('shows my table every card and who holds it, and rivals only a count', () => {
  const v = aliffViewFor(fixtureTwoTables()) // helper: me on table 1 holding 'o'; a teammate holding 't'; a rival holding 'y', 'l'
  expect(v.team.flatMap((t) => t.cards.map((c) => c.letter)).sort()).toEqual(['o', 't'])
  expect(v.tables).toEqual([{ meja: 1, count: 2 }, { meja: 2, count: 2 }])
  expect(JSON.stringify(v)).not.toContain('"y"')
})
it('never shows what a station holds', () => {
  const v = aliffViewFor(fixtureTwoTables())
  expect(v.stations.every((s) => !('letter' in s))).toBe(true)
})
it('shows the top holders from the latest ping', () => {
  // two aliff-ping events: the view shows only the later one's holders
})
it('the organiser sees every table count and no hand', () => {
  // me = the 'host' stand-in: myMeja null, myCards [], team []
})
```

`aliff.test.ts`: after a ping's reveal time passes, a `state` call adds one `aliff-ping` event, and a second `state` call doesn't add another.

- [ ] **Step 2: Run them to see them fail**

Run: `cd app && npx vitest run shared/aliffView.test.ts api/_lib/aliff.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

`state` adds `aliff: aliffViewFor(…)` to the view for an ALIFF game (cards from `store.aliffCards`). The offer QR is built with `aliffPassQr(card.offer_code)` and only shown to the card's holder; the handover only to its two players.

- [ ] **Step 4: Run them to see them pass, then the whole suite**

Run: `cd app && npx vitest run && npm run -s typecheck`
Expected: full suite green; no type errors.

- [ ] **Step 5: Commit**

```bash
git add app/shared/aliffView.ts app/shared/aliffView.test.ts app/shared/views.ts app/api/_lib/actions.ts app/api/_lib/aliff.ts app/api/_lib/aliff.test.ts
git commit -m "feat: ALIFF view: hands, table counts, top holders, orders"
```
