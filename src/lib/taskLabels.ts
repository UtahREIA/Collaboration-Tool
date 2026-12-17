import type { SupabaseClient } from "@supabase/supabase-js";

export type Label = { id: string; name: string; color: string };

/** Map of task_id -> labels, for the given task ids (one query). */
export async function loadLabelsByTask(supabase: SupabaseClient, taskIds: string[]): Promise<Record<string, Label[]>> {
  if (taskIds.length === 0) return {};
  const map: Record<string, Label[]> = {};
  // Batch the IN query so large projects (thousands of tasks) don't blow the
  // URL length or hit the row cap, which would silently drop labels.
  for (let i = 0; i < taskIds.length; i += 200) {
    const chunk = taskIds.slice(i, i + 200);
    const { data } = await supabase.from("task_labels").select("task_id, label:labels(id, name, color)").in("task_id", chunk);
    for (const r of (data ?? []) as unknown as { task_id: string; label: Label | null }[]) {
      if (!r.label) continue;
      (map[r.task_id] ??= []).push(r.label);
    }
  }
  return map;
}
