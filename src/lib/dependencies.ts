import type { SupabaseClient } from "@supabase/supabase-js";
import type { Status } from "@/lib/types";

export type TaskLite = { id: string; title: string; status: Status };

type Joined = { t: (TaskLite & { archived: boolean }) | null };

/**
 * blockedBy: tasks this task depends on (rows where task_id = taskId).
 * blocking: tasks that depend on this one (rows where depends_on_task_id = taskId).
 * Each side joins to tasks through its own FK; archived tasks are dropped.
 */
export async function loadDependencies(
  supabase: SupabaseClient,
  taskId: string,
): Promise<{ blockedBy: TaskLite[]; blocking: TaskLite[] }> {
  const [by, bl] = await Promise.all([
    supabase
      .from("task_dependencies")
      .select("t:tasks!task_dependencies_depends_on_task_id_fkey(id, title, status, archived)")
      .eq("task_id", taskId),
    supabase
      .from("task_dependencies")
      .select("t:tasks!task_dependencies_task_id_fkey(id, title, status, archived)")
      .eq("depends_on_task_id", taskId),
  ]);
  if (by.error) throw by.error;
  if (bl.error) throw bl.error;
  const pick = (rows: unknown): TaskLite[] =>
    ((rows ?? []) as Joined[])
      .map((r) => r.t)
      .filter((t): t is TaskLite & { archived: boolean } => !!t && !t.archived)
      .map(({ id, title, status }) => ({ id, title, status }));
  return { blockedBy: pick(by.data), blocking: pick(bl.data) };
}
