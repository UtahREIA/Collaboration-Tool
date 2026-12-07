import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import AddProjectTask from "@/components/AddProjectTask";
import BoardColumn from "@/components/BoardColumn";
import { STATUS_OPTIONS } from "@/lib/status";
import ProjectDangerZone from "@/components/ProjectDangerZone";
import TaskRow from "@/components/TaskRow";
import ViewToggle from "@/components/ViewToggle";
import { loadLabelsByTask } from "@/lib/taskLabels";
import type { Project, Task } from "@/lib/types";

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { id } = await params;
  const { view: viewParam } = await searchParams;
  const view = viewParam === "board" ? "board" : "list";

  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  const { data: project, error: pErr } = await supabase.from("projects").select("*").eq("id", id).maybeSingle();
  if (pErr) throw pErr;
  if (!project) notFound();

  const [tasksRes, peopleRes] = await Promise.all([
    supabase.from("tasks").select("*").eq("project_id", id).eq("archived", false).order("created_at"),
    supabase.from("people").select("id, full_name, email, avatar_url"),
  ]);
  if (tasksRes.error) throw tasksRes.error;
  if (peopleRes.error) throw peopleRes.error;
  const tasks = (tasksRes.data ?? []) as Task[];
  const assignees: Record<string, { name: string; avatar_url: string | null }> = Object.fromEntries(
    (peopleRes.data ?? []).map((p) => [p.id, { name: p.full_name || p.email, avatar_url: p.avatar_url }]),
  );
  const labelsByTask = await loadLabelsByTask(supabase, tasks.map((t) => t.id));
  const canDelete = profile.role === "admin" || (project as Project).owner_id === profile.id;
  const basePath =`/projects/${(project as Project).id}`;

  return (
    <div>
      <Link href="/projects" className="link text-sm">All projects</Link>
      <div className="mt-1 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{(project as Project).name}</h1>
        <ViewToggle basePath={basePath} view={view} />
      </div>
      <AddProjectTask projectId={id} assigneeId={profile.id} />
      {view === "board" ? (
        <div className="mt-6 flex gap-3 overflow-x-auto pb-2 md:gap-4">
          {STATUS_OPTIONS.map((o) => (
            <BoardColumn
              key={o.value}
              status={o.value}
              tasks={tasks.filter((t) => t.status === o.value)}
              assignees={assignees}
              labelsByTask={labelsByTask}
            />
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <p className="mt-6 text-stone-600 dark:text-stone-300">No tasks in this project yet.</p>
      ) : (
        <ul className="card mt-6 divide-y divide-stone-200 dark:divide-stone-700 px-4">
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} assignees={assignees} labels={labelsByTask[t.id]} />
          ))}
        </ul>
      )}
      {canDelete && <ProjectDangerZone projectId={id} />}
    </div>
  );
}
