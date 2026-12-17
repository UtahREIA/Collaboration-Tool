import Link from "next/link";
import { Plus, ClipboardList, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { groupByPriority } from "@/lib/priority";
import { priorityLabel } from "@/components/PriorityBadge";
import TaskRow from "@/components/TaskRow";
import { loadLabelsByTask } from "@/lib/taskLabels";
import type { Task } from "@/lib/types";

// Cap the completed list so a person with thousands of finished tasks
// (e.g. migrated history) gets a fast page; newest-completed first.
const COMPLETED_LIMIT = 500;

export default async function MyTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const sp = await searchParams;
  const tab = sp.tab === "completed" ? "completed" : "active";

  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  const base = supabase.from("tasks").select("*").eq("assignee_id", profile.id).eq("archived", false);
  const { data, error } =
    tab === "completed"
      ? await base.eq("status", "done").order("completed_at", { ascending: false, nullsFirst: false }).limit(COMPLETED_LIMIT)
      : await base.neq("status", "done");
  if (error) throw error;

  const tasks = (data ?? []) as Task[];
  const labelsByTask = await loadLabelsByTask(supabase, tasks.map((t) => t.id));
  const groups = tab === "active" ? groupByPriority(tasks) : [];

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
        tasks.length === 0 ? (
          <div className="card mt-4 flex flex-col items-center gap-2 p-8 text-center text-stone-600 dark:text-stone-300">
            <CheckCircle2 size={32} className="text-amber-600 dark:text-amber-400" />
            <p>No completed tasks yet.</p>
          </div>
        ) : (
          <>
            <ul className="card mt-4 px-4">
              {tasks.map((t) => (
                <TaskRow key={t.id} task={t} labels={labelsByTask[t.id]} />
              ))}
            </ul>
            {tasks.length === COMPLETED_LIMIT && (
              <p className="mt-3 text-sm text-stone-500 dark:text-stone-400">
                Showing your {COMPLETED_LIMIT} most recently completed tasks.
              </p>
            )}
          </>
        )
      ) : groups.length === 0 ? (
        <div className="card mt-4 flex flex-col items-center gap-2 p-8 text-center text-stone-600 dark:text-stone-300">
          <ClipboardList size={32} className="text-amber-600 dark:text-amber-400" />
          <p>No tasks assigned to you.</p>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.priority} aria-labelledby={`group-${g.priority}`} className="mt-6">
            <h2 id={`group-${g.priority}`} className="text-lg font-semibold">
              {priorityLabel(g.priority)} priority
            </h2>
            <ul className="card mt-2 px-4">
              {g.tasks.map((t) => (
                <TaskRow key={t.id} task={t} labels={labelsByTask[t.id]} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
