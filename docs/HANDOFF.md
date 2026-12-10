# Kejar: handoff notes

Start here on a new machine or in a new Claude session. Last updated 2026-11-23.

**Read `docs/superpowers/specs/2026-10-30-kejar-rules.md` first.** It's the single source of truth for the game (Core and Full modes, every number, which spec owns what, and what's still open). The notes below are history and status.

## What Kejar is
A web app for organised, real-world chase games (runners vs chasers, with marshals) in parks, run as paid events in Malaysia.
- Current rules: `docs/superpowers/specs/2026-10-30-kejar-rules.md`
- Original full design: `docs/superpowers/specs/2026-10-19-kejar-design.md`
- Roadmap: `docs/superpowers/plans/2026-10-20-kejar-roadmap.md`

## Live
- App: https://kejar-eosin.vercel.app (Vercel auto-deploys every push to `main`)
- Repo: https://github.com/howbentan/kejar (private)
- Database: Supabase. Migrations `0001`, `0002` (spike; `0002` drops spike tables, not yet run) and `0003_game.sql` (applied).
  - **Turn off** Supabase → Integrations → GitHub → "Deploy to production" if it's on. It would auto-run `0002`.

## Status
- **Plan 1 (foundation + ping spike): done.** Android push alerts work; iPhones untested (`docs/superpowers/spike-results.md`).
- **Plan 2 (core game): done and live.**
  - Create a game (pick the play area on a map), join, roles, tag linking
  - Hide, chase, pings and check-ins
  - Tag-rip catches (QR scan)
  - Jail and jailbreak, results
  - Marshal live view, ping ripple, synced timers, map with place names and a "Me" button
- **Plan 5 (power-up stations): done and live.** Migration `0004_powerups.sql` has been run in Supabase.
  - The host taps the map to drop up to 8 stations, and their QR cards print with the tags.
  - Players scan a station within 30 m during the chase. Runners get Decoy, Shield or Cloak; chasers get Flare or Focus.
  - Each player can claim a station once, a station locks for 60 s after a claim, and a hand holds 3.
- **Plan 3 (marshal and safety tools): done and live.** Migration `0005_safety.sql` has been run in Supabase.
  - Runners and chasers have SOS and Report buttons. Marshals and the organiser get an alert list with a Handled button, and lime pins on the map.
  - Automatic alerts: left the play area (>20 m out), missed 2 check-ins, chaser left the start early, and catches to check.
  - Pause and resume for everyone (clocks freeze), and removing a player.
  - The organiser and marshals can turn on SOS alerts for their phone.
  - SOS, reports and removals are also written to `safety_records`, which is never read by the app.
- **Plan 4a (organiser accounts): done and live.** Migration `0006_organisers.sql` has been run.
  - Organisers sign in through invite links.
  - Marshals can be pre-assigned with personal links.
  - Roles are shuffled in the lobby.
- **Plan 4b (real parks and saved arenas): done and live.** Migration `0007_arenas.sql` has been run.
  - Organisers search a park by name. Its OpenStreetMap outline comes in with lakes cut out and toilets marked.
  - "Use part of the park" drops a circle (150–500 m) to use only part of a big park.
  - Organisers tap to place stations, the jail and the start, then save the park for their organisation. A "lakes not checked" mark with a Retry button appears when Overpass was down.
  - A game can adjust its spots for that game only.
  - Marshals get a setup map in the lobby.
  - Lakes count as outside for the "left the play area" alert.
  - The endgame shrinking zone can reuse `buildPlayArea` (`app/shared/playArea.ts`) with a smaller circle.
  - Walk-only and hand-drawn no-go zones were dropped (owner's decision); walk-only is a briefing rule.
  - Overpass's main server is often overloaded. Lookups wait up to 60 s; a failed one leaves the park marked "lakes not checked".
- **Penjara (branch `penjara`, built 2026-11-11, not merged yet): the Penjara rescue, the Penjara reel and `5 minutes left`.**
  - **Before merging: run `supabase/migrations/0017_penjara.sql` in Supabase first.** The game select now reads `rescue` and `five_warned_at`, and players gain `reel_pulled_at`. Without the migration those columns don't exist and every game poll fails.
  - **The held-key rescue (rules §9a; branch `worktree-penjara-hold-rescue`, 2026-11-17, replacing the 10-second rescue). Run `supabase/migrations/0026_hold_rescue.sql` before merging.**
    - A free runner scanning the Penjara code claims the rescue, then presses and holds `HOLD` for 20 s of held time within 30 m. Let go and the key waits 5 s, then resets (`Rescue reset.`). The key clicks once per 5 s held.
    - Only the server's clock counts held time. The phone beats every 1 s while the thumb is down (a fix, or the key itself with no fix); 3 s with no beat counts as let go at the last beat. It frees only on held time a beat has confirmed.
    - One rescuer: a second runner's scan is told `{Name} is already breaking them out.`; the rescuer's own re-scan resumes. No joining.
    - Chasers get `Rescue starting at Penjara!`. Jailed runners see the lock turning (`{Name} is breaking you out`), marshals a one-line banner.
    - Catching the rescuer, a clear fix outside 30 m, the rescuer going out, or Penjara locked fails it (`rescue-failed` with a reason; a chaser's feed never names a rescuer who walked away). Success frees everyone not already freed once (`Jailbreak! {n} Dikejar free.`), each with a 10 s head start against tag-scan catches. A pause freezes it. Dato Seri's Settle still frees at once.
  - **The Penjara reel (owner's decision, 2026-11-11, replacing the dare reel).**
    - One pull per jail stay, at Penjara. The slots are one lime free slot among nine black, and the server picks (about 1 in 10). A runner whose escape is used sees all black.
    - A black slot plays the owner's clip `app/public/sounds/black-slot.mp3`. A free slot plays a generated fanfare. There's a mute toggle per viewer.
    - A free slot posts `{name} pulled the free slot. Keluar penjara!`. Runners who are out for good now run a GPS watch at Penjara too.
    - **To do before paid events: check the licence of `black-slot.mp3`.** The vine boom is not in; it waits on its own licence check, and the fanfare stands in for it.
  - **`5 minutes left`.** Once per game, at 5 minutes on the chase clock, one feed line and one push (`5 minutes left!`) go out, and the clock turns lime for the rest of the game, on the chase screens and the marshal's. It never fires during a pause or a final whistle. A game that starts its chase with 5 minutes or less left warns straight away.
- **How to play (branch `how-to-play`, built 2026-11-11, not merged yet): the story that briefs every phone (motion design §8.8, rules §10 item 3).**
  - **Before merging: run `supabase/migrations/0018_how_to_play.sql` in Supabase first.** The game select now reads `briefed_at` and the player selects read `brief_opened_at` and `brief_ready_at`. Without the migration those columns don't exist and every game poll fails.
  - `Brief the players` in the organiser's lobby checks now opens the story on every runner and chaser phone, and shows `N of M ready` and who is still reading. It never blocks Start. Players who join later get the story when they join.
  - Marshals get no story (they get the organiser's crew brief). Nothing in it names Dato Seri or Bomoh.
  - The cards are per side (Dikejar 7, Kejar 6, or 7 with the snapshot switch on), 7 s each, tap right for next and left for back. The last card is `I'm ready`.
  - The `How to play` link in game reopens the story at any time.
  - The scenes are stick-figure doodles in `app/src/game/doodles/index.tsx`, ported from mockup 18: Dikejar in a white armband, Kejar in a lime vest, every stroke drawn twice, a line boil on the root `<svg>`, and a 1.5 s draw-on. All of it is still with reduced motion. The power-up scenes reuse the sticker art for this mode's deck.
- **New legendaries (branch `worktree-plan-e2-legendaries`, built 2026-11-12, not merged yet): Super Ring and Mak Kau Hijau, one legendary per side (new power-ups design §6, rules §3 and §4).**
  - **Before merging: run `supabase/migrations/0020_legendaries.sql` in Supabase first.** It adds the ring and hijau stashes, `games.hijau`, `players.arrest`, the new claim functions and the four-colour `secret_cards` check. Without it every game poll fails.
  - **Print the orange and green cards from `/host/kit` before the next Full game.** Each organisation now has four secret colour sets (yellow, orange, purple, green), A–C each. The app may pick Super Ring or Mak Kau Hijau, and there's nothing to hide without the card.
  - **One legendary per side.** The organiser switches Dikejar legendary and Kejar legendary On or Off (both stickers show on each row). The app secretly picks Dato Seri or Super Ring, and Bomoh or Mak Kau Hijau, when the game is made. The walk and packing list name the colour to hide; players never learn which is in play until it's found.
  - **Super Ring (cheese orange, runners).** Found from a hidden stash, it sits in the slot as `ON · WAITING`. The next time the holder would go to Penjara it's house arrest instead: the house-arrest screen shows a 26 m circle and a 2:36 countdown, keeps the screen awake and sends a fresh fix every 5 s. After an auto-jail or Mak Kau Hijau the runner has 60 s to open Kejar (`Open Kejar to start house arrest`). Leaving the circle, or no fresh fix inside at the end, is `Bail revoked. To Penjara.`; staying is `Free! Super Ring is spent.` The catching chaser can never catch that runner again. Marshals can `Undo kejar` a live catch arrest.
  - **Mak Kau Hijau (deep green, chasers), v2 (owner's decision, 2026-11-13).** Works on claim. Every free Dikejar gets a push and a full-screen flat green takeover (tap screen A): the sticker, `mak kau hijau!`, a black panel with a 20 s countdown and draining bar, and a black `Tap the green` pill. Tapping shows them to every Kejar as an exact green-ringed dot where they tapped, until the next ping. A missed tap is Penjara (`Mak kau hijau got you.`), and then Penjara is locked for 3 minutes (`Penjara locked · m:ss`; no rescue, Settle or reel). It's all void if the push batch went out less than 15 s before the deadline. Marshals' phone-problem undo and `Undo kejar` work through the lock. 0020 was edited in place for this (tap fixes, `lockedUntil`, `resume_game`).
  - **The Penjara ticket reads in English now** (`ENTRY TICKET`, `IN AT`, `DISTANCE TO GATE`, `NOT PAID, WALK TO THE GATE`, `KEEP THIS TICKET TO EXIT`), with no small echo lines.
  - Mockups: `docs/superpowers/mockups/2026-11-12-new-legendaries/index.html`.
  - **To check in a real game:** the house-arrest release on a still phone in a pocket (the 5 s fresh fixes), how the green takeover feels on iPhone with push, and whether 20 s and the 15 s late-push line are fair on a slow phone.
- **The endgame: Bomba, Hang Hebat and PKP (branch `plan-e3-endgame`, built 2026-11-13, not merged yet).** Design: `docs/superpowers/specs/2026-11-13-kejar-endgame-design.md`; summary in rules doc §9d.
  - **Before merging: run `supabase/migrations/0021_endgame.sql` in Supabase first.** It adds the `games.endgame` column and the functions `claim_endgame_reveal`, `claim_bounty`, `clear_bounty`, `set_wanted` and `add_twin`. The endgames default (all on) lives in code, not the migration. Without it every game poll fails.
  - **How it works.** One endgame is rolled in secret at game start (Core always gets Bomba; Full picks from the ones switched on). It is revealed lazily on a poll: 10 minutes left for Bomba and Hang Hebat, 5 for PKP (one push with the `5 minutes left!` warning). Everyone gets a takeover, a push, a feed line and a chip.
  - **Bomba:** pings at 8, 6, 5, 4, 3, 2 minutes left, then an exact "Last call" at 1 (no fuzz, no Ponteng; house arrest stays hidden; Gostan still moves the dot). **Hang Hebat:** the longest-free runner is wanted and only they decide the game; an undo clears the bounty only if it undoes the out that claimed it. **PKP:** no rescue, reel or Settle, and station claims are doubled (Abang Grab is not).
  - **Secret kept.** Only the organiser's setup screen has the endgame switches. Players and marshals get just "an endgame may happen" for the how-to-play card. Jailed runners see the reveal live.
  - **To check in a real game:** how the takeover and the chip feel on a phone with push, whether Bomba's pings feel fair to runners, and whether Hang Hebat's wanted poster is clear to the Kejar.
  - **Next design: Banjir Kilat** (the flood). It has a name, logo and colour only, and needs rules worked out against Luar Garisan and the outside alerts (design §10).
- **The Ink map (branch `feat/ink-map`, built 2026-11-23, not merged yet).** Spec: `docs/superpowers/specs/2026-11-23-kejar-map-look-design.md`; plan: `docs/superpowers/plans/2026-11-23-kejar-map-look.md`. No migration.
  - **What changed on every map.** The Ink look: black, white and greys, with lime only for game pieces. Map names are lowercase in the owner's Kejar Hand font, from our own glyph files in `app/public/fonts/Kejar Hand Regular/`. The credit is now the slim `MapCredit`, which still names OpenFreeMap as its terms require.
  - **Flat/3D button.** A round button flips the map between flat and 3D; the choice is remembered per device in localStorage `kejar.map3d`. In 3D, players' j's float.
  - **Stations** are volt diamonds with no numbers, and turn red while locked (the server now sends `lockedUntil` per station). In 3D the gem drops to the ground with a small m:ss countdown and rises when the lock ends. On organiser maps the Tupperware are gold (Dikejar) and purple (Kejar) diamonds.
  - **Arena setup** (`PlaceMap`) has the same look and button. Float layers sit under the alert pins, so alerts are never covered. Motion is off under reduced motion and when the page is hidden.
  - **Rebuilding assets.** `npm run glyphs` (in `app/`; needs Python 3 with Pillow, NumPy, SciPy and fontTools; the Geist fallback TTF is vendored in `app/scripts/hand-font/`) rebuilds the glyph files. `python -I scripts/build-map-markers.py` rebuilds the marker PNGs.
  - **Checked.** Typecheck clean, 2231 tests pass. In a browser on local arena setup: handwritten names, dashed paths, slim credit and volt diamonds; the 3D button raised buildings and floated the gems and was remembered; tapping a floating gem removed the station; glyphs load from our own origin; no console errors.
  - **Not done yet.** Phase 2 (our own Malaysia map file on Cloudflare R2, credit down to "© OpenStreetMap") is a separate plan. The in-game map (players, the claimed-station drop and countdown) is covered by unit tests but has not been seen in a browser during a live game.
- **Plan 6 (polish): not started.** Replay, share card, 24 h deletion, 12-month safety-record deletion.

## Decisions made since the design doc (not yet in the spec)
- Brand: **kejar.**; colours **Volt #C6FF3D, black, white** only; fonts Geist and Geist Mono.
- Catch: **armband velcro tag rip**, then the chaser scans the tag's QR code.
  - Only a runner fix ≤20 s old can reject a catch as too far.
  - The chaser needs a location from the last 60 s.
- Runners keep phones pocketed and check in at pings; chasers and marshals keep the page open.
- **Kejar stays a web app** (owner's decision, 2026-10-24). No native app, no Capacitor wrapper, no Bluetooth catching: Bluetooth distance is unreliable, it goes through walls, and iOS restricts it.
- MapLibre **v5** (v6's separate worker broke production builds).
- **Focus/Pak Guard's reveal radius is 75 m, not 150 m** (owner's decision, 2026-10-28), to keep it clearly weaker than the chaser legendary power-up being designed alongside it. `FOCUS_M` in `app/shared/views.ts` already reflects this.

## Open discussion (undecided)
**Endgame intensity (superseded 2026-11-13).** Bomba, Hang Hebat and PKP are built (see Status); Banjir Kilat is the next design. The older proposal, kept for history:
- Pings speed up: every 2 min in the last 10 minutes, every 1 min in the last 5 (not 30 s).
- The play area shrinks in the last 10 minutes.
- A "Last call" exact ping 1 minute before the end.
- Endgame visuals.

Also floated: surprise missions, a bounty on the longest survivor. **Malaysian power-ups (designed 2026-10-28, not built).** `docs/superpowers/specs/2026-10-28-kejar-malaysian-powerups-design.md`.
- Funny, local renames: Gostan, Durian, Ponteng, Mat Rempit, Pak Guard (now 75 m, not 150 m — see below).
- New power-ups: Toyol and Ah Long ("take away"), and Abang Grab (see the top 3 cards of your deck, keep 1, sealed).
- Local names stay; everything players read is plain English (rules doc §6).
- Stations draw from a shared deck per side (power-ups §5b).

**Jail gets a dare wheel, plus a rare runner escape power-up, Dato Seri (designed 2026-10-28, checked and ready for a plan, not built; 2026-10-30: two modes, a hidden QR stash by default or the quest-giver, in yellow as the one legendary, §4a–§4b).** Events are designed to run with **two people**: the organiser as roaming marshal plus one helper at Penjara (motion design §6.6). The marshal's SOS screen is §6.5. `docs/superpowers/specs/2026-10-28-kejar-jail-dato-seri-design.md`.

**Bomoh, the legendary power-up for chasers, mirroring Dato Seri (designed 2026-10-30/31; hidden-stash mode built 2026-11-10 on branch `kejar-bomoh`, see its entry below).** `docs/superpowers/specs/2026-10-30-kejar-chaser-legendary-design.md`. Named and coloured 2026-10-31: **Bomoh**, **purple** (not Dato Seri's yellow — the two need to stay visually distinct). Grants the same way Dato Seri does: a hidden stash by default, the ritual as an optional staffed mode when there's a spare volunteer. Doodle card art mocked up in `docs/superpowers/mockups/2026-10-31-chaser-legendary/`.

**Check-in and jail fixes (designed 2026-10-30, not built).** `docs/superpowers/specs/2026-10-30-kejar-checkins-counterping-penjara-design.md`.
- A check-in only counts in the 45 s before a ping (the alert moves from 30 s to 45 s).
- Two missed check-ins in a row send a runner to Penjara automatically (one miss is free).
- Optional organiser switch: at check-in, runners see a fuzzy snapshot of where the chasers were when the alert went out.
- "Jail" becomes "Penjara" for players.
- **Build this first, before the playtest and before the other two designs.**

**Motion design (designed 2026-10-30, not built).** `docs/superpowers/specs/2026-10-30-kejar-motion-design.md`, with mockups in `docs/superpowers/mockups/2026-10-30-motion/`.
- Uses the Motion library.
- The catch "dikejar!" stamp, plus bars and a walk-to-Penjara guide for the caught runner.
- A press-and-hold SOS bar with "What's happening?" reasons; disputes go through SOS.
- Report and feedback move to the results screen.
- A pick-a-card lucky dip for power-ups.
- **Connection states added 2026-10-31** (§8.10): buffering, lost signal (ties to the marshal auto-jail undo), reconnected, and two failed-action variants, one of them a tease ("Kepala bapak kau!"). Widens the plain-English-on-screen rule further than "Pak Pulis" did; flagged, owner's call. An earlier ambient-radar pass the same day was judged too much and reverted — see §8.10's note.

**Locked 2026-10-30: power-ups are one slot per player** (Malaysian power-ups design §5a).
- A slot stays busy while its effect runs.
- Mat Rempit is one at a time, with a 3-minute team cooldown.

**Plan E1 (branch `plan-e1-deck-cards`, 2026-11-12): three new deck cards.** **Before merging: run `supabase/migrations/0019_new_deck_cards.sql` in Supabase first.** Design: `docs/superpowers/specs/2026-11-12-kejar-new-powerups-design.md`. Full mode only.
- **Cheese Ais** (runners): pick one chaser and freeze their power-up slot for 3 minutes (no stacking). A frozen chaser sees `FROZEN · m:ss` and can't use or claim a card (`Brain freeze! Wait m:ss.`). The picker is `app/src/game/FreezePicker.tsx`; a runner with no valid chaser gets `No Kejar to freeze right now.` and nothing is sent.
- **Nasi Lemak KFC** (both sides): your next card arrives or works twice. Using it shows `COMBO READY`; the next card delivered (station, Abang Grab) comes as two rows, one with `twin_of` set, and the hand shows one card with a `×2` badge. A second Nasi Lemak KFC is refused while one is ready. A doubled Durian's second shield starts when the first one is done.
- **Tee And Gee** (chasers): drops a hidden 40 m toll gate at the chaser's spot. Runners within 40 m of it show exactly at the next ping (`revealedBy: 'toll'`). Only chasers get `tollGates` in their view; the chaser map draws a small lime `GATE` pin and a soft halo around toll-revealed dots.
- New sticker art for all three (`stickerArt.ts`) and Full's setup card lists them.
- **The Full deck counts change** (three new kinds are shuffled in), so deploy between events, not mid-game.
- Not checked in a live browser: the `/api` functions only run on Vercel, so the new UI is covered by component tests and `testView` fixtures. Do a visual pass on the deployed preview.

**API hardening (branch `api-hardening`, 2026-11-04): the game API holds up against abuse.** **Before merging: run `supabase/migrations/0012_rate_limits.sql` in Supabase.** Without it the request limiter fails open and logs an error on every request, and `location` falls back to a plain insert (no 2 s gap) and logs `[api/game] add_position missing — run 0012` once per instance. The migration is safe to run again.
- Bad request bodies get a clean 400 `Bad request`, including malformed JSON (which `@vercel/node` throws on when `req.body` is read); unexpected errors are logged (`[api/game]`) and answer 500 `Something went wrong — try again`. Game codes and card draws use crypto randomness.
- Request limits: 120 per minute per token; 200 per minute per IP for `join`, `redeemOrganiserInvite` and `redeemMarshalInvite`, always keyed by IP whatever token they carry (their own `join-ip:` bucket, so a group of up to 80 can join from one carrier IP); 60 per minute per IP for any other request without a token; and 30 per minute per IP for refused (401/403/404) answers. Over a limit the answer is 429 `Too many requests — wait a moment and try again`. A poll that gets a 429 retries quietly on the next poll.
- Lobbies are capped at 40 players (`This game is full`; organiser marshal invites aren't capped). Streamed `location` writes must be at least 2 s apart, except that the first fix inside an open check-in window (scheduled or bonus, alert to reveal) always lands, so a phone's re-send right after the alert is never dropped. `location` accuracy must be a finite number of 0 or more (clamped to 5,000), else 400. Scans always record their own fix and never fail on accuracy: a bad value is stored as 0, and anything over 5,000 as 5,000.
- Security headers on every page (`app/vercel.json`): nosniff, strict-origin-when-cross-origin referrer, no framing, camera and location allowed for the site only, microphone off. A full script CSP is left for later: it needs a browser check of the map tiles, OpenStreetMap, the QR worker and the fonts.

**Plan D (branch `plan-d-full-mode`, 2026-11-03): Full mode's extras.** Migration `0011_full_mode.sql` has been run in Supabase (2026-11-03), so it's ready to merge. The app now reads and writes `games.dato_stash` (every new game is created through it) and `powerups.taken_at`/`sealed`/`offer`, and calls its `steal_card`, `open_grab`, `pick_grab` and `claim_dato` functions, so without it every game breaks, Core included. It runs in one transaction and is safe to run again.
- Toyol (runners) and Ah Long (chasers) take one random unused card from a random free player on the other side. The feed never names who; the victim gets their own line. Nothing to take: the stealer keeps theirs.
- Abang Grab shows the top 3 cards of your side's deck; you keep one, sealed (it can't be stolen), and the other two go to the bottom.
- The chaser-snapshot switch (Full only, off by default): at check-in, runners see where the chasers were at the alert, fuzzed 30 m. Chasers get a `SNAPSHOT TAKEN` chip, and chasers and marshals get a feed line.
- Dato Seri's hidden stash: a Full game is given one of the organiser's printed yellow cards, which is reused game after game until it's found (organiser setup changed this from a code per game). Its print link sits in Organiser tools in the lobby (never the public tag sheet). Only the organiser drops it at the card; marshals can't. Runners and chasers see an unlabelled yellow `?` zone; the first free runner to scan it gets Dato Seri, and the feed only says `Something legendary was found.`
- Settle: a jailed Dato Seri holder frees themselves plus up to 2 others from the Penjara screen.
- **Follow-up (from before Plan D, not fixed here):** the runner ping fuzz (and the Gostan decoy spot) is seeded from public values, the player id and ping number (`app/shared/views.ts`, runner dots), so a chaser could undo it and spot Gostan decoys. Seed it with the secret deck seed, as the snapshot and the Dato zone already are.

**Plan C2 (branch `plan-c2-moments`, 2026-11-02): the big moments.** **No migration is needed.**
- Doodle stickers on every Core power-up, and the lime-framed card front and ornate card back.
- The marker scribble (shapes only, lime, drawn in under 2 s; appears already drawn with reduced motion), including a black tick across "Checked in".
- The catch: the chaser gets a lime flash and the `dikejar!` stamp; the runner gets the five bars with the stamp on a black plate, then "Ben got you." (name underlined), one of the owner's five lines, and a walk-to-Penjara guide that uses the phone's own GPS and never sends it.
- Auto-jailed: the bars with `2× MISSED`, the check-in times it was judged on with the misses struck out, and "Tell a marshal →", which opens SOS with "Something else" picked.
- The lucky dip: "CLAIMED · Station 3 ✓", five face-down cards, a 3 s pick (tap or flick, or the spotlight picks), one card flips, "Got Durian!" with the marker. Refusals name the station. The scanner has a lime viewfinder.
- The slot: sticker plus READY, "9:42 LEFT" for a running Durian, "UNTIL THE NEXT PING" for others, and "TEAM COOLDOWN · 2:14" for Mat Rempit.
- The ping ripples out from your dot and each circle appears as the wave passes it (the old ping card stays on the marshal screen only).
- Moments play once, and only within 15 s of the event, so reopening Kejar doesn't replay them.
- **Left for C3/D:** the Pak Guard 75 m ring, the auto-jailed circle sliding to Penjara, Dato Seri's yellow marker and foil, and Abang Grab/Toyol slot states.

**Plans C3 and D written (2026-11-02, not built).** `docs/superpowers/plans/2026-11-02-kejar-plan-c3-polish.md` (marshal SOS takeover, post-game report, Pak Guard ring, auto-jail slide-off) and `docs/superpowers/plans/2026-11-02-kejar-plan-d-full-mode.md` (Toyol, Ah Long, Abang Grab, the chaser-snapshot switch, Dato Seri's stash and Settle). Chosen execution: subagent-driven.

**Fair play (branch `fair-play`, 2026-11-11): late pings, catch plausibility, Durian, Undo kejar, New phone and a 30-day data wipe.** Design: `docs/superpowers/specs/2026-11-11-kejar-gameplay-audit-fixes-design.md` (Plan 1). Plan: `docs/superpowers/plans/2026-11-11-kejar-fair-play.md`. **Before merging: run `supabase/migrations/0016_fair_play.sql` in Supabase first.** The game select now reads `games.final_whistle_at` and `games.wiped_at`, and game creation writes them, so if the code ships first every game select fails, Core included. The migration is one transaction with every step guarded, and is safe to run again.
- Late pings: a missed check-in counts toward auto-jail only if its alert push went out at least 25 s before the reveal. A skipped ping neither adds a miss nor resets the count. Schedule check-in mode treats every ping as warned. Chaser, marshal and organiser screens stay awake (Wake Lock) during hide and chase.
- Catches: refused if the chaser is further than 50 m + both GPS errors + 6 m/s x the runner location's age (capped at 10 min) from the runner's last spot, with `Can't confirm that one. Get closer and try again.` Marshals and the runner only hear about borderline catches (over 80% of that limit).
- Durian: the stung chaser can never catch that runner again this game, and no chaser can catch them for 15 s.
- Undo kejar: marshals and the organiser can undo a runner's latest catch while they're still caught by it. It doesn't use their escape, removes the catch from awards and is logged (`A marshal undid a kejar. {runner} is back in.`).
- Final whistle: when nobody is left free (a catch, an auto-jail or a removal), the game waits 60 s (`Last Dikejar caught! Final whistle in 60 s.`, or `No Dikejar left free! Final whistle in 60 s.` when a removal or Luar Garisan put the last one out) so a wrong last catch can be undone. A pause freezes the hold like every other timer. After the 60 s the result is final. If time runs out during the hold, an undo then ends it as a Dikejar win. Removing a player goes through the same check (audit L1), and removing every runner doesn't end the game early: it ends at time-up as a Kejar win, since no runner is left free.
- Fresh check-in spots: a location older than 20 s isn't re-sent by a check-in, and the phone asks for a fresh fix.
- New phone: a marshal or the organiser makes a one-time 30-minute link that moves a runner or chaser to another phone. The old phone stops working. Button: `New phone`.
- Data wipe: 30 days after a game ends (32 days after it was made, if it never recorded an end), its locations, phone links, marshal invites and push subscriptions are deleted, safety records keep only their type and time (text, names and positions are cleared, so the counts stay), player names become `Dikejar N` / `Kejar N` / `Marshal N`, tokens are replaced, and names, free text and positions are stripped from events. Results stay. It runs from the organiser's New game screens, so there is no server tick.
- **Owner's to-do (not code):** read Vercel Hobby's non-commercial terms before any paid event; get park permits and brief the park for the public alarm; decide what to do if Overpass (the map data service) is down on game day; and watch the free-tier load of about 30 phones polling every 3 s.

**Bomoh (branch `kejar-bomoh`, 2026-11-10): the chasers' secret purple legendary, hidden-stash mode.** Design: `docs/superpowers/specs/2026-10-30-kejar-chaser-legendary-design.md` (§2, §2a-§2e). Plan: `docs/superpowers/plans/2026-11-10-kejar-bomoh.md`. **Before merging: run `supabase/migrations/0015_bomoh.sql` in Supabase first.** `GAME_COLUMNS` now selects `games.bomoh_stash`, so if the code ships first every game select fails, Core included. It adds that column and the `claim_bomoh` function, runs in one transaction with every step guarded, and is safe to run again.
- What it does: the organiser hides one of their printed purple cards in the play area. The first chaser to scan it within reach claims it, and it works the instant it's claimed: there's no hand card and no sticker. For the next 2 ping reveals after the claim, every free runner's exact spot is shown to the whole chaser team (every chaser, not only the finder), with a purple ring. Players see an unlabelled purple `?` zone (150 m) round the card until it's found, and the feed only says `Something legendary was found.`
- Rulings: Bomoh never sits in a hand, so it takes no slot and Toyol can't take it. It has its own purple card set (A-C, reused game after game until found, like the yellow ones), its own `bomoh_stash`, and its own wrong-scan count: 3 missed purple scans lock a player out of Bomoh only, never Dato Seri, and the reverse (each `stash-miss` event is tagged `data.legendary`; untagged ones predate Bomoh and count as Dato Seri's). The organiser-setup rulings are mirrored: R8 (Full to Core releases the purple card too, and switching back assigns it fresh, not dropped) and R9 (no free purple card keeps Bomoh wanted and tries again; the organiser is told `Reprint a purple card to use Bomoh.`).
- Old purple prints still work: purple cards printed from `main` before this branch carry a ★ QR (`KEJAR:DATO:<code>`). The server treats a ★ scan whose code is this game's purple card (and not its yellow one) as a Bomoh claim, so organisers don't reprint. New prints use `KEJAR:BOMOH:<code>` (`/print/card#bomoh/<code>`; a bare `#<code>` still prints a ★ card).
- Organiser screens: the lobby has one closed `Organiser tools` toggle holding both hidden cards, so the open screen's buttons look the same whether Bomoh is on or not, and its notices (`Hidden card is off for now. Reprint a card to use it.`, `Hidden card is off for this game. Pick it up.`) cover either card without naming one. The purple card's pin is purple, the walk's purple step says `Somewhere quiet. Behind a tree, under a bin.` (or `Somewhere quiet, away from the yellow one. Behind a tree, under a bin.` when Dato Seri is on too), and the drop action is `dropBomoh`.
- Copy: a chaser who claims it sees `Bomoh found! Every Dikejar shows up for Kejar at the next 2 pings.` A runner who scans the purple card is told `Not for your side.` Other refusals use the same plain stash lines as Dato Seri (`Get closer.`, `Nothing here.`), never naming a station.
- **Not built:** the ritual (staffed) mode, and a purple reveal animation for the claim. **Still owed before merge:** a manual browser check of the purple zone and ring.

**Organiser setup (branch `organiser-setup`, 2026-11-09): a five-step new game, a print-once kit and a "Before you start" lobby.** Design: `docs/superpowers/specs/2026-10-30-kejar-organiser-setup-design.md`. **Before merging: run `supabase/migrations/0014_setup.sql` in Supabase first.** The game select now reads `games.kit`, so without it every game fails, Core included. It's additive and idempotent (one transaction, every step guarded), so it's safe to run on the live database ahead of the merge.
- The kit is printed once and reused: armbands #01-#40 (always packed in full), the Penjara and station cards, and one set of secret cards per organisation (yellow A-C for Dato Seri, purple A-C for Bomoh), made on the organiser's first read. Nothing is printed at the venue. The only reprint is a found or retired secret card, done at home.
- Secret cards: the app picks which one a game uses. A card is reused until it's found (then it's retired and waits for a reprint). If no yellow card is free, a Full game is still created, still wanting Dato Seri but with no card, and the organiser is told `Reprint a yellow card to use Dato Seri.` (ruling R9).
- No free card recovers (R9): a lobby that wants Dato Seri but has no card keeps the setting on and tries for a free card again on `setMode` to Full, on a drop, at the start and on the organiser's own `state` poll. Player and marshal polls never run that re-check (or the 24 h one), so they cost nothing extra. The notice stays until a card is assigned: in the packing list, behind Organiser tools, and on the lobby as the neutral `Hidden card is off for now. Reprint a card to use it.` If there's still no card at the start, the game starts with Dato Seri off and the lobby shows `Started without the hidden card. Reprint a card for next time.` with `Go to the game`. Only the organiser's own views and the organiser-only print link carry a secret card's code, letter or stash spot; players, marshals, the helper's walk and the public print sheet never do.
- The five steps: park, Core or Full, settings (the button says `Create game`), crew (`Send invite links`, suggesting you plus 1 helper up to 20 players, then about 1 more marshal per 10), and the packing list. The packing list (`PackList`) ticks as you go, and `Walk the park` is a map guide that walks you to each card and ticks itself once every non-secret card is placed. A marshal gets the same walk with no secret card, no stash step and an `OF N` count that leaves it out.
- Lobby: the code, a `CORE`/`FULL` badge and `Change` (calls `setMode`; mode changes only in the lobby, never after the start). Under it, `BEFORE YOU START` has four checks: `Kit placed`, `Helper joined`, `SOS alerts on` (the organiser and every marshal; the roster now carries `pushOn`, sent only in the organiser's and marshals' rosters) and `Brief the players` (a manual tick saved as kit tick `brief-players`). Unticked checks warn and never block Start.
- The Legendary cards setting lists Dato Seri and Bomoh. On this branch Bomoh was shown as `NOT BUILT YET`, with `Hidden stash` disabled so its value stayed `off`; the `kejar-bomoh` branch turns it on (see the Bomoh entry). The purple card set exists and can be printed.
- Player cap is 40 per game, counting everyone in the lobby (down from 80). "Expected players" only drives the crew suggestion and the vest count.
- Lobby card hold: a lobby holds its secret card for 24 h. After that the card is re-checked before it's used. A card that's already been hidden (dropped) stays with its lobby at any age while it still claims. A card that can't be kept is let go, never kept as if hidden: the lobby takes another free card, not dropped (so the walk asks for it to be hidden again), or waits for one as in R9.
- Cards in a running game: Retire or Reprint on a card a started game is using answers 409 `That card is in a game right now.` On a lobby's card, Reprint updates the code and, if the card was already dropped, clears the drop too, so the new print must be hidden again (R8). Retire gives the lobby another free card, or leaves it waiting for one.
- The print-once kit page is `/host/kit`. The organiser-invite link (`Invite another organiser`, then `Send invite`, giving `/organiser/<token>`) now sits at the foot of the new-game wizard (`/host/new`).
- Mode switch (R8): Full to Core releases the game's card (no stash, and the walk's secret step is no longer placed). Switching back to Full assigns a card fresh, not dropped. The walk's secret step, and the kit's `placed.dato` in every view, counts as done only when the stash is actually dropped, never from the saved flag alone. If no card is free when switching to Full, the lobby keeps wanting Dato Seri (R9). Switching Full to Core after the stash is dropped says `Hidden card is off for this game. Pick it up.` The lobby's open screen never names Dato Seri or the yellow card, because players look at it to scan the join code.
- Scan limit: 3 missed stash scans, then a player's further stash scans are ignored, even at the right spot. A miss is any wrong or unknown code, a scan when there's no stash, or one too far from it. Refusals that reveal nothing (not chasing, can't claim, a full slot, a lost race) aren't misses. A different player scanning at the right spot still claims it.
- Wrong-catch backstop (Task 8, Core too): a catch accepted on a runner location older than 20 s pushes the caught runner `Kena tangkap!` (`<chaser> caught you. Not you? Tap to tell a marshal.`). The link opens SOS with `Catch dispute` already picked, for runners only. Marshals get `Check catch: <who> by <chaser> (runner location old)`. A fresh runner location sends neither.
- **Not built:** quest-giver mode, and the how-to-play card (until then `Brief the players` is a simple tick). Bomoh came later, on its own branch (see the Bomoh entry).

**Luar Garisan (branch `luar-garisan`, 2026-11-09): leaving the play area twice disqualifies you for the round.** Design: `docs/superpowers/specs/2026-11-02-kejar-luar-garisan-design.md`. **Before merging: run `supabase/migrations/0013_luar_garisan.sql` in Supabase first.** The player select now reads `players.disqualified_at` (and the warning columns), so without it every game fails, Core included. It's additive and idempotent, so it's safe to run on the live database ahead of the merge.
- The rule: one report more than 20 m outside the play area (`OUTSIDE_MARGIN_M`) gives a warning push (`out-warned` event); a second consecutive one, at least 30 s after the warning, disqualifies. The 30 s grace stops one re-sent fix doing both. A report inside the margin resets the streak. It's permanent for the round, so coming back doesn't undo it. Nothing is evaluated while the game is paused, and jailed or removed players are never disqualified.
- Marshal `outside` alerts are unchanged (the one-time "left the play area"). Marshals also get a `luar-garisan` alert, plain English: `Aina #07 is Luar Garisan (left the play area twice)`. The roster shows a plain lime-outline `LUAR GARISAN` pill with `left the play area`, in the same cell as the Penjara pill.
- A disqualified player loses all awards and can't win. They can't catch or be caught (a catch is refused as `disqualified` or `already-out`), can't use power-ups, and aren't Toyol or Ah Long targets. A disqualified chaser's catches don't count. Jailbreak and Settle are refused for them. If the last free runner is disqualified, the chasers win, exactly as if they were caught.
- Screens: a disqualified runner gets a `Luar Garisan` screen (the line `Alamak, you left the play area. No winning this round, but you can still play along.`, the delayed spectator map and the feed). It has none of Penjara: no ticket, walk guide, Settle or scan button, and GameScreen routes to it before the Penjara check. A disqualified chaser keeps the chase screen with a banner, `Luar Garisan: your catches don't count this round, boss.`
- Copy (English, light Malaysian twist, no em-dashes): the first warning, a push and the in-app banner for runners and chasers alike, is `Eh, you're outside the play area! Balik within 30 seconds or you're out.`; the final pushes are `Luar Garisan lah! You left the play area, so no winning this round. You can still play along.` and `Luar Garisan lah! You left the play area, so no winning this round, and your catches don't count.` Refusals: `You're Luar Garisan lah, so that catch doesn't count.`, `Aiyo, that runner is already out of this round.`, `You're Luar Garisan, so no power-ups this round.`, `You're Luar Garisan, so you can't free anyone this round.`
- Accuracy, pause and the banner: a fix worse than 50 m (`LUAR_GARISAN_MAX_ACCURACY_M`) neither warns, disqualifies nor clears (the marshal `outside` alert still fires). Resume clears every pending warning. The warning is also shown in the app (`outWarned` on the view) as a banner on the runner and chaser chase screens, not only by push. A jailed runner is skipped by `mark_outside`, and `catchRunner` refuses a disqualified one.
- Map and feed: chasers no longer see a disqualified runner at all (no dot, no "never checked in" note); teammates' maps are unchanged, and the disqualified player's own spectator map is the delayed one. Everyone gets the feed line `#07 is Luar Garisan, out of this round.`; the warning has no feed line (it stays private to the player). The marshal header adds `· N Luar Garisan` when N is above 0.
- A disqualified runner keeps sending location while the app is open, on purpose: it only feeds the marshals' safety map and SOS. A disqualified player scanning the hidden Dato Seri stash card gets the neutral `Nothing here.`, so the refusal doesn't hint that it's a power-up.

**Plan C1 (branch `plan-c1-chase`, 2026-11-01): the one-screen chase, the SOS icon, the two-part feed and the check-in banner.** **No migration is needed.**
- Motion for React at the app root (honours the phone's reduced-motion setting).
- Every feed line says what happened, then what it means for your side (`→ …` in lime). Lines that need a runner to act get a lime outline and one buzz.
- `View.checkin` tells a free runner whether they're early, open, checked in or missed for the next ping, using the same window and since-release rule as auto-jail.
- SOS is a small Volt "!" on the status row of every player screen. Tapping opens a sheet; only a 1 s hold on its bar sends. Afterwards, "What's happening?" chips (and "With who?") fold into the marshals' alert. Report a player lives in the sheet until the post-game report (C3).
- Runner and chaser chase screens fit one phone screen: top bar, status row, the map, then a dock with the slot, one Scan button (stations, Penjara or tags) and the ticker.
- The check-in push now says `Ping in 45s — check in!` with when Kejar see you, and opens `/g/{code}?checkin=1`. Check this notification by hand on a phone at the next playtest.

**Plan B (branch `plan-b-slot-deck`, 2026-11-01): one power-up slot, the shared deck per side, Mat Rempit one at a time with a 3-minute team cooldown, Malaysian power-up names with plain-English copy, `DECK · N LEFT`, and the Core/Full switch with a lobby badge.** Before merging to `main`: **run `supabase/migrations/0010_deck.sql` in Supabase first** — claims call its `draw_card` function, so every station claim fails without it. Full's deck is Core plus Gostan until Plan D adds Toyol, Ah Long and Abang Grab.

**Check-ins follow-up (branch `plan-checkins-followup`, 2026-11-01): strict 45 s check-in window, release-aware counting, marshal "Phone problem: undo", and the auto-jailed Penjara screen are built.** Before merging to `main`: **run `supabase/migrations/0009_auto_jail_undo.sql` in Supabase first** (it widens `safety_records.type` so an undo can be logged; without it, the undo fails). Once merged, auto-jail is ready for players.

**Check-ins build (branch `plan-checkins-autojail`, 2026-11-01): auto-jail after two missed check-ins, `freed_at`, results, and the Penjara rename are built and reviewed.** Before merging to `main`: **run `supabase/migrations/0008_freed_at.sql` in Supabase first**, because the app now reads `players.freed_at` and every game breaks without it. Players shouldn't use auto-jail until the follow-up plan (`docs/superpowers/plans/2026-11-01-kejar-checkins-followup.md`: strict 45 s window, marshal undo, auto-jailed screen) is built too. Runners whose location is off now get a warning on the chase screen.

**Playtest (updated 2026-10-30): the owner will not playtest until everything is in place**, so design work continues first. The first build, when it starts, is still:
1. the check-in design (tight window, auto-jail, optional chaser view at check-in, Penjara);
2. one power-up slot plus the Mat Rempit rule, on today's power-ups;
3. motion design §4–§7: catch stamp, runner bars and Penjara guide, SOS bar with post-game report and feedback, lucky dip.

Then playtest with friends, then a run club. Note catches per game, jailbreaks, on-time check-ins, and power-up usage.

**Consolidated 2026-10-30:** one rules doc with a **Game mode switch, Core or Full** (rules doc). Core is the chase, check-ins, Penjara and four power-ups (Durian, Ponteng, Mat Rempit, Pak Guard). Full adds the rest and Dato Seri.

Designed 2026-10-30 (motion design §6.5–§8.5, power-ups §5c): the marshal SOS screen, a two-person crew, card art (doodle stickers), the ripple ping, the English feed, the results victory lap and the marker scribble. **Organiser setup designed 2026-10-30:** `docs/superpowers/specs/2026-10-30-kejar-organiser-setup-design.md` covers five steps, the kit checklist, walking the park and lobby checks. **Polished station claim, Dato Seri's yellow marker and foil, lobby and share tickets, role scramble, hold to confirm, and the logo loader designed 2026-10-30** (motion §7, §8.9). **Dato Seri's Settle now frees the holder plus up to 2** (rules doc §9c). **Auto-jailed screen and marshal undo designed 2026-10-30** (motion §5a–§5b). **All screens are now designed; next is build plans** (rules doc §12). **How-to-play story designed 2026-10-30** (motion §8.8). **Physical kit** in rules doc §5a: velcro strap tag, yellow chaser vests, orange marshal vests, MR.DIY list. **Chase screen designed 2026-10-30** (motion design §8.6–§8.7): one screen with no scrolling, plus a lock-screen notification with clock times (a live countdown needs a native app). Suggested next: the per-mode how-to-play card and the auto-jailed runner (rules doc §10), then plans and build (rules doc §12), then the endgame ideas above (the shrinking zone can reuse the Plan 4b play-area code); the owner hasn't chosen.

## Woki Toki setup (voice, 2026-12-01)

Woki Toki (the epic Dikejar push-to-talk card) runs on Cloudflare Realtime. Until these are done it is simply never
dealt, and everything else plays as before.

1. **Supabase → SQL editor:** run `supabase/migrations/0029_woki.sql` (the `woki` column and the `woki_member`
   function). Do this first: with the env vars below set but no column, using the card fails.
2. **Cloudflare dashboard → Realtime → SFU:** create an application. Note its **App ID** and **App Secret**.
3. **Cloudflare dashboard → Realtime → TURN:** create a TURN key. Note its **Key ID** and **API token**.
4. **Vercel → the kejar project → Settings → Environment Variables** (Production and Preview), add:
   `CF_REALTIME_APP_ID`, `CF_REALTIME_APP_SECRET`, `CF_TURN_KEY_ID`, `CF_TURN_KEY_TOKEN`. Then redeploy.
5. Only games created **after** this get Woki Toki in the Dikejar deck (Full mode).

Cost: Cloudflare's free tier is 1,000 GB a month; a 3-minute push-to-talk burst for ~10 phones is a few MB.

First real test (two phones on mobile data): start a Full game, give a Dikejar a Woki Toki, use it, join from both
phones, hold to talk both ways, check the "who's talking" panel, catch one runner and confirm they drop off within a
few seconds, then pause, resume and rejoin.

## Server tick setup (2026-12-02)

The game used to move on only when a phone polled. `api/tick.ts` now advances every live game, called every 10 s by
Supabase pg_cron (migration `0030_tick.sql`) while a game is in play. Until set up, games run exactly as before.

1. Make a secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. **Vercel → Settings → Environment Variables** (Production): add `TICK_SECRET` = that value. Redeploy.
3. **Supabase → SQL editor:** run
   `select vault.create_secret('https://<site>/api/tick', 'kejar_tick_url');` and
   `select vault.create_secret('<the secret>', 'kejar_tick_secret');`
4. **Supabase → SQL editor:** run `supabase/migrations/0030_tick.sql`.
5. Check: during a game, `select status_code from net._http_response order by created desc limit 5;` shows `200`s.

## Security follow-ups, run 2 (2026-12-07)

**Supabase → SQL editor:** run `supabase/migrations/0031_cooldowns_and_stash_lock.sql` (the `cooldowns` table and
`take_cooldown`, plus hand-locked `claim_dato`/`claim_ring`). Safe to run again. Until it runs, the app logs
`take_cooldown is missing` once per instance and behaves as before. Details: `docs/security-followups.md`.

Testing with a faked browser location: a jump bigger than about 15 m/s since the last fix is ignored, so after
moving the fake pin far, wait (500 m needs about 30 s) before scanning.

## Join cap and race tests (2026-12-10)

**Supabase → SQL editor:** run `supabase/migrations/0032_join_cap.sql`. It makes the database hold the 40-player cap:
46 phones joining at once used to let 42 in. Safe to run again; until it runs, the app's own check still catches
joins that aren't simultaneous. The ALIFF plan's migration is now `0033_aliff.sql`.

`app/api/_lib/races.live.test.ts` fires simultaneous requests at a real database (one catch from two scans, one
rescuer, one card use, one deal, one SOS alert, the cap). It is skipped unless `LIVE_SUPABASE_URL` and
`LIVE_SUPABASE_KEY` point at a throwaway local Supabase (`supabase start`); never point it at the live project.

## Setting up a new machine
1. Install Node 20+ and Git, then clone: `git clone https://github.com/howbentan/kejar.git`
2. `cd kejar/app && npm install`
3. Create `app/.env.local`, which is **never committed**. Copy the values from Vercel → Project → Settings → Environment Variables, or run `npx vercel env pull .env.local` after `npx vercel login` and `npx vercel link`. The keys are listed in `app/.env.example`.
4. `npm test` (172 tests should pass), then `npm run dev` for local development.
   - The `/api` functions only run on Vercel; local dev pages that call `/api` need the deployed site.

## Working with Claude on the new machine
Claude's chat history and memory stay on the device they happened on. In a new session, ask Claude to read this file plus the spec and the roadmap first.
