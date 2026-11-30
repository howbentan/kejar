-- Security follow-up (2026-11-30): two station claims at the same moment, at two different stations, could both pass
-- the app's "slot free" check and leave a player holding more cards than they have slots. The app now passes how many
-- power-up rows it saw for the player when it judged the claim (p_known); under a per-player lock this refuses the
-- claim as 'hand-full' if that count has changed since (another claim got in first). Without p_known, as before.
begin;

create or replace function claim_station_deal(
  p_game uuid, p_player uuid, p_station int, p_kind text, p_at timestamptz, p_lock_ms int, p_deal jsonb, p_known int
) returns table (result text, locked_for_ms int, powerup jsonb)
language plpgsql
as $$
declare
  last_claim timestamptz;
  new_row powerups;
begin
  perform pg_advisory_xact_lock(hashtext(p_game::text || ':player:' || p_player::text));
  perform pg_advisory_xact_lock(hashtext(p_game::text || ':' || p_station::text));
  if p_known is not null and (select count(*) from powerups where game_id = p_game and player_id = p_player) <> p_known then
    return query select 'hand-full'::text, null::int, null::jsonb;
    return;
  end if;
  if exists (select 1 from powerups where game_id = p_game and player_id = p_player and station = p_station) then
    return query select 'already-claimed'::text, null::int, null::jsonb;
    return;
  end if;
  select max(claimed_at) into last_claim from powerups where game_id = p_game and station = p_station;
  if last_claim is not null and last_claim + make_interval(secs => p_lock_ms / 1000.0) > p_at then
    return query select 'locked'::text,
      ceil(extract(epoch from (last_claim + make_interval(secs => p_lock_ms / 1000.0) - p_at)) * 1000)::int,
      null::jsonb;
    return;
  end if;
  insert into powerups (game_id, player_id, kind, station, claimed_at, sealed, deal)
    values (p_game, p_player, p_kind, p_station, p_at, true, p_deal) returning * into new_row;
  return query select 'ok'::text, null::int, to_jsonb(new_row);
end;
$$;

revoke execute on function claim_station_deal(uuid, uuid, int, text, timestamptz, int, jsonb, int) from public, anon, authenticated;
grant execute on function claim_station_deal(uuid, uuid, int, text, timestamptz, int, jsonb, int) to service_role;

commit;
