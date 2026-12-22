import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { loadPickers } from "@/lib/task-form-data";
import TaskDialog from "@/components/TaskDialog";

export default async function NewTaskPage() {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;
  const { people, projects } = await loadPickers(supabase);
  const { data: allLabels } = await supabase.from("labels").select("id, name, color").order("name");
  // All sections, grouped by project, so the Section select appears once a
  // project with sections is chosen. Sections are few, so one query is fine.
  const { data: sectionRows } = await supabase
    .from("sections")
    .select("id, project_id, name")
    .order("position");
  const sectionsByProject: Record<string, { id: string; name: string }[]> = {};
  for (const s of sectionRows ?? []) {
    (sectionsByProject[s.project_id as string] ??= []).push({ id: s.id as string, name: s.name as string });
  }
  return (
    <TaskDialog
      people={people}
      projects={projects}
      defaultAssigneeId={profile.id}
      allLabels={allLabels ?? []}
      sectionsByProject={sectionsByProject}
    />
  );
}
