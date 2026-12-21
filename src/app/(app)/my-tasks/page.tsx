import Link from "next/link";
import { Plus, ClipboardList, CheckCircle2, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { groupByPriority } from "@/lib/priority";
import { priorityLabel } from "@/components/PriorityBadge";
import TaskRow from "@/components/TaskRow";
import MyTasksPeriodFilter from "@/components/MyTasksPeriodFilter";
import { loadLabelsByTask } from "@/lib/taskLabels";
import { resolveRange, type RangePreset } from "@/lib/reports";
import type { Task } from "@/lib/types";

// Cap the completed list so a person with thousands of finished tasks
// (e.g. migrated history) gets a fast page; newest-completed first.
const COMPLETED_LIMIT = 500;
const PERIODS: RangePreset[] = ["day", "week", "month", "year", "custom"];

// Exclusive upper bound: the day after `end`, so the whole end day is included.
function nextDay(end: string): string {
  const d = new Date(`${end}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export default async function MyTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; preset?: string; from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const tab = sp.tab === "completed" ? "completed" : "active";
  const period: RangePreset | "all" = PERIODS.includes(sp.preset as RangePreset) ? (sp.preset as RangePreset) : "all";
  const range = period === "all" ? null : resolveRange(period, sp.from, sp.to);

  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  let data: Task[] | null = null;
  let error: { message: string } | null = null;
  if (tab === "completed") {
    let q = supabase
      .from("tasks")
      .select("*")
      .eq("assignee_id", profile.id)
      .eq("archived", false)
      .eq("status", "done");
    if (range) q = q.gte("completed_at", range.start).lt("completed_at", nextDay(range.end));
    const res = await q.order("completed_at", { ascending: false, nullsFirst: false }).limit(COMPLETED_LIMIT);
    data = res.data as Task[] | null;
    error = res.error;
  } else {
    const res = await supabase
      .from("tasks")
      .select("*")
      .eq("assignee_id", profile.id)
      .eq("archived", false)
      .neq("status", "done");
    data = res.data as Task[] | null;
    error = res.error;
  }
  if (error) throw error;

  const tasks = (data ?? []) as Task[];
  const labelsByTask = await loadLabelsByTask(supabase, tasks.map((t) => t.id));

  // The caller's personal pins (RLS returns only their own task_stars rows).
  const { data: starRows } = await supabase.from("task_stars").select("task_id").eq("profile_id", profile.id);
  const starredIds = new Set((starRows ?? []).map((r) => r.task_id as string));

  // Active tab: pinned tasks float into their own section at the top and are
  // left out of the priority groups below (no duplicates).
  const pinned = tab === "active" ? tasks.filter((t) => starredIds.has(t.id)) : [];
  const groups = tab === "active" ? groupByPriority(tasks.filter((t) => !starredIds.has(t.id))) : [];

  const tabClass = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
      active
        ? "bg-amber-700 text-white dark:bg-amber-600"
        : "text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-700"
    }`;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">My Tasks</h1>
        <Link href="/my-tasks/new" className="btn-primary inline-flex shrink-0 items-center gap-1"><Plus size={16} />New task</Link>
      </div>

      <div className="mt-4 inline-flex gap-1 rounded-lg border border-stone-200 p-1 dark:border-stone-700">
        <Link href="/my-tasks" className={tabClass(tab === "active")}>Active</Link>
        <Link href="/my-tasks?tab=completed" className={tabClass(tab === "completed")}>Completed</Link>
      </div>

      {tab === "completed" ? (
        <>
          <MyTasksPeriodFilter
            preset={period}
            from={range?.start ?? ""}
            to={range?.end ?? ""}
          />
          {tasks.length === 0 ? (
            <div className="card mt-4 flex flex-col items-center gap-2 p-8 text-center text-stone-600 dark:text-stone-300">
              <CheckCircle2 size={32} className="text-amber-600 dark:text-amber-400" />
              <p>{range ? "No tasks completed in this period." : "No completed tasks yet."}</p>
            </div>
          ) : (
            <>
              <ul className="card mt-4 px-4">
                {tasks.map((t) => (
                  <TaskRow key={t.id} task={t} labels={labelsByTask[t.id]} starred={starredIds.has(t.id)} />
                ))}
              </ul>
              {tasks.length === COMPLETED_LIMIT && (
                <p className="mt-3 text-sm text-stone-500 dark:text-stone-400">
                  Showing your {COMPLETED_LIMIT} most recently completed tasks{range ? " in this period" : ""}.
                </p>
              )}
            </>
          )}
        </>
      ) : pinned.length === 0 && groups.length === 0 ? (
        <div className="card mt-4 flex flex-col items-center gap-2 p-8 text-center text-stone-600 dark:text-stone-300">
          <ClipboardList size={32} className="text-amber-600 dark:text-amber-400" />
          <p>No tasks assigned to you.</p>
        </div>
      ) : (
        <>
          {pinned.length > 0 && (
            <section aria-labelledby="group-pinned" className="mt-6">
              <h2 id="group-pinned" className="flex items-center gap-2 text-lg font-semibold">
                <Star size={18} className="fill-amber-500 text-amber-500" aria-hidden="true" />
                Pinned
              </h2>
              <ul className="card mt-2 px-4">
                {pinned.map((t) => (
                  <TaskRow key={t.id} task={t} labels={labelsByTask[t.id]} starred />
                ))}
              </ul>
            </section>
          )}
          {groups.map((g) => (
            <section key={g.priority} aria-labelledby={`group-${g.priority}`} className="mt-6">
              <h2 id={`group-${g.priority}`} className="text-lg font-semibold">
                {priorityLabel(g.priority)} priority
              </h2>
              <ul className="card mt-2 px-4">
                {g.tasks.map((t) => (
                  <TaskRow key={t.id} task={t} labels={labelsByTask[t.id]} starred={starredIds.has(t.id)} />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
