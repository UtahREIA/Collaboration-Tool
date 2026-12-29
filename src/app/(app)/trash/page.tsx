import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import TrashList from "@/components/TrashList";

type Row = { id: string; label: string; archived_at: string | null };

function Section({ title, kind, rows }: { title: string; kind: "task" | "project"; rows: Row[] }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <TrashList kind={kind} rows={rows} />
    </section>
  );
}

export default async function TrashPage() {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  const [t, p] = await Promise.all([
    supabase.from("tasks").select("id, title, archived_at").eq("archived", true).order("archived_at", { ascending: false }),
    supabase.from("projects").select("id, name, archived_at").eq("archived", true).order("archived_at", { ascending: false }),
  ]);
  if (t.error) throw t.error;
  if (p.error) throw p.error;
  const tasks = (t.data ?? []).map((r) => ({ id: r.id as string, label: r.title as string, archived_at: r.archived_at as string | null }));
  const projects = (p.data ?? []).map((r) => ({ id: r.id as string, label: r.name as string, archived_at: r.archived_at as string | null }));

  return (
    <div>
      <h1 className="text-2xl font-semibold">Trash</h1>
      <p className="mt-1 text-sm opacity-70">Items are permanently deleted 30 days after being trashed.</p>
      <Section title="Tasks" kind="task" rows={tasks} />
      <Section title="Projects" kind="project" rows={projects} />
    </div>
  );
}
