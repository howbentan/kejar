# Share card v2: who you played as, what you earned

Date: 2026-12-01. Status: approved by the owner (mockup "Kejar Share Card", versions 1–5). Builds on the
share card design (`2026-11-30-share-card-design.md`), which stays the authority for anything this doc does not change.

## Why

Players post the share card to Instagram so their friends see Kejar and want to try it. Today every card from one
game looks nearly the same: a caption, a result line, a map and some pills. The owner wants each player's card to be
**theirs**: who they played as, what they earned, their own numbers. It should be loud enough to post, and rewarding
even after a bad game.

## Goals

1. The share screen shows the card **full screen**, with three buttons that each carry an icon.
2. The top of the card is a big comic panel saying **who you played as**: the role-reveal wordmark ("dikejar" in
   volt, "kejar" in black ink on white paper), then your tag and name.
3. A player who **earned** something gets a **badge**: a big doodle logo on the panel's top-right corner, with its name on an
   outlined yellow label. A player who earned nothing gets no badge.
4. Right under the panel, **three numbers**: the main one in a comic POW burst, the other two as tilted tags.
5. The Kejar card is as appealing as the Dikejar one. Kejar stays white (not red: red already means SOS, Penjara,
   locked stations and the secret Tupperware in this app). Kejar's white is used as **paper with black ink**, the mirror of
   Dikejar's volt ink on black.
6. The 3D park map is bigger: the play circle spans the card's width, with nothing standing between the viewer and
   the circle.

## Non-goals

- Cards for the organiser or marshals: still players only.
- A trophy for everyone. Consolation badges for "nothing happened" are out (the mockup's "cuba lagi" was dropped).
  The one consolation that stays is **kena dulu** (first caught), because it's a story, not an absence.
- "Mamak mana?": parked by the owner for later.
- A red Kejar colour.

## Anti-goals

- A card that leaks hidden information. Badges may only use facts the game already makes public after the whistle
  (results, catches, jailbreaks, the endgame, legendary claims as "something legendary was found"), plus the player's
  own route and cards. "Furthest walked" compares distances but never shows anyone else's route.
- Any word on the card falling back to a non-Kejar-Hand font. Kejar Hand has only lowercase letters and digits, so
  every word stays lowercase. Symbols such as `#`, `·`, `/` and `@` may fall back, as today.

## Approaches

1. **Extend the existing canvas card (chosen).** The pipeline that ships today stays: the `shareCard` action →
   `layout.ts` (pure, tested) → `draw.ts` (canvas, 1080 × 1920) → a PNG for the Web Share sheet or a download. New
   pieces are new layout fields and new draw steps. The owner chose canvas for v1, and it is proven on phones.
2. Render the mockup's DOM to an image (html-to-image or similar). Rejected: SVG filters, masks and fonts are flaky on
   iPhone Safari, and it would replace a pipeline that works.
3. Render the image on the server. Rejected: it needs a headless browser on Vercel, so it is slower, costs more, and
   has its own font problems.

## The design

All sizes are the mockup's 360 × 640 card times 3. The mockup source is `app/mockups/share-card-v2/main.tsx` and
`card.css` (not committed: the owner keeps `app/mockups/` out of git), and it is published as the artifact "Kejar Share Card".

### The share screen (`ShareCard.tsx` Preview)

- The card image fills the screen width from the top. There's no frame around it, and the black background runs to the edges.
- **In the app the footer row (park name and handle) is left off.** The buttons sit over where it would be. The footer is
  drawn only into the image that is saved or shared.
- A bar floats over the bottom with a fade behind it. From left to right:
  - **✕**: a round, icon-only, red (`#E63946`) button that closes
  - **⬇ save**: a ghost pill
  - **share**: the volt primary pill, which takes the remaining width, with an Instagram-style rounded-square icon. The label
    is just "share".
- The icons are simple line icons drawn in the doodle line weight (the mockup's `ICON` paths). The buttons keep what
  they do today: share uses the Web Share sheet with the PNG, save downloads it, close closes.

### The card, top to bottom

1. **Who you played as.** A comic panel, slightly tilted (−2°), with a halftone and a hard offset shadow. It contains:
   - a small line, "you played as"
   - the wordmark, drawn exactly like `RoleReveal.tsx`: letter masks from `/home/letter-{k,e,a,r}.png` plus the hand-drawn
     j path. For Dikejar, "di" in Kejar Hand sits in front. The wordmark is drawn smaller when there's a badge, so the two never
     collide.
   - the tag pill (Dikejar only, e.g. `#07`), tilted, and the name.

   Each side gets its own panel:
   - **Dikejar:** a black panel with a volt border, volt letters and a volt tag pill.
   - **Kejar:** an inverted white paper panel with grey halftone, black letters, a black border and a white offset shadow.
2. **The badge**, only when earned. The logo is about 396 px (132 in the mockup), sitting half off the panel's
   top-right corner and turned about 7°. Under it is a yellow label (`#FFD60A`) with the badge name, which stays on one line, and
   one short line of detail. The label has a 3 px black outline, a white rim and a hard black shadow, turned −3°. Logos
   are drawn in the stickers' style: thick ink, flat fills, the wobble filter and the white sticker edge.
3. **The score**, under the panel:
   - **The main number** sits in a 28-point POW burst with a hard shadow, turned −5°. Dikejar's burst is volt with black ink.
     Kejar's is black with a white rim, a white number and halftone inside.
   - **The other two numbers** are tags turned ±2°:
     - Dikejar: a black tag with a volt border and a volt offset shadow.
     - Kejar: a white paper tag with black ink and a black shadow ringed in white.
   - Long values (more than 4 characters, such as `3.2 km`) drop a size and never wrap.
4. **The park**, the existing 3D map (real tiles with 3D buildings, or the hand-drawn fallback):
   - It's framed so the play circle spans the card's width between the score and the power-up row.
   - Nothing extruded stands above the circle on the card. Buildings may show beside and below it.
   - Claimed power-ups stand up at their stations as **3D standees**:
     - the sticker with visible thickness: its edge drawn several times behind the face, darkened, turned about 24° so the depth shows
     - a shaded metal pole
     - a stacked puck on the ground in the card's rarity colour, with a soft shadow
   - Routes:
     - Dikejar: thinned volt dots, as today.
     - Kejar: a thick white line with a dark edge.
5. **Power-ups used:** large sticker logos with a rarity colour bar under each (shipped 2026-12-01).
6. **Endgame line:** the endgame logo and `endgame: <name> · <side> win`, as today.
7. **Footer:** the park name on the left, small and dim. On the right is the handle, `@play.` in white and `kejar` in volt. There's **no**
   Kejar logo bottom-left any more.

### The three numbers

Each card shows exactly three numbers, chosen from data `shareCardData` already has or can cheaply add. The mockup's
"close calls" and "fastest catch" were placeholders and are **not** in v2.

| Player | Main number (burst) | Tag 2 | Tag 3 |
|---|---|---|---|
| Dikejar, never caught | time survived · `survived` | check-ins `made/due` | power-ups used · `cards` |
| Dikejar, caught | caught at `m:ss` · `caught at` | `freed` | check-ins `made/due` |
| Kejar | `catches` | distance · `walked` (km, 1 decimal) | power-ups used · `cards` |

A tag with nothing to say still shows (for example `0 freed`). Every number is honest, and a zero is part of the story.

### The badges

Each player gets **at most one**: the first on their side's list that fits them, top to bottom. If none fits, they get no badge.
Titles are fixed copy. The detail line can carry the player's number.

**Dikejar**

| # | Title | Earned when | Detail line | Logo |
|---|---|---|---|---|
| 1 | hang hebat | the endgame was Hang Hebat, you were the wanted runner, and the bounty was never caught | `wanted, never caught` | the Hang Hebat endgame logo |
| 2 | power kaw kaw | you held Dato Seri and **used Settle** (finding it isn't enough) | `settled with dato seri` | the Settle doodle (`SettleDoodle.tsx`): the blue ID card with the RM100 note under it |
| 3 | tak kena langsung | never out (caught or auto-jailed) during the whole chase, and not disqualified | `never caught, whole game` | stopwatch |
| 4 | orang terakhir | the Kejar won, and you were the last Dikejar to go out | `last dikejar standing` | a lone flag on a hill |
| 5 | general adnan | you completed a Penjara rescue (the 20 s hold), which frees everyone in Penjara | `freed everyone in penjara · N` | volt key |
| 6 | lepas lokap | you were caught, freed, and still free at the whistle | `caught, freed, survived` | a volt padlock popped open, with a sparkle |
| 7 | paus juta ringgit | you claimed Super Ring | `found super ring` | the Super Ring packet sticker with its colours swapped: an orange packet, purple rings |
| 8 | skill issue | you were the first Dikejar out | `first one caught` | handcuffs with a red "1" |

**Kejar**

| # | Title | Earned when | Detail line | Logo |
|---|---|---|---|---|
| 1 | pemburu hebat | you caught Hang Hebat's wanted runner (the catch that claimed the bounty) | `caught hang hebat` | the Hang Hebat logo torn in half down a jagged line, the halves pulled apart, so the keris breaks too |
| 2 | raja kejar | most catches of any Kejar, at least 1 (ties: each tied Kejar gets it) | `most catches · N` | crown |
| 3a | hihihi | you claimed Pontianak (was Bomoh) | `found pontianak` | the pontianak, with small red "hi" marks around her |
| 3b | mak aku hijau | you claimed Mak Kau Hijau | `found mak kau hijau` | a mak cik in full green, skin included: tudung and baju kurung (no raised arm) |
| 4 | tangkap pertama | the first catch of the game was yours | `first catch of the game` | an armband tag with a QR |
| 5 | shade sedih | walked the furthest of any Kejar, at least 1 km | `furthest walked · N km` | a blue selipar |

"Out" and "caught" mean the same as the results screen: catches and auto-jails a marshal has not undone. A Super Ring
house arrest is not out (rules §8.2). A catch that a marshal undid never counts toward any badge.

Owner's calls in the mockup:
- consolation badges dropped except kena dulu
- kena dulu and lepas lokap get different logos
- pemburu hebat is the torn poster
- the badge is just the logo (no trophy cup), big on the panel corner

My calls, written here so they can be checked:
- **Each legendary has its own award** (owner, 2026-12-01): power kaw kaw (for using Settle), paus juta ringgit,
  hihihi, mak aku hijau. General adnan (inspired by Leftenan Adnan) is the rescue badge. Power kaw kaw sits second on the Dikejar list, so a Settle shows even when the
  player was also freed or survived.
- **shade sedih needs at least 1 km**, so a Kejar who stood still doesn't "win" walking.

### Data the card needs

`shareCardData` (server, `shared/shareCard.ts`) gains `badge: { id; detail } | null`, worked out from the game, players
and events it already loads. Badge ids are `hebat | untouchable | last | hero | lokap | kawkaw | paus | first | bounty | raja | hihihi | makaku | opener | kaki`
(the four legendary ids name which legendary was found). It also gains `cards: number` (power-ups used, the count `powers` already has).

Facts each badge needs, all from existing events:
- **Hang Hebat's wanted runner and the bounty:** `game.endgame` (`wanted`, `bountyAt`).
- **Who claimed the bounty:** the catch event of the wanted runner at or before `bountyAt`.
- **Outs in order:** the `caught` and `auto-jailed` events that weren't undone, which the results already compute. This gives first out,
  last out, and never out.
- **Freed and re-caught:** `jailbreak` events (`actor_id`, `data.freed`, and who was freed) and outs after them. lepas lokap
  needs to know you were freed. If the jailbreak event doesn't list who was freed, the builder adds that to the
  event going forward. Older games then simply never award lepas lokap.
- **Legendary claims:** the `legendary` events (`actor_id`) together with which kind was claimed. If the event carries no
  kind, use the claim fields already on the game (the stash `claimedBy`).
- **Most catches:** `computeResults` (`mostCatches`). Ties need every tied id, so extend it or count again.
- **Furthest walked:** `walkedMetres` for each Kejar's track. This means loading every Kejar's positions, not just the
  requester's. Only the winner's id and the requester's own distance leave the server.

### Text rules

- Every word is lowercase and in Kejar Hand, including badge titles, detail lines, labels and the handle.
- The badge label never wraps its title. The detail line may wrap to two lines.

## Bomoh becomes Pontianak (owner, 2026-12-01)

Bomoh is renamed **Pontianak** because it was too close to religion. Its power stays the same: every Dikejar shows at
the next 2 pings. Players see "Pontianak" everywhere, and the sticker becomes her drawing, a scary doodle in red,
white and black:
- long black hair over a white face, with dark eye sockets and glowing red eyes
- a toothy grin with a blood drip
- a torn white gown with red stains
- arms reaching forward with red claws

The internal id stays `bomoh`, so there's no migration. The rename itself is its own small change, outside this card's build.

## Settled after the builder check (my calls)

- **Hang Hebat.**
  - "The wanted runner" is whoever holds the bounty at the whistle (the final holder if it passed on).
  - **pemburu hebat** goes to the Kejar whose catch claimed the bounty, including a Super Ring house-arrest catch they
    made. If an auto-jail claimed it (missed check-ins, banjir), nobody gets it.
- **Outs for orang terakhir and tak kena langsung** are every out, as the results count them, including outs after the
  Hang Hebat reveal.
  - **orang terakhir** needs every Dikejar to have gone out (a Kejar win by everyone out). A Kejar win by the bounty
    alone doesn't award it.
- **Catch counts.**
  - Every catch badge uses the same count as the card's own `catches`, which includes Super Ring house-arrest catches.
    So raja kejar never contradicts the burst.
  - Count again from events. Don't reuse `computeResults.mostCatches`, which returns only one id.
  - **tangkap pertama** is the earliest catch of either kind.
- **Disqualified players** (Luar Garisan) get **no badge** and are left out of every "most" and "first" comparison.
  Leaving the play area is never rewarded.
  - A disqualified Dikejar's card uses the "caught" row of numbers, with the main number labelled `out at` and taken
    from their disqualification time.
- **lepas lokap and hero penjara are worked out from what's already stored.** No new event fields.
  - **lepas lokap:** the player row's `freed_once` / `freed_at`, plus no out after `freed_at`.
  - **hero penjara:** the `jailbreak` events' `actor_id` and `data.freed`, as the card's `freed` number does today.
  - Old games get both.
- **kaki jalan's cost.** Reading every Kejar's track on each `shareCard` call is fine: there are at most a handful of Kejar,
  and each player asks once. If a call takes longer than about 2 s on a real game, cache the winner's id per game. That's the
  builder's call.
- **Two legendaries by one player** (possible, e.g. Dato then Ring): the list order decides. Power kaw kaw (a Settle) comes
  before paus juta ringgit.
- **Ties for "first".** Order by event time, then by event id. A catch or auto-jail a marshal undid doesn't count, so
  the badge passes to the next real one.

## What's left to the builder

- Canvas drawing of the bursts, tags, panels and labels from the mockup's CSS (the halftone pattern already exists in
  `draw.ts`).
- Getting the doodle logos onto the canvas: the existing `loadSvgImage(svgMarkup(...))` route used for stickers. The new badge
  doodles go in a module like `stickerArt.ts`. The torn poster is two clipped copies of the Hang Hebat logo plus a few
  paper bits.
- Wordmark letter masks on canvas, for example by drawing each PNG and tinting it with `source-in` compositing.
- How to keep extruded buildings out from above the circle: a `within` filter, a fade, or camera framing. Any of these is
  fine if the outcome holds.
- Exact pixel positions, as long as the panel, badge, score, map, power-ups and footer keep the mockup's order and
  don't collide.
