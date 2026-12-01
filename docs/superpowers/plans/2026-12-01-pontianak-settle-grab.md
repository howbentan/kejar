# Pontianak, Settle frees everyone, a bigger Abang Grab: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bomoh shows as Pontianak (name, drawing, red/white/black, a giggle), Dato Seri's Settle frees everyone in Penjara, and Abang Grab shows three big cards with at least one rare or epic.

**Architecture:** These are relabels and small rule changes on the existing code:
- The `bomoh` id stays everywhere internally.
- `judgeSettle` loses its targets.
- `grabOffer` gains one swap rule.
- `GrabChooser` gets a new layout and a select-then-keep flow.

**Tech Stack:** React 19, TypeScript, Vite, vitest + jsdom, Web Audio (`src/game/sounds.ts`), MapLibre.

**Spec:** `docs/superpowers/specs/2026-12-01-pontianak-settle-grab-design.md`

## Global Constraints

- The internal id stays `bomoh` (types, `bomoh_stash`, `claim_bomoh`, `revealedBy: 'bomoh'`). No migration.
- Player-facing name: `Pontianak`. Found line: `Pontianak found! Every Dikejar shows up for Kejar at the next 2 pings.`
- Pontianak tokens:
  - `--ponti-1: #FFE3E6`
  - `--ponti-2: #D7192D`
  - `--ponti-3: #7A0B16`
  - `--ponti-ink: #0A0A0B`

  They replace `--bomoh-1/2/3/ink`.
- The giggle is synthesized (no audio file), about 1.2 s, silent when muted.
- Settle frees the holder and every jailed Dikejar, ignoring `freed_once`. Rescues keep `freed_once`.
- Abang Grab: still 3 cards, at least one rare or epic while the round has one, and the cards not kept go to the bottom as today.
- Copy rules: there's never "Bomoh" in player-visible text, and no "up to 2" for Settle.

## Review Focus

1. **Settle with nobody else in Penjara**, including a holder who was freed before: the holder still goes free.
2. **A Grab whose round has no rare or epic left:** three commons, with no crash and no duplicate card.
3. **Reopening the same Grab** shows the same three cards, the swapped one included (same seed, same offer).
4. **"Bomoh" left over** in any player-visible string: the power card, hand line, takeover, game setup switches, How to Play, the FAQ.
5. **Mute on:** the Pontianak unlock makes no sound.

---

### Task 1: Pontianak's name and drawing

**Files:**
- Modify:
  - `app/src/game/stickerArt.ts` (`ART.bomoh`, `EXTRA_NAME.bomoh`)
  - `app/shared/legendaries.ts:27`
  - `app/src/game/PowerCard.tsx:10`
  - `app/src/game/PowerUpHand.tsx:59` (`BOMOH_FOUND`)
  - any How to Play / FAQ / setup string the test below finds
- Test: `app/src/game/pontianak.test.ts` (new)

**Interfaces:**
- Produces: `ART.bomoh` (the pontianak markup) and `EXTRA_NAME.bomoh === 'Pontianak'`. Share card v2 reuses both.

- [ ] **Step 1: Write the failing test** `pontianak.test.ts`:
  - `EXTRA_NAME.bomoh` is `'Pontianak'`.
  - `LEGENDARY_NAME.bomoh` is `'Pontianak'`.
  - `BOMOH_FOUND` is the found line from Global Constraints.
  - `ART.bomoh` contains `#1E1E24` (hair) and `#E63946` (eyes).
  - `JSON.stringify` of `INFO`, `EXTRA_NAME`, `LEGENDARY_NAME`, the FAQ entries (`faq.ts`) and the How to Play text sources contains no `/bomoh/i` outside object keys. Test the values only.
- [ ] **Step 2: Run** `npx vitest run src/game/pontianak.test.ts`. Expected: FAIL (still "Bomoh").
- [ ] **Step 3: Implement.**
  - Replace `ART.bomoh` with the pontianak markup from `app/mockups/share-card-v2/main.tsx` (`MOTIF.pontianak`, the first drawing: hair `#1E1E24`, gown, pale face `#E4EEDD`, red eyes `#E63946`, fang, frangipani). Write it in the stickers' house style: `#141414` 3 px strokes.
  - Set the three names, then fix every string the value scan flags.
- [ ] **Step 4: Run** the test, plus `npx vitest run src/game src/screens`. Expected: PASS. Update any snapshot or text assertion that named Bomoh.
- [ ] **Step 5: Commit** `feat: Bomoh becomes Pontianak (name and drawing)`.

### Task 2: Pontianak's colours and giggle

**Files:**
- Modify:
  - `app/src/styles/tokens.css:24-27` and the `.power-card.legendary.bomoh` rule (`:413`)
  - `app/src/game/Map.tsx:42-46` (token names and fallbacks)
  - `app/src/game/sounds.ts` (new `playGiggle`)
  - `app/src/game/TupperwareTakeover.tsx` (play it for `bomoh`)
- Test:
  - `app/src/game/sounds.test.ts` (or the existing sounds test)
  - `app/src/game/TupperwareTakeover.test.tsx`
  - `app/src/game/Map.test.tsx`

**Interfaces:**
- Produces: `export function playGiggle(): void` in `sounds.ts`.

- [ ] **Step 1: Write failing tests:**
  - `Map.test.tsx`: the `bomoh-reveal-ring` layer's colour comes from `--ponti-2`, with fallback `#D7192D`.
  - `sounds.test`: `playGiggle()` makes no `AudioContext` when `setMuted(true)`. Unmuted, it schedules oscillators that end within 1.4 s.
  - `TupperwareTakeover.test.tsx`: rendering `kind="bomoh"` calls `playGiggle` once when the card flips (mock `./sounds`). `kind="hijau"` doesn't.
- [ ] **Step 2: Run** those three files. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Rename the tokens to `--ponti-*` with the Global Constraints values, and update `Map.tsx`'s reader and fallbacks to match.
  - `.power-card.legendary.bomoh` uses `--own: 215, 25, 45` (the red).
  - **`playGiggle`:** three short "hi" glides, built with the existing `keySound`/`ting` helpers. Each is a triangle oscillator rising about 900→1500 Hz over 0.18 s, with a 9 Hz tremble on gain. They start at 0, 0.32 and 0.64 s, each slightly higher than the last, and a quiet delayed copy at −12 dB gives the echo. Nothing sounds after 1.3 s.
  - Call it from the takeover's flip for `kind === 'bomoh'`.
- [ ] **Step 4: Run** the three test files, plus `npx vitest run src/game`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Pontianak in red, white and black, with her giggle`.

### Task 3: Settle frees everyone in Penjara

**Files:**
- Modify:
  - `app/shared/catch.ts:149-205` (`judgeSettle`, drop `SETTLE_MAX_TARGETS` and the target reasons)
  - `app/api/_lib/actions.ts:1690-1725` (stop reading `body.targetIds`)
  - `app/src/game/SettlePanel.tsx` (no picker; copy)
  - `app/src/game/powerInfo.ts:18`
  - `docs/superpowers/specs/2026-10-30-kejar-rules.md` (§9c heading and text, table row at line 90)
  - the comments in `GameScreen.tsx:58` and `Jail.tsx:110,247`
- Test:
  - `app/shared/catch.test.ts`
  - `app/api/_lib/actions.test.ts` (settle block)
  - `app/src/screens/Jail.test.tsx`

**Interfaces:**
- Produces: `judgeSettle(i: { phase; holder; holdsDato; players; holderPos; jail; now; lockedMs? }): SettleJudgement`.
  - Success is `{ ok: true; freedIds: string[] }`: the holder first, then every other `role === 'runner' && jailed` player, in roster order.
  - The refusals are `not-chasing | not-jailed | no-dato | penjara-locked | too-far-from-jail`.

- [ ] **Step 1: Write failing tests:**
  - `catch.test.ts` "Settle frees the holder and everyone in Penjara, even runners freed before". There are 3 jailed runners: the holder with `freed_once: true`, one with `freed_once: true`, and one fresh. Expect `freedIds` to equal all three.
  - Review Focus 1: the holder alone in Penjara, `freed_once: true`. Expect `{ ok: true, freedIds: [holder] }`.
  - `actions.test.ts`: a settle sent with `targetIds: []` frees every jailed runner. The `settled` event's `data.freed` equals that count.
  - `Jail.test.tsx`: the Settle panel shows no pick list, and its line reads `Free everyone in Penjara. Scan the Penjara code.`
- [ ] **Step 2: Run** the three files. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - In `judgeSettle`, remove the targets, the limit and the `freed_once` filter.
  - In the action, stop requiring or validating `targetIds`.
  - `SettlePanel`: remove the picker state and UI, keep the scan step, and use the line from Step 1.
  - `powerInfo.ts` dato effect: `Settle: at Penjara, free everyone in Penjara`.
  - Rules doc §9c: "frees the holder and everyone in Penjara (owner, 2026-12-01); the one-escape rule doesn't apply to Settle".
- [ ] **Step 4: Run** the three files, plus `npx vitest run`, saving the output to a file and reading the tail. Expected: all PASS.
- [ ] **Step 5: Commit** `feat: Dato Seri's Settle frees everyone in Penjara`.

### Task 4: Abang Grab's offer always has a rare or epic

**Files:**
- Modify: `app/shared/deck.ts:63-70` (`grabOffer`)
- Test: `app/shared/deck.test.ts`

**Interfaces:**
- Produces: `grabOffer(deck, takenThisRound, seed, n = 3): PowerUpKind[]`. Same signature, new guarantee.

- [ ] **Step 1: Write failing tests:**
  - "an all-common deal has its last card swapped for the round's next rare or epic". Find a seed whose plain deal is all commons, and expect `offer.some(k => RARITY[k] !== 'common')`, length 3, no repeats beyond the deck's own counts.
  - Review Focus 2: a round with only commons left. The offer is 3 commons.
  - Review Focus 3: the same seed twice gives the same offer.
- [ ] **Step 2: Run** `npx vitest run shared/deck.test.ts`. Expected: FAIL on the first test.
- [ ] **Step 3: Implement.** After the existing deal, if no card is rare or epic, find the first rare or epic card still in this round's remainder (the deck minus `takenThisRound` minus the dealt cards, in deck order) and put it in place of the last dealt card. Never add a Sike.
- [ ] **Step 4: Run** `npx vitest run shared/deck.test.ts api/_lib/actions.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Abang Grab always offers a rare or epic when the round has one`.

### Task 5: Abang Grab's big fan, select then keep

**Files:**
- Modify: `app/src/game/GrabChooser.tsx`, `app/src/styles/tokens.css:650-670` (`.grab*`)
- Test: `app/src/game/PowerUpHand.test.tsx` (the Grab cases)

- [ ] **Step 1: Write failing tests:**
  - Tapping a card doesn't call `grabPick`. It marks that card selected (`aria-pressed="true"`) and enables a `keep` button.
  - Pressing `keep` calls `grabPick` with that card's index.
  - With nothing selected, `keep` is disabled.
  - `Not now` still closes.
  - Update the existing tests that expected tap-to-keep.
- [ ] **Step 2: Run** `npx vitest run src/game/PowerUpHand.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The three cards become toggle buttons in a centred fan: each card is `width: min(46vw, 210px)` with `PowerCard big`, turned −10° / 0° / +10°, overlapping by about 25%.
  - The selected card moves to the front (`z-index`), scales to 1.08 and lifts 12 px.
  - The fan is centred vertically: `.grab` is `justify-content: center`, without the old `padding-top`.
  - The `keep` button is the volt primary button under the fan, followed by `Not now`.
  - Drop the narrow-screen shrink rules at `:661-666`.
- [ ] **Step 4: Run** the test file, `npx tsc -b` and `npm run build`. Expected: PASS, clean.
- [ ] **Step 5:** Check it in the browser: open the app's dev server (`preview_start` "kejar-dev") and screenshot the chooser at 375 px wide. The three cards must be fully on screen, and the selected one readable.
- [ ] **Step 6: Commit** `feat: Abang Grab's cards as a big fan you pick from, then keep`.
