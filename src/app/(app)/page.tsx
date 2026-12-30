import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import Greeting from "@/components/Greeting";
import TaskRow from "@/components/TaskRow";
import DashboardStatCards, { type Bucket, type StatTask } from "@/components/DashboardStatCards";
import { loadLabelsByTask } from "@/lib/taskLabels";
import { bucketTasks, firstName, type TaskLite } from "@/lib/dashboard";
import type { Task } from "@/lib/types";

export default async function HomePage() {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("assignee_id", profile.id)
    .eq("archived", false)
    .neq("status", "done");
  if (error) throw error;

  const now = new Date();
  const todayISO = now.toISOString().slice(0, 10);
  const tasks = (data ?? []) as Task[];
  const b = bucketTasks(tasks as unknown as TaskLite[], todayISO);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const byDue = (x: TaskLite, y: TaskLite) => (x.due_date ?? "").localeCompare(y.due_date ?? "");
  const list = [...[...b.overdue].sort(byDue), ...b.today, ...[...b.upcoming].sort(byDue)]
    .slice(0, 8)
    .map((t) => byId.get(t.id))
    .filter((t): t is Task => !!t);

  const labelsByTask = await loadLabelsByTask(supabase, list.map((t) => t.id));

  // Project names for the stat-card drawers (one lookup over the tasks' projects).
  const projectIds = [...new Set(tasks.map((t) => t.project_id).filter((id): id is string => !!id))];
  const { data: projectRows } = projectIds.length
    ? await supabase.from("projects").select("id, name").in("id", projectIds)
    : { data: [] as { id: string; name: string }[] };
  const projectName = new Map((projectRows ?? []).map((p) => [p.id as string, p.name as string]));

  const toStat = (arr: TaskLite[]): StatTask[] =>
    arr
      .map((tl) => byId.get(tl.id))
      .filter((t): t is Task => !!t)
      .map((t) => ({
        id: t.id,
        title: t.title,
        due_date: t.due_date,
        status: t.status,
        priority: t.priority,
        project: t.project_id ? projectName.get(t.project_id) ?? null : null,
      }));

  const buckets: Bucket[] = [
    { key: "overdue", tasks: toStat([...b.overdue].sort(byDue)) },
    { key: "today", tasks: toStat([...b.today].sort(byDue)) },
    { key: "upcoming", tasks: toStat([...b.upcoming].sort(byDue)) },
    { key: "noDate", tasks: toStat(b.noDate) },
  ];

  return (
    <div className="space-y-6">
      <div className="hero-gradient rounded-xl p-6">
        <h1 className="text-3xl font-semibold">
          <Greeting name={firstName(profile.full_name, profile.email)} />
        </h1>
        <p className="mt-1 text-sm opacity-90">
          {now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
        </p>
      </div>

      <DashboardStatCards buckets={buckets} />

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium">Coming up</h2>
          <Link href="/my-tasks" className="link text-sm">View all</Link>
        </div>
        {list.length === 0 ? (
          <div className="card mt-2 flex flex-col items-center gap-2 p-8 text-center text-stone-600 dark:text-stone-300">
            <CheckCircle2 size={32} className="text-amber-600 dark:text-amber-400" />
            <p>You&apos;re all caught up.</p>
          </div>
        ) : (
          <ul className="card mt-2 px-2">
            {list.map((t) => (
              <TaskRow key={t.id} task={t} labels={labelsByTask[t.id]} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
