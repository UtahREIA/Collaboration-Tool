import Link from "next/link";
import { FolderKanban } from "lucide-react";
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
        <div className="card mt-4 flex flex-col items-center gap-2 p-8 text-center text-slate-600 dark:text-slate-300">
          <FolderKanban size={32} className="text-teal-600 dark:text-teal-400" />
          <p>No projects yet.</p>
        </div>
      ) : (
        <ul className="card mt-6 divide-y divide-slate-200 dark:divide-slate-700">
          {projects.map((p) => (
            <li key={p.id} className="flex items-start gap-3 px-4 py-3">
              <FolderKanban size={20} className="mt-0.5 shrink-0 text-teal-600 dark:text-teal-400" />
              <div>
                <Link href={`/projects/${p.id}`} className="link font-medium">{p.name}</Link>
                {p.description && <p className="text-sm text-slate-600 dark:text-slate-300">{p.description}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
