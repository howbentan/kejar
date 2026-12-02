-- The server tick (owner, 2026-12-02). The game used to move on only when a phone asked for the state, so with every
-- phone asleep a ping, a check-in's judging or the final whistle could wait. This calls the site's /api/tick every
-- 10 seconds while a game is in play; it brings each live game up to date exactly as a poll would.
--
-- It calls nothing while no game is live (the `where exists` below), so idle days cost no function calls.
--
-- Before it can work, two Vault secrets must exist (made once in the SQL editor, never committed):
--   kejar_tick_url     the full URL, e.g. https://<your-site>/api/tick
--   kejar_tick_secret  the same random value as the Vercel env var TICK_SECRET
-- Until then the job runs but sends nothing useful (the URL is null), which is harmless.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'kejar-tick',
  '10 seconds',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'kejar_tick_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'kejar_tick_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 8000
  )
  where exists (
    select 1 from public.games
    where started_at > now() - interval '12 hours' and ended_at is null and wiped_at is null
  )
  and exists (select 1 from vault.decrypted_secrets where name = 'kejar_tick_url')
  $$
);

-- The tick logs a run every 10 s; keep a day of it.
select cron.schedule(
  'kejar-tick-log-purge',
  '17 3 * * *',
  $$ delete from cron.job_run_details where end_time < now() - interval '1 day' $$
);
