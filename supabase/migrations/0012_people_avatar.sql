-- Expose avatar_url on the people view (additive: appended last, security_invoker kept).
create or replace view public.people with (security_invoker = true) as
  select id, full_name, email, role, active, avatar_url from public.profiles;
