import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import NewProjectForm from "@/components/NewProjectForm";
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
      {projects.length === 0 ? (
        <p className="mt-4 text-slate-600 dark:text-slate-300">No projects yet.</p>
      ) : (
        <ul className="mt-6">
          {projects.map((p) => (
            <li key={p.id} className="border-b border-slate-200 dark:border-slate-700 py-2">
              <Link href={`/projects/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
              {p.description && <p className="text-sm text-slate-600 dark:text-slate-300">{p.description}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
