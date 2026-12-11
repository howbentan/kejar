# Legendaries round 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Settle from anywhere (with a marshal alert and the sticker pop), the Super Ring float-and-zoom intro plus the bitten-ring house arrest screen, and the "paint your mum green" Mak Kau Hijau challenge.

**Architecture:** Settle changes in three places: the server rule (`judgeSettle`, the `settle` action), the view (`View['settle']`), and the screens, where the hand card's button replaces the Penjara scan panel. The marshal alert is a new `AlertKind` built from the existing `settled` event. Super Ring and Mak Kau Hijau are client-only: a new intro overlay keyed on `me.caught_at`, a restyled `HouseArrest`, and a paint canvas inside `HijauTakeover` that calls the existing `onTap` once coverage reaches 75%.

**Tech Stack:** React + TypeScript (Vite), motion/react, vitest + testing-library, maplibre (`GameMap`). All paths are relative to `app/`.

**Spec:** `docs/superpowers/specs/2026-12-11-legendaries-round-2-design.md`

## Global Constraints

- Copy is lowercase hand-font where the mockups show it, minimal, centred, and fits one 390×844 screen without scrolling.
- Colours: Dato `#FFD60A`; Super Ring sticker orange `#F5A524`, crumbs `#D9790F`; packet purple `#5B2EB8`, highlight `#8457F0`; Hijau green `#2E9E5B` / `#3FA86B`; the unpainted mak cik `#ECE8DF`.
- Kejar never see the Settle holder's name or the card's name; marshals see the holder's name.
- Mak Kau Hijau safe point: **75%** painted. The 20 s window, the deadline, the miss → Penjara rule, and the Penjara lock are unchanged.
- House arrest radius stays `ARREST_RADIUS_M` (26 m); the ring's eaten fraction = `1 - left / ARREST_MS`.
- Reduced motion skips the intro and the pops' motion (`useReducedMotion`), as the existing pops do.
- Once-per-moment overlays use `shouldPlay(key, at, view.now, sessionStorage)` from `src/game/moments.ts`.
- Typechecks `npx tsc -p tsconfig.app.json --noEmit` and `npx tsc -p tsconfig.node.json --noEmit`, plus `npx vitest run`, must stay clean.
- Commit footer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Add specific files only; never `git add app`.

## Review Focus

1. **Settle while the holder is under Super Ring house arrest, or frozen by Cheese Ais:** the spec says "wherever they are"; Settle should work (house arrest isn't Penjara). Test in Task 1.
2. **Two Settles at once from two phones** (a double tap, a retry after a slow answer): the second must not free anyone twice or spend a second card. `markUsed` already guards this; test in Task 1.
3. **A paint challenge that gets paused mid-paint, then resumed:** the paint so far stays, and the deadline holds still, as today. Test in Task 7.
4. **The paint coverage reaching 75% while the `onTap` call fails** (no signal): it retries quietly like today's tap, and the grid doesn't reset. Test in Task 7.
5. **The house arrest intro on a reload mid-intro, and a second Super Ring catch later in the same game:** it plays once per catch, and again for a new catch. Test in Task 5.

---

### Task 1: Settle from anywhere (server rule and view)

**Files:**
- Modify: `shared/catch.ts` (`judgeSettle`, `SettleJudgement`)
- Modify: `api/_lib/actions.ts:1789-1824` (`settle`)
- Modify: `shared/views.ts:233` (the `settle` type), `shared/views.ts:748-756` (`settleFor`)
- Test: `shared/catch.test.ts`, `api/_lib/actions.test.ts`, `shared/views.test.ts`

**Interfaces:**
- Produces: `judgeSettle(i: { phase: Phase; holder: Player; holdsDato: boolean; players: Player[]; now: number; lockedMs?: number }): SettleJudgement`, with reasons `'not-chasing' | 'not-runner' | 'no-dato' | 'penjara-locked' | 'nobody-jailed'`.
- Produces: `View['settle']: { inside: number } | null`, set for any runner (jailed or not) who holds an unused, untaken, undealt Dato Seri while chasing and not paused; `inside` = jailed, unremoved runners.
- Produces: the `settled` event's `data.who: string` (the holder's name), next to the existing `freed` count.
- Produces: the `settle` action takes `{ code, token }` only. No `qr`, no location.

- [ ] **Step 1: Write the failing tests** in `shared/catch.test.ts`:
  - `judgeSettle frees every jailed runner when the holder is free`: holder not jailed, two jailed runners → `{ ok: true, freedIds: [a, b] }`; the holder is not in `freedIds`.
  - `judgeSettle frees the holder too when they are jailed`: `freedIds[0] === holder.id`.
  - `judgeSettle refuses when nobody is in Penjara`: → `{ ok: false, reason: 'nobody-jailed' }`.
  - `judgeSettle skips removed players`: a jailed runner with `removed_at` set isn't in `freedIds`.
  - `judgeSettle refuses a chaser`: `reason: 'not-runner'`.
  - `judgeSettle still refuses when Penjara is locked`: `lockedMs: 5000` → `reason: 'penjara-locked'`.
- [ ] **Step 2: Run** `npx vitest run shared/catch.test.ts`. Expected: the new tests FAIL. The old jail-distance tests fail too; delete those, since the rule is gone.
- [ ] **Step 3: Implement `judgeSettle`** with the signature above. It no longer takes `holderPos`/`jail` and doesn't call `atJail`. Freed runners are listed with the holder first when the holder is jailed.
- [ ] **Step 4: Write the failing action tests** in `api/_lib/actions.test.ts`, using the existing harness:
  - `settle works for a free holder away from Penjara`: no `qr`, no lat/lng → ok; both jailed runners are freed; the card is used; the `settled` event has `data.who === holder.name` and `data.freed === 2`.
  - `settle keeps Dato Seri when nobody is jailed`: → `{ ok: false, reason: 'nobody-jailed' }`, and the card's `used_at` stays null.
  - `settle works under house arrest`: the holder is mid house arrest → ok (Review Focus 1).
  - `a second settle spends nothing`: call it twice in a row → the second returns `already-used` or `no-dato`; the freed runners' `freed_at` is set once (Review Focus 2).
  - `settle still refuses during PKP` and `while paused`: the existing reasons, and the card is kept.
- [ ] **Step 5: Run** `npx vitest run api/_lib/actions.test.ts -t settle`. Expected: FAIL.
- [ ] **Step 6: Implement** in `settle`: drop the `JAIL_QR` check and `recordScanLocation`; call the new `judgeSettle` without `holderPos`/`jail`; add `who: me.name` to the event data.
- [ ] **Step 7: Write the failing view tests** in `shared/views.test.ts`:
  - `settle shows for a free holder with the Penjara count`: a free runner holds Dato, and 2 are jailed → `view.settle` deep-equals `{ inside: 2 }`.
  - `settle is null while paused, for chasers, and once the card is used`.
  - `the settled feed line has no name`: the feed text for a Kejar is `Something legendary freed 2 Dikejar!`, with no `data.who` in it.
- [ ] **Step 8: Implement** the `settle` type and `settleFor` as above.
- [ ] **Step 9: Run** `npx vitest run shared api && npx tsc -p tsconfig.node.json --noEmit`. Expected: PASS. Typecheck errors in `src/game/SettlePanel.tsx` are expected until Task 3; if the app typecheck is run, note them and don't fix them here.
- [ ] **Step 10: Commit** `feat: Settle from anywhere (server rule, view, event names the holder)`.

### Task 2: Marshal alert for Settle

**Files:**
- Modify: `shared/alerts.ts` (`AlertKind`, `toAlert`)
- Modify: `src/game/MarshalTools.tsx:105-112` (buzz)
- Test: `shared/alerts.test.ts`, `src/game/MarshalTools.test.tsx`

**Interfaces:**
- Consumes: the `settled` event with `data.who` and `data.freed` (Task 1).
- Produces: `AlertKind` gains `'settled'`; its text is exactly `Dato Seri! {who} settled: {n} Dikejar freed.`

- [ ] **Step 1: Write the failing tests:**
  - `alertsFrom turns a settled event into a marshal alert`: `{ type: 'settled', data: { who: 'Aina', freed: 3 } }` → `kind: 'settled'`, `text: 'Dato Seri! Aina settled: 3 Dikejar freed.'`, `handled: false`.
  - `alertsFrom reads 1 Dikejar for one freed`: the text ends `1 Dikejar freed.`
  - In `MarshalTools.test.tsx`: `buzzes once when a settled alert arrives`: re-render with one more open `settled` alert → `navigator.vibrate` is called once with `[120, 60, 120]`; the next re-render with no new alert → not called again.
- [ ] **Step 2: Run** `npx vitest run shared/alerts.test.ts src/game/MarshalTools.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** a `case 'settled'` in `toAlert`, and in `MarshalTools` a second counter (the same pattern as `lastSos`) for open `settled` alerts, buzzing `[120, 60, 120]` on an increase.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: marshals get a Dato Seri Settle alert`.

### Task 3: Settle button on the Dato Seri card; the Penjara scan panel goes

**Files:**
- Create: `src/game/LegendPop.tsx` (moved out of `src/game/PowerUpHand.tsx:357-414`)
- Modify: `src/game/PowerUpHand.tsx` (import `LegendPop`; pass the settle props)
- Modify: `src/screens/Jail.tsx:74-77` (replace `Settle`/`SettlePanel` with a Dato Seri slot that opens `LegendPop`)
- Delete: `src/game/SettlePanel.tsx`
- Test: `src/game/LegendPop.test.tsx` (new), `src/game/PowerUpHand.test.tsx`, `src/screens/Jail.test.tsx`

**Interfaces:**
- Consumes: `View['settle']: { inside: number } | null`; the `settle` action `{ code, token }` → `{ ok: true; freedIds: string[] } | { ok: false; reason: string; lockedMs?: number }` (Task 1).
- Produces: `LegendPop({ kind, onClose, settle }: { kind: 'dato' | 'ring'; onClose: () => void; settle?: { code: string; meId: string; inside: number; onFreedSelf?: () => void } })`.
- `LEGEND_STEPS.dato` becomes `['tap settle', 'everyone in penjara walks free']`. Two steps; the list renders whatever length it's given.

- [ ] **Step 1: Write the failing tests** in `src/game/LegendPop.test.tsx`, mocking `call` from `./api`:
  - `settle now is enabled when someone is inside`: `inside: 2` → button `settle now` is enabled.
  - `settle now is dark with nobody inside`: `inside: 0` → the button is disabled and reads `nobody in penjara`.
  - `tapping settle now calls settle with no qr or location`: `call` is called with `('settle', { code, token })` exactly.
  - `a free holder sees how many walked free`: the response `freedIds: ['a','b']`, with `meId` not among them → status text `Settled! 2 Dikejar freed.`
  - `a jailed holder fires onFreedSelf`: `meId` is in `freedIds` → `onFreedSelf` is called once.
  - `refusals read in words`: `nobody-jailed` → `Nobody in Penjara`; `penjara-locked` → `penjaraLockedLine(lockedMs)`; `penjara-closed` → `Penjara is closed (PKP)`; `paused` → `Game is paused`.
  - `super ring has no button`: `kind: 'ring'` → no button except Close.
- [ ] **Step 2: Run** `npx vitest run src/game/LegendPop.test.tsx`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `LegendPop.tsx`. It is the existing `LegendPop` markup, plus the settle button and its result/error text under the steps. The button buzzes `[60, 40, 300]` on success, like the old panel.
- [ ] **Step 4: Wire it up.**
  - `PowerUpHand`'s `CardPop` passes `settle` when `u.kind === 'dato' && view.settle`.
  - `Jail.tsx`, when `view.settle` is set, shows a tappable Dato Seri slot (the `SlotFx` + `Sticker kind="dato"` slot markup from `PowerUpHand.tsx:213-230`, with the label `tap to settle`) that opens `LegendPop` with `onFreedSelf={onSettled}`.
  - Delete `SettlePanel.tsx` and its imports.
  - Update `Jail.test.tsx` cases that scanned the Penjara code to Settle so they tap the slot, then `settle now`.
- [ ] **Step 5: Run** `npx vitest run src && npx tsc -p tsconfig.app.json --noEmit`. Expected: PASS, with nothing left referencing `SettlePanel`.
- [ ] **Step 6: Commit** `feat: settle now from the Dato Seri card, anywhere; Penjara scan panel removed`.

### Task 4: Dato Seri sticker in the Settle pop

**Files:**
- Modify: `src/game/rescue/JailbreakPop.tsx` (the `settle` branch)
- Modify: the stylesheet that holds `.jb-` rules (find it with `grep -rn "\.jb-token" src/styles`)
- Test: `src/game/rescue/JailbreakPop.test.tsx`

**Interfaces:**
- Consumes: `Sticker` from `src/game/Sticker.tsx` (`kind="dato"`).

- [ ] **Step 1: Write the failing tests:**
  - `settle pop shows the Dato Seri sticker and its rays`: `kind="settle"` renders `.jb-dato` with an svg inside, plus `.jb-rays`.
  - `rescue pop has no Dato Seri sticker`: `kind="rescue"` → no `.jb-dato`.
  - `reduced motion still shows the sticker, sat as the seal`: with reduced motion mocked, `.jb-dato` has class `jb-dato-seal`.
- [ ] **Step 2: Run** `npx vitest run src/game/rescue/JailbreakPop.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** to match the Settle2 mockup's timing (`--t` = 1):
  - The sticker (120 px) drops in above the gate at 0 s and bobs, with yellow dashed rays and a glow behind it.
  - At about 1.7 s it flicks toward the stamp and lands on the stamp's top-right corner at scale 0.6, rotated 14°.
  - The card now twists **down** from the sticker to the padlock (`kp-twist-down` in the mockup), not up from the bottom.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Dato Seri sticker throws the card and seals the settled! stamp`.

### Task 5: Super Ring float-and-zoom intro

**Files:**
- Create: `src/game/rescue/RingIntro.tsx`
- Modify: `src/screens/GameScreen.tsx` (mount it above `HouseArrest`, as `useSettlePop` is mounted)
- Modify: styles, next to the `.rp-` rules
- Test: `src/game/rescue/RingIntro.test.tsx`

**Interfaces:**
- Produces: `RING_INTRO_MS = 2_500`; `useRingIntro(view: View | null): { show: boolean; done: () => void }`, true once per `view.me.caught_at` while `view.arrest` is non-null (`shouldPlay('ring-intro', view.me.caught_at, view.now, sessionStorage)`); `default function RingIntro({ onDone }: { onDone: () => void })`.

- [ ] **Step 1: Write the failing tests:**
  - `plays once when house arrest starts`: a view with `arrest` and a fresh `caught_at` → `show` is true; after `done()`, re-rendering the same view → false.
  - `plays again for a later catch`: a new `caught_at` → true (Review Focus 5).
  - `does not replay after a reload`: render it, unmount, then a new hook instance with the same `sessionStorage` → false (Review Focus 5).
  - `does not play without house arrest`: `arrest: null` → false.
  - `ends on its own and on a tap`: fake timers; `onDone` fires at `RING_INTRO_MS`; clicking fires it early.
  - `reduced motion skips it`: with reduced motion mocked, `onDone` fires immediately on mount.
- [ ] **Step 2: Run** `npx vitest run src/game/rescue/RingIntro.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement**, following the R17 mockup:
  - The dimmed screen; the `Sticker kind="ring"` packet (200 px) floats up and bobs.
  - Then it zooms (scale about 5.5) about the packet's big ring, so the ring centre lands at the screen centre.
  - The ring hole widens; the overlay fades as the house arrest screen shows beneath.
  - The overlay is `role="status"` with `aria-label="Super Ring! House arrest."`
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Super Ring intro, the packet floats and zooms into the ring`.

### Task 6: House arrest screen, comic timer and bitten ring

**Files:**
- Create: `src/game/BittenRing.tsx`
- Modify: `src/screens/HouseArrest.tsx:63-90` (the counting state only; "Open Kejar…" and "Finding you" keep their logic)
- Modify: styles (`.arrest-*`)
- Test: `src/game/BittenRing.test.tsx`, `src/screens/HouseArrest.test.tsx`

**Interfaces:**
- Produces: `bites(eaten: number): { cx: number; cy: number; r: number }[]`, the bite circles for an eaten fraction 0..1 clockwise from 12 o'clock, on a 300×300 viewBox centred at (150,150), ring band radius 142.5, bite radius 30, one bite every 9°. Also `default function BittenRing({ eaten, nearAngle }: { eaten: number; nearAngle: number | null })`, where `nearAngle` is the bearing in degrees from the centre to the player, for the red glow, or null.

- [ ] **Step 1: Write the failing tests:**
  - `bites is empty at 0 and covers the whole ring at 1`: `bites(0).length === 0`; `bites(1).length === 40`.
  - `bites start at 12 o'clock and go clockwise`: `bites(0.1)[0]` has `cx ≈ 150`, `cy < 150`; the next bite has a larger `cx`.
  - `bites clamps outside 0..1`: `bites(-1)` → `[]`; `bites(2).length === 40`.
  - In `HouseArrest.test.tsx`: `shows the time in the comic panel`: the `role="timer"` text is `2:06` inside `.arrest-comic`, and the old `.arrest-ring` is gone.
  - `the ring is eaten by the time used`: with `endsAt - now = ARREST_MS / 2`, `.bitten-ring` has `data-eaten="0.500"`.
  - `keeps the edge distance and the rule`: the texts `6 m to the edge` and `step out or lose gps = penjara`.
- [ ] **Step 2: Run** `npx vitest run src/game/BittenRing.test.tsx src/screens/HouseArrest.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement**, following R18:
  - **Comic panel:** orange `#F5A524`, a purple `#5B2EB8` "house arrest" tag, the purple strip, the white squiggle, the yellow blob and crumbs. The digits are 58px white, with a 4px black text-stroke and a purple shadow.
  - **Map:** a 300×300 box clipped to a circle of radius 120 (`clip-path: circle(120px)`), holding `GameMap` with `circle={{ ...center, radiusM: ARREST_RADIUS_M }}` and `height={300}`.
  - **Ring:** `BittenRing` on top. A cheese band (stroke 45, sticker orange, black outline), masked by the bites, with crumbs in the gap and a red arc of about 40° centred on `nearAngle`.
  - **Below:** the existing edge text and the rule. Drop `arrest-line`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: house arrest as a bitten cheese ring around the live map`.

### Task 7: Paint your mum green

**Files:**
- Create: `shared/paint.ts`
- Create: `src/game/PaintMakCik.tsx`
- Modify: `src/game/HijauTakeover.tsx:134-165` (the showing state; keep `send`, the retry, and the safe state)
- Modify: styles (`.hijau-*`)
- Test: `shared/paint.test.ts`, `src/game/PaintMakCik.test.tsx`, `src/game/HijauTakeover.test.tsx`

**Interfaces:**
- Produces, in `shared/paint.ts`:
  - `SAFE_COVERAGE = 0.75`
  - `type PaintGrid = { size: number; inside: Uint8Array; painted: Uint8Array }`
  - `makeGrid(size: number, inside: (x: number, y: number) => boolean): PaintGrid`, where x, y are cell centres in 0..1
  - `paintSegment(g: PaintGrid, a: { x: number; y: number }, b: { x: number; y: number }, radius: number): void`, in 0..1 units; it marks inside cells within `radius` of the segment
  - `coverage(g: PaintGrid): number`, the painted share of inside cells, 0..1
- Produces: `PaintMakCik({ disabled, onSafe }: { disabled: boolean; onSafe: () => void })`. It draws the white mak cik (the `ART.hijau` sticker with every non-black fill set to `#ECE8DF`, the blush and the raised finger removed), clips green strokes to her shape, shows the bar with its line at 75%, and calls `onSafe` once when `coverage >= SAFE_COVERAGE`.

- [ ] **Step 1: Write the failing tests** in `shared/paint.test.ts`:
  - `a fresh grid has no coverage`: `coverage(makeGrid(24, () => true)) === 0`.
  - `painting outside the shape counts for nothing`: with a left-half-only shape, a stroke along `x = 0.9` → coverage 0.
  - `a stroke across the middle covers a band`: a full shape, a segment (0,0.5)→(1,0.5) with radius 0.1 → coverage between 0.15 and 0.25.
  - `zig-zags reach 75%`: six horizontal strokes at radius 0.1 → `coverage >= SAFE_COVERAGE`.
  - `painting the same place twice adds nothing`.
- [ ] **Step 2: Run** `npx vitest run shared/paint.test.ts`. Expected: FAIL. **Step 3: Implement** `shared/paint.ts`. **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Write the failing component tests** in `src/game/PaintMakCik.test.tsx`, driving pointer events over the svg's bounding box, mocked:
  - `scribbling over her fills the bar and calls onSafe once`: pointer down, then moves across six rows, then up → `onSafe` called exactly once, and the bar's `aria-valuenow >= 75`.
  - `a light scribble isn't enough`: one row → `onSafe` not called.
  - `disabled ignores touches`: `disabled` → no paint, no call.
  - `the hint hand hides on first touch`: `.paint-hint` is present before pointer down and gone after.
  - `screen-reader fallback`: a button labelled `Paint her green` (visually hidden, `.sr-only`) needs a 1.5 s press. Fake timers: pointerdown, then advance 1500 → `onSafe`; releasing at 1000 → no call.
- [ ] **Step 6: Run** `npx vitest run src/game/PaintMakCik.test.tsx`. Expected: FAIL. **Step 7: Implement** `PaintMakCik`, using a 24-cell grid built from her clip shapes (`isPointInFill` on the clip paths, or a precomputed mask) and a stroke radius of 0.09. **Step 8: Run** it. Expected: PASS.
- [ ] **Step 9: Update `HijauTakeover`.** The showing state renders: the title `mak kau hijau!`, then `paint her green!`, then `<PaintMakCik disabled={sending || answeredRun === run.claimedAt || left === 0} onSafe={send} />`, then the clock, `safe at the line`, and `miss it = penjara`. Remove the tap button, the splat and the leaves. Keep the vibrate-on-show; move focus to the takeover heading. Update the tests in `HijauTakeover.test.tsx`:
  - `paint reaching the line sends the tap`: drive paint to 75% → `onTap` called once.
  - `a failed send retries without wiping the paint`: `onTap` rejects once, then resolves → called twice, and the bar never drops (Review Focus 4).
  - `pause keeps the paint`: re-render with `view.paused` → the bar's `aria-valuenow` is unchanged and the clock is held (Review Focus 3).
  - The safe state test is unchanged.
- [ ] **Step 10: Run** `npx vitest run src/game shared && npx tsc -p tsconfig.app.json --noEmit`. Expected: PASS.
- [ ] **Step 11: Commit** `feat: Mak Kau Hijau becomes paint your mum green`.

### Task 8: Browser check and full suite

- [ ] **Step 1:** Run `npx vitest run`, then both typechecks. Expected: all green.
- [ ] **Step 2:** On the local test server (`kejar-local-test`), check at 390×844, using the throwaway `mockups/check/legend.html` page (add `show=` cases for `settle`, `ringintro`, `arrest`, `paint`), freezing animations at the key frames:
  - the Settle pop, with the sticker landing on the stamp;
  - the ring intro, with the zoom landing on the ring's centre;
  - house arrest at 0%, 50% and 90% eaten;
  - the paint screen at the start, mid-way and safe.
  - The map tiles don't load locally, so check that the ring sits over the clipped map box, and note that the 26 m edge alignment needs a real deploy.
- [ ] **Step 3:** Reset the viewport to the desktop preset. Commit nothing from `mockups/`.
