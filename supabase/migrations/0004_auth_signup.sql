-- Restricted signup: only @utahreia.org emails or invited emails may create an auth user.
-- On success, link to an existing profile (matched by email) or create a member profile.
-- SECURITY DEFINER so it can write profiles despite RLS (profiles has no INSERT policy).

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(new.email));
  v_name text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
begin
  if v_email is null or v_email = '' then
    raise exception 'Signup requires an email address';
  end if;

  if v_email not like '%@utahreia.org'
     and not exists (select 1 from public.invites i where lower(i.email) = v_email) then
    raise exception 'Signups are restricted to @utahreia.org emails or invited addresses';
  end if;

  -- Link to a pre-existing profile (e.g. seeded founder) if one has no auth user yet.
  update public.profiles
     set auth_user_id = new.id
   where lower(email) = v_email
     and auth_user_id is null;

  if not found then
    if exists (select 1 from public.profiles where lower(email) = v_email) then
      raise exception 'A profile for this email is already linked to another account';
    end if;
    insert into public.profiles (auth_user_id, email, full_name, role)
    values (new.id, v_email, v_name, 'member');
  end if;

  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  before insert on auth.users
  for each row execute function public.handle_new_auth_user();
