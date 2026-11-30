# Security follow-ups (from the 2026-11-30 audit)

The three top leads (feed `who` leak, weak fuzz seed, `host_push` after re-link) were fixed in `1edfffe`.
These nine are still open. Full traces and test plans: `C:/Users/User/security-audit-skill/kejar/run-1/NEEDS-VALIDATION.md`.
None was run (no sandbox), so each is a lead, not a confirmed bug.

1. **Client-reported GPS and static QR strings decide catches, claims and Penjara actions.** A modified client
   can catch from far away when the runner's last fix is over 20 s old. QR codes are guessable `KEJAR:TAG:NN`.
   `app/shared/catch.ts` (judgeCatch), `app/shared/ids.ts`, `app/api/_lib/actions.ts` (recordScanLocation, location).
2. **Penjara rescue can finish without staying near Penjara** after the first scan. `actions.ts` rescueHold.
3. **Station slot capacity can be exceeded by two claims at the same moment** (read-then-insert, not atomic).
   `actions.ts` claim, `supabase/migrations/0027_deals_and_sike.sql` claimStation.
4. **`report` has no repeat guard**: any player can re-alert marshals and grow events/safety_records. Add a
   per-player cooldown like SOS has. `actions.ts` report.
5. **Marshal `eventId` strings are unbounded**, stored and re-read in full. Cap the length. `handleAlert`, `respondToSos`.
6. **Rate limiter mints a fresh bucket per unknown token**, so unauthenticated callers can dodge it.
   `app/api/_lib/handle.ts`, `supabase/migrations/0012_rate_limits.sql`.
7. **Map Worker**: the Origin allowlist is not access control, and the cache key/R2 read follow any Range string.
   Validate end >= start, cap length, align cache keys. `map/worker.js`.
8. **A wiped lobby game still accepts joins**, and those names are never wiped. Refuse writes in `loadGame` when
   `wiped_at` is set.
9. **Shared OSM cache keyed by a 32-bit FNV hash** could be poisoned by another organiser. Key on SHA-256 of the
   outline (`shared/seed.ts` has `sha256Hex`). `app/api/_lib/osm.ts`.
   Also: **spike tables from migration 0001** only matter if the live database skipped `0002`; worth one look in the
   Supabase dashboard.
