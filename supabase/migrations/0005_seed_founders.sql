-- PLACEHOLDER founder emails — confirm real @utahreia.org addresses before production deploy (Task 13).
-- Founders are pre-created as admin profiles (auth_user_id null) so that signup links to them
-- (see handle_new_auth_user in 0004). Lives in a migration so it deploys to production.
-- Idempotent and self-healing: re-running keeps them admin without duplicating.
insert into public.profiles (full_name, email, role) values
  ('Chris',    'chris@utahreia.org',    'admin'),
  ('Harmonie', 'harmonie@utahreia.org', 'admin'),
  ('Angela',   'angela@utahreia.org',   'admin'),
  ('Nafisa',   'nafisa@utahreia.org',   'admin'),
  ('Uforo',    'uforo@utahreia.org',    'admin'),
  ('Kingsley', 'kingsley@utahreia.org', 'admin'),
  ('David',    'david@utahreia.org',    'admin')
on conflict (email) do update set role = 'admin', full_name = excluded.full_name;
