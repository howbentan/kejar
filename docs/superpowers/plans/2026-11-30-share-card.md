# Share Card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a game, every Dikejar and Kejar can make a 1080 x 1920 PNG of their own layout-B share card and share or save it.

**Architecture:** The server computes the requester's own card data (stats, route, claimed power-ups) in a pure shared function behind a new `shareCard` action. The client turns that data into layout decisions (pure, tested), renders a pitched offscreen MapLibre map as the background (falling back to a hand-drawn board after 6 s), draws stickers, comic panel, chips and footer on a 2D canvas, and offers Share (Web Share with a file) or Save image from a preview on the results screen.

**Tech Stack:** React 19, Vite, TypeScript, MapLibre GL v5 (pmtiles), Canvas 2D, vitest + jsdom, the existing `MemoryStore` for action tests.

**Spec:** `docs/superpowers/specs/2026-11-30-share-card-design.md` (approved; players only: Dikejar and Kejar).

## Global Constraints

- Card size 1080 x 1920 px, PNG.
- Every word on the card in `Kejar Hand` (Geist only as the font's own fallback for punctuation).
- Handle text exactly `@play.kejar`; logo `public/logo-volt.png`.
- Rarity colours: common `#F5F5F3`, rare `#3D9BFF`, epic `#B47CFF`, legendary `#FFD60A` (Dato Seri, Super Ring, Bomoh, Mak Kau Hijau). Rarity from `RARITY` in `shared/deck.ts`. Sike never shown.
- Route style: Kejar solid volt `#C6FF3D` line; Dikejar white `#F5F5F3` dots joined by a dotted line.
- Result panel fill: volt `#C6FF3D` for Dikejar, white `#F5F5F3` for Kejar.
- Only Dikejar and Kejar get a card; marshals and the organiser get 403 / no button.
- A card never contains another player's name, route or position (winner, endgame, own catch count and own "freed N" are allowed).
- No new hosts (CSP `img-src 'self' data: blob:`, `connect-src` already has the map Worker and OpenFreeMap). No new npm dependencies.
- Map fallback after **6 seconds** without an idle map, or when WebGL is missing. The card is always made.
- Share sends only the image file, no text.

## Review Focus

1. A player who never sent a location (empty route): card still made, park without route, no NaN in projection or distance. Pinned in Task 1 and Task 4 tests.
2. A Kejar with a GPS jump (two fixes 2 km apart in 5 s, or accuracy 200 m): distance ignores it. Pinned in Task 1.
3. A Dikejar caught, freed, caught again: result uses the first catch time; "freed" counts only jailbreaks they did. Pinned in Task 1.
4. A browser without file sharing (desktop Firefox): only Save image shows, and Save still works. Pinned in Task 6.
5. A power-up row with `station: null` (Grab delivery or stolen with Toyol/Ah Long) or a station index beyond `arena.stations`: chip shown, no sticker, no crash. Pinned in Task 1 and Task 3.

---

### Task 1: Card data from a finished game (shared, pure)

**Files:**
- Create: `app/shared/shareCard.ts`
- Test: `app/shared/shareCard.test.ts`

**Interfaces:**
- Consumes: `Game`, `Player`, `GameEvent`, `PowerUp`, `Position`, `LatLng`, `EndgameKind`, `LegendaryKind` from `shared/types.ts`; `RARITY` from `shared/deck.ts`; `chaseStartOf`, `phaseAt`, `pingTimes` from `shared/clock.ts`; `checkedIn` from `shared/checkins.ts`; `BONUS_SEQ_BASE`; `distanceM` from `shared/geo.ts`; `kejarUndone`-style filtering as `shared/results.ts` does (do not count undone catches); `computeResults` for the winner.
- Produces:
  ```ts
  export type CardTier = 'common' | 'rare' | 'epic' | 'legendary'
  export interface CardPower { kind: PowerUpKind | 'bomoh' | 'hijau'; tier: CardTier; at: LatLng | null }
  export interface ShareCardData {
    side: 'runner' | 'chaser'
    tag: string | null            // '#07' for a runner with a tag, else null
    name: string
    park: string                  // game.arena.name
    lengthMs: number              // chase start to end
    winner: 'runners' | 'chasers'
    endgame: EndgameKind | null   // only if revealed
    caughtAtMs: number | null     // runner: first catch, ms after chase start; null = never caught
    freed: number                 // runner: Dikejar freed by their jailbreaks
    checkins: { made: number; due: number } | null  // runner only
    catches: number               // chaser
    walkedM: number               // chaser; 0 for runner
    route: LatLng[]               // own fixes, chase start to end, at most 300
    powers: CardPower[]           // claim order
    arena: Pick<Arena, 'boundary' | 'holes' | 'jail' | 'stations'>
  }
  export function shareCardData(i: { game: Game; players: Player[]; events: GameEvent[]; powerUps: PowerUp[]; track: Position[]; meId: string }): ShareCardData
  export function walkedMetres(track: Position[]): number
  export function thinRoute(points: LatLng[], max: number): LatLng[]
  export function tierOf(kind: PowerUpKind | 'bomoh' | 'hijau'): CardTier
  ```

- [ ] **Step 1: Write the failing tests** in `shared/shareCard.test.ts` (build games with `shared/fixtures.ts` / `shared/testing.ts` helpers as `shared/results.test.ts` does):
  - `tierOf`: `shield`→`common`, `toll`→`rare`, `along`→`epic`, `dato`/`ring`/`bomoh`/`hijau`→`legendary`.
  - `walkedMetres`: three fixes 100 m apart 60 s apart → `200` (±1); a fix with `accuracy_m: 200` is skipped; a hop of 2000 m in 5 s is skipped (faster than 7 m/s counts as a jump); `[]` → `0`.
  - `thinRoute`: 1000 points, max 300 → length ≤ 300, first and last kept; 10 points → unchanged.
  - `shareCardData` runner never caught: `caughtAtMs: null`, `checkins` counts scheduled windows only (seq < `BONUS_SEQ_BASE`) that revealed before the end, `made` = windows where `checkedIn(alertAt, revealAt, latest own fix at or before revealAt)`.
  - runner caught at chase start + 31 min 20 s, freed, caught again: `caughtAtMs === 1_880_000`.
  - runner who did one jailbreak freeing 2: `freed: 2`; a jailbreak by someone else freeing them does not count.
  - chaser with 3 `caught` events (one undone by `kejar-undone`): `catches: 2`.
  - powers: Sike rows excluded; a row with `station: 2` → `at` = `arena.stations[1]`; `station: null` → `at: null`; `station: 99` → `at: null`; order by `claimed_at`.
  - empty track → `route: []`, `walkedM: 0`.
  - `endgame` is null when the game's endgame never revealed.

- [ ] **Step 2: Run them to see them fail**
  Run: `cd app && npx vitest run shared/shareCard.test.ts`
  Expected: FAIL, module not found.

- [ ] **Step 3: Implement `shared/shareCard.ts`** to the signatures above. Stations are 1-based in `PowerUp.station` (check `claim` in `api/_lib/actions.ts` to confirm before relying on it). Bomoh/Hijau/Dato/Ring rows are `kind` values already; keep `kind` as stored.

- [ ] **Step 4: Run the tests to see them pass**
  Run: `cd app && npx vitest run shared/shareCard.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add app/shared/shareCard.ts app/shared/shareCard.test.ts && git commit -m "feat: share card data from a finished game"`

### Task 2: The `shareCard` action

**Files:**
- Modify: `app/api/_lib/actions.ts` (new action near `state`; add to the `actions` map)
- Test: `app/api/_lib/actions.test.ts` (new `describe('shareCard', ...)`)

**Interfaces:**
- Consumes: `shareCardData` (Task 1); `loadGame`, `requirePlayer`, `ctx.store.players/events/powerUps/playerPositions`, `chaseStartOf`, `phaseAt`.
- Produces: action `shareCard` with body `{ code, token }` → `ShareCardData`. 403 `'Only players get a card'` for a marshal (or the organiser token); 409 `'The game has not ended'` before the end.

- [ ] **Step 1: Write the failing tests**: an ended game (use the existing `readyGame` + `start` + clock advance to the end, as other ended-game tests do):
  - Aina (runner) gets `{ side: 'runner', name: 'Aina', tag: '#07' }` and her route contains only her own fixes (post a fix for Ben and assert none of Ben's coordinates appear).
  - Ben (chaser) gets `side: 'chaser'`.
  - a marshal → 403; organiser token → 403; the same call during the chase → 409.

- [ ] **Step 2: Run to see them fail**
  Run: `cd app && npx vitest run api/_lib/actions.test.ts -t shareCard`
  Expected: FAIL (`Unknown action` or similar).

- [ ] **Step 3: Implement `shareCard`**: load the game (`cancelled` games: 409 as well), require a player with role `runner` or `chaser`, require `phaseAt(...).phase === 'ended'`, read `playerPositions(game.id, me.id, iso(chaseStart), iso(end))`, return `shareCardData(...)`.

- [ ] **Step 4: Run to see them pass**, then the whole action suite.
  Run: `cd app && npx vitest run api/_lib/actions.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add app/api/_lib/actions.ts app/api/_lib/actions.test.ts && git commit -m "feat: shareCard action"`

### Task 3: Card layout decisions (client, pure)

**Files:**
- Create: `app/src/game/shareCard/layout.ts`
- Test: `app/src/game/shareCard/layout.test.ts`

**Interfaces:**
- Consumes: `ShareCardData`, `CardTier` (Task 1); `INFO` (`src/game/powerInfo.ts`), `EXTRA_NAME` (`src/game/stickerArt.ts`), `ENDGAME_COPY` (`src/game/EndgameLogo.tsx`); `clock` from `src/game/time.ts` for m:ss.
- Produces:
  ```ts
  export const CARD_W = 1080, CARD_H = 1920
  export const TIER_COLOUR: Record<CardTier, string>
  export interface CardLayout {
    caption: string            // 'DIKEJAR #07 · Aina' | 'KEJAR · Ben'
    big: string                // 'survived' | 'caught at 31:20' | 'caught 4' | 'caught 1' | 'no catches'
    line: string               // e.g. '45:00 · never caught' | 'freed 2 · 7/9 check-ins' | '3.2 km'
    panel: { fill: string; ink: string }
    endgame: { kind: EndgameKind | null; text: string }   // 'endgame: banjir kilat · Dikejar win' | 'Kejar win'
    chips: { text: string; colour: string }[]
    stickers: { kind: CardPower['kind']; tier: CardTier; at: LatLng }[]   // only powers with `at`
    route: { points: LatLng[]; style: 'solid' | 'dots' }
    handle: '@play.kejar'
  }
  export function cardLayout(d: ShareCardData): CardLayout
  ```

- [ ] **Step 1: Write the failing tests** with exact strings:
  - runner never caught, 45 min: `big: 'survived'`, `line: '45:00 · never caught'`, `panel.fill: '#C6FF3D'`, `route.style: 'dots'`.
  - runner caught at 1_880_000 ms, freed 2, checkins 7/9: `big: 'caught at 31:20'`, `line: 'freed 2 · 7/9 check-ins'`; with freed 0: `line: '7/9 check-ins'`.
  - chaser 4 catches, 3240 m: `big: 'caught 4'`, `line: '3.2 km'`, `panel.fill: '#F5F5F3'`, `route.style: 'solid'`; 1 catch → `'caught 1'`; 0 → `'no catches'`; 800 m → `'0.8 km'`.
  - caption: `'DIKEJAR #07 · Aina'`; runner with `tag: null` → `'DIKEJAR · Aina'`; chaser `'KEJAR · Ben'`.
  - endgame banjir, runners won: `text: 'endgame: banjir kilat · Dikejar win'`; no endgame, chasers won: `'Kejar win'`.
  - chips: names from `INFO`/`EXTRA_NAME` (`'Durian'`, `'Toyol'`, `'Bomoh'`), colours from `TIER_COLOUR`; a power with `at: null` is a chip but not a sticker.
  - `handle === '@play.kejar'`.

- [ ] **Step 2: Run to see them fail**
  Run: `cd app && npx vitest run src/game/shareCard/layout.test.ts`
  Expected: FAIL, module not found.

- [ ] **Step 3: Implement `layout.ts`.** Endgame names lowercase from `ENDGAME_COPY[kind].name` (Kejar Hand lowercases anyway).

- [ ] **Step 4: Run to see them pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit**
  `git add app/src/game/shareCard && git commit -m "feat: share card layout decisions"`

### Task 4: The 3D park base (map, with hand-drawn fallback)

**Files:**
- Create: `app/src/game/shareCard/base.ts`
- Test: `app/src/game/shareCard/base.test.ts`

**Interfaces:**
- Consumes: `styleFor(mapTiles())` from `src/game/mapTiles.ts`; `boardFeatures` from `src/game/boardMap.ts` (the in-game board layers), MapLibre as `Map.tsx` loads it.
- Produces:
  ```ts
  export interface CardBase { image: CanvasImageSource | null; project: (p: LatLng) => { x: number; y: number } }
  export const MAP_WAIT_MS = 6000
  export function fallbackBase(arena: ShareCardData['arena'], w: number, h: number): CardBase   // image null: draw.ts paints the board itself
  export function mapBase(arena: ShareCardData['arena'], route: LatLng[], w: number, h: number, make?: (el: HTMLElement) => MaplibreLike): Promise<CardBase | null>
  export async function cardBase(arena, route, w, h): Promise<CardBase>   // mapBase, else fallbackBase
  ```
  `fallbackBase.project` is a fixed perspective: fit the arena's bounding box (plus route) to the card's map area, rotate 22 degrees, tilt 56 degrees back, perspective 640 px (the mockup's numbers).

- [ ] **Step 1: Write the failing tests:**
  - `fallbackBase` on a square arena: every boundary point projects inside `0..w` x `0..h`; points further north project higher (smaller y) and narrower apart than points south (perspective); no NaN for an arena whose boundary is one repeated point.
  - `mapBase` with a fake `make` whose map never fires `idle` resolves `null` after `MAP_WAIT_MS` (use fake timers); with a fake that fires `idle`, resolves `{ image: fakeCanvas, project }` where `project` calls the fake map's `project`, and the fake map's `remove` is called after the image is copied.
  - `cardBase` uses the fallback when `mapBase` resolves `null`.

- [ ] **Step 2: Run to see them fail**
  Run: `cd app && npx vitest run src/game/shareCard/base.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `base.ts`.** `mapBase`: create a hidden `w x h` div off-screen, a MapLibre map with the game style, `preserveDrawingBuffer: true`, `interactive: false`, `pitch: 55`, `bearing: -22`, fit to arena bounds with padding; add the board layers as `Map.tsx` does; on `idle`, copy `map.getCanvas()` into a new canvas (so the map can be removed), keep `project` working by capturing `map.project` results for the points needed (stations, route, jail) before `remove()` — return a `project` that looks them up and falls back to linear interpolation for anything else. No WebGL (`!window.WebGL2RenderingContext && !window.WebGLRenderingContext`) → `null` immediately.

- [ ] **Step 4: Run to see them pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit**
  `git add app/src/game/shareCard/base.ts app/src/game/shareCard/base.test.ts && git commit -m "feat: share card 3D park base with fallback"`

### Task 5: Drawing the card on a canvas

**Files:**
- Create: `app/src/game/shareCard/draw.ts`
- Create: `app/src/game/shareCard/stickerImage.ts`
- Test: `app/src/game/shareCard/stickerImage.test.ts`

**Interfaces:**
- Consumes: `CardLayout`, `CARD_W`, `CARD_H`, `TIER_COLOUR` (Task 3); `CardBase` (Task 4); `Sticker` (`src/game/Sticker.tsx`), `EndgameLogo` (`src/game/EndgameLogo.tsx`); `renderToStaticMarkup` from `react-dom/server`.
- Produces:
  ```ts
  // stickerImage.ts
  export function svgMarkup(node: ReactElement): string                 // renderToStaticMarkup + xmlns
  export function loadSvgImage(markup: string): Promise<HTMLImageElement>  // blob URL, revoked after load
  // draw.ts
  export async function drawCard(canvas: HTMLCanvasElement, layout: CardLayout, base: CardBase, arena: ShareCardData['arena']): Promise<void>
  ```

- [ ] **Step 1: Write the failing test** for `svgMarkup`: `svgMarkup(<Sticker kind="shield" size={120} />)` starts with `<svg`, contains `xmlns="http://www.w3.org/2000/svg"`, and contains the sticker's filter ids.

- [ ] **Step 2: Run to see it fail**
  Run: `cd app && npx vitest run src/game/shareCard/stickerImage.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `stickerImage.ts`, then `draw.ts`.** `drawCard` order (positions in the mockup's proportions, scaled to 1080 x 1920; the mockup is `app/mockups/share-card/`, layout B):
  1. background `#0A0A0B`; `base.image` drawn full-bleed, else the fallback board (dark ground `#141416`, the arena boundary dashed volt, holes filled `#2c6fd6`, jail red dot) via `base.project`;
  2. route via `base.project` in `layout.route.style`;
  3. each sticker: shadow ellipse at the projected point, a stick (6 px, `TIER_COLOUR[tier]`, about 120 px tall), the sticker image (about 130 px) above it;
  4. caption tag and result panel (comic look: 8 px black border, 6 px white outline, halftone dots, 12 px hard shadow, -2.5 degree tilt) at the top;
  5. bottom gradient to black, endgame logo + text, chips (rounded pills, 5 px border in the chip colour), footer logo (`public/logo-volt.png`) and `@play.kejar`.
  All text with `ctx.font = '<size>px "Kejar Hand"'`, after `await document.fonts.load('64px "Kejar Hand"')`.

- [ ] **Step 4: Run the unit test.** Same command. Expected: PASS. Then check the drawing by eye in Task 6's preview (Step 6 there).

- [ ] **Step 5: Commit**
  `git add app/src/game/shareCard && git commit -m "feat: draw the share card on a canvas"`

### Task 6: Share button and preview on the results screen

**Files:**
- Create: `app/src/game/shareCard/ShareCard.tsx`
- Test: `app/src/game/shareCard/ShareCard.test.tsx`
- Modify: `app/src/screens/Results.tsx` (render `<ShareCardButton code={code} view={view} />` under `<ResultsSummary>`)
- Modify: `app/src/styles/tokens.css` (preview sheet styles)

**Interfaces:**
- Consumes: `call` (`src/game/api.ts`); `cardLayout` (Task 3); `cardBase` (Task 4); `drawCard` (Task 5); `ShareCardData`.
- Produces: `export function ShareCardButton({ code, view }: { code: string; view: View }): JSX.Element | null` — null unless `view.me.role` is `runner` or `chaser`.

- [ ] **Step 1: Write the failing tests** (mock `call`, `cardBase`, `drawCard`; stub `HTMLCanvasElement.prototype.toBlob`):
  - a marshal's results view: no "Share your card" button; a runner's: the button.
  - tapping it calls `call('shareCard', { code, token })` with the session token, then shows a preview dialog `aria-label="Your card"` with an `<img>` of the PNG.
  - when `navigator.canShare({ files })` is true: a **Share** button calls `navigator.share({ files: [File 'kejar-card.png', type 'image/png'] })` with no `text`; and **Save image** is shown.
  - when `navigator.canShare` is missing or false: only **Save image**, which creates an `<a download="kejar-card.png">` and clicks it.
  - a failed `shareCard` call shows its error message in the preview and a Close button.

- [ ] **Step 2: Run to see them fail**
  Run: `cd app && npx vitest run src/game/shareCard/ShareCard.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement `ShareCard.tsx`** and wire it into `Results.tsx`. Make the PNG once per open (canvas `toBlob`), keep the `File` ready before Share is tapped (iOS drops `navigator.share` if anything is awaited after the tap, as `CrewStep.tsx` notes). Copy in the app's voice: button "Share your card", while drawing "Drawing your card…".

- [ ] **Step 4: Run to see them pass**, then the full suite and types.
  Run: `cd app && npx vitest run && npx tsc -b`
  Expected: all PASS, tsc exit 0.

- [ ] **Step 5: Commit**
  `git add app/src app/api app/shared && git commit -m "feat: share your card from the results screen"`

- [ ] **Step 6: Check it in the browser** with the local test server (`kejar-local-test` in `.claude/launch.json`, port 5180): create a Full game via `/api/game` as the mockups did, run it to the end with `/__clock?advance=`, open a runner's and a chaser's results, tap Share your card, and compare the PNG with the mockup's layout B. Also block the map Worker (devtools offline after load) to see the fallback card.
