# Utah REIA Collaboration Tool — Design

**Date:** 2026-12-03
**Owner:** David Igberi (web developer / technical lead, Utah REIA)
**Status:** Draft for approval

## Intent and the why

Utah REIA wants its own task-and-project collaboration tool to replace Asana.
Asana costs money, caps how many members and admins the organization can have,
and lifting those caps means paying more. The team wants a free, self-managed
tool with no member limits, no admin limits, and no per-seat billing.

The single workflow the tool exists to protect:

> After a meeting (team meetings Mondays and Thursdays, plus impromptu or
> scheduled meetings with Chris), the meeting transcript is run through Claude.
> Claude reads what was discussed and creates tasks from it, assigning each one
> to the right team member. People then see their assigned work and act on it.

Everything else (projects, boards, priorities, logins) serves that loop.

## Goals

- Free to run and fully self-managed by the team (no paid tiers, no seat caps).
- Unlimited members and unlimited admins.
- **My Tasks:** every person has one view showing all tasks assigned to them,
  across every project, grouped so they can see what's urgent.
- **Projects** that hold tasks, viewable as a **List** and as a **Board**
  (kanban by status). A task inside a project also appears in the assignee's
  My Tasks.
- **Priority** on every task: High, Medium, Low.
- **Recurring tasks** for repeating work.
- **Logins and roles:** team members sign in with their own credentials;
  Admin and Member roles; new people join by invite or with a `@utahreia.org`
  email.
- **Claude can write tasks straight into the tool's database**, so the
  meeting-transcript-to-task flow keeps working with Asana removed.

## Non-goals (v1)

Not in the first version; revisit later if wanted:

- Mobile native apps (the web app is responsive; no App Store build).
- Timeline / Gantt / calendar views, workload, portfolios, goals.
- Custom fields beyond priority; file attachments on tasks.
- Automation "rules" engine (Asana-style if-this-then-that).
- Multiple separate workspaces / external client sharing / guest accounts.
- Time tracking, forms, proofing.
- Automated, hands-off transcript ingestion. In v1 a person runs Claude to
  create tasks from a transcript; a self-running pipeline is a later add-on.

## Anti-goals (these would mean we failed)

- Rebuilding all of Asana. We want the slice the team lives in, not parity.
- Any paid tier, seat cap, or admin cap sneaking back in.
- Public open signup. A stranger who finds the URL must not get in.
- The app's login/data sitting where a mistake could reach Utah REIA's
  business data (analytics, GHL, membership).

## Constraints

- **Database/Auth:** Supabase (team's existing account). A **dedicated new
  Supabase project** for this tool — not the "System Data" project — so the
  app's auth and task data are walled off from analytics/ops data.
- **Hosting:** Vercel (team already uses it). Vercel team
  `team_M9Gkv9YgPQAwYY7sJdS5uNj9`. The team already runs on a Vercel team
  plan, so hosting this app adds no new cost — it rides existing infrastructure
  rather than a new bill.
- **Secrets:** the repo may be made public. Never commit keys, tokens, or
  secrets. Keys live in Vercel env vars and LastPass only; `.env.example`
  lists variable names with empty values. (Per Utah REIA house rules.)
- **Shell:** commands given in PowerShell.
- Changes that affect existing Supabase projects or GHL are out of scope here;
  this tool stands alone in its own project.

## Approaches considered

**Data home (this was David's call):**

- **A. Dedicated new Supabase project — CHOSEN.** A fresh project just for the
  tool. Its own Auth, its own tables, its own row-level security. Trade-off:
  one more Supabase project to manage (still free). Chosen for isolation: a
  bug in a public-facing app can never touch business data.
- B. Put it inside the existing "System Data" project. One less thing to set
  up, but a login app would share a database with internal analytics
  pipelines (GHL, GA4, membership) — bigger blast radius, users mixed with
  data jobs. Rejected on safety.

**App architecture (David handed over the "how"; these are the builder's
calls, recorded here):**

- **Chosen: Next.js (App Router, TypeScript) on Vercel + Supabase
  (Postgres, Auth, RLS), supabase-js on the client, Tailwind for styling.**
  Real multi-user auth, per-row security, and server rendering, on tooling the
  team already runs.
- Considered and dropped: a Claude Artifact / single-page app — cannot do
  real team auth, invites, and per-user row security well enough for an
  internal tool of record. Considered and dropped: another no-code/SaaS
  builder — reintroduces the cost and limits the team is leaving.

## Access model (decided with David — "Approach A")

- **One workspace** — the Utah REIA team. Not multi-tenant.
- **Sign-in:** email + password via Supabase Auth (magic-link optional later).
- **Who can join:** invite-only **or** self-signup with a `@utahreia.org`
  email address. Any other email is refused. Enforced server-side (an
  allowed-domain check plus an invited-emails list), not just hidden in the UI.
- **Roles:**
  - **Admin** — manage people and roles, invite others, create/edit any
    project or task, **archive/deactivate** any project or task (no hard
    delete — deactivate, don't delete, per house rules), change workspace
    settings. The 7 founding people start as Admins: Chris, Harmonie, Angela,
    Nafisa, Uforo, Kingsley, David.
  - **Member** — create projects and tasks, edit and complete tasks, comment,
    see everything in the workspace. The default for anyone who joins later.
  - Any Admin can promote a Member to Admin, or the reverse.
- **Seeing data:** every signed-in workspace member can see all projects and
  tasks (it's an internal shared tool). My Tasks simply filters to "assigned
  to me." Writes are gated by role via row-level security.

## What a task is (builder's calls, open to correction)

A **task** has:

- `title` (required), `description` (rich text / markdown, optional)
- `assignee` — one person (the owner of the task). Optional for an unassigned
  backlog item.
- `priority` — High | Medium | Low (default Medium)
- `status` — To Do | In Progress | Done (the Board columns). "Done" also marks
  completion time.
- `due_date` (optional)
- `project` (optional — a task can live only in My Tasks without a project)
- `created_by`, `created_at`, `completed_at`
- `parent_task_id` (optional) — schema supports **subtasks**; subtask UI may
  land after v1, but the column is there from the start so it's free later.
- **Comments** — a task has a thread of comments (core to "collaboration";
  kept lightweight: text + author + time).

A **project** has a name, optional description, an owner, and a view toggle
(List or Board). Board columns are the three statuses above.

**My Tasks** shows every task where `assignee = me`, across all projects and
project-less tasks, grouped by priority (High first) and sortable by due date.

## Recurring tasks (builder's call)

- A task can carry a **recurrence rule**: none | daily | weekly (choose
  weekdays, e.g. Mon + Thu) | monthly.
- A once-a-day Vercel Cron job generates the next instance of each recurring
  task when it comes due. (Daily granularity is enough for meeting-cadence
  work and stays within Vercel's cron behavior.)

## Notifications (builder's call — important to the core loop)

Because meeting tasks are often assigned to someone who wasn't the one running
the transcript, people must learn they've been given work without having to go
looking:

- **Email on assignment** — when a task is assigned (including the batch Claude
  creates from a transcript), the assignee gets an email with the task, its
  priority, due date, and a link. Sent via a transactional email provider
  (Resend proposed; API key in env vars).
- **Fired at the database layer, not the app layer (builder's call).** The
  email is triggered by a Postgres trigger on task insert/assignment, which
  calls a Supabase Edge Function (or `pg_net`) that sends via Resend. This is
  deliberate: because Claude writes tasks by inserting rows directly, an
  app-server-only notification would never fire for the exact case that matters
  most — meeting tasks assigned to people who weren't there. A DB-layer trigger
  fires no matter who or what created the row.
- **In-app:** My Tasks is the primary surface; a simple unread/badge indicator
  can follow.

## The Claude → tasks path (keeps the meeting workflow alive)

- **How it's run (needs your confirm):** a person on the team (David or Chris)
  runs Claude interactively, the same as today — pastes the meeting transcript
  and asks Claude to create and assign the tasks. The only change from today is
  Claude writes to this tool's Supabase instead of Asana. Automated,
  hands-off transcript ingestion is **not** in v1 (listed as a non-goal); it
  can come later if you want it.
- **How Claude connects (builder's call):** Claude reaches the new project
  through the Supabase connector configured in your Claude connectors — the
  same mechanism Claude already uses for your other Supabase projects. That
  credential lives in your Claude connector settings, **never in the app's
  repo or client bundle**, so the "repo may be public" rule is safe. The app's
  own runtime (the website) talks to Supabase with the public anon key under
  RLS; the powerful key is only ever on the Claude side and the server.
- **A narrow write path (builder's call):** Claude creates tasks through a
  small set of database functions — e.g. `create_task(...)` /
  `assign_task(...)` (SECURITY DEFINER, input validated) — rather than raw
  open writes to every table. Claude can create and assign tasks and comments;
  it is not a general back door to all data.
- To assign reliably by name, the schema exposes a stable way to resolve a
  person's name or email to their profile id (a `people` view or helper). So
  "assign to Harmonie" maps to the right account every time — including before
  that person has ever logged in (see profiles below).
- A short internal note / prompt will document the exact function signatures
  and table shape so the meeting-transcript step produces valid tasks in one
  pass.

## Rough shape of the data (for the builder; not final SQL)

- `profiles` — one row per person: full_name, email, role (admin | member),
  active. **Decoupled from `auth.users` (builder's call):** a profile can
  exist before that person has ever signed in, so Claude can assign work to any
  of the 7 founders (and future invitees) from day one. The profile links to an
  `auth.users` row on first login, matched by email. The 7 founders are
  pre-seeded as Admin profiles at setup.
- `invites` — emails allowed to join that aren't `@utahreia.org`.
- `projects` — name, description, owner_id, created_at, archived.
- `tasks` — fields listed above, foreign keys to projects and profiles.
- `task_comments` — task_id, author_id, body, created_at.
- `task_recurrence` — rule attached to a task (or columns on `tasks`).
- Row-level security on every table: workspace members read; role decides
  writes; deactivate (not delete) people and projects, matching house rules.

## What's left to the builder

- Final SQL schema, indexes, and exact RLS policies.
- UI layout and component choices (within: clean, fast, responsive).
- The recurrence generator's exact scheduling details.
- Choice of transactional email provider if not Resend.
- Seed/onboarding of the 7 founding Admins and first invites.

## Out of scope / to decide later

- Mobile apps, timeline/calendar, attachments, automation rules, extra views.
- Importing existing Asana projects/tasks (can be a later one-off migration).
