import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { loadPickers } from "@/lib/task-form-data";
import TaskDialog from "@/components/TaskDialog";
import type { Task } from "@/lib/types";

export default async function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;
  const { data, error } = await supabase.from("tasks").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) notFound();
  const { people, projects } = await loadPickers(supabase, data as Task);
  return <TaskDialog task={data as Task} people={people} projects={projects} defaultAssigneeId={profile.id} />;
}
