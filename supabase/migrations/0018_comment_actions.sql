-- A comment's author (or an admin) may delete it. (select/insert/update policies already exist.)
create policy comments_delete on public.task_comments for delete to authenticated
  using (author_id = public.my_profile_id() or public.is_admin());

-- Emoji reactions on comments.
create table public.comment_reactions (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references task_comments(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (comment_id, profile_id, emoji)
);
create index comment_reactions_comment_idx on public.comment_reactions (comment_id);

alter table public.comment_reactions enable row level security;
revoke all on public.comment_reactions from anon, authenticated;
grant select, insert, delete on public.comment_reactions to authenticated;
create policy cr_select on public.comment_reactions for select to authenticated
  using (public.my_profile_id() is not null);
create policy cr_insert on public.comment_reactions for insert to authenticated
  with check (profile_id = public.my_profile_id());
create policy cr_delete on public.comment_reactions for delete to authenticated
  using (profile_id = public.my_profile_id());
