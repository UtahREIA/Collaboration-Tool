# Asana-Parity Features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the Utah REIA Task Manager closer to the Asana workflows David demonstrated: a Projects dropdown in the sidebar, a board with a complete-circle and a group-by toggle, a slide-in task detail panel, a list-row expander, richer recurrence (Yearly + a single Custom builder), list quick-filters and sort, and task dependencies (Blocked by / Blocking).

**Architecture:** Next.js 15 App Router (`src/`, TS) + Supabase (Postgres/RLS) + server actions. The detail panel reuses the existing full detail page via Next **parallel + intercepting routes** (a `@modal` slot), so one body of detail UI serves both a soft-navigation drawer and a hard-load full page. Recurrence changes are an **additive** Supabase migration plus the existing daily cron function.

**Spec:** this document — the "Design & Decisions" section below is the authority; tasks argue from it.

## Design & Decisions

Captured from the `asana.mp4` walkthrough and David's choices:

- **Recurrence:** add **Yearly**; collapse "Periodically + Custom" into **one Custom builder** — *Every N [days/weeks/months]*, with the existing weekday picker shown when the unit is weeks. Keep None/Daily/Weekly/Monthly.
- **Board grouping:** a **Group by: Status | Assignee** toggle (both). Status is the default (unchanged URL). Each card gets a complete-circle.
- **Task detail:** clicking a task (list row or board card) opens the detail in a **slide-in side panel** (close via X, click-outside, or Escape). The standalone **full page is kept** for direct links / refresh.
- **List Filter (new):** quick-filter chips on the project **List** view — *Incomplete*, *Completed*, *Just my tasks*, *Due this week*, *Due next week* — combinable, driven by URL search params (`?status=&mine=1&due=this_week`). Reuses the existing `parseTaskFilters` validation style.
- **List Sort (new):** a Sort menu on the List view — *Due date, Assignee, Created on, Created by, Completed on, Alphabetical, Priority*. **Excluded from v1:** "Likes" and "Last modified on" (no backing column; would each need a schema+write-path addition — defer unless David asks).
- **Dependencies (new):** a `task_dependencies` table (task → depends_on_task). Detail panel shows **Blocked by** (this task's blockers) and **Blocking** (reverse) with an add/remove picker. **v1 is informational + a soft warning**: completing a task whose blockers aren't done still works but surfaces a notice (no hard enforcement). Self-dependency and duplicate edges are rejected; cycle-prevention is best-effort (reject a direct A↔B back-edge).
- **Scope guard (CLAUDE.md):** additive migrations only — expand the `rule` CHECK and add columns/tables; never drop/rewrite existing data. Preserve the cron's advisory lock + idempotency exactly.

## Global Constraints

- Public repo: no secrets in code/commits/output.
- Additive schema changes only on existing tables; deactivate, don't delete. The recurrence migration must preserve `generate_due_recurrences`'s `pg_advisory_xact_lock(hashtext('generate_due_recurrences'))` first-statement lock and the `last_generated <> run_date` idempotency from `0009_recurrence_concurrency.sql`.
- `weekdays` use Postgres **isodow** (1=Mon … 7=Sun) everywhere, matching existing code.
- Tests: `npx vitest run` (unit + `tests/db/*` need a local Supabase). `npx tsc --noEmit` and `npx next build` must stay clean.
- Don't change shared styling/components beyond what a task names (memory: scope-changes-to-what-was-asked).

## Review Focus

- **Direct load of `/my-tasks/[id]`** (no soft nav): must still render the full page, not a broken/empty modal slot. (Task 4)
- **Board card complete-circle** toggling while grouped by assignee: the card must stay in its assignee column and only its status changes. (Task 2)
- **Custom recurrence with unit=months on the 31st** (e.g. Jan 31 → Feb): generation must not error or skip; `+ interval 'N month'` clamps. (Task 5)
- **Custom recurrence rows that predate the migration / NULL interval columns**: existing daily/weekly/monthly rows must behave exactly as before. (Task 5)
- **A project with unassigned tasks** in assignee grouping: an "Unassigned" column appears and the move/complete controls work. (Task 2)
- **Combined quick filters** (e.g. "Just my tasks" + "Due this week"): results are the intersection, and clearing one chip keeps the others. (Task 7)
- **Sort stability + nulls** (tasks with no due date sorted by due date): nulls sort last, not first; the chosen sort survives reload via the URL. (Task 8)
- **Dependency cycle / self-link**: adding a task as its own dependency, or a duplicate edge, is rejected; removing a blocker updates both the Blocked-by and Blocking views. (Task 9)

---

## File Structure

- `src/components/Sidebar.tsx` (modify) — "Projects" becomes an expandable dropdown of project links.
- `src/app/(app)/layout.tsx` (modify) — load projects list; pass to AppShell → Sidebar. Add `@modal` slot child.
- `src/components/AppShell.tsx` (modify) — thread `projects` prop to `Sidebar`.
- `src/components/BoardColumn.tsx` (modify) — generic column (key+label), add `TaskCheckbox`.
- `src/components/BoardGroupToggle.tsx` (create) — Status | Assignee links (`?group=`).
- `src/app/(app)/projects/[id]/page.tsx` (modify) — build columns by status or assignee.
- `src/components/TaskDetail.tsx` (create) — server component holding the detail body currently inline in the detail page.
- `src/app/(app)/my-tasks/[id]/page.tsx` (modify) — render `<TaskDetail id=… />`.
- `src/app/(app)/@modal/default.tsx` (create) — returns null.
- `src/app/(app)/@modal/(.)my-tasks/[id]/page.tsx` (create) — intercepts to the drawer.
- `src/components/TaskDrawer.tsx` (create) — client slide-in wrapper (X / outside / Esc → `router.back()`).
- `src/components/TaskRow.tsx` (modify) — add an expander chevron link to the detail route.
- `supabase/migrations/00XX_recurrence_yearly_custom.sql` (create) — expand `rule` CHECK, add `interval_n`/`interval_unit`, replace `generate_due_recurrences`.
- `src/lib/recurrence.ts` (modify) — add rules + custom types/helpers.
- `src/components/RecurrenceEditor.tsx` (modify) — Yearly + Custom UI.
- `src/components/TaskDialog.tsx` (modify) — create-form recurrence parity.
- `src/app/(app)/my-tasks/actions.ts` (modify) — `setRecurrence`/`createTask` validation for new rules.
- `src/lib/listView.ts` (create) — parse/validate quick-filter + sort params; pure `applyListView(tasks, params)` helper.
- `src/components/ListFilter.tsx` (create) — quick-filter chips (client, toggles URL params).
- `src/components/SortMenu.tsx` (create) — sort dropdown (client, sets `?sort=`).
- `supabase/migrations/00YY_task_dependencies.sql` (create) — `task_dependencies` table + RLS.
- `src/lib/dependencies.ts` (create) — load blockers/blocking for a task.
- `src/components/TaskDependencies.tsx` (create) — Blocked-by / Blocking lists + add/remove, rendered inside `TaskDetail`.
- Tests: `tests/lib/recurrence.test.ts`, `tests/db/recurrence.test.ts`, `tests/lib/listView.test.ts` (create), `tests/db/dependencies.test.ts` (create — RLS + self/dup rejection), `tests/middleware.test.ts` (unchanged).

---

## Task 1: Sidebar Projects dropdown

**Files:** Modify `src/app/(app)/layout.tsx`, `src/components/AppShell.tsx`, `src/components/Sidebar.tsx`.

**Interfaces:**
- Produces: `Sidebar` accepts `projects: { id: string; name: string }[]`.
- Consumes: `layout.tsx` already has an authed `supabase` client.

- [ ] **Step 1:** In `layout.tsx`, after the profile check, query `supabase.from("projects").select("id,name").eq("archived", false).order("name")` (verify `projects` has `archived`; if not, drop the filter). Pass `projects` through `AppShell` to `Sidebar`.
- [ ] **Step 2:** In `AppShell.tsx`, add `projects` to `Props` and pass to `<Sidebar … projects={projects} />` (both desktop and mobile `sidebar`).
- [ ] **Step 3:** In `Sidebar.tsx`, replace the single "Projects" `<Link>` with an expandable item: a row with a chevron button that toggles a `useState(open)` sublist, plus the "Projects" label still linking to `/projects`. Render each project as a `<Link href={`/projects/${p.id}`}>` indented beneath. Active state highlights the current project. Default open when `path.startsWith("/projects")`.
- [ ] **Step 4:** Verify `npx tsc --noEmit` clean; manually confirm the dropdown renders in `next build` output (no runtime import errors).
- [ ] **Step 5:** Commit.

## Task 2: Board — complete-circle + Group-by toggle

**Files:** Modify `src/components/BoardColumn.tsx`, `src/app/(app)/projects/[id]/page.tsx`. Create `src/components/BoardGroupToggle.tsx`.

**Interfaces:**
- Consumes: `TaskCheckbox` (`{ taskId, status, size }`), `STATUS_OPTIONS`, `setStatus`.
- Produces: `BoardColumn` props become `{ columnLabel: string; tasks: Task[]; assignees; labelsByTask }` (status-specific heading removed; the per-card status move-select stays).

- [ ] **Step 1:** Add `<TaskCheckbox taskId={t.id} status={t.status} size={16} />` to each board card, inline-left of the title, compact ("very tight"). Keep the status move-`<select>`.
- [ ] **Step 2:** Generalize `BoardColumn` to take a `columnLabel` string instead of deriving it from `status`. Column heading = `columnLabel`.
- [ ] **Step 3:** Create `BoardGroupToggle` — two `<Link>`s (`Status`, `Assignee`) that set `?view=board&group=…`, mirroring `ViewToggle`'s active styling.
- [ ] **Step 4:** In `projects/[id]/page.tsx`, read `group` from `searchParams`. When `view==="board"`: if `group==="assignee"`, build one column per distinct `assignee_id` present (label = assignee name) plus an "Unassigned" column; else one column per `STATUS_OPTIONS`. Render `<BoardGroupToggle>` next to `<ViewToggle>` when in board view.
- [ ] **Step 5:** `npx tsc --noEmit` clean. Verify a card's complete-circle toggles status (and in assignee grouping the card stays in its person's column).
- [ ] **Step 6:** Commit.

## Task 3: Extract `TaskDetail` server component (refactor, no behavior change)

**Files:** Create `src/components/TaskDetail.tsx`. Modify `src/app/(app)/my-tasks/[id]/page.tsx`.

**Interfaces:**
- Produces: `async function TaskDetail({ id }: { id: string }): Promise<JSX.Element>` — contains ALL current data loading (task, pickers, comments, reactions, subtasks, attachments+signed URLs, activity) and the current JSX layout (`TaskDialog`, `LabelEditor`, `Subtasks`, `Attachments`, `RecurrenceEditor`, `CommentThread`, `TaskActivity`). `notFound()` when the task is missing.

- [ ] **Step 1:** Move the body of `EditTaskPage` (everything after resolving `id`) into `TaskDetail({ id })`. Keep imports with the component.
- [ ] **Step 2:** `my-tasks/[id]/page.tsx` becomes: resolve `params`, render `<TaskDetail id={id} />`.
- [ ] **Step 3:** Verify the full page renders identically (`npx next build`; load `/my-tasks/<id>`), unchanged behavior.
- [ ] **Step 4:** Commit.

## Task 4: Slide-in detail panel (intercepting route) + list expander

**Files:** Create `src/app/(app)/@modal/default.tsx`, `src/app/(app)/@modal/(.)my-tasks/[id]/page.tsx`, `src/components/TaskDrawer.tsx`. Modify `src/app/(app)/layout.tsx` (accept `modal` slot), `src/components/TaskRow.tsx`.

**Interfaces:**
- Consumes: `TaskDetail` (Task 3).
- Produces: `TaskDrawer` (client) — fixed right-side panel; backdrop click, an X button, and Escape all call `useRouter().back()`; locks body scroll while open; `children` = the detail.

- [ ] **Step 1:** Make `layout.tsx` a parallel-routes layout: add `modal` to its props and render `{children}{modal}` (the `@modal` slot). AppShell still wraps `{children}`; the drawer renders as an overlay sibling.
- [ ] **Step 2:** `@modal/default.tsx` → `export default function Default(){ return null }`.
- [ ] **Step 3:** `@modal/(.)my-tasks/[id]/page.tsx` → resolve `params`, render `<TaskDrawer><TaskDetail id={id} /></TaskDrawer>`.
- [ ] **Step 4:** `TaskDrawer.tsx` — client component: fixed inset-y-0 right-0 panel (`w-full max-w-xl`), translucent backdrop, close affordances (X / backdrop / Escape) via `router.back()`. Accessible (`role="dialog"`, `aria-modal`, focus trap optional).
- [ ] **Step 5:** `TaskRow.tsx` — add a chevron (e.g. `ChevronRight` from lucide) as a `<Link href={`/my-tasks/${task.id}`}>` at the row start, so the list "arrow" opens the panel. Keep the title link.
- [ ] **Step 6:** Verify: clicking a list row or board card soft-navigates → drawer opens; close returns to the list; a hard refresh on `/my-tasks/<id>` shows the full page. `npx next build` clean.
- [ ] **Step 7:** Commit.

## Task 5: Recurrence backend — Yearly + Custom (migration, lib, actions)

**Files:** Create `supabase/migrations/00XX_recurrence_yearly_custom.sql`. Modify `src/lib/recurrence.ts`, `src/app/(app)/my-tasks/actions.ts`. Extend `tests/lib/recurrence.test.ts`, `tests/db/recurrence.test.ts`.

**Interfaces:**
- Produces: `RULES = ["none","daily","weekly","monthly","yearly","custom"]`; `type CustomUnit = "day"|"week"|"month"`; recurrence input gains `interval_n?: number; interval_unit?: CustomUnit`.
- Consumes: existing `sanitizeWeekdays`, `setRecurrence`, `createTask`.

- [ ] **Step 1 (migration):** Write `00XX_recurrence_yearly_custom.sql`:
  - `alter table task_recurrence drop constraint task_recurrence_rule_check;` then add `check (rule in ('none','daily','weekly','monthly','yearly','custom'))`. (Verify the constraint name with `\d task_recurrence`; it is the inline auto-name.)
  - `alter table task_recurrence add column if not exists interval_n int;` and `add column if not exists interval_unit text;` with `add constraint task_recurrence_custom_ck check (rule <> 'custom' or (interval_n between 1 and 365 and interval_unit in ('day','week','month')))`.
  - `create or replace function public.generate_due_recurrences(run_date date)` — **copy 0009 verbatim** (advisory lock first, same loop, same idempotency), then extend the advance block: add `elsif r.rule = 'yearly' then v_next := (r.next_due + interval '1 year')::date;` and `elsif r.rule = 'custom' then` → `day` → `r.next_due + r.interval_n`; `week` → if weekdays set, reuse the weekly next-matching-weekday logic else `r.next_due + 7*r.interval_n`; `month` → `(r.next_due + (r.interval_n || ' month')::interval)::date`. Keep grants.
- [ ] **Step 2 (apply + db test):** Apply via Supabase MCP `apply_migration`. Extend `tests/db/recurrence.test.ts`: yearly advances +1 year; custom every-2-weeks advances +14d; custom every-1-month on Jan 31 advances without error. Run the db test (local Supabase).
- [ ] **Step 3 (lib):** Update `RULES`, add `CustomUnit`, and a pure `describeRecurrence(rule, interval_n, interval_unit, weekdays)` helper for labels. Unit-test in `tests/lib/recurrence.test.ts`.
- [ ] **Step 4 (actions):** In `setRecurrence` and `createTask`, accept `interval_n`/`interval_unit`; validate: custom requires `interval_unit` and `1 ≤ interval_n ≤ 365`; persist weekdays only for `weekly` or (`custom` + unit `week`); null interval columns for non-custom rules.
- [ ] **Step 5:** `npx tsc --noEmit` + `npx vitest run tests/lib/recurrence.test.ts` green.
- [ ] **Step 6:** Commit.

## Task 6: Recurrence UI — Yearly + Custom builder

**Files:** Modify `src/components/RecurrenceEditor.tsx`, `src/components/TaskDialog.tsx`.

**Interfaces:**
- Consumes: Task 5's `RULES`, `CustomUnit`, `setRecurrence`/`createTask` shapes, `describeRecurrence`.

- [ ] **Step 1:** `RecurrenceEditor` — add `Yearly` and `Custom` to the select (`LABELS`). When `custom`: show `Every [number] [Days|Weeks|Months]`; show the weekday picker when unit is `week` (reuse existing checkbox group). Keep "Next on" for all non-none rules. Pass `interval_n`/`interval_unit` to `setRecurrence`.
- [ ] **Step 2:** `TaskDialog` (create form) — mirror the same Yearly/Custom options in the create-mode recurrence picker so new tasks can be created recurring.
- [ ] **Step 3:** `npx tsc --noEmit` + `npx next build` clean. Verify selecting Custom → every 2 weeks on Mon/Wed saves and reloads correctly.
- [ ] **Step 4:** Commit.

## Task 7: List quick-filters

**Files:** Create `src/lib/listView.ts`, `src/components/ListFilter.tsx`. Modify `src/app/(app)/projects/[id]/page.tsx`.

**Interfaces:**
- Produces: `parseListParams(sp)` → `{ quick: Set<"incomplete"|"completed"|"mine"|"due_this_week"|"due_next_week">, sort: SortKey }`; `applyListView(tasks, params, { meId, today })` → filtered+sorted `Task[]` (pure).
- Consumes: `Task`, current user id.

- [ ] **Step 1 (test):** In `tests/lib/listView.test.ts`, assert: `incomplete` drops `status==="done"`; `completed` keeps only done; `mine` keeps `assignee_id===meId`; `due_this_week` keeps tasks with `due_date` in [today, +7); combined chips intersect.
- [ ] **Step 2:** Implement `parseListParams` + the filter half of `applyListView` to pass the test.
- [ ] **Step 3:** `ListFilter.tsx` — chip buttons toggling each quick key in the URL (`router.push` with updated params), active styling, a Clear.
- [ ] **Step 4:** In `projects/[id]/page.tsx` list branch, parse params, run `applyListView` over `tasks`, render `<ListFilter>` above the list. Pass `profile.id` as `meId`.
- [ ] **Step 5:** `npx tsc --noEmit` + the new unit test green. Commit.

## Task 8: List sort

**Files:** Modify `src/lib/listView.ts` (sort half), create `src/components/SortMenu.tsx`, modify `src/app/(app)/projects/[id]/page.tsx`.

**Interfaces:**
- Produces: `type SortKey = "due"|"assignee"|"created"|"created_by"|"completed"|"alpha"|"priority"`; the sort half of `applyListView`.
- Consumes: `assignees` map (for assignee-name sort), `PRIORITY` order.

- [ ] **Step 1 (test):** Extend `tests/lib/listView.test.ts`: `due` sorts ascending with **nulls last**; `alpha` is case-insensitive title order; `priority` orders high→medium→low; sort is stable.
- [ ] **Step 2:** Implement the sort half of `applyListView` (comparator per `SortKey`, nulls last) to pass.
- [ ] **Step 3:** `SortMenu.tsx` — dropdown of the seven keys; selecting sets `?sort=` (preserving filter params). Label the current sort.
- [ ] **Step 4:** Wire `<SortMenu>` into the list header next to `<ListFilter>`; `applyListView` now filters **and** sorts. (Omit "Likes"/"Last modified" — no data; noted in Design.)
- [ ] **Step 5:** `npx tsc --noEmit` + unit tests green. Commit.

## Task 9: Task dependencies (Blocked by / Blocking)

**Files:** Create `supabase/migrations/00YY_task_dependencies.sql`, `src/lib/dependencies.ts`, `src/components/TaskDependencies.tsx`, `tests/db/dependencies.test.ts`. Modify `src/app/(app)/my-tasks/actions.ts`, `src/components/TaskDetail.tsx`.

**Interfaces:**
- Produces: `task_dependencies(task_id uuid, depends_on_task_id uuid, created_at timestamptz, primary key(task_id, depends_on_task_id))` with both FKs to `tasks(id)` and a `check(task_id <> depends_on_task_id)`; RLS matching the other task-scoped tables. Actions `addDependency(taskId, dependsOnId)` and `removeDependency(taskId, dependsOnId)` returning `ActionResult`. `loadDependencies(supabase, taskId)` → `{ blockedBy: TaskLite[]; blocking: TaskLite[] }`.
- Consumes: existing RLS helpers/patterns from `0002_rls.sql`.

- [ ] **Step 1 (migration):** Write the table + RLS + indexes (`on (depends_on_task_id)` for reverse lookups). Apply via Supabase MCP `apply_migration`.
- [ ] **Step 2 (db test):** `tests/db/dependencies.test.ts` — insert a blocker; self-link rejected by the check; duplicate edge rejected by the PK; a direct back-edge (A→B then B→A) rejected by the action guard (Step 4). RLS: a non-member can't read/insert.
- [ ] **Step 3 (lib):** `loadDependencies` — select blockers (`depends_on_task_id` where `task_id=id`) and blocking (`task_id` where `depends_on_task_id=id`), joined to task title/status.
- [ ] **Step 4 (actions):** `addDependency` validates non-self, not-duplicate, and rejects a direct reverse edge (A can't depend on B if B already depends on A); `removeDependency` deletes the edge. Both admin-or-member-scoped like sibling actions.
- [ ] **Step 5 (UI):** `TaskDependencies.tsx` — "Blocked by" list (each with a remove ✕) + an add control (search/select another task in the project); "Blocking" list (read-only reverse). Render it in `TaskDetail` beneath Subtasks.
- [ ] **Step 6 (soft warning):** In the complete path, when a task with unfinished blockers is marked done, show a non-blocking notice (client-side) — do not prevent completion.
- [ ] **Step 7:** `npx tsc --noEmit` + `npx next build` clean; db test green. Commit.

---

## Self-Review notes

- **Spec coverage:** (1) sidebar dropdown → Task 1; (2) board complete-circle + grouping → Task 2; (3)+(4) side panel from board/list + list expander → Tasks 3–4; (5) Yearly+Custom recurrence → Tasks 5–6; (6) list Filter → Task 7; (7) list Sort → Task 8; (8) dependencies → Task 9. All eight covered.
- **Type consistency:** `RULES`/`CustomUnit`/`interval_*` defined in Task 5 and consumed in Task 6; `TaskDetail({id})` defined in Task 3, consumed in Tasks 4 and 9; `Sidebar.projects` defined in Task 1; `SortKey`/`applyListView` defined in Task 7 and extended in Task 8.
- **Proportion:** interfaces and exact SQL/validation are pinned; bodies left to the implementer where the framework determines them (drawer styling, dropdown/chip markup).
- **Dependency order:** 3 before 4 and before 9 (both render inside `TaskDetail`); 5 before 6; 7 before 8 (shared `applyListView`); 1 and 2 independent. Suggested sequence: 1, 2, 3, 5, 6, 4, 7, 8, 9.
