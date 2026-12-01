# Woki Toki design (2026-12-01)

## Intent

Most power-ups mirror each other across the two sides, or work on the same thing (the ping and the map dots). The
owner wants cards that belong to one side and change how that side plays. The first is **Woki Toki**: an epic
**Dikejar-only** power-up that lets the free Dikejar **talk to each other by voice, push-to-talk, for 3 minutes**.
It turns the runners into a crew for a moment, which nothing else in the game does. Kejar-only cards come in a later,
separate round.

Mockup (owner-approved direction): published as "Woki Toki" (`https://claude.ai/artifact/PNrUhzC1YnsmJ8z9Hz5stK`):
the card, the hold-to-talk screen, and hearing a teammate.

## Goals

- A Dikejar who uses Woki Toki opens a voice channel for **every free Dikejar** in the game for **3 minutes**.
- **Push to talk:** hold a big button to speak, let go to listen. Others hear it live, out loud or in earphones.
- Works on mobile data on iPhone Safari and Android Chrome, inside the existing web app (no app store app).
- While it's on, the crew's map dots go live (see "Live dots") and a panel shows who is talking.
- Free at the game's scale on the owner's Cloudflare account.

## Non-goals

- No always-on voice, no voice for Kejar, marshals or the organiser.
- No recording, transcripts or replays. Audio is never stored anywhere.
- No video, no text chat.
- No new Kejar card in this round.

## Anti-goals (failure even if it works)

- A Kejar, a marshal or anyone outside the game hearing the Dikejar.
- Players stuck on a "connecting" screen, or the card spent with nothing to show for it, when voice can't work on
  their phone. The game must carry on normally around a failed channel.
- Open mics: anything heard while no one is holding the button.

## Rules (owner's answers marked; the rest are Claude's calls for the owner to confirm by approving)

- **Owner:** Dikejar only; epic; named "Woki Toki"; talking is the power-up (not always on); built on Cloudflare
  Realtime.
- **Length:** 3 minutes from use, counted on the game clock (a pause freezes it and closes the channel; it reopens on
  resume with the time it had left).
- **Who's on the channel:** runners who are free right now (not jailed, not disqualified, not removed). A runner who is
  caught mid-channel drops off at once; one freed mid-channel joins. Runners under Super Ring house arrest count as free.
- **Deck:** one Woki Toki per Full-mode Dikejar set (added to `SET.full.runner`), rarity `epic`. Not in Core.
- **Slot:** like Durian, it fills the slot while it runs (it's a running effect for its 3 minutes).
- **Two at once:** a Woki Toki used while one is already running extends the channel to 3 minutes from the later use.
- **Feed and the Kejar:** Dikejar see "`<name>` opened Woki Toki"; Kejar see "The Dikejar are on the radio" (no name),
  so they know the runners are coordinating but not who.
- **Telling the crew:** every free Dikejar gets a push notification and a buzz: "Woki Toki on. Open Kejar to talk."
- **Rescue and endgames:** nothing special; the channel just follows who is free.

## How it looks (from the mockup)

1. **The card:** epic purple frame, the new walkie-talkie sticker, "Your crew can talk for 3 min", Use.
2. **On:** a big hold-to-talk button in the middle of the chase screen (above the dock), chips for who's on the
   channel (the talker's chip in epic purple), the comic panel tucked as a sticker with time left
   (the panel system from 2026-11-30, `tag` = time left), and the slot showing "on · m:ss left".
3. **Hearing someone:** a comic panel "`<name>`" with a moving sound wave, their dot ringing purple, a short buzz first.
   The new sticker art goes in `src/game/stickerArt.ts` like the others (mockup sketch: yellow body, green screen,
   purple side button, red antenna tip).

## Live dots

Dikejar normally send a location only around check-ins, so teammates' dots are stale. While a channel is open, every
member's phone sends its location every 5 s (as Kejar phones already do), so the crew's dots are live for each other.
This does **not** change what Kejar see: Kejar still see Dikejar only at pings, through the existing fuzz and rules.

## Constraints

- Static client (Vite, React 19) and one Vercel API endpoint (`/api/game`, `actions.ts`). Supabase with the service
  role. CSP: media over WebRTC is not governed by `connect-src`; the browser never calls Cloudflare's HTTP API
  directly (the server does), so no new `connect-src` host is needed.
- Cloudflare Realtime SFU: base URL `https://rtc.live.cloudflare.com/v1`, `Authorization: Bearer <APP_SECRET>`, kept on
  the server. Sessions: `POST /apps/{appId}/sessions/new`; publish: `POST .../sessions/{id}/tracks/new` with
  `location: "local"`, the browser's SDP offer and a `trackName`; subscribe: `tracks/new` with `location: "remote"`,
  the publisher's `sessionId` and `trackName`, then `PUT .../renegotiate` with the browser's answer.
- TURN: short-lived credentials from `POST /v1/turn/keys/{keyId}/credentials/generate-ice-servers` (server side);
  STUN at `stun.cloudflare.com` is free. Pricing: $0.05/GB egress after the first 1,000 GB each month (SFU and TURN
  share it). A 3-minute push-to-talk burst for ~10 phones is a few MB.
- New server secrets (Vercel env, owner adds): `CF_REALTIME_APP_ID`, `CF_REALTIME_APP_SECRET`, `CF_TURN_KEY_ID`,
  `CF_TURN_KEY_TOKEN`. **If they are not set, Woki Toki is left out of the deck** (so a deploy without them plays as
  today).
- Audio permission: the first press asks for the microphone. iOS needs a user gesture to start audio playback; joining
  happens from a tap (Use, or opening the app from the notification and tapping the panel).

## Approaches considered

1. **Cloudflare Realtime SFU + TURN** (picked by the owner): one voice room per game while a channel is open; free tier
   covers it; works on mobile data; same Cloudflare account as the map.
2. A third-party voice service (Agora, Daily, LiveKit): fastest to wire, but a new account and keys, its own limits,
   and voices go through another company.
3. Phone to phone with no relay: free, but many mobile networks can't connect two phones directly, so calls would
   silently fail for some players.

## How it's built (decisions)

- **State:** a `woki` field on the game (new migration, `jsonb`, null when closed):
  `{ until: iso, members: { [playerId]: { sessionId: string, trackName: string } } }`. `until` follows the rules above
  (game clock). `members` holds only free Dikejar who have joined.
- **Server actions** (all require a free runner's token while `woki` is open; anyone else gets 403):
  - using the card (`usePowerup` with kind `woki`): opens or extends `woki`, writes the feed event, pushes the crew;
  - `wokiIce`: returns short-lived TURN `iceServers` (TTL about 10 minutes);
  - `wokiJoin` (body: SDP offer with one send-only audio transceiver, its `mid`): creates the player's SFU session,
    publishes the mic track as `trackName = <playerId>`, stores it in `members`, returns the SFU answer;
  - `wokiPull` (body: list of member ids to hear): adds remote tracks for those members to the player's receiving
    session and returns the SFU offer; `wokiAnswer` sends the browser's answer to `renegotiate`.
  - The server never hands a session to a Kejar, marshal, organiser, jailed, disqualified or removed player, and
    refuses once `until` has passed.
- **Push to talk on the phone:** the mic track is published once on join and kept **disabled** (`track.enabled =
  false`) except while the button is held, so nothing is heard when no one holds it, and no renegotiation happens per
  press. "Who is talking" is detected on each receiving phone from the incoming audio level (no server call).
- **Membership changes:** the client re-reads `woki.members` from the normal 3 s state poll and pulls new members'
  tracks; a member who drops off (caught, channel closed) is removed from `members` by the server and their track
  stops being pulled. When the channel closes or this player is no longer free, the phone stops its tracks and closes
  the connection.
- **Failure:** if voice can't connect (no mic permission, WebRTC blocked, Cloudflare error), the player sees a short
  line ("Woki Toki couldn't connect on this phone") and can still listen if listening works; the card stays used and
  the game carries on. A missing configuration never reaches this point (the card isn't dealt).
- **Testing:** the SFU calls go through a small injected client (like `fetchJson` for OSM), so actions are unit-tested
  with a fake SFU. Rules (who's eligible, `until`, extend, pause) are pure and tested. Real voice is checked on two
  real phones before release.

## Settled after the builder check (Claude's calls, owner to confirm by approving)

- **Microphone header:** `app/vercel.json` sends `Permissions-Policy: microphone=()`, which blocks the mic everywhere.
  It becomes `microphone=(self)` (camera and the rest unchanged), with a test on the header like the existing
  `securityHeaders.test.ts`. Without it every press fails.
- **Who hears whom is the server's call:** `wokiPull` ignores any ids the client sends beyond its own; the server pulls
  only members in `woki.members` who are free at that moment. Free is judged on every Woki call.
- **Dropping off:** when a member is caught (or disqualified, removed), the catch path removes them from `members` and
  closes their SFU tracks (best effort); the other phones drop their track on the next 3 s poll. So a caught runner is
  out within about 3 s at worst.
- **No ticks:** `until` is enforced on every Woki call (`wokiIce`, `wokiJoin`, `wokiPull`, `wokiAnswer`); each phone
  tears its connection down at `until` from the view; the state poll clears an expired `woki`. Cloudflare ends a
  session when its connection closes, so a misbehaving phone can at most keep its own (disabled) mic open until it
  closes.
- **Pause and resume:** a pause closes every connection; on resume each phone rejoins from scratch, behind a
  "Woki Toki is back · tap to rejoin" panel (a tap, so iOS allows audio).
- **Late joiners:** `members` holds only Dikejar who have joined. The chips show every free Dikejar; ones not joined
  yet are greyed ("not on yet"). A runner who never opens the app hears nothing.
- **A second Woki Toki:** using it while one runs is allowed, spends the card and extends `until` to 3 minutes from
  then. In Full (two slots) the second card can sit in hand meanwhile.
- **Live dots:** the 5 s fixes go through the existing `location` action as ordinary fixes. They make catch checks
  better informed, and change nothing Kejar see between pings (Kejar only see Dikejar at reveals).
- **Owner setup (before the first real-phone test):** in Cloudflare, create a Realtime SFU app and a TURN key, and add
  the four env vars to Vercel. Each Woki call is one or two quick HTTPS calls to Cloudflare, well inside Vercel's
  function time limit.

## Left to the builder

- Exact screen layout of the button and chips, within the mockup.
- How the receiving session is organised (one receiving session per player, adding tracks as members join, is the
  expected shape).
- Audio-level threshold for "is talking" and its smoothing.
- Copy wording beyond the lines fixed above, in the app's voice.
