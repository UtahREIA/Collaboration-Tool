import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentProfile } from "@/lib/auth";
import { resolveRange, taskBucket, type RangePreset, type Bucket } from "@/lib/reports";
import { toDetailedCsv, type CsvDetailRow } from "@/lib/reportCsv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRESETS: RangePreset[] = ["day", "week", "month", "year", "custom"];
const STATUS_LABEL: Record<Bucket, string> = { completed: "Completed", inProgress: "In Progress", open: "Open" };

type TaskRow = {
  id: string;
  title: string;
  assignee_id: string | null;
  project_id: string | null;
  status: string;
  due_date: string | null;
  completed_at: string | null;
};

// Admin-only: detailed per-task report data behind the Reports tab. Feeds both
// the drill-down drawer (JSON) and the "Export CSV" full-detail download (CSV).
export async function GET(req: Request): Promise<Response> {
  const supabase = await createClient();
  const me = await currentProfile(supabase);
  if (!me || me.role !== "admin" || !me.active) {
    return new Response("Admins only.", { status: 403 });
  }

  const url = new URL(req.url);
  const preset: RangePreset = PRESETS.includes(url.searchParams.get("preset") as RangePreset)
    ? (url.searchParams.get("preset") as RangePreset)
    : "week";
  const range = resolveRange(preset, url.searchParams.get("from") ?? undefined, url.searchParams.get("to") ?? undefined);
  const assignee = url.searchParams.get("assignee"); // people.id, or null for everyone
  const statusParam = url.searchParams.get("status") as Bucket | null; // completed | inProgress | open
  const wantCsv = url.searchParams.get("format") === "csv";

  const admin = createAdminClient();
  const [{ data: people }, { data: projects }] = await Promise.all([
    admin.from("people").select("id, full_name, email"),
    admin.from("projects").select("id, name"),
  ]);
  const nameOf = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const projectOf = new Map((projects ?? []).map((p) => [p.id, p.name]));

  // Page past PostgREST's 1000-row cap so every task is considered.
  const tasks: TaskRow[] = [];
  for (let from = 0; ; from += 1000) {
    let q = admin
      .from("tasks")
      .select("id, title, assignee_id, project_id, status, due_date, completed_at")
      .eq("archived", false)
      .range(from, from + 999);
    if (assignee) q = q.eq("assignee_id", assignee);
    const { data, error } = await q;
    if (error || !data || data.length === 0) break;
    tasks.push(...(data as TaskRow[]));
    if (data.length < 1000) break;
  }

  const rows: CsvDetailRow[] = [];
  for (const t of tasks) {
    const bucket = taskBucket(t.status, t.completed_at, range);
    if (!bucket) continue;
    if (statusParam && bucket !== statusParam) continue;
    rows.push({
      member: t.assignee_id ? (nameOf.get(t.assignee_id) ?? "Unknown") : "Unassigned",
      task: t.title,
      project: t.project_id ? (projectOf.get(t.project_id) ?? "") : "",
      status: STATUS_LABEL[bucket],
      due_date: t.due_date,
      completed_date: t.completed_at ? t.completed_at.slice(0, 10) : null,
    });
  }

  // Newest-completed first, then by due date, then title — stable and useful.
  rows.sort(
    (a, b) =>
      (b.completed_date ?? "").localeCompare(a.completed_date ?? "") ||
      (a.due_date ?? "").localeCompare(b.due_date ?? "") ||
      a.task.localeCompare(b.task),
  );

  if (wantCsv) {
    // Export intentionally covers Completed and In Progress only (not Open).
    const csv = toDetailedCsv(rows.filter((r) => r.status !== "Open"), range);
    return new Response(csv, {
      status: 200,
      headers: {
        "content-type": "text/csv;charset=utf-8",
        "content-disposition": `attachment; filename="utah-reia-report-${range.start}_to_${range.end}.csv"`,
      },
    });
  }

  return Response.json({ range, rows });
}
