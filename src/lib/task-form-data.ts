import type { SupabaseClient } from "@supabase/supabase-js";

/** Active people and active projects for the task dialog pickers (read under the caller's RLS). */
export async function loadPickers(supabase: SupabaseClient) {
  const [people, projects] = await Promise.all([
    supabase.from("people").select("id, full_name, email").eq("active", true).order("full_name"),
    supabase.from("projects").select("id, name").eq("archived", false).order("name"),
  ]);
  if (people.error) throw people.error;
  if (projects.error) throw projects.error;
  return { people: people.data ?? [], projects: projects.data ?? [] };
}
