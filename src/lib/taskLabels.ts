import type { SupabaseClient } from "@supabase/supabase-js";

export type Label = { id: string; name: string; color: string };

/** Map of task_id -> labels, for the given task ids (one query). */
export async function loadLabelsByTask(supabase: SupabaseClient, taskIds: string[]): Promise<Record<string, Label[]>> {
  if (taskIds.length === 0) return {};
  const { data } = await supabase.from("task_labels").select("task_id, label:labels(id, name, color)").in("task_id", taskIds);
  const map: Record<string, Label[]> = {};
  for (const r of (data ?? []) as unknown as { task_id: string; label: Label | null }[]) {
    if (!r.label) continue;
    (map[r.task_id] ??= []).push(r.label);
  }
  return map;
}
