-- Removing an organiser as one locked step (ponytail audit 2026-12-14, finding 1). Before, the removal was three
-- separate writes: two organisers removing each other at once could both land (nobody left), and a failure after the
-- first write left a removed organiser still owning live games. Needs 0034. Read and run only by the server.
begin;
create or replace function remove_organiser(p_id uuid, p_by uuid, p_now timestamptz) returns boolean
language plpgsql
as $$
declare
  n int;
begin
  -- Lock both rows in a fixed order, so two removals running at once queue rather than deadlock.
  perform 1 from organisers where id in (p_id, p_by) order by id for update;
  -- The remover must still be an organiser, in the same organisation, and the target not yet removed.
  if not exists (
    select 1 from organisers by_o join organisers t on t.organisation_id = by_o.organisation_id
     where by_o.id = p_by and by_o.removed_at is null and t.id = p_id and t.removed_at is null and p_id <> p_by
  ) then
    return false;
  end if;
  update organisers set removed_at = p_now where id = p_id;
  update games set organiser_id = p_by, host_push = null where organiser_id = p_id;
  update organiser_invites set expires_at = p_now
   where organiser_id = p_id and redeemed_at is null and expires_at > p_now;
  return true;
end;
$$;
revoke execute on function remove_organiser(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function remove_organiser(uuid, uuid, timestamptz) to service_role;
commit;
