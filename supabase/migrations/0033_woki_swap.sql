-- Woki Toki, audit run 3 (lead 3): writes that know what they replaced, so overlapping requests from one phone never
-- leave a Cloudflare session that nothing will close. Read and written only by the server (service role).

-- Sets (or with null removes) one member and returns the record it replaced, in one locked step.
begin;
create or replace function woki_swap(p_game uuid, p_player text, p_member jsonb) returns jsonb
language plpgsql
as $$
declare
  old jsonb;
begin
  select woki -> 'members' -> p_player into old from games where id = p_game and woki is not null for update;
  update games
     set woki = case when p_member is null then woki #- array['members', p_player]
                     else jsonb_set(woki, array['members', p_player], p_member, true) end
   where id = p_game and woki is not null;
  return old;
end;
$$;
revoke execute on function woki_swap(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function woki_swap(uuid, text, jsonb) to service_role;
commit;

-- Adds pulled track mids to a member only while their record still names p_session. True if it did.
begin;
create or replace function woki_add_pulled(p_game uuid, p_player text, p_session text, p_mids jsonb) returns boolean
language plpgsql
as $$
declare
  m jsonb;
begin
  select woki -> 'members' -> p_player into m from games where id = p_game and woki is not null for update;
  if m is null or m ->> 'sessionId' is distinct from p_session then
    return false;
  end if;
  update games
     set woki = jsonb_set(woki, array['members', p_player, 'pulled'], coalesce(m -> 'pulled', '[]'::jsonb) || p_mids, true)
   where id = p_game;
  return true;
end;
$$;
revoke execute on function woki_add_pulled(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function woki_add_pulled(uuid, text, text, jsonb) to service_role;
commit;
