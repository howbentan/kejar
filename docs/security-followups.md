# Security follow-ups (from the 2026-11-30 audit)

The three top leads (feed `who` leak, weak fuzz seed, `host_push` after re-link) were fixed in `1edfffe`.
The nine smaller ones were fixed on 2026-11-30:

1. **Long-range catches:** a catch is never accepted from more than 300 m from the runner's last known spot, however
   old that spot is (owner's call). `shared/catch.ts` `PLAUSIBLE_CAP_M`.
2. **Rescue hold presence:** a hold press now carries the phone's last location; one well away from Penjara ends the
   rescue ("walked away"). Presses with no location still count (owner's call). `rescueHold` in `actions.ts`.
3. **Station slot race:** a scan is refused as hand-full if a card landed in the player's hand since it was judged.
   Needs **migration `0028_claim_hand_check.sql`** applied to the live database; until then the old claim runs.
4. **Report flooding:** one report per player every 30 s.
5. **Marshal event ids:** refused over 64 characters.
6. **Rate limiter and made-up tokens:** an IP past its wrong guesses is refused before any action runs (per server
   instance).
7. **Map Worker:** serves only one closed byte range of at most 1 MB; the cache is keyed on the checked range. Needs
   **`wrangler deploy`** from `map/` to go live.
8. **Wiped games:** refuse every action (no more joins into a wiped lobby).
9. **OSM cache key:** a full SHA-256 of the outline.

Still worth one look: the spike tables from migration `0001` only matter if the live database skipped `0002`; check in
the Supabase dashboard that no `spike_*` tables or `anon` policies exist.

# Security follow-ups (from the 2026-12-07 audit, run 2)

Fixed on 2026-12-07:

1. **Push address parser gap:** a push address is kept only if its host is plain letters, digits, dots and dashes, and
   the parsed address is stored instead of the raw string. Before, a host like `attacker.example;.fcm.googleapis.com`
   passed the allowlist but web-push sent to `attacker.example`.
2. **Re-link leaves old invites live:** redeeming a re-link now expires every other pending re-link invite for that
   organiser, so one minted by the old (lost or stolen) session can't take the account back.
3. **Woki Toki rejoin:** joining again closes the earlier Cloudflare session (mic and pulled tracks), and a channel
   that runs out closes every member's session.

Also fixed on 2026-12-07 (needs `supabase/migrations/0031_cooldowns_and_stash_lock.sql`; until it runs, 5, 7 and 9 work
as before):

4. **Made-up locations (light anti-cheat, owner's choice):** a fix farther from the phone's last stored fix than
   15 m/s plus slack (each fix's accuracy up to 50 m, plus 30 m) is ignored: not stored, not judged. A rescue press
   with the thumb going down must carry a believable fix, or it is refused (`no-location`); the phone sends the press
   again with the next fix it gets. Static QR codes are unchanged: a scripted client walking its fake fix slowly still
   gets through.
5. **Boundary flipping:** one "left the play area" marshal alert per player per 2 minutes. The player's own Luar
   Garisan warnings are unchanged.
6. **Ratings:** one per player per game; a new rating replaces the earlier one, and marshals see each player's latest.
7. **Report/SOS bursts:** the 30-second gaps are now also one atomic cooldown, so reports or SOS taps landing at the
   same moment raise one alert.
8. **410s:** a made-up token at a cancelled or cleared game counts as a wrong guess.
9. **Tupperware slot race:** Dato Seri and Super Ring slip claims take the same per-player hand lock as station claims.

Owner checks still open: migration 0028 applied, `wrangler deploy` run for the map Worker, no `spike_*` tables.
