import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { loadPickers } from "@/lib/task-form-data";
import TaskDialog from "@/components/TaskDialog";

export default async function NewTaskPage() {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;
  const { people, projects } = await loadPickers(supabase);
  return <TaskDialog people={people} projects={projects} defaultAssigneeId={profile.id} />;
}
