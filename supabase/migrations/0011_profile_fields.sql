-- Self-service profile fields + a public bucket for avatars (written only by the service role).
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists pronouns  text;
alter table public.profiles add column if not exists job_title text;
alter table public.profiles add column if not exists about     text;

-- Public bucket: avatars are world-readable (shown in <img>); only the service role writes to it
-- (the upload server action uses the service-role client, which bypasses storage RLS).
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
on conflict (id) do nothing;
