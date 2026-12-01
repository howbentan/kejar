# Pontianak, Settle frees everyone, a bigger Abang Grab

Date: 2026-12-01. Status: for the owner's approval. Three small changes the owner asked for together while designing
share card v2 (`2026-12-01-share-card-v2-design.md`).

## 1. Bomoh becomes Pontianak

**Why:** Bomoh is too close to religion. The power stays exactly the same: every Dikejar shows to the Kejar at the next 2
pings.

- **Name:** players see "Pontianak" wherever they saw "Bomoh":
  - the power card
  - the "found" line (`Pontianak found! Every Dikejar shows up for Kejar at the next 2 pings.`)
  - the Tupperware unlock
  - power-up info, How to Play, the FAQ
  - game setup's legendary switches
  - the feed
- **Drawing:** the sticker becomes the pontianak from the share card mockup (first version):
  - long black hair
  - a pale face with small red eyes and one fang
  - a white flowing gown with hanging sleeves
  - a frangipani in her hair
- **Colours:** red, white and black replace Bomoh's purple everywhere the power shows:
  - the power card's legendary trim
  - the unlock card
  - the reveal ring around revealed Dikejar on the Kejar map
  - the buttons and any takeover

  New tokens replace `--bomoh-1/2/3/ink`:
  - `--ponti-1` `#FFE3E6` (pale fill)
  - `--ponti-2` `#D7192D` (main red)
  - `--ponti-3` `#7A0B16` (deep)
  - `--ponti-ink` `#0A0A0B`

  The red is a deeper crimson than the SOS / Tupperware red (`#E63946`), so the two stay apart.
- **Sound:** a short synthesized pontianak giggle, "hi-hi-hi", three rising squeaky glides with a tremble and a soft echo, about
  1.2 s. It's made in Web Audio like the key clicks in `sounds.ts`, so there's no new file. It plays:
  - on the unlock when a Kejar claims her
  - on each Dikejar phone when the reveal starts (with the existing notice)

  The existing mute setting silences it.
- **Unchanged:** the internal id stays `bomoh`, including the database columns (`bomoh_stash`) and RPC (`claim_bomoh`). So there's no migration, and
  games already running keep working.

## 2. Dato Seri's Settle frees everyone in Penjara

**Why (owner):** with the one-escape rule, nobody at Penjara could tell who was allowed out, and that would be messy. Freeing
everyone is simple, visible and fits the "duit kopi" joke.

- Settle frees the holder and **every Dikejar in Penjara**, whether or not they've been freed before. The one-escape rule
  doesn't apply to Settle. Rescues keep it as today.
- **No picking:** the target picker is removed, and the button just settles.
- Everything else stays: the holder must be in Penjara holding Dato Seri, at Penjara (same place check), not during Mak Kau Hijau's
  3-minute lock, and the card is used up. The Settle animation and "Duit kopi sampai." stay.
- The rules doc (§9c and the table row) and How to Play / FAQ copy change to "frees everyone in Penjara".
- Share card: **power kaw kaw** still goes to whoever used Settle.

## 3. Abang Grab: bigger cards, and a better pick

- **Layout:** the three cards fill most of the screen, centred vertically. They're shown as a fan of three overlapping cards, each about
  46% of the screen width, turned −10° / 0° / +10°, with the middle one raised.
  - Tapping a card brings it to the front, bigger.
  - A **keep** button under the fan confirms the pick. With bigger, overlapping cards, a tap to read must not count as a pick.
  - **Not now** stays.
- **Rarer cards:** the three always include at least one rare or epic card while the deck's current round still has one.
  - The draw still comes from the deck: if the first three are all common, the third is swapped for the next rare or epic card in
    the round.
  - The cards not kept still go to the bottom, as today.

## Approaches

These changes are small, and each has one sensible way to build it on top of what ships:
- relabel and redraw (not a new kind)
- a rule change inside `judgeSettle`
- a layout change plus one swap rule in `grabOffer`

A brand-new `pontianak` kind was rejected: it would need a migration and break running games, for no change in play.
