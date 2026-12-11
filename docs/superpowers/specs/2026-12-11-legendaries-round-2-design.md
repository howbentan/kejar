# Legendaries round 2: Super Ring house arrest, Settle from anywhere, paint your mum green

Date: 2026-12-11. Mockups: canvas "Kejar jailbreak pop", page "Legendary redesign", frames G3 (R17, R18), Settle + sticker (Settle2), L3 (R19). All approved by the owner.

## Why

The legendaries are the big moments of a Full game. Three of them still feel flat or don't match their joke:
- **Super Ring:** house arrest is a plain countdown screen that doesn't look like Super Ring at all.
- **Dato Seri:** Settle only works if the holder is already caught and standing at Penjara. A real "Dato Seri" settles things from wherever they are, so the card should too. Marshals also need to know it happened.
- **Mak Kau Hijau:** the meme is a nonsense insult, "your mum is green". Tapping a green button doesn't play on that. Making the player literally paint their mum green does.

Goal: each moment is instantly readable, funny, fits on one phone screen without scrolling, and uses Kejar's own stickers.
Non-goals: no change to who can find these cards, how they're stashed, or Pontianak.
Anti-goals: a fair player must never be jailed by the challenge itself (a bad phone, a missed tap target). Screens must not get wordy.

## 1. Super Ring: float, zoom, bitten ring (G3)

**Intro (new, about 2.5 s), once per catch when house arrest starts:**
1. The chase screen dims. Our Super Ring packet sticker floats up from the bottom, bobbing.
2. The view zooms into the big cheese ring on the packet until the ring fills the screen.
3. The ring's hole widens and opens onto the live map.

It plays once per catch even after a reload, the same way the jailbreak pop does. Reduced motion skips straight to the screen. Tapping skips it.

**House arrest screen (restyle; the logic stays the same):**
- **Top:** the time left (for example "2:06") in an orange comic panel with the packet's purple pieces: a purple "house arrest" tag, the purple strip, the white squiggle, the yellow blob and crumbs. The digits are white with a black outline and a purple shadow. There's no circle up top.
- **Middle:** the existing `GameMap`, clipped to a circle and zoomed so the circle's edge is `ARREST_RADIUS_M` (26 m) from the catch centre. Over it sits a thick cheese ring in our sticker's style, whose inner edge is the 26 m line. Bites are eaten out of the ring clockwise from the top as the time left falls: the eaten fraction is 1 minus the time left divided by `ARREST_MS`. Crumbs sit in the gap. The part of the ring nearest the player glows red.
- **Bottom:** "N m to the edge", then "step out or lose gps = penjara".
- The "Finding you" state (no catch centre yet) keeps its current behaviour, inside the new layout.
- When house arrest ends free, the existing bebas! photo pop plays, unchanged.

## 2. Dato Seri: settle from anywhere, with the sticker pop

**The rule change:** the holder can Settle at any time during the chase, wherever they are, caught or not. Every Dikejar in Penjara walks free. If the holder is in Penjara, they're freed too.
- There's no Penjara code to scan any more, and no "near Penjara" check.
- Still refused, with the card kept: not chasing; game paused; PKP closed; Penjara locked by Mak Kau Hijau; the holder disqualified; nobody in Penjara.
- *Owner call:* tapping Dato Seri in the hand opens its card with a yellow **settle now** button. When nobody is in Penjara, the button is dark and reads "nobody in penjara".
- *Owner call:* the card's steps become "1 tap settle · 2 everyone in penjara walks free".
- The Penjara screen's "Scan Penjara to settle" card goes away. A caught holder uses the same hand card.

**What everyone sees:**
- Everyone freed, the holder included if they were inside, sees the new Settle pop: the Dato Seri sticker rises over the gate with yellow rays and throws the identity card at the padlock (same twist and pop as now), the RM100 note flutters off, the gate opens, **settled!** stamps in Dato yellow, and the sticker lands on the stamp's corner like a seal. Then "duit kopi sampai. lari!".
- A holder who wasn't in Penjara gets a short confirmation instead: "Settled! N Dikejar freed."
- Kejar keep the existing anonymous feed line, "Something legendary freed N Dikejar!".
- **Marshals:** a new alert card saying "Dato Seri! {name} settled: N Dikejar freed." It arrives with the usual marshal buzz. *Owner call:* marshals see the holder's name; Kejar never do.

## 3. Mak Kau Hijau: paint your mum green (L3)

This replaces the tap-the-green screen that Dikejar get. The 20 s window, what counts as safe, and what happens on a miss are all unchanged: a miss still means Penjara, plus the Penjara lock.
- **Screen:** a dark green background, "mak kau hijau!" shaking at the top, "paint her green!" under it. Below that is our Mak Kau Hijau mak cik sticker, big and starting **all white**: tudung, baju, face, hand and leaf, with only her black outline and face lines. There's no skin colour and no raised finger.
- **Painting:** the player scribbles with their finger. Thick green strokes stick only inside her outline. Once painted she's fully green, face and hand included.
- **The bar:** fills with how much of her is green, with a white safe line at 75%. Reaching the line counts as safe and sends the same signal the green tap sends today (`onTap`), so the Kejar still see where they were. Under the bar: the time left and "safe at the line". Then "miss it = penjara".
- A short pointing-hand hint shows how to paint, and disappears on the first touch.

## Approaches considered

- **Super Ring:** (a) the live map clipped inside the drawn ring *(picked: real paths, and the ring is the boundary)*; (b) a drawn map, which loses the real paths; (c) a full-screen map with a ring on top, which buries the ring.
- **Mak Kau Hijau challenge:** (a) paint your mum green *(picked: the joke made literal, works on every phone, no microphone)*; (b) shout it into the mic, which is unreliable on iPhone Home Screen apps and unfair when out of breath; (c) find green with the camera, which is the playground game rather than the meme, and too easy in a park.
- **Paint scoring:** (a) count covered cells on an invisible grid over her shape *(picked: predictable, testable, the same on every phone)*; (b) read back canvas pixels, which differs by device and is slow.
- **Settle trigger:** (a) a button on the hand card *(picked)*; (b) keep the Penjara scan, which contradicts "from anywhere".

## Left to the builder

- Grid resolution and stroke width for paint scoring, as long as the safe point is 75% of her shape and a few quick scribbles reach it.
- An accessible way to finish the paint challenge for screen-reader users that isn't a quicker route for everyone else, for example a long-press "paint her" control announced to assistive tech.
- Where the new `settled` marshal alert sorts among alert kinds, and its icon.
- The exact intro timings, within the mockups.
