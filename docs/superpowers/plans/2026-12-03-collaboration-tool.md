# Utah REIA Collaboration Tool — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a free, self-hosted Asana replacement for the Utah REIA team — projects, list/board views, priorities, recurring tasks, per-person "My Tasks", team logins with roles — where Claude can create and assign tasks from meeting transcripts.

**Architecture:** Next.js (App Router) web app on Vercel, backed by a dedicated Supabase project (Postgres + Auth + row-level security). The database is the source of truth and enforces all access rules via RLS, so both the website (public anon key) and Claude (connector, through narrow SECURITY DEFINER functions) write safely. Assignment emails fire from a Postgres trigger so they send no matter who created the row.

**Tech Stack:** TypeScript, Next.js 15 (App Router), Supabase (`@supabase/supabase-js`, `@supabase/ssr`), PostgreSQL, Tailwind CSS, Resend (transactional email), Vitest (unit/integration), Playwright (e2e), Vercel (hosting + Cron).

**Spec:** `docs/superpowers/specs/2026-12-03-collaboration-tool-design.md`

## Global Constraints

- **Secrets never in the repo.** The repo may be public. Keys live in Vercel env vars and LastPass only. `.env.example` lists variable names with empty values. The service-role key is used only server-side and in Claude's connector, never in client bundles or committed files.
- **Dedicated Supabase project** for this tool only — not the "System Data" project (`byultsmaxrrsaypeoapc`). Create a new project in org `nfikjofedlrziywwtwjd`.
- **Deactivate, do not delete.** No hard deletes of people, projects, or tasks — use `active`/`archived` flags. (House rule.)
- **Allowed signup:** email domain `@utahreia.org`, or an email present in `invites`. Enforced in the database, not only the UI.
- **Roles:** `admin` and `member`. Founding admins (pre-seeded): Chris, Harmonie, Angela, Nafisa, Uforo, Kingsley, David.
- **Priorities:** `high` | `medium` | `low` (default `medium`). **Statuses:** `todo` | `in_progress` | `done`.
- Shell commands are given in PowerShell.

## Review Focus

Inputs/failure modes the spec implies that happy-path tests won't catch — each pinned to a test in the owning task:

1. **Signup with a non-`@utahreia.org`, non-invited email must be refused by the database**, not just a hidden form field. → Task 4.
2. **Assigning to a name that doesn't resolve to exactly one active profile must fail loudly** (error), never silently create an unassigned task. → Task 5.
3. **A Member calling an admin-only action directly (promote, archive others' work) must be blocked by RLS**, regardless of the UI. → Task 3.
4. **A failed assignment email (Resend error) must not roll back or lose the task** — the task is still created; the failure is logged and retriable. → Task 6.
5. **The recurring-task generator running twice (cron retry/overlap) must not create duplicate instances** — generation is idempotent per task per due date. → Task 12.

---

## File Structure

- `supabase/migrations/*.sql` — schema, RLS, functions, triggers (one migration per task that changes the DB).
- `supabase/functions/notify-assignment/` — Edge Function that sends assignment email via Resend.
- `src/lib/supabase/` — `client.ts` (browser), `server.ts` (server/SSR), `admin.ts` (service-role, server-only).
- `src/lib/` — `auth.ts`, `types.ts` (shared DB types), `priority.ts`.
- `src/app/(auth)/login`, `/signup` — auth pages.
- `src/app/(app)/my-tasks`, `/projects`, `/projects/[id]` — main screens, route-group guarded.
- `src/app/api/cron/recurring/route.ts` — recurring generator (Vercel Cron target).
- `src/components/` — `TaskRow`, `TaskDialog`, `BoardColumn`, `PriorityBadge`, `CommentThread`, etc.
- `tests/` (Vitest) and `e2e/` (Playwright).

---

### Task 1: Project scaffold + test harness

**Files:**
- Create: `package.json`, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`, `.env.example`, `.gitignore`, `vitest.config.ts`, `playwright.config.ts`
- Create: `src/app/layout.tsx`, `src/app/page.tsx`
- Test: `tests/smoke.test.ts`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `test` (Vitest), `test:e2e` (Playwright); a working Next.js app at `/`.

- [ ] **Step 1:** Write `tests/smoke.test.ts` — `test("math", () => expect(1+1).toBe(2))`.
- [ ] **Step 2:** Scaffold Next.js + TypeScript + Tailwind; add deps (`@supabase/supabase-js`, `@supabase/ssr`, `resend`, `vitest`, `@playwright/test`). Add `.env.example` with empty: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `APP_URL`, `CRON_SECRET`. Confirm `.env*` is gitignored.
- [ ] **Step 3:** Run `npm test`. Expected: smoke test PASSES.
- [ ] **Step 4:** Run `npm run build`. Expected: build succeeds.
- [ ] **Step 5:** Commit. `git add -A; git commit -m "chore: scaffold Next.js app and test harness"`

---

### Task 2: Database schema

**Files:**
- Create: `supabase/migrations/0001_schema.sql`
- Create: `src/lib/types.ts`
- Test: `tests/db/schema.test.ts` (runs against local Supabase)

**Interfaces:**
- Produces tables: `profiles(id uuid pk, auth_user_id uuid null unique, full_name text, email text unique, role text check in (admin,member) default 'member', active bool default true, created_at)`; `invites(email text pk, invited_by uuid, created_at)`; `projects(id uuid pk, name text, description text, owner_id uuid→profiles, archived bool default false, created_at)`; `tasks(id uuid pk, title text not null, description text, assignee_id uuid→profiles null, project_id uuid→projects null, priority text check in (high,medium,low) default 'medium', status text check in (todo,in_progress,done) default 'todo', due_date date null, parent_task_id uuid→tasks null, created_by uuid→profiles null, created_at, completed_at timestamptz null, archived bool default false)`; `task_comments(id uuid pk, task_id uuid→tasks, author_id uuid→profiles, body text, created_at)`; `task_recurrence(task_id uuid pk→tasks, rule text check in (none,daily,weekly,monthly) default 'none', weekdays int[] null, next_due date null, last_generated date null)`.
- Indexes: `tasks(assignee_id)`, `tasks(project_id)`, `tasks(status)`, `task_comments(task_id)`.
- `src/lib/types.ts` exports TS types matching every table.

- [ ] **Step 1:** Write `tests/db/schema.test.ts` — connects to local Supabase, asserts each table exists and `tasks` has columns `priority,status,assignee_id,project_id,parent_task_id,archived` by querying `information_schema.columns`.
- [ ] **Step 2:** Run test. Expected: FAIL (tables missing).
- [ ] **Step 3:** Write `0001_schema.sql` per Interfaces. `npx supabase start` then `npx supabase db reset` to apply.
- [ ] **Step 4:** Write `src/lib/types.ts` to mirror the tables.
- [ ] **Step 5:** Run test. Expected: PASS.
- [ ] **Step 6:** Commit. `git commit -m "feat: core schema for profiles, projects, tasks, comments, recurrence"`

---

### Task 3: Row-level security + role rules

**Files:**
- Create: `supabase/migrations/0002_rls.sql`
- Create: `src/lib/auth.ts` (helper: `currentProfile(client)` → profile row)
- Test: `tests/db/rls.test.ts`

**Interfaces:**
- Consumes: Task 2 tables.
- Produces: RLS enabled on all tables. Policies: any authenticated workspace member may `select` all non-archived rows; a member may `insert`/`update` tasks, comments, projects; only `admin` may change `profiles.role`, archive others' projects/tasks, or write `invites`. A `is_admin()` SQL helper reads the caller's profile role.

- [ ] **Step 1:** Write `tests/db/rls.test.ts` with three JWT contexts (admin, member, anon). Assertions incl. **Review Focus #3**: `member client calling update profiles set role='admin'` → rejected; `anon select tasks` → 0 rows/denied; `member select tasks` → allowed; `member insert task` → allowed.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Write `0002_rls.sql` (enable RLS, `is_admin()`, policies). Apply with `npx supabase db reset`.
- [ ] **Step 4:** Write `src/lib/auth.ts`.
- [ ] **Step 5:** Run. Expected: PASS.
- [ ] **Step 6:** Commit. `git commit -m "feat: RLS policies and admin role enforcement"`

---

### Task 4: Auth — restricted signup, login, profile linking, founder seed

**Files:**
- Create: `supabase/migrations/0003_auth_signup.sql` (trigger on `auth.users` insert), `supabase/seed.sql` (7 founders)
- Create: `src/lib/supabase/client.ts`, `server.ts`, `admin.ts`
- Create: `src/app/(auth)/login/page.tsx`, `src/app/(auth)/signup/page.tsx`
- Test: `tests/db/signup.test.ts`, `e2e/auth.spec.ts`

**Interfaces:**
- Consumes: Tasks 2–3.
- Produces: a `handle_new_auth_user()` trigger that, on `auth.users` insert, (a) **rejects** unless the email ends `@utahreia.org` or exists in `invites`; (b) links to an existing `profiles` row by email or creates a `member` profile; sets `auth_user_id`. Seed inserts 7 admin profiles (names from Global Constraints) with `auth_user_id` null.

- [ ] **Step 1:** Write `tests/db/signup.test.ts`. Incl. **Review Focus #1**: creating an `auth.users` row with `random@gmail.com` (not invited) → error / no profile link; with `x@utahreia.org` → profile exists, role resolves; with a pre-seeded founder email → links to that admin profile (not a new member).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Write `0003_auth_signup.sql` + `seed.sql`; apply. Write the three supabase client helpers and the login/signup pages (email+password).
- [ ] **Step 4:** Run `tests/db/signup.test.ts`. Expected: PASS.
- [ ] **Step 5:** Write `e2e/auth.spec.ts`: founder signs up with their `@utahreia.org` email, lands authenticated. Run `npm run test:e2e -- auth`. Expected: PASS.
- [ ] **Step 6:** Commit. `git commit -m "feat: restricted signup, login, founder seed, profile linking"`

---

### Task 5: Narrow task-write functions + name resolver (the Claude path)

**Files:**
- Create: `supabase/migrations/0004_task_functions.sql`
- Test: `tests/db/task_functions.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces (SECURITY DEFINER, callable by the service role / connector):
  - `resolve_person(identifier text) → uuid` — matches one active profile by exact email, else case-insensitive unique `full_name` / first name; raises if zero or >1 match.
  - `create_task(p_title text, p_assignee text default null, p_priority text default 'medium', p_due date default null, p_project text default null, p_description text default null) → uuid` — resolves assignee via `resolve_person`, resolves/creates project by name, inserts the task, returns id.
  - View `people` exposing `id, full_name, email, role, active` for lookups.

- [ ] **Step 1:** Write `tests/db/task_functions.test.ts`. Incl. **Review Focus #2**: `create_task(title:'x', assignee:'Harmonie')` → task has Harmonie's id; `create_task(assignee:'Nobody')` → raises, no row inserted; `create_task(assignee:'')`/null → task created unassigned; priority default `medium`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Write `0004_task_functions.sql`; apply.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit. `git commit -m "feat: create_task/resolve_person functions and people view"`

---

### Task 6: Assignment-email trigger → Edge Function → Resend

**Files:**
- Create: `supabase/migrations/0005_notify.sql` (trigger + `pg_net` call + `notification_log` table)
- Create: `supabase/functions/notify-assignment/index.ts`
- Test: `tests/db/notify.test.ts`, `tests/functions/notify.test.ts`

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces: `notification_log(id, task_id, assignee_id, email, status text, error text, created_at)`. A trigger on `tasks` AFTER INSERT/UPDATE fires when `assignee_id` is set/changed and inserts a `notification_log` row + invokes the Edge Function async. The Edge Function sends via Resend and updates the log row's `status`.

- [ ] **Step 1:** Write `tests/db/notify.test.ts`. Incl. **Review Focus #4**: assigning a task always creates the task AND a `notification_log` row even when the email call is stubbed to fail — the task insert is never rolled back; failed row has `status='failed'` and an error, and is selectable for retry.
- [ ] **Step 2:** Write `tests/functions/notify.test.ts` — Edge Function called with a payload sends a Resend request (Resend client mocked) containing task title, priority, due date, and `APP_URL` link.
- [ ] **Step 3:** Run both. Expected: FAIL.
- [ ] **Step 4:** Write `0005_notify.sql` and the Edge Function; apply + `npx supabase functions serve`.
- [ ] **Step 5:** Run both. Expected: PASS.
- [ ] **Step 6:** Commit. `git commit -m "feat: DB-triggered assignment emails via Resend with retriable log"`

---

### Task 7: App shell + session + protected routes

**Files:**
- Create: `src/app/(app)/layout.tsx` (nav: My Tasks, Projects; sign-out), `src/middleware.ts`
- Test: `e2e/guard.spec.ts`

**Interfaces:**
- Consumes: Task 4 clients/auth.
- Produces: middleware redirecting unauthenticated users to `/login`; app layout available to `(app)` routes.

- [ ] **Step 1:** Write `e2e/guard.spec.ts` — visiting `/my-tasks` while logged out redirects to `/login`; after login, reachable.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement middleware + `(app)/layout.tsx`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit. `git commit -m "feat: authenticated app shell and route guard"`

---

### Task 8: My Tasks view

**Files:**
- Create: `src/app/(app)/my-tasks/page.tsx`, `src/components/TaskRow.tsx`, `src/components/PriorityBadge.tsx`, `src/lib/priority.ts`
- Test: `tests/priority.test.ts`, `e2e/my-tasks.spec.ts`

**Interfaces:**
- Consumes: Tasks 2,3,7.
- Produces: `priorityRank(p: Priority) → number` (high=0, medium=1, low=2); My Tasks page listing tasks where `assignee_id = current profile` and `archived=false`, grouped High→Medium→Low, each sortable by `due_date`.

- [ ] **Step 1:** Write `tests/priority.test.ts` — `priorityRank` ordering; a sort helper puts High before Low and earlier due dates first within a group.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `priority.ts`, then the page + components.
- [ ] **Step 4:** Run `tests/priority.test.ts`. Expected: PASS.
- [ ] **Step 5:** Write/run `e2e/my-tasks.spec.ts` — seed a task to a founder, log in as them, see it under its priority group. Expected: PASS.
- [ ] **Step 6:** Commit. `git commit -m "feat: My Tasks view grouped by priority"`

---

### Task 9: Task create/edit (assignee, priority, status, due date)

**Files:**
- Create: `src/components/TaskDialog.tsx`, `src/app/(app)/my-tasks/actions.ts` (server actions)
- Test: `e2e/task-crud.spec.ts`

**Interfaces:**
- Consumes: Tasks 2,3,5,8.
- Produces: server actions `createTask(input)`, `updateTask(id, patch)`, `setStatus(id, status)`, `archiveTask(id)` using the caller's RLS session; a dialog to create/edit a task with assignee picker (from `people`), priority, status, due date, project.

- [ ] **Step 1:** Write `e2e/task-crud.spec.ts` — create a task assigned to self, it appears in My Tasks; edit priority High→Low moves its group; mark Done sets completed and removes from active list; archive hides it.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement actions + dialog.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit. `git commit -m "feat: create/edit/complete/archive tasks"`

---

### Task 10: Projects — list, and project detail as List + Board

**Files:**
- Create: `src/app/(app)/projects/page.tsx`, `src/app/(app)/projects/[id]/page.tsx`, `src/components/BoardColumn.tsx`, `src/components/ViewToggle.tsx`
- Test: `e2e/projects.spec.ts`

**Interfaces:**
- Consumes: Tasks 2,3,9.
- Produces: projects index (create/list non-archived); project page with a List view and a Board view (columns `todo`/`in_progress`/`done`) toggled by `ViewToggle`; moving a card between columns calls `setStatus`. A task in a project also appears in its assignee's My Tasks (already true via Task 8 query — assert it).

- [ ] **Step 1:** Write `e2e/projects.spec.ts` — create project, add a task in it assigned to self; Board shows it in To Do; move to In Progress persists; the same task shows in My Tasks.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement pages + board/list + toggle.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit. `git commit -m "feat: projects with list and board views"`

---

### Task 11: Task comments

**Files:**
- Create: `src/components/CommentThread.tsx`, add `addComment` to `actions.ts`
- Test: `e2e/comments.spec.ts`

**Interfaces:**
- Consumes: Tasks 2,3,9.
- Produces: `addComment(taskId, body)`; a comment thread in the task dialog showing author + time, newest last.

- [ ] **Step 1:** Write `e2e/comments.spec.ts` — open a task, post a comment, it appears with the author's name; a second member sees it.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit. `git commit -m "feat: task comments"`

---

### Task 12: Recurring tasks + generator

**Files:**
- Create: `supabase/migrations/0006_recurrence_fn.sql` (`generate_due_recurrences(run_date date)`), `src/app/api/cron/recurring/route.ts`, `vercel.json` (daily cron)
- Test: `tests/db/recurrence.test.ts`

**Interfaces:**
- Consumes: Tasks 2,5.
- Produces: `generate_due_recurrences(run_date)` that, for each task with a rule whose `next_due <= run_date` and `last_generated <> run_date`, clones the task (new instance, status `todo`), advances `next_due` by the rule (weekly uses `weekdays`), and sets `last_generated=run_date`. The cron route checks `CRON_SECRET` and calls it.

- [ ] **Step 1:** Write `tests/db/recurrence.test.ts`. Incl. **Review Focus #5**: a weekly (Mon,Thu) task generates one instance on a due date; calling `generate_due_recurrences` twice for the same date creates no duplicate; `next_due` advances to the next weekday in the set.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Write the SQL function, cron route, `vercel.json` (`0 13 * * *`).
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit. `git commit -m "feat: recurring task generation (idempotent) + daily cron"`

---

### Task 13: Deploy to Vercel + production Supabase

**Files:**
- Modify: `README.md` (setup/deploy steps)
- Create: `docs/claude-task-intake.md` (the function signatures + example prompt for the meeting→task step)

**Interfaces:**
- Consumes: all prior tasks.

- [ ] **Step 1:** Create the dedicated Supabase project (org `nfikjofedlrziywwtwjd`); push all migrations + seed; deploy the Edge Function; set its secrets (`RESEND_API_KEY`).
- [ ] **Step 2:** Create the Vercel project under team `team_M9Gkv9YgPQAwYY7sJdS5uNj9`; set env vars (anon key, URL, service-role server-only, `RESEND_API_KEY`, `APP_URL`, `CRON_SECRET`); deploy.
- [ ] **Step 3:** Smoke test production: a founder signs up with their `@utahreia.org` email; create+assign a task; confirm the assignment email arrives; confirm it shows in the assignee's My Tasks.
- [ ] **Step 4:** Write `docs/claude-task-intake.md` documenting `create_task`/`resolve_person` and a sample transcript→tasks prompt, and verify Claude (via the Supabase connector) can create one task end to end.
- [ ] **Step 5:** Commit. `git commit -m "docs: deploy guide and Claude task-intake reference"`

---

## Self-Review

**1. Spec coverage:** My Tasks (T8), projects list/board (T10), priorities (T8/T9), statuses (T9/T10), recurring (T12), comments (T11), roles+invite/domain signup (T3/T4), unlimited free members (no seat logic anywhere — inherent), Claude write path (T5), DB-layer assignment email (T6), no-hard-delete (T3/T9), dedicated project + Vercel (T1/T13), profiles decoupled from auth.users (T2/T4). All spec sections map to a task.

**2. Step scan:** Each code step names a file + signature; each test step names assertions with the spec's fixed values (priority/status enums, `@utahreia.org`, founder names). No "handle edge cases" placeholders. Bodies are left to the implementer.

**3. Type consistency:** `priority` {high,medium,low} and `status` {todo,in_progress,done} used identically across T2/T8/T9/T10/T12. `resolve_person`/`create_task`/`people` named consistently in T5 and consumed in T9/T13. `profiles.auth_user_id` consistent T2/T3/T4.

**4. Review Focus:** All five mapped to owning-task tests (T4, T5, T3, T6, T12 respectively).

**5. Proportion:** Plan is in the same order of length as the spec; test names + signatures, not full bodies. OK.
