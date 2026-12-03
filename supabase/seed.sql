-- Founders: pre-seeded admin profiles, auth_user_id null until each signs up.
-- ASSUMPTION: emails are <firstname>@utahreia.org placeholders. Confirm real addresses before launch.
insert into profiles (full_name, email, role) values
  ('Chris',    'chris@utahreia.org',    'admin'),
  ('Harmonie', 'harmonie@utahreia.org', 'admin'),
  ('Angela',   'angela@utahreia.org',   'admin'),
  ('Nafisa',   'nafisa@utahreia.org',   'admin'),
  ('Uforo',    'uforo@utahreia.org',    'admin'),
  ('Kingsley', 'kingsley@utahreia.org', 'admin'),
  ('David',    'david@utahreia.org',    'admin')
on conflict (email) do nothing;
