# ALIFF mode: design

Date: 2026-12-01. Status: draft, waiting for the owner's approval.

Mockups (private artifacts):
- the mode and the five phone screens: https://claude.ai/artifact/4s4VGoDB3QU7zxC1MNDdTE
- the food cards (all 26, first look): https://claude.ai/artifact/UNwfvS23qfpJBtD9FCj2Wg
- the card looks and backs (the chosen look is the order chit with the Restoran Kejar Maju back): https://claude.ai/artifact/XMyzpqzTMTRPvd8WwTz3oD

## Why

kejar is a Malaysian park chase game. The owner wants a second way to play that is part of kejar's identity, a
mamak order built by a team, and that is about team strategy: who carries, who decoys, when to pass. It should play on
the current setup (the same printed kit, the same organiser flow, the same phones) with nothing extra to print or
buy.

Success: a group can pick ALIFF when the organiser makes a game, play it in the same park with the same kit, and the
moments people remember are team ones: a carrier being escorted to the mamak, a handover in the open, a steal in the
last 15 seconds.

## Goals

- A mode of its own, chosen when the game is made, next to Core and Full.
- Team play that changes shape with headcount: two tables head to head for a small group, three or four for a big one.
- Every phone knows its table the way it knows Kejar or Dikejar today: the loading screen, the reveal, then the guide.
- Plays on the existing kit: armbands, station cards, the Penjara card. No new printing.
- The food cards look like the chosen mockup: order chit fronts, Restoran Kejar Maju backs, hand-drawn doodles,
  Kejar Hand corner letters.

## Non-goals

- Changing Core or Full. ALIFF is a separate mode; nothing in the existing modes changes.
- Power-ups, legendaries, Penjara, endgames (Hang Hebat, PKP, Banjir) and Woki Toki inside ALIFF. None of them run in
  this mode.
- A separate game type with its own screens and data. ALIFF lives inside the current game.
- Mixing ALIFF into a normal game as a side quest.

## Anti-goals

- Catching people must not stop mattering. If tables can win by ignoring each other, the mode has failed.
- One carrier holding everything must not be safe. Consolidating has to cost something.
- A table must never be stuck with no way to finish (a letter nobody can get).

## The rules

### Tables

- Headcount sets the number of tables when the organiser starts the game: 6 to 15 players make 2 tables, 16 to 23
  make 3, 24 to 40 make 4. Players are dealt to tables evenly at random, the same way sides are dealt today.
- Tables are called "meja 1" to "meja 4", each with its own colour (volt, blue, amber, red as in the mockup).
- Each phone shows its table with the existing reveal flow: loading screen, reveal, guide. The guide explains ALIFF
  instead of Kejar or Dikejar.
- Nothing physical marks a table. Players know teammates by face; scanning your own table's armband just says
  "that's your table" and does nothing else.

### The order

- One word for the whole game, the same for every table, shown on the reveal.
- The organiser chooses it when setting up the game (owner, 2026-12-01): first a difficulty, then either a specific
  order from that difficulty or "surprise me", which draws one of that difficulty's orders at random.
- The word is a power-up's name, spaces dropped: every power-up in kejar except Sike, legendaries included. Difficulty
  goes by how many cards the order takes:

  | Difficulty | Cards | Orders |
  |---|---|---|
  | easy | 5 to 7 | TOYOL, GOSTAN, DURIAN, AH LONG, PONTENG |
  | medium | 8 to 9 | DATO SERI, PAK GUARD, WOKI TOKI, ABANG GRAB, CHEESE AIS, MAT REMPIT, PONTIANAK, SUPER RING, TEE AND GEE |
  | hard | 11 to 12 | MAK KAU HIJAU, NASI LEMAK KFC |

  Every letter in the pool is on the menu, so Q, X and Z only ever appear as wild cards.
- Each letter is a food card (the menu below). Q, X and Z are wild cards that count as any letter.
- A word needs as many of a letter as it has: TOYOL needs two O (otak-otak).

### Getting cards

- Food cards come from the station cards already in the kit. Scanning a station gives the scanner that station's
  card; the station then refills after 3 minutes.
- Each station holds one letter at a time. The server chooses it so that every letter in the word sits at at least
  one station at all times, and wild cards come up now and then.
- Anyone can hold any number of cards.

### Passing

- Any player can pass any card to a teammate: the teammate scans the passer's code on the passer's phone, then both
  stand still within a few metres of each other for 5 seconds.
- A tag on either of them during those 5 seconds takes the card being passed.

### Tagging

- Everyone can tag anyone from another table by scanning their armband. The first scan wins.
- A tag takes one card from the tagged player, picked at random. The card joins the tagger's hand (the tagger's
  table).
- The tagged player is then "kenyang" for 60 seconds: nobody can take another card from them.
- Tagging a player with no cards does nothing but say so.

### Being seen

- At each ping (the game's existing ping interval) every phone's map shows each table's top holder: the player on
  that table holding the most cards. Ties show all of them.
- Rival tables never see who holds which letters, only how many cards each table holds in total. Your own table sees
  every card and who holds it.

### Spares

- A card beyond what the word needs is a spare.
- At the mamak, two spares can be swapped for one card the table still needs.
- Spares count as cards for "top holder" at each ping, so a player carrying only spares can pull hunters away.

### Winning

- The mamak is the Penjara card's spot.
- A carrier holding every letter the word needs (wild cards filling gaps) scans the Penjara card and holds the order
  for 15 seconds, the same way a rescue hold works today, with at least two teammates within 30 m.
- A rival tag on the carrier during the hold takes a card as usual and stops the order.
- The first table to finish an order wins. If time runs out first, the table holding the most cards wins.

## The food cards

Look: the order chit from the mockup. Cream slip with a torn top edge, blue ruled lines and a red margin, the letter
written large in Kejar Hand lowercase and circled in red biro, a highlighter swipe of the food's colour behind the
doodle, the price and "1x" in red. Back: the Restoran Kejar Maju slip (printed header "RESTORAN KEJAR MAJU, no. 1,
jalan lari, taman tasik, buka 24 jam", the kejar. wordmark on a volt highlighter swipe, blank MEJA and PELAYAN lines,
"terima kasih, datang lagi :)" in red). Every card has the same back.

Doodles are drawn in kejar's sticker style (thick ink lines, flat colours), then made hand-drawn: the colour is laid
a few pixels off the lines and the lines are inked twice with a shaky pen.

| Letter | Food | Kind | Price | Colour |
|---|---|---|---|---|
| a | ayam goreng | makan | RM5.00 | teal |
| b | bandung | minum | RM2.80 | yellow |
| c | chapati | makan | RM2.00 | red |
| d | dosai | makan | RM2.50 | purple |
| e | epok-epok | kuih | RM1.50 | blue |
| f | fish head curry | makan | RM28 | yellow |
| g | goreng pisang | kuih | RM3.00 | pink |
| h | Horlicks ais | minum | RM3.50 | red |
| i | indomie goreng | makan | RM6.50 | blue |
| j | jemput-jemput | kuih | RM2.00 | purple |
| k | keropok lekor | kuih | RM4.00 | yellow |
| l | limau ais | minum | RM2.50 | pink |
| m | Milo dinosaur | minum | RM5.50 | teal |
| n | nasi lemak | makan | RM3.50 | orange |
| o | otak-otak | kuih | RM1.50 | red |
| p | pasembur | makan | RM8.00 | purple |
| q, x, z | wild: "apa-apa pun boleh" | wild | RM?.?? | yellow |
| r | roti canai | makan | RM1.80 | blue |
| s | satay | makan | RM1.20 | yellow |
| t | teh tarik | minum | RM2.20 | red |
| u | uthappam | makan | RM4.00 | teal |
| v | vadai | kuih | RM1.20 | blue |
| w | wantan mee | makan | RM7.50 | orange |
| y | yong tau foo | makan | RM9.00 | green |

Kejar Hand has lowercase letters and digits only, so every letter written in it is lowercase.

## Approaches

- **A. A new mode inside the current game (chosen).** Tables take the place of Kejar and Dikejar in the reveal and
  guide; station scans hand out food cards instead of power-up deals; scanning a rival's armband steals a card the way
  a catch is scanned today; the Penjara card becomes the mamak and the order uses the rescue hold; the existing pings
  show each table's top holder. New pieces: tables, a hand of food cards, passing, spares. Chosen because it plays on
  the current setup with nothing extra, which is what the owner asked for.
- **B. A separate game type** with its own screens, data and flow. Cleaner to reason about but at least twice the
  work, and it can't reuse the reveal, the map or the hold. Only worth it if ALIFF became a game of its own.

## Decided by the owner

- ALIFF is its own mode, picked when the game is made.
- Tables scale with headcount: a mix of two tables head to head and three or four tables against each other.
- Each player learns their table like Kejar and Dikejar today: loading screen, reveal, guide.
- Every table chases the same word, and the word is any power-up name except Sike.
- The organiser chooses the order, by difficulty: easy for the fewest letters, medium, hard for the most.
- Each letter is a mamak or Malaysian food; Q, X and Z are wild cards.
- Teammates can pass letters, so one person can hold them all while the rest protect them.
- A stolen card joins the tagger's table.
- It should play on the current setup with no extra kit.
- Cards use the order chit front and the Restoran Kejar Maju back.

## My calls (the owner can change any of these)

- Table counts: 2 tables for 6 to 15 players, 3 for 16 to 23, 4 for 24 to 40.
- Difficulty bands: easy 5 to 7 cards, medium 8 to 9, hard 11 to 12 (hard has only two orders, since only two names
  are that long). "Surprise me" picks evenly within the chosen difficulty.
- Pontianak and Mak Kau Hijau are in the pool, since they are power-ups too (the legendaries).
- Stations refill after 3 minutes, and every letter of the word is always at at least one station.
- Passing: scan, then 5 seconds still together.
- A tag takes one random card; 60 seconds kenyang after.
- Each ping shows each table's top holder.
- Spares: two for one at the mamak.
- Winning: hold 15 seconds at the mamak with two teammates within 30 m; on time out, most cards wins.
- Prices, colours and the "kind" labels on the cards are for flavour.

## Settled after a builder read (my calls)

- **Timing:** ALIFF uses the game's own length, hide time and ping interval from the organiser's settings. Nobody can
  tag during the hide time; stations can be scanned from the start.
- **Fewer stations than letters:** if the order has more different letters than the park has stations, stations
  rotate their letter at each refill so every letter still comes up. Setup warns the organiser when that will happen.
- **Smallest game:** ALIFF needs at least 6 players (two tables of three).
- **A player who leaves or is removed:** their cards go back to the stations.
- **Kenyang players** can still tag, scan stations and pass; they just can't lose a card.
- **A time-out tie** on card count is a draw between the tied tables.
- **Marshals and the organiser** keep their safety jobs (SOS, reports) exactly as today.

## Left to the builder

- How often a wild card comes up at a station (start around one scan in eight).
- Where the 30 m and "a few metres" checks sit against GPS accuracy; reuse the accuracy rules the game already has.
- What the organiser and marshal screens show during an ALIFF game (at least each table's card count and the top
  holders, as a marshal can see positions today).
- The results screen and share card for ALIFF: the winning table and the order it placed.
