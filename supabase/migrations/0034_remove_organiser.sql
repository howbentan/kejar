-- Removing an organiser (2026-12-14): set when another organiser takes them out of the organisation. A removed
-- organiser's session no longer works, they leave the organisers list, and a re-link can't bring them back.
begin;
alter table organisers add column if not exists removed_at timestamptz;
commit;
