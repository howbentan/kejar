# Jom mamak: design

Date: 2026-12-12. Mockups: the **Jom mamak** page (MK1–MK4) of the canvas "Kejar jailbreak pop"
(https://claude.ai/artifact/DN4nFZKu9a6RqVQT2VEMKW). The mockup source is `app/mockups/redesign/MK*.html`
(not committed: the owner keeps `app/mockups/` out of git).

## Why

A Kejar night doesn't really end at the whistle: the group goes to a mamak. Today the game-over screen ends with Play
again and Home, and the group sorts out the mamak in a chat. "Jom mamak" makes that part of the game: players vote on a
mamak near the park, the organiser locks it in, and everyone gets one button that opens Waze to it. It should feel
local and fun (a ballot paper you mark with an X, an inked finger) and be genuinely useful (everyone ends up at the same table).

The idea was first raised on 2026-12-01 as "Mamak mana?" and parked in the share-card v2 spec.

## Goals

- From game over, every player can open "jom mamak!", vote for one of the 3 nearest mamaks, and change their vote
  until it's locked.
- The organiser sees the count, locks the winner (or any other option, or their own pin), and everyone's screen moves
  to the locked card.
- The locked card's doodled location button opens Waze, navigating to the pin.
- It costs nothing to run: OpenStreetMap only, no paid services.
- Game over opens straight onto the share card, with jom mamak just above the share bar.

## Non-goals

- Ratings, reviews or photos of the mamaks. (Google Places would cost money per lookup; scraping Google breaks its
  terms and the photos' copyright. The owner chose to drop ratings.)
- Google Maps or Apple Maps links. Waze only, as the owner asked.
- Booking a table, splitting the bill, a chat, or reminders.
- A secret ballot. The organiser sees the counts (not who voted for what).

## Anti-goals

- **Sending the group to something that isn't a mamak**, such as the temple that showed up in the test search. The
  organiser's lock is the human check; the filter should still keep obvious non-food places out.
- **A slow or broken game-over screen.** The share card and results must work even if OpenStreetMap is slow or down.
- **More words.** The owner dislikes wordy screens: labels stay as short as the mockups.

## Constraints

- Brand: black `#0A0A0B`, volt `#C6FF3D`, white `#F5F5F3`, red `#E63946`, Dato yellow `#FFD60A`, font `Kejar Hand`
  (lowercase only). Comic-panel buttons and cards from the comic kit.
- OpenStreetMap via the existing Overpass helper in `app/api/_lib/osm.ts` (its cache, User-Agent and 60 s timeout).
  Overpass can take 35 s+ when busy.
- Every action goes through `/api/game` like the rest (`app/api/_lib/actions.ts`), and phones see changes on their
  normal poll of `state`.
- The `events` table has no type check, so new event types need no migration.
- Only the game's location (the park centre) is sent to Overpass; nothing about players.

## Approaches considered

1. **The server finds the mamaks and runs the vote (picked).** At game end the server asks Overpass once for mamaks near
   the park, keeps the top 3 with the game, and votes, the lock and declines are game events. Everyone sees the
   same three options, the vote survives reloads, and it fits how the game already works. Costs a few new actions.
2. **The organiser's phone finds the mamaks** and sends the 3 to the server. Slightly less server code, but it depends
   on the organiser's signal at the end, and nothing is ready until they open it.
3. **No vote stored; the organiser shares a Waze link in the group chat.** Almost nothing to build, but loses the vote
   and the "who's coming" heads, which are what make it a feature.

The owner picked 1.

## The design (decided with the owner)

### Game over (MK1)

- When the game ends, a player (Kejar or Dikejar) lands straight on their share card, full screen, as the share screen
  draws it today in `app/src/game/shareCard/ShareCard.tsx` (Preview), without tapping "Share your card" first.
- At the bottom, over a fade: a big yellow **jom mamak!** button with a teh tarik doodle, then the existing share bar:
  red ✕, **save**, lime **share**.
- ✕, or scrolling down, leads to the rest of today's results screen: the summary, feedback, Play again (organiser
  only) and Home.
- Marshals and the organiser have no share card: they see today's results screen with **jom mamak!** added above
  Play again.

### Players vote (MK2): the kertas undi

- Title "mamak mana?".
- An off-white ballot paper, tilted about −1°, with a black outline and hard shadow. No counterfoil and no heading
  (the owner dropped both); the paper starts straight with the rows:
  - one numbered row per mamak (1–3), split by black lines: the name, a white walking chip (🚶 6 min), a black driving
    chip (🚗 2 min), the hours in green if known ("24 jam", "till 2 am"), and a mini doodle map where a party logo would
    be (the park as a green blob, a dotted lime path, a red pin where the mamak is, roughly in the right direction);
  - a box on the right of each row. Tapping it draws a hand-drawn black **X** there as a doodled animation: the first
    stroke draws itself, then the second, then the X pops slightly larger and tilts back with a few spark lines (about
    1 s in all). Tapping another row draws the X there and clears the old box.
- Under the paper, once you've voted: a raised finger with purple ink on its tip, and "dah undi. 8 of 11 voted".

### The organiser counts (MK3): kira undi

- Title "kira undi". The same paper, headed **keputusan** with "8 of 11 voted".
- Each row shows tally marks and "N undi" instead of a box. The leading row is lit volt.
- A big yellow **kunci <name>!** button locks the leader. Tapping another row first selects it instead, and the button
  follows.
- "none right? drop a pin" lets the organiser lock a place of their own.

### Locked (MK4): jom!

- Everyone's screen moves to the locked card: title "jom!", a doodled map with a dotted lime path from the park to a red
  pin, a **kunci!** stamp, the mamak's name, distance and hours, and doodle heads with "N datang".
- The doodled location button **bawa aku ke sana**, in Waze blue with a red pin, opens
  `https://waze.com/ul?ll=<lat>,<lng>&navigate=yes`. On a phone with Waze that opens the app; otherwise Waze on the web.
- **i'm good** declines: it records that you're not coming and takes you back to the home screen. The heads line reads
  "N datang · M tak": everyone still in the game counts as coming unless they tapped i'm good.

### Finding the mamaks (server)

- An Overpass search around the park centre for food places (`amenity` restaurant, fast_food, cafe, food_court) whose
  `cuisine` or `name` suggests a mamak.
- Ranked: well-known mamak names (Pelita, Kayu, Syed, Maju, Nasi Kandar, Ali, Mohd, and similar) first, then places
  marked open 24 hours, then nearest. Top 3 are kept.
- The 3 options are fixed for the game once found, so everyone votes on the same list even if the cache changes.
- If nothing is found, the vote screen says so and the organiser gets "drop a pin" straight away.

## My calls (for the owner to check)

- **Who votes:** everyone in the game, players and marshals, one vote each. The organiser votes too and also locks.
- **Search radius:** 1.5 km around the park centre, the same as the test search.
- **Travel times are estimates,** with no routing service: walking at about 80 m a minute, driving at about 25 km/h,
  each on the straight-line distance plus a 30% detour, rounded up to whole minutes.
- **The vote stays open until the organiser locks it.** The organiser can change the lock afterwards; everyone's card
  follows the latest.
- **How long it lasts:** jom mamak can be opened for 1 hour after the game ends. After that the button goes away.
- **Drop a pin:** the organiser taps a spot on the park map; a name is optional (default "mamak", up to 40 characters).
- **Finding the list starts when the game ends,** not when someone taps the button, so it's usually ready by the time
  anyone looks. While it's still loading, the vote screen shows "finding mamaks…".

## Settled after the builder check (my calls)

- **When the search runs.** Game end is noticed lazily inside whichever request sees it first, and there is no
  background worker, so the search must not run inside that request. Instead, a phone that lands on game over calls a
  `mamak options` action in the background (so do the vote and organiser screens). The server shares one in-flight
  Overpass search per game, like `nearbyParks` does, and saves the result as a `mamak-options` event. The first saved
  event wins. A failed or timed-out search saves nothing, and the next call retries. An empty result is saved, so
  "none found" isn't searched again for that game.
- **Where the state lives.** All of it is events: `mamak-options` (the 3 options with name, lat/lng, hours, walk and
  drive minutes), `mamak-vote` (one per person; the latest replaces earlier ones, like `rated`), `mamak-locked`
  (latest wins) and `mamak-declined` (one per person: they tapped i'm good). No migration.
- **What each phone is sent.** Everyone gets the options, their own vote, how many have voted and out of how many,
  the lock, and how many are coming and how many declined. Only the organiser gets the per-option counts. Nobody is told who voted for what.
- **The 1-hour window** runs from the game's end time (the clock's end, not when a request noticed it). After it, the
  server refuses votes, locks and declines, and the button is hidden.
- **The organiser** is the game's organiser, the same person who sees Play again today. Marshals and players vote.
  "Out of how many" counts players and marshals still in the game; removed players don't count and can't vote.
- **Drop a pin** reuses the existing park map, and the pin must be within 5 km of the park centre. A dropped pin shows
  its name and distance, but no hours.
- **Changing the lock** keeps the declines: someone who said i'm good stays out.
- **The share card first.** Game over becomes one scrolling page: the card on top, today's results below, with the
  jom mamak button and share bar fixed at the bottom. ✕ scrolls down to the results. Until the card has drawn (or if
  it fails), the page shows today's results with the jom mamak button, so game over never waits on the card.
- **The filter is a whitelist.** A place counts only if it's a food place (`amenity` restaurant, fast_food, cafe or
  food_court) and either its `cuisine` mentions indian, malaysian or mamak, or its name has a mamak word (mamak, nasi
  kandar, roti, bistro, maju, pelita, kayu, syed). "Ali" and "Mohd" alone don't count. Fewer than 3 found: show what
  there is.
- **The doodles** (teh tarik, X, inked finger, mini map, heads) are redrawn as inline SVG from the mockups.

## Left to the builder

- The exact Overpass query and the name list used for ranking.
- Event type names and shapes, and the action names.
- How the share-card-first layout is built (reusing Preview or lifting its drawing out).
- How the mini map draws its direction (a rough bearing is enough).
- Tests, following the project's existing patterns.
