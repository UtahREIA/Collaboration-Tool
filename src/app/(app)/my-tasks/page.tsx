import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { groupByPriority } from "@/lib/priority";
import { priorityLabel } from "@/components/PriorityBadge";
import TaskRow from "@/components/TaskRow";
import type { Task } from "@/lib/types";

export default async function MyTasksPage() {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("assignee_id", profile.id)
    .eq("archived", false)
    .neq("status", "done");
  if (error) throw error;

  const groups = groupByPriority((data ?? []) as Task[]);

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">My Tasks</h1>
        <Link href="/my-tasks/new" className="rounded bg-slate-900 dark:bg-slate-200 px-3 py-1 text-sm text-white dark:text-slate-900">New task</Link>
      </div>
      {groups.length === 0 ? (
        <p className="mt-4 text-slate-600 dark:text-slate-300">No tasks assigned to you.</p>
      ) : (
        groups.map((g) => (
          <section key={g.priority} aria-labelledby={`group-${g.priority}`} className="mt-6">
            <h2 id={`group-${g.priority}`} className="text-lg font-semibold">
              {priorityLabel(g.priority)} priority
            </h2>
            <ul>
              {g.tasks.map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
