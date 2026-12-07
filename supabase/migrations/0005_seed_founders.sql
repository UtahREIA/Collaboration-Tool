-- Bootstrap: ONE admin profile (auth_user_id null) so that signup links to it
-- (see handle_new_auth_user in 0004). The rest of the team is invited in-app by an admin
-- (invites go to personal emails). Lives in a migration so it deploys to production.
-- Idempotent and self-healing: re-running keeps it admin without duplicating.
insert into public.profiles (full_name, email, role) values
  ('Utah REIA', 'info@utahreia.org', 'admin')
on conflict (email) do update set role = 'admin', full_name = excluded.full_name;
