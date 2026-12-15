import Link from "next/link";
import { Plus, ClipboardList } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { groupByPriority } from "@/lib/priority";
import { priorityLabel } from "@/components/PriorityBadge";
import TaskRow from "@/components/TaskRow";
import { loadLabelsByTask } from "@/lib/taskLabels";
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
  const labelsByTask = await loadLabelsByTask(supabase, (data ?? []).map((t) => t.id));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">My Tasks</h1>
        <Link href="/my-tasks/new" className="btn-primary inline-flex shrink-0 items-center gap-1"><Plus size={16} />New task</Link>
      </div>
      {groups.length === 0 ? (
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
