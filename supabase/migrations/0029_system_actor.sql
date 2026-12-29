-- 0029: a system actor ("Utah REIA") for connector-driven assignment notices.
--
-- Tasks assigned through the MCP connector run on the service-role client with
-- no auth user, so my_profile_id() is null. The in-app assignment trigger
-- stamped actor_id = null, which the UI renders as "Someone assigned you a
-- task". This adds a dedicated, inactive "Utah REIA" profile and makes the
-- in-app trigger attribute no-auth (automated / Claude) assignments to it, so
-- they read "Utah REIA assigned you a task". Web writes keep the signed-in
-- user. Additive: the profile is flagged is_system and hidden from the people
-- view, so it never appears as an assignable person or an @mention.

alter table public.profiles add column if not exists is_system boolean not null default false;

-- Inactive and system-flagged: never assignable, never emailed (the email
-- trigger only mails the assignee, never the actor). '.local' is non-routable.
insert into public.profiles (full_name, email, role, active, is_system)
values ('Utah REIA', 'automation@blueprint.local', 'member', false, true)
on conflict (email) do update set is_system = true, full_name = 'Utah REIA';

-- Hide system profiles from the assignable people list. Every assignee picker,
-- @mention list, and the connector's list_people reads this view; some callers
-- don't filter on active, so excluding here is what keeps it out of all of them.
create or replace view public.people with (security_invoker = true) as
  select id, full_name, email, role, active, avatar_url from public.profiles where not is_system;

create or replace function public.system_actor_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select id from public.profiles where is_system order by created_at limit 1
$$;
revoke all on function public.system_actor_id() from public, anon;
grant execute on function public.system_actor_id() to authenticated;

-- In-app assignment notification: the signed-in user when there is one,
-- otherwise the system actor (connector / automation) -> "Utah REIA".
create or replace function public.notify_assignment_inapp()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_actor uuid := coalesce(public.my_profile_id(), public.system_actor_id());
begin
  if new.assignee_id is distinct from v_actor then
    insert into public.notifications (recipient_id, actor_id, type, task_id, body)
    values (new.assignee_id, v_actor, 'assigned', new.id, new.title);
  end if;
  return new;
end $$;
