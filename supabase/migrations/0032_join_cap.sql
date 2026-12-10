-- The 40-player cap, held by the database (race test, 2026-12-10). Safe to run again: one transaction, every step
-- guarded.
--
-- A join used to insert, re-count and step back out if it landed past 40 in join order. Under real concurrency a slow
-- join can insert after a later one has already counted, so both stay: 46 joins at once let 42 in. Now every join
-- (a row with no side yet; marshals come in through their invite with role 'marshal' and are not capped) waits its
-- turn on the game row and is refused with 'game-full' when 40 are already in. The lock is a no-key update lock, so it
-- queues joins behind each other without holding up anything else that writes for the game (locations, events).
begin;

create or replace function enforce_join_cap() returns trigger
language plpgsql
as $$
begin
  if new.role is not null then
    return new;
  end if;
  perform 1 from games where id = new.game_id for no key update;
  if (select count(*) from players where game_id = new.game_id and removed_at is null) >= 40 then
    raise exception 'game-full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists players_join_cap on players;
create trigger players_join_cap before insert on players for each row execute function enforce_join_cap();

commit;
