# Asana → Task Manager migration

One-time copy of **every Asana project and task** (open + completed) into the Task
Manager's Supabase database — descriptions, assignees, due dates, subtasks, comments,
and attachment files.

You run this **locally**. Both secrets stay on your machine and never touch the repo or
any chat: the Supabase service-role key comes from Vercel via `vercel env pull`, and the
Asana token is a Personal Access Token you create.

It is **idempotent and resumable** — safe to re-run. It upserts on an `asana_gid` key and
skips attachment files already uploaded, so an interrupted run just continues.

---

## Prerequisites

- Node 18+ (you have 22). Dependencies installed: `npm install`.
- Vercel CLI logged in and this repo linked to the **collaboration-tool** project.
  - Check: `vercel whoami`.  Link if needed: `vercel link` (team: Utah REIA).

## Step 1 — Supabase credentials (never typed by hand)

```powershell
# from the repo root
vercel env pull .env.local
# If SUPABASE_SERVICE_ROLE_KEY isn't in the pulled file, pull the production values:
vercel env pull --environment=production .env.local
```

`.env.local` is gitignored. It should now contain `NEXT_PUBLIC_SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY`.

## Step 2 — Asana token

1. Asana → your profile photo → **Settings** → **Apps** → **Developer console**.
2. **Personal access tokens** → **+ Create new token**. Copy it.
3. Append it to `.env.local` (stays local, gitignored):

```powershell
Add-Content .env.local 'ASANA_TOKEN=PASTE_YOUR_TOKEN_HERE'
```

## Step 3 — Dry run (no writes)

```powershell
node scripts/asana-migration/migrate.mjs --dry-run
```

Reads everything from Asana and prints a summary: projects, tasks, subtasks, comments,
attachments, and — importantly — who ends up **unassigned** (Harmonie, Bernabe, Lisa).
**Send that summary to Claude for a go/no-go before the live run.**

## Step 4 — Live run

```powershell
node scripts/asana-migration/migrate.mjs
```

Progress prints per project. If it stops for any reason, just run the same command
again — it resumes. To start completely over, delete `scripts/asana-migration/.progress.json`.

## Step 5 — Clean up

```powershell
Remove-Item .env.local   # removes the local copy of the service-role key
```

(The key still lives safely in Vercel. `.env.local` was gitignored the whole time.)

---

## Backfilling priority / completer / completion dates onto existing tasks (#2/#3/#4)

The cutover is done and the team now works in Blueprint, so a **full re-run would
revert Blueprint-side edits** (a task completed in Blueprint but still open in Asana
would go back to "todo"). Don't do that. Instead use the **gap-fill** mode, which only
fills Blueprint gaps and never overwrites an existing value or changes status/assignee:

```powershell
# dry run first — counts what would change, writes nothing
node scripts/asana-migration/migrate.mjs --backfill-fields --dry-run
# then, once the counts look right
node scripts/asana-migration/migrate.mjs --backfill-fields
```

It sets, per task matched by `asana_gid`:
- **completed_at** (#2) — only when the task is done on both sides and Blueprint has no date yet.
- **completed_by** (#3) — only when Blueprint has no completer; mapped to a member by email
  (Bernabe → Kingsley; left blank if the completer isn't a member).
- **priority** (#4) — from the P1/P2/P3 tag, but only where Blueprint is still the import
  default (medium), so a Blueprint-side high/low edit is kept. "no tag" resolves to low.

Resumable via `.backfill-fields.json`. **Gated:** run only once Angela confirms (item #18).

## What happens to assignees

Mapped to Task Manager members by email: Angela, Chris, David, Kingsley, Nanfuka, Collins,
Harmonie (harmonie@ftlinvests.com), and the shared Utah REIA account. **Bernabe → Kingsley**
(#15, he isn't a member). Anyone else (e.g. Lisa Moore) comes over unassigned, as intended.
The run writes `unassigned-tasks.json` listing each unassigned task with its original Asana
assignee, so any member's tasks can be reassigned precisely later if needed.

## Known limits (by design / schema)

- **Comments** keep their text and date. If the original author is a member, they're the
  author; otherwise the comment is attributed to the shared **Utah REIA** account with
  "*Originally by [name] on [date]*" noted inline.
- **Attachments** over 25 MB, or external links (Dropbox/Drive), aren't uploaded as files —
  they're recorded as a comment on the task with the link so nothing is lost.
- **Priority** comes from Asana **tags** (the team tags tasks P1/P2/P3 — there is no
  priority field): `P1 Rock → high`, `P2 Scorecard → medium`, `P3 Later → low`, and
  **no P-tag → low** (per Chris). Applied on import; tasks created in Blueprint keep the
  app's own default (medium). **Dependencies / followers / likes** and custom fields have
  no column here and are dropped. **Sections** are preserved as a `[Section: …]` prefix in
  the description (the app now has first-class sections too; converting those prefixes is a
  separate follow-up).
- **Bernabe → Kingsley** (#15): Bernabe isn't a Blueprint member, so anything he owned or
  completed in Asana is attributed to **Kingsley Semenibika** instead of coming over
  unassigned. Harmonie is a member and maps normally.
- **Completer** (who marked a task done in Asana) is mapped to a member by email and
  stored on the task. If the completer isn't a member, it's left blank rather than
  mis-credited (the dry-run lists these under "completer not a member").
- **Completion dates** use Asana's real `completed_at`, not the import time.
- A task that lives in **multiple** Asana projects lands in the last one processed (the
  Task Manager has one project per task).
- `created_by` / project owner are set to **David** as the importer.
