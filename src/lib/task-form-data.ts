import type { SupabaseClient } from "@supabase/supabase-js";
import type { Task } from "@/lib/types";

/**
 * Active people and active projects for the task dialog pickers (read under the caller's RLS).
 * When editing, the task's current assignee/project is appended if no longer active so the
 * real value stays selectable and is not clobbered on save.
 */
export async function loadPickers(supabase: SupabaseClient, task?: Task) {
  const [peopleRes, projectsRes] = await Promise.all([
    supabase.from("people").select("id, full_name, email").eq("active", true).order("full_name"),
    supabase.from("projects").select("id, name").eq("archived", false).order("name"),
  ]);
  if (peopleRes.error) throw peopleRes.error;
  if (projectsRes.error) throw projectsRes.error;
  const people = peopleRes.data ?? [];
  const projects = projectsRes.data ?? [];

  if (task?.assignee_id && !people.some((p) => p.id === task.assignee_id)) {
    const { data } = await supabase.from("people").select("id, full_name, email").eq("id", task.assignee_id).maybeSingle();
    people.push({
      id: task.assignee_id,
      full_name: `${data?.full_name || data?.email || "Unknown user"} (inactive)`,
      email: data?.email ?? "",
    });
  }
  if (task?.project_id && !projects.some((p) => p.id === task.project_id)) {
    const { data } = await supabase.from("projects").select("id, name").eq("id", task.project_id).maybeSingle();
    projects.push({ id: task.project_id, name: `${data?.name ?? "Unknown project"} (archived)` });
  }
  return { people, projects };
}
