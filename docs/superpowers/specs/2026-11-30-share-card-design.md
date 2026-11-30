# Share card design (2026-11-30)

## Intent

After a game, each player can save a story-size image of their game and post it. The card is an ad for Kejar: the
owner's goal is that someone scrolling past it on Instagram or TikTok wants to try the game, and follows
**@play.kejar** to find out how. It is not a stats keepsake; drama and the look come first, numbers second.

Picked by the owner: **layout B, "poster"** (mockup: `app/mockups/share-card/`, published as "Kejar Share Card").
The owner asked that **every word on the card is in Kejar Hand** (their handwriting font), and the handle is
**@play.kejar**.

## Goals

- One tap from the results screen gives the player a 1080 x 1920 PNG of their own card, ready for an Instagram story.
- The card reads in two seconds to a stranger: kejar. logo, a big result, the park in 3D, the power-ups they claimed
  popping up where they got them.
- It looks the same on every phone, iPhone Safari included.

## Non-goals

- No 4:5 post crop yet (story only). A second size can come later.
- No card for marshals or the organiser.
- No server-side image making, no hosting of cards, no public share links.
- No new tracking during the game. The card uses only what the game already stores.

## Anti-goals (failure even if it works)

- A card that shows another player's route or position. A player's card shows only their own movement.
- A card that looks broken on some phones (flat map, missing stickers, fallback font). Better to show a simpler card
  than a broken one.
- A card cluttered with numbers like a Strava table.

## What's on the card (layout B)

Top to bottom, over a full-bleed 3D view of the park:

1. **Caption tag** (white comic caption): role and who, e.g. `DIKEJAR #07 · Aina` or `KEJAR · Ben`.
2. **Result panel** (comic panel, volt for Dikejar, white for Kejar):
   - Dikejar, never caught: big `survived`, line `45:00 · never caught`.
   - Dikejar, caught: big `caught at 31:20`, line `freed 1 · in Penjara at the whistle` or similar (see Stats).
   - Kejar: big `caught 4` (or `caught 1`, `no catches`), line `3.2 km`.
3. **The park in 3D**, tilted back, in the game's own board style:
   - the play-area outline (volt dashes), lakes, Penjara;
   - the player's own route: a solid volt line for a Kejar (fixes every 5 s), white dots joined by a dotted line for a
     Dikejar (one fix per check-in);
   - each power-up they **claimed**, as its sticker on a short stick standing up above the station it came from,
     the stick in its rarity colour. A card Abang Grab delivered has no station: it stands at the player's last
     position before it arrived, or is left off the map (builder's call) but stays in the list.
4. **Endgame line** (if there was one): its logo and `endgame: banjir kilat · Dikejar win`. With no endgame, just
   `Dikejar win` / `Kejar win`.
5. **Power-up chips**, one per power-up claimed, names in rarity colour: common `#F5F5F3`, rare `#3D9BFF`, epic
   `#B47CFF`, legendary `#FFD60A` (legendaries: Dato Seri, Super Ring, Bomoh, Mak Kau Hijau). Sike is never shown.
6. **Footer**: the kejar. logo (`public/logo-volt.png`) left, `@play.kejar` right.

All text in Kejar Hand, including the caption, the chips and the handle. Kejar Hand has no punctuation glyphs
(it falls back to Geist for those, as in the app); that is accepted.

## Stats (only what the game records)

- **Dikejar:** survived (never caught) or the time of their first catch from the chase start; times freed others
  (jailbreaks they did); check-ins made of check-ins due, e.g. `9/9` (from the same rules the app uses). Shown: the
  result panel, plus one line of at most two of these.
- **Kejar:** catches (from `caught` events, and catches that ended in Super Ring house arrest), distance walked from
  their own fixes (sum of hops, ignoring jumps a person could not walk, and fixes with poor accuracy).
- **Both:** game length, the park name, the winner, the endgame.
- Not shown: close calls, top speed (not recorded).

The exact wording of the result lines is the builder's, in the app's existing voice; the owner reviews it.

## Constraints

- Static client (Vite, React 19), one API endpoint. CSP: `img-src 'self' data: blob:`, `connect-src` already allows
  the map Worker and OpenFreeMap. No new hosts.
- Map: MapLibre v5 with the game's own style (`mapStyle.ts`, board tiles) and the pmtiles source.
- Fonts: `Kejar Hand` (`public/fonts/kejar-hand.ttf`), Geist as fallback.
- Game data is wiped 32 days after the game. The card can only be made while the results screen can still load.
- A player sees only their own data: the server returns the requesting player's own route and power-ups, never
  anyone else's.

## Approaches considered

1. **Draw the card on a canvas in the browser** (picked by the owner). The app paints a 1080 x 1920 canvas and saves
   it as a PNG. Looks identical on every phone; most code to write.
2. Build the card as a page and screenshot it with a DOM-to-image library. Least code, but those libraries break on 3D
   CSS transforms, SVG filters (the stickers' wobbly ink) and custom fonts, worst in Safari.
3. Render the image on the server. Server image tools can't do the 3D tilt or the sticker filters, and it adds cost.

## How it's built (decisions)

- **New action `shareCard`** (player token, game must be `ended`): returns the requester's own card data only:
  role, tag and name, result fields, stats above, winner, endgame kind, park name, game length, their own route
  (`playerPositions` from chase start to end, thinned to at most ~300 points), and their claimed power-ups with
  kind, rarity and the station's lat/lng (null for Abang Grab deliveries). Marshals and the organiser get 403.
- **The 3D park (builder's call between two ways, in this order of preference):**
  a. an offscreen MapLibre map with the game style, pitched (about 55 degrees) and rotated, fitted to the arena,
     `preserveDrawingBuffer: true`; once idle, its canvas is drawn as the card's background and `map.project()` gives
     the screen spot of each station and route point for the overlay. This shows the real buildings in the board style.
  b. if the map can't load in a few seconds (offline, WebGL off), a hand-drawn fallback: the arena outline, lakes,
     Penjara and route projected with a simple perspective, on the board's dark ground.
- **Stickers** are the app's own `Sticker` SVGs, turned into images (SVG markup to a blob URL to an `Image`), drawn
  with the canvas. The stick is a line in the rarity colour, with a small shadow ellipse on the ground.
- **Comic panel, caption, chips** are drawn on the canvas to match `ComicPanel` (thick black border, white outline,
  halftone dots, hard shadow, slight tilt).
- **Fonts**: wait for `document.fonts.load('48px "Kejar Hand"')` before drawing.
- **Saving**: a "Share your card" button on the results screen for Dikejar and Kejar. It opens a preview of the card
  with **Share** (Web Share API with the PNG as a file, which opens the phone's share sheet so Instagram is one tap)
  and **Save image** (download). When the browser can't share files, only Save image shows.
- The drawing lives in its own module (e.g. `src/game/shareCard/`) with the data-to-layout logic separate from the
  canvas calls, so the layout (which lines show, which result text) is unit-tested without a canvas.

## Settled after the builder check (Claude's calls, owner to confirm by approving)

- **Which power-ups count:** every `power_ups` row for the player, Sike left out: cards picked at a station, cards
  Abang Grab delivered, and cards they stole with Toyol or Ah Long. A card later used, frozen or taken from them still
  counts (they claimed it). Only rows with a `station` get a sticker on the map; the rest show as chips only.
- **The route:** all of the player's own position rows from chase start to the end (`playerPositions`); nothing marks
  check-in fixes and nothing needs to. The look follows the role: solid line for Kejar, dots joined by a dotted line
  for Dikejar. Check-ins due and made come from the existing `checkins` rules, as the app already counts them.
- **Facts about other players:** the winner, the endgame, a Dikejar's "freed N" and a Kejar's catch count are already
  public in the game (results and feed), so they may be on the card. Other players' names, routes and positions
  never are.
- **When the 3D map can't load:** the card is always made; after 6 seconds without an idle map (or with no WebGL) it
  uses the hand-drawn fallback. The preview never refuses to make a card; it shows an error only if drawing itself
  fails.
- **Mockup:** the visual reference is `app/mockups/share-card/` (kept out of git like the other mockups) and the
  published "Kejar Share Card" page.
- **Older games:** any ended game whose results still load gets the button; the card is made from what that game
  stored.
- **Placement and gaps:** the button sits on the results screen under the result, for Dikejar and Kejar only. A player
  with no stored positions still gets a card: the park without a route.
- **Handle and share text:** `@play.kejar` is final (owner). The share sends only the image file; no caption text
  (Instagram drops it anyway).

## Left to the builder

- Exact sizes and positions on the 1080 x 1920 canvas, matching the mockup's proportions.
- Route thinning and the walking-distance filter details.
- The fallback drawing's look, within the board style.
- Where a Grab-delivered power-up stands on the map, or whether it's list-only.
- Loading and error states on the preview (in the app's voice).
