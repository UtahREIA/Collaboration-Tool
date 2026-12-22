-- 0027: estimated time on tasks (Blueprint updates #9).
-- A nullable, non-negative minute estimate. Additive; existing tasks stay null.
alter table public.tasks
  add column estimated_minutes integer check (estimated_minutes is null or estimated_minutes >= 0);
