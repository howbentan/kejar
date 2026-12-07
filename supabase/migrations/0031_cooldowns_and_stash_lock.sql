-- Security follow-ups, audit run 2 (2026-12-07). Safe to run again: one transaction, every step guarded.
--
-- 1. Cooldowns (leads 5 and 7): one row per key holding it until a time. take_cooldown takes a free key in one
--    statement, so two requests at the same moment can't both get it. Used for one "left the play area" alert per
--    player per 2 minutes, and one report or SOS per player per 30 seconds.
-- 2. Dato Seri and Super Ring claims from a Tupperware slip (lead 9) take the same per-player hand lock as station
--    claims (0028) and re-count the hand, so a slip claim and a station claim at the same moment can't overfill it.
--    The app passes p_known (how many power-up rows it judged the claim with); without it, as before.
begin;

create table if not exists cooldowns (
  key text primary key,
  until timestamptz not null
);
alter table cooldowns enable row level security;

-- True, and holds p_key until p_at + p_ms, if it was free at p_at. About 1 call in 100 also sweeps keys a day old.
create or replace function take_cooldown(p_key text, p_at timestamptz, p_ms int) returns boolean
language plpgsql
as $$
declare
  taken int;
begin
  insert into cooldowns (key, until)
    values (p_key, p_at + make_interval(secs => p_ms / 1000.0))
    on conflict (key) do update set until = excluded.until where cooldowns.until <= p_at;
  get diagnostics taken = row_count;
  if random() < 0.01 then
    delete from cooldowns where until < p_at - interval '1 day';
  end if;
  return taken > 0;
end;
$$;

revoke execute on function take_cooldown(text, timestamptz, int) from public, anon, authenticated;
grant execute on function take_cooldown(text, timestamptz, int) to service_role;

-- The p_known versions sit beside the old ones (0011, 0020), so an app from before this file still works.
create or replace function claim_dato(p_game uuid, p_player uuid, p_at timestamptz, p_known int) returns setof powerups
language plpgsql
as $$
declare
  g games;
  new_row powerups;
begin
  perform pg_advisory_xact_lock(hashtext(p_game::text || ':player:' || p_player::text));
  if (select count(*) from powerups where game_id = p_game and player_id = p_player) <> p_known then
    return;
  end if;
  select * into g from games where id = p_game for update;
  if not found or g.dato_stash is null or jsonb_typeof(g.dato_stash) <> 'object'
     or coalesce(jsonb_typeof(g.dato_stash -> 'lat'), 'missing') <> 'number'
     or (g.dato_stash ->> 'claimedBy') is not null then
    return;
  end if;
  update games
     set dato_stash = g.dato_stash || jsonb_build_object(
           'claimedBy', p_player::text,
           'claimedAt', to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
   where id = p_game;
  insert into powerups (game_id, player_id, kind, station, claimed_at)
    values (p_game, p_player, 'dato', null, p_at)
    returning * into new_row;
  return next new_row;
end;
$$;

revoke execute on function claim_dato(uuid, uuid, timestamptz, int) from public, anon, authenticated;
grant execute on function claim_dato(uuid, uuid, timestamptz, int) to service_role;

create or replace function claim_ring(p_game uuid, p_player uuid, p_at timestamptz, p_known int) returns setof powerups
language plpgsql
as $$
declare
  g games;
  new_row powerups;
begin
  perform pg_advisory_xact_lock(hashtext(p_game::text || ':player:' || p_player::text));
  if (select count(*) from powerups where game_id = p_game and player_id = p_player) <> p_known then
    return;
  end if;
  select * into g from games where id = p_game for update;
  if not found or g.ring_stash is null or jsonb_typeof(g.ring_stash) <> 'object'
     or coalesce(jsonb_typeof(g.ring_stash -> 'lat'), 'missing') <> 'number'
     or (g.ring_stash ->> 'claimedBy') is not null then
    return;
  end if;
  update games
     set ring_stash = g.ring_stash || jsonb_build_object(
           'claimedBy', p_player::text,
           'claimedAt', to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
   where id = p_game;
  insert into powerups (game_id, player_id, kind, station, claimed_at)
    values (p_game, p_player, 'ring', null, p_at)
    returning * into new_row;
  return next new_row;
end;
$$;

revoke execute on function claim_ring(uuid, uuid, timestamptz, int) from public, anon, authenticated;
grant execute on function claim_ring(uuid, uuid, timestamptz, int) to service_role;

commit;
