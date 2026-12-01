-- Woki Toki (design 2026-12-01): the crew's open voice channel on the game (when it ends on the game clock, and who
-- joined with which Cloudflare session). Null when closed. Read and written only by the server (service role).
begin;
alter table games add column if not exists woki jsonb;
commit;

-- One player joining or leaving the channel in one UPDATE, so two phones joining at once both land.
begin;
create or replace function woki_member(p_game uuid, p_player text, p_member jsonb) returns void
language sql
as $$
  update games
     set woki = case when p_member is null then woki #- array['members', p_player]
                     else jsonb_set(woki, array['members', p_player], p_member, true) end
   where id = p_game and woki is not null;
$$;
revoke execute on function woki_member(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function woki_member(uuid, text, jsonb) to service_role;
commit;
