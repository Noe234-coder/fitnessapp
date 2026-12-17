-- When an athlete's link to a trainer ends, his active plans from that
-- trainer are archived (kept, not deleted: he still reads them, D2).
--
-- Without it, the old trainer's active mesocycle or meal plan keeps the
-- "one active per athlete" index taken, so his new trainer could never
-- activate one: the new trainer cannot see, let alone archive, the old
-- trainer's rows (RLS), and the old trainer has lost access to the athlete.
--
-- A link ends only through SQL (a trainer change, D1/§4), never from the
-- app, so this runs as part of that statement.

-- Security definer: the statement that ends the link may run as a role with
-- no update right on the plans. It only touches the ended link's own
-- athlete and trainer.
create function private.archive_plans_on_link_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.mesocycles
  set status = 'archived'
  where athlete_id = new.athlete_id
    and trainer_id = new.trainer_id
    and status = 'active';

  update public.meal_plans
  set status = 'archived'
  where athlete_id = new.athlete_id
    and trainer_id = new.trainer_id
    and status = 'active';

  return null;
end;
$$;

comment on function private.archive_plans_on_link_end() is
  'Trigger function on trainer_athletes: when a link ends (ended_at set), archives the athlete''s active mesocycle and meal plan from that trainer, so a new trainer can activate his own.';

revoke all on function private.archive_plans_on_link_end() from public, anon, authenticated;

create trigger archive_plans_on_link_end
  after update of ended_at on public.trainer_athletes
  for each row
  when (old.ended_at is null and new.ended_at is not null)
  execute function private.archive_plans_on_link_end();
