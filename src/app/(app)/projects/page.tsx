import { createClient } from "@/lib/supabase/server";
import NewProjectForm from "@/components/NewProjectForm";
import ProjectList from "@/components/ProjectList";
import type { Project } from "@/lib/types";

export default async function ProjectsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("projects").select("*").eq("archived", false).order("name");
  if (error) throw error;
  const projects = (data ?? []) as Project[];

  return (
    <div>
      <h1 className="text-2xl font-semibold">Projects</h1>
      <NewProjectForm />
      <ProjectList projects={projects} />
    </div>
  );
}
