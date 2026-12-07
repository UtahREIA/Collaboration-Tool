import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import Greeting from "@/components/Greeting";
import { bucketTasks, firstName, type TaskLite } from "@/lib/dashboard";

export default async function HomePage() {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, due_date, status")
    .eq("assignee_id", profile.id)
    .eq("archived", false)
    .neq("status", "done");
  if (error) throw error;

  const todayISO = new Date().toISOString().slice(0, 10);
  const b = bucketTasks((data ?? []) as TaskLite[], todayISO);
  const byDue = (x: TaskLite, y: TaskLite) => (x.due_date ?? "").localeCompare(y.due_date ?? "");
  const list = [...[...b.overdue].sort(byDue), ...b.today, ...[...b.upcoming].sort(byDue)].slice(0, 8);

  const stats = [
    { label: "Overdue", count: b.overdue.length, alert: b.overdue.length > 0 },
    { label: "Due today", count: b.today.length, alert: false },
    { label: "Upcoming", count: b.upcoming.length, alert: false },
    { label: "No date", count: b.noDate.length, alert: false },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">
        <Greeting name={firstName(profile.full_name, profile.email)} />
      </h1>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded border dark:border-slate-700 p-4">
            <div className={`text-2xl font-semibold ${s.alert ? "text-red-600 dark:text-red-400" : ""}`}>{s.count}</div>
            <div className="text-sm text-gray-600 dark:text-slate-300">{s.label}</div>
          </div>
        ))}
      </div>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium">Coming up</h2>
          <Link href="/my-tasks" className="text-sm hover:underline">View all</Link>
        </div>
        {list.length === 0 ? (
          <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">You&apos;re all caught up.</p>
        ) : (
          <ul className="mt-2 divide-y dark:divide-slate-700 rounded border dark:border-slate-700">
            {list.map((t) => (
              <li key={t.id}>
                <Link href={`/my-tasks/${t.id}`} className="flex items-center justify-between px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-slate-700">
                  <span>{t.title}</span>
                  <span className={t.due_date && t.due_date < todayISO ? "text-red-600 dark:text-red-400" : "text-gray-600 dark:text-slate-300"}>{t.due_date}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
