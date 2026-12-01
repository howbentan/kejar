# Home page: comic strip + the park

Date: 2026-12-01. Status: for the owner's approval. Mockup: artifact "Kejar Home Page", phone **d**
(`app/mockups/home-v2/`, not committed).

## Why

The home page is a logo on black with one tip and three buttons. It has none of the character the rest of Kejar now
has: the comic panels, doodle stickers, endgame logos and share card. Two kinds of people land on it:
- friends with a join link or QR, who want to get in fast
- people who saw a share card on Instagram, who need to be shown what Kejar is

## Goals

1. The first screen still puts **join**, **scan** and **create** big at the bottom, so a link-holder gets in as fast as today.
2. The first screen says what Kejar is, in the app's comic style.
3. Scrolling down sells the game: your park, how it plays, the power-ups, the endgames, then a last "create" button.

## Non-goals

- Any change to joining, scanning, creating, the countdown, the reconnect card or How to Play. They work as today.
  The How to Play guide itself (also the lobby briefing) stays as it is (owner, 2026-12-01). The showcase only links to it.
- Server changes. Everything here is static content.

## Approaches (picked in the conversation)

- a · sticker storm
- b · comic strip
- c · the park
- **d · b's first screen with c's park opening the showcase (owner's pick)**

The owner narrowed it to b or c. d keeps the first screen light and quick, like b, and still shows the 3D park hook, like c.

## The design

**First screen** (no scrolling needed on a 375 × 812 phone):
- **Comic panel:** a big volt panel, turned −2°, with halftone, a black border, a white rim and a hard shadow. Inside it:
  - a small black tag, "a chase game for the whole park"
  - the kejar logo in black ink. It's today's animated `HomeLogo`, so the run-in and the tap still work.
  - three stickers: Durian, Toyol and Dato Seri
  - a red "kena kejar!" POW burst overlapping the panel's bottom-right corner
- **Tip:** today's rotating tip, shown as a white comic speech bubble with a volt "tip" label. Tapping it goes to the next tip, as today. When a game is about to start on this phone, today's countdown takes its place.
- **Buttons:** join and scan, then create, as today. "If dk how to play click here :)" stays under them.
- **Scroll hint:** a small "what is kejar? ↓" at the bottom of the first screen.

**Showcase** (scroll down):
1. **This is your game:** "your park, your route, and every power-up you grabbed, standing where you found it."
   - a sample park tilted in 3D (CSS), with a dashed volt circle, a dotted route and Penjara
   - three power-ups standing on poles and volt pucks, drawn flat over the park as the share card does
   - a "15:00 survived" burst and a "6/6 check-ins" tag
2. **How kejar plays:** three comic panels.
   - "1 · dikejar hide", volt, with the Ponteng sticker
   - "2 · kejar chase", black, with Pak Guard
   - "3 · break out of penjara", white, with the volt key doodle

   Under them, a **"full guide: dikejar · kejar"** pair of buttons opens today's How to Play story for that side. It's the
   same thing the "if dk how to play" link opens.
3. **Power-ups from the stations:** all 12 stickers with their names and a rarity bar, then "four legendaries hide in mak's red tupperware."
4. **10 minutes left, the endgame:** the four endgame logos with their names.
5. **Got a park and 10 friends?:** a volt "create a game" button, then @play.**kejar**, with "kejar" in volt.

**Words:** everything in Kejar Hand, lowercase, as in the mockup.

## Left to the builder

- Build the park and stickers as plain React and CSS, reusing `Sticker`, `EndgameLogo` and the `.panel` style, so nothing new has to load.
- Reduced motion: no tilt animation, nothing that moves except today's logo.
- Keep the page's existing tests passing: join, scan, create, the tip, the countdown, the reconnect card and How to Play.
