import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import AddProjectTask from "@/components/AddProjectTask";
import BoardColumn from "@/components/BoardColumn";
import BoardGroupToggle from "@/components/BoardGroupToggle";
import { STATUS_OPTIONS } from "@/lib/status";
import ProjectDangerZone from "@/components/ProjectDangerZone";
import ProjectStarPin from "@/components/ProjectStarPin";
import ArchiveProjectButton from "@/components/ArchiveProjectButton";
import TaskRow from "@/components/TaskRow";
import ViewToggle from "@/components/ViewToggle";
import ListFilter from "@/components/ListFilter";
import SortMenu from "@/components/SortMenu";
import { applyListView, parseListParams } from "@/lib/listView";
import { loadLabelsByTask } from "@/lib/taskLabels";
import type { Project, Task } from "@/lib/types";

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string; group?: string; quick?: string | string[]; sort?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const view = sp.view === "board" ? "board" : "list";
  const group = sp.group === "assignee" ? "assignee" : "status";

  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  const { data: project, error: pErr } = await supabase.from("projects").select("*").eq("id", id).maybeSingle();
  if (pErr) throw pErr;
  if (!project) notFound();

  // Page past PostgREST's 1000-row cap so large projects (e.g. Weekly Tasks,
  // ~3k tasks) don't silently drop their newest tasks from the board/list.
  const peopleRes = await supabase.from("people").select("id, full_name, email, avatar_url");
  if (peopleRes.error) throw peopleRes.error;
  const tasks: Task[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("tasks")
      .select("*")
      .eq("project_id", id)
      .eq("archived", false)
      .order("created_at")
      .range(from, from + 999);
    if (error) throw error;
    tasks.push(...((data ?? []) as Task[]));
    if (!data || data.length < 1000) break;
  }
  const assignees: Record<string, { name: string; avatar_url: string | null }> = Object.fromEntries(
    (peopleRes.data ?? []).map((p) => [p.id, { name: p.full_name || p.email, avatar_url: p.avatar_url }]),
  );
  const labelsByTask = await loadLabelsByTask(supabase, tasks.map((t) => t.id));
  const canDelete = profile.role === "admin" || (project as Project).owner_id === profile.id;
  const basePath =`/projects/${(project as Project).id}`;
  // Stars are team-wide now: starred = any star row exists for this project.
  const { data: starRows } = await supabase
    .from("project_stars")
    .select("project_id")
    .eq("project_id", id)
    .limit(1);
  const starred = !!(starRows && starRows.length);

  // The caller's personal task pins (RLS returns only their own rows). Pinned
  // tasks float to the top of each list/column so they stay in view.
  const { data: taskStarRows } = await supabase.from("task_stars").select("task_id").eq("profile_id", profile.id);
  const starredIds = new Set((taskStarRows ?? []).map((r) => r.task_id as string));
  const floatStarred = (arr: Task[]) => [
    ...arr.filter((t) => starredIds.has(t.id)),
    ...arr.filter((t) => !starredIds.has(t.id)),
  ];

  const names: Record<string, string> = Object.fromEntries(Object.entries(assignees).map(([pid, v]) => [pid, v.name]));
  const listParams = parseListParams(sp);
  // Apply the quick-filters (and sort) in BOTH views so "Filter By" works on the board too.
  const viewTasks = applyListView(tasks, listParams, { meId: profile.id, today: new Date().toISOString().slice(0, 10), names });

  let columns: { key: string; label: string; tasks: Task[] }[] = [];
  if (view === "board") {
    if (group === "assignee") {
      const ids = [...new Set(viewTasks.map((t) => t.assignee_id).filter((a): a is string => !!a))];
      columns = ids
        .map((aid) => ({ key: aid, label: assignees[aid]?.name ?? "Unknown", tasks: viewTasks.filter((t) => t.assignee_id === aid) }))
        .sort((a, b) => a.label.localeCompare(b.label));
      const unassigned = viewTasks.filter((t) => !t.assignee_id);
      if (unassigned.length > 0) columns.push({ key: "unassigned", label: "Unassigned", tasks: unassigned });
    } else {
      columns = STATUS_OPTIONS.map((o) => ({ key: o.value, label: o.label, tasks: viewTasks.filter((t) => t.status === o.value) }));
    }
    // Pinned tasks sit at the top of every column.
    columns = columns.map((c) => ({ ...c, tasks: floatStarred(c.tasks) }));
  }

  return (
    <div>
      <Link href="/projects" className="link text-sm">All projects</Link>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <h1 className="min-w-0 break-words text-2xl font-semibold">
          {(project as Project).name}
          {!(project as Project).active && (
            <span className="ml-2 align-middle rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-600 dark:bg-stone-700 dark:text-stone-300">
              Archived
            </span>
          )}
        </h1>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <ProjectStarPin
            projectId={(project as Project).id}
            starred={starred}
            pinned={!!(project as Project).pinned}
            isAdmin={profile.role === "admin"}
          />
          {canDelete && <ArchiveProjectButton projectId={(project as Project).id} active={(project as Project).active} />}
          {view === "board" && <BoardGroupToggle basePath={basePath} group={group} />}
          <ViewToggle basePath={basePath} view={view} />
        </div>
      </div>
      <AddProjectTask projectId={id} assigneeId={profile.id} />
      {view === "board" ? (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <ListFilter basePath={basePath} active={[...listParams.quick]} />
            <SortMenu basePath={basePath} current={listParams.sort} />
          </div>
          <div className="mt-4 flex h-[calc(100dvh-15rem)] items-start gap-3 overflow-x-auto overflow-y-hidden pb-2 md:gap-4">
            {columns.map((c) => (
            <BoardColumn
              key={c.key}
              columnLabel={c.label}
              tasks={c.tasks}
              assignees={assignees}
              labelsByTask={labelsByTask}
              starredIds={starredIds}
            />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <ListFilter basePath={basePath} active={[...listParams.quick]} />
            <SortMenu basePath={basePath} current={listParams.sort} />
          </div>
          {viewTasks.length === 0 ? (
            <p className="mt-6 text-stone-600 dark:text-stone-300">
              {tasks.length === 0 ? "No tasks in this project yet." : "No tasks match these filters."}
            </p>
          ) : (
            <ul className="card mt-6 divide-y divide-stone-200 dark:divide-stone-700 px-4">
              {floatStarred(viewTasks).map((t) => (
                <TaskRow key={t.id} task={t} assignees={assignees} labels={labelsByTask[t.id]} starred={starredIds.has(t.id)} />
              ))}
            </ul>
          )}
        </>
      )}
      {canDelete && <ProjectDangerZone projectId={id} />}
    </div>
  );
}
