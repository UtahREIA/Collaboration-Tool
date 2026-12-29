import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import { parseTaskFilters } from "@/lib/taskFilters";
import FilterBar from "@/components/FilterBar";
import TaskRow from "@/components/TaskRow";
import { loadLabelsByTask } from "@/lib/taskLabels";
import type { Task } from "@/lib/types";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  const f = parseTaskFilters(await searchParams);

  let query = supabase.from("tasks").select("*").eq("archived", false);
  if (f.q) query = query.ilike("title", `%${f.q}%`);
  if (f.status) query = query.eq("status", f.status);
  if (f.priority) query = query.eq("priority", f.priority);
  if (f.assignee === "none") query = query.is("assignee_id", null);
  else if (f.assignee) query = query.eq("assignee_id", f.assignee);
  if (f.project) query = query.eq("project_id", f.project);
  if (f.label) {
    const { data: tl } = await supabase.from("task_labels").select("task_id").eq("label_id", f.label);
    const ids = (tl ?? []).map((r) => r.task_id as string);
    query = query.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]); // no matches -> empty
  }
  const { data: tasks } = await query.order("due_date", { ascending: true, nullsFirst: false }).limit(100);

  const [{ data: people }, { data: projects }, { data: labels }] = await Promise.all([
    supabase.from("people").select("id, full_name, email, avatar_url").order("full_name"),
    supabase.from("projects").select("id, name").eq("archived", false).order("name"),
    supabase.from("labels").select("id, name, color").order("name"),
  ]);
  const labelsByTask = await loadLabelsByTask(supabase, (tasks ?? []).map((t) => t.id));
  const assignees = Object.fromEntries(
    (people ?? []).map((p) => [p.id, { name: p.full_name || p.email, avatar_url: p.avatar_url }]),
  );

  return (
    <div>
      <h1 className="text-2xl font-semibold">Search</h1>
      <FilterBar filters={f} people={people ?? []} projects={projects ?? []} labels={labels ?? []} />
      {(tasks ?? []).length === 0 ? (
        <p className="mt-6 text-stone-600 dark:text-stone-300">No matching tasks.</p>
      ) : (
        <ul className="card mt-6 px-4">
          {(tasks as Task[]).map((t) => (
            <TaskRow key={t.id} task={t} assignees={assignees} labels={labelsByTask[t.id]} />
          ))}
        </ul>
      )}
    </div>
  );
}
