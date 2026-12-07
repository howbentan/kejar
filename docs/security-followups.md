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

Still open from run 2 (full traces in the audit's NEEDS-VALIDATION.md): client-reported GPS and static QR codes,
boundary-flip and post-game rating event growth, the report/SOS burst race, 410s skipping the wrong-guess limit, and
the Tupperware slot race. Owner checks: migration 0028 applied, `wrangler deploy` run for the map Worker, no
`spike_*` tables.
