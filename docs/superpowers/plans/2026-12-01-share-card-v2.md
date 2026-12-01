# Share Card v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each player's card shows who they played as, the badge they earned (if any), three numbers in a comic score, 3D power-up standees on a bigger park, and a footer that only appears on the saved or shared image. The share screen is full screen with icon buttons.

**Architecture:** The existing pipeline stays:
- The server's `shareCardData` gains `badge`, `cards` and `outAtMs`.
- `cardLayout` turns the data into who / badge / score / footer.
- `draw.ts` paints the new top, score and standees on the 1080 × 1920 canvas.
- New badge doodles live in `badgeArt.ts`.
- `ShareCard.tsx` draws the image twice, once without the footer for the screen and once with it for sharing.

**Tech Stack:** React 19, TypeScript, canvas 2D, MapLibre (offscreen map), vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-01-share-card-v2-design.md`. The mockup is `app/mockups/share-card-v2/main.tsx` + `card.css` (not committed; the artifact "Kejar Share Card" shows it).

**Depends on:** `docs/superpowers/plans/2026-12-01-pontianak-settle-grab.md` Task 1 (`ART.bomoh` is the pontianak) and Task 3 (Settle has no targets). Run that plan first.

## Global Constraints

- **Every word on the card is lowercase Kejar Hand.** Symbols (`#`, `·`, `/`, `@`) may fall back to Geist.
- **Colours:**
  - Dikejar is volt ink (`#C6FF3D`) on black (`#0A0A0B`).
  - Kejar is the inverse: black ink on volt. No white or red Kejar.
  - Badge label: `#FFD60A` with a 3 px `#0A0A0B` outline, a white rim and a hard black shadow, turned −3°. Its title stays on one line.
- **Badges.** Each player gets at most one: the first that fits, in the spec's order. Disqualified players get none, and the copy is exact.
  - Dikejar: `hang hebat`, `power kaw kaw`, `tak kena langsung`, `general adnan`, `hero penjara`, `lepas lokap`, `paus juta ringgit`, `skill issue`.
  - Kejar: `pemburu hebat`, `raja kejar`, `hihihi`, `mak aku hijau`, `tangkap pertama`, `shade sedih`.
  - The detail lines are in the spec's tables.
- **Numbers:**
  - Dikejar, never caught: `survived` · check-ins · `cards`.
  - Dikejar, caught: `caught at` · `freed` · check-ins.
  - Disqualified Dikejar: the caught row with `out at`.
  - Kejar: `catches` · `walked` (km, 1 decimal) · `cards`.
- **Footer** (park name; `@play.` in white plus `kejar` in volt): only on the saved or shared image, never on screen in the app. There's no Kejar logo bottom-left.
- **Share screen buttons:** a red (`#E63946`) round ✕, ⬇ `save`, and a volt `share` with an icon.

## Review Focus

1. **A player with no badge:** no badge, no label, and the wordmark drawn larger. The card still looks finished.
2. **A disqualified Dikejar:** no badge, and the `out at` row uses the disqualification time.
3. **Tied catches:** every tied Kejar gets `raja kejar`, and the count matches the burst. Super Ring catches count.
4. **An undone first catch or first out** passes `tangkap pertama` or `skill issue` to the next real one.
5. **Saving or sharing from the app** gives an image *with* the footer, while the screen never shows it.

---

### Task 1: The server works out the badge

**Files:**
- Modify:
  - `app/shared/shareCard.ts` (`ShareCardData`, `shareCardData`)
  - `app/api/_lib/actions.ts:1161-1176` (load every Kejar's track)
- Test: `app/shared/shareCard.test.ts`, `app/api/_lib/actions.test.ts` (shareCard block)

**Interfaces:**
- Produces:
  - `type BadgeId = 'hebat' | 'kawkaw' | 'untouchable' | 'adnan' | 'hero' | 'lokap' | 'paus' | 'skill' | 'bounty' | 'raja' | 'hihihi' | 'makaku' | 'opener' | 'shade'`
  - `ShareCardData` gains:
    - `badge: { id: BadgeId; detail: string } | null`
    - `cards: number`
    - `outAtMs: number | null` (disqualification time from chase start, else null)
  - `shareCardData` input gains `chaserTracks: Record<string, Position[]>` (every chaser's fixes, the requester's included).

- [ ] **Step 1: Write failing tests** in `shareCard.test.ts`, one `it` per badge rule, built on the existing game fixtures:
  - `hebat`: the wanted runner at the whistle, bounty never caught.
  - `kawkaw`: a `settled` event with `actor_id` = me.
  - `untouchable`: never out, not disqualified.
  - `adnan`: a Kejar win with every Dikejar out, and I was out last.
  - `hero`: a `jailbreak` event with `actor_id` = me. The detail is `freed everyone in penjara · N`.
  - `lokap`: `freed_once`, and no out after `freed_at`.
  - `paus`: I claimed the ring stash.
  - `skill`: I was the first out.
  - `bounty`: my catch, or my ring-locked catch, claimed the bounty. An auto-jail bounty gives nobody this badge.
  - `raja`: ties go to both, and ring catches count.
  - `hihihi`: I claimed the bomoh stash.
  - `makaku`: I claimed the hijau stash.
  - `opener`: the earliest catch of the game.
  - `shade`: the most walked of any Kejar, and at least 1000 m.

  Plus:
  - The order test: a player who both Settled and was freed gets `kawkaw`.
  - Review Focus 2: disqualified means `badge: null` and `outAtMs` is set.
  - Review Focus 3: tied `raja`.
  - Review Focus 4: an undone first catch passes `opener`.
  - `cards` equals `powers.length`.
- [ ] **Step 2: Run** `npx vitest run shared/shareCard.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** in `shareCard.ts`.
  - **Outs:** reuse the existing outs list (catches and auto-jails, not undone).
  - **Ties:** order by event time, then event id.
  - **Claims:** legendary claims come from the stash `claimedBy` fields on the game.
  - **Order:** check badges in the spec's order, one list per side.
  - **Copy:** the detail strings are exact from the spec.
  - **In `actions.ts`:** load `playerPositions` for every chaser over the chase and pass `chaserTracks`. Only the badge leaves the server, never another player's track.
- [ ] **Step 4: Run** `npx vitest run shared/shareCard.test.ts api/_lib/actions.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: share card badge worked out on the server`.

### Task 2: The layout: who, badge, score, footer

**Files:**
- Modify: `app/src/game/shareCard/layout.ts`
- Test: `app/src/game/shareCard/layout.test.ts`

**Interfaces:**
- Consumes: `ShareCardData` from Task 1.
- Produces: `CardLayout` loses `caption`, `big`, `line` and `panel`, and gains:
  - `who: { side: 'runner' | 'chaser'; tag: string | null; name: string }`, where `name` is lowercased.
  - `badge: { id: BadgeId; title: string; detail: string } | null`
  - `score: { hero: [value: string, label: string]; tags: [string, string][] }`, with exactly 2 tags.
  - `footer: { park: string; handle: { lead: '@play.'; brand: 'kejar' } }`
  - `chips`, `stickers`, `route` and `endgame` stay as they are.

- [ ] **Step 1: Write failing tests:**
  - One test per row of the numbers table:
    - survived: `['15:00','survived']`, tags `['6/6','check-ins']`, `['3','cards']`.
    - caught: `['6:36','caught at']`, `['2','freed']`, `['3/3','check-ins']`.
    - Kejar: `['4','catches']`, `['3.2 km','walked']`, `['4','cards']`.
    - Disqualified: `['9:12','out at']`.
  - Badge titles map from the ids, with the exact copy.
  - Every string in the layout equals its lowercase form.
  - `footer.handle` is `{ lead: '@play.', brand: 'kejar' }`.
  - `badge` is null when the data's badge is null.
- [ ] **Step 2: Run** `npx vitest run src/game/shareCard/layout.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Put a `BADGE_TITLE: Record<BadgeId, string>` here.
- [ ] **Step 4: Run** the test. Expected: PASS. `npx tsc -b` will flag `draw.ts` until Task 4; that's allowed only if Task 4 lands in the same run.
- [ ] **Step 5: Commit** `feat: share card layout for who, badge, score and footer`.

### Task 3: Badge doodles

**Files:**
- Create: `app/src/game/shareCard/badgeArt.ts`
- Test: `app/src/game/shareCard/badgeArt.test.ts`

**Interfaces:**
- Produces: `badgeSvg(id: BadgeId, size: number): string`, a full `<svg>` string with the stickers' wobble and white-edge filters, ready for `loadSvgImage`.

- [ ] **Step 1: Write the failing test:**
  - Every `BadgeId` gives a string that starts with `<svg` and contains its key colour:
    - `kawkaw` `#3D7BF0` (the Settle card blue)
    - `paus` `#F5A524` packet with `#7A45E0` rings
    - `hihihi` `#1E1E24`
    - `makaku` `#7BCB4F`
    - `bounty` contains two clipped halves (`clip-path` twice)
  - Ids never share markup, except `hebat`, which reuses the Hang Hebat endgame logo.
- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement.** Port each mockup motif from `main.tsx` (`MOTIF.*`, `Torn`, `RING_SWAPPED`, `SettleDoodle`'s inner markup) into the strings.
  - `bounty` is two copies of the Hang Hebat logo clipped along the `TEAR` points and moved apart.
  - `hihihi` is `ART.bomoh` plus the "hi" marks.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `feat: share card badge doodles`.

### Task 4: Paint the new card

**Files:**
- Modify: `app/src/game/shareCard/draw.ts`
- Test: `app/src/game/shareCard/draw.test.ts` (new; a fake 2D context that records `fillText` and `drawImage` calls)

**Interfaces:**
- Consumes: Task 2's `CardLayout` and Task 3's `badgeSvg`.
- Produces: `drawCard(canvas, layout, base, arena, opts: { footer: boolean }): Promise<void>`.

- [ ] **Step 1: Write failing tests** with the recording context:
  - `footer: false` draws no `@play.` text.
  - `footer: true` draws `@play.` in `#F5F5F3` and `kejar` in `#C6FF3D`.
  - The badge's title is drawn when `layout.badge` is set. With `badge: null`, no badge image is drawn (Review Focus 1).
  - A Kejar layout fills the panel with `#C6FF3D` and draws the burst in `#0A0A0B`. A Dikejar layout does the reverse.
- [ ] **Step 2: Run** `npx vitest run src/game/shareCard`. Expected: FAIL.
- [ ] **Step 3: Implement**, following the mockup's CSS times 3:
  - **The panel:**
    - turned −2°, with halftone (the existing `halftone()`)
    - "you played as"
    - the wordmark: each `/home/letter-*.png` drawn and tinted with `source-in`, plus the j path stroked at 36/900 of the width, and "di" in front for Dikejar
    - the tag pill and the name
    - the wordmark is smaller when there's a badge
  - **The badge:** about 396 px, top-right, turned 7°, with its label.
  - **The score:**
    - a 28-point burst, turned −5°, with a hard shadow
    - two tags turned ±2°, side colours as in Global Constraints
    - values longer than 4 characters drop a size
  - **Kejar's route:** a thick volt line with a dark edge.
  - **Standees:** for each sticker on the map:
    - its rarity-coloured puck (4 stacked ellipses) and shadow
    - a shaded pole
    - the sticker drawn 6 times, offset 4 px back each and darkened, then the face on top
  - **The footer** only when `opts.footer`. Remove the Kejar logo.
- [ ] **Step 4: Run** `npx vitest run src/game/shareCard`, `npx tsc -b` and `npm run build`. Expected: PASS, clean.
- [ ] **Step 5: Commit** `feat: paint share card v2`.

### Task 5: A bigger park with nothing above it

**Files:**
- Modify: `app/src/game/shareCard/base.ts` (`cardLayers`, the fit padding, `AREA`)
- Test: `app/src/game/shareCard/base.test.ts`

- [ ] **Step 1: Write failing tests:**
  - `cardLayers` sets a filter on `buildings-3d` that hides buildings beyond the play area's far edge. Assert `setFilter('buildings-3d', …)` is called with a `within` expression.
  - `AREA` puts the map between the score and the power-up row: top ≥ 0.40 × height, bottom ≤ 0.82 × height.
  - The fallback board's projection makes the play area span at least 90% of the card width.
- [ ] **Step 2: Run** `npx vitest run src/game/shareCard/base.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The `within` polygon is the play area's bounding box, extended to the card's near side and both sides, and cut at the area's far edge.
  - Fit padding: left and right 2%. The top and bottom match the new `AREA`.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `feat: share card park fills the width, nothing stands above it`.

### Task 6: The full-screen share screen

**Files:**
- Modify: `app/src/game/shareCard/ShareCard.tsx`, `app/src/styles/tokens.css` (share preview styles)
- Test: `app/src/game/shareCard/ShareCard.test.tsx`

- [ ] **Step 1: Write failing tests** (mock `drawCard`):
  - The preview draws once with `{ footer: false }` for the screen.
  - Pressing `share` or `save` draws with `{ footer: true }` and shares or downloads that image (Review Focus 5).
  - The buttons are a ✕ (`aria-label="close"`, class `close`), `save` and `share`, each with an `svg` icon.
  - There's no text `share to story`.
- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The card image fills the width from the top, with a black background to the edges.
  - The bar floats over the card's last row.
  - Use the mockup's `ICON` paths.
  - ✕ is `#E63946` with a white icon. `share` is the volt primary and takes the remaining width.
- [ ] **Step 4: Run** `npx vitest run src/game/shareCard`, `npx tsc -b` and `npm run build`. Expected: PASS, clean.
- [ ] **Step 5:** Check it in the browser at 375 px (dev server "kejar-dev", a finished test game). Screenshot the share screen and compare it with the artifact's section a.
- [ ] **Step 6: Commit** `feat: full-screen share screen, footer only on the saved image`.
