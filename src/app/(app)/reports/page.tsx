import { CheckCircle2, Clock, Circle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentProfile } from "@/lib/auth";
import { aggregateReport, resolveRange, type RangePreset, type ReportTask } from "@/lib/reports";
import ReportFilters from "@/components/ReportFilters";
import ExportReportButton from "@/components/ExportReportButton";
import ReportAutoRefresh from "@/components/ReportAutoRefresh";
import ReportTable from "@/components/ReportTable";

// Always render against the current database so newly assigned/moved tasks show
// up; combined with ReportAutoRefresh this keeps the table live.
export const dynamic = "force-dynamic";
export const revalidate = 0;

const PRESETS: RangePreset[] = ["day", "week", "month", "year", "custom"];

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; from?: string; to?: string }>;
}) {
  const supabase = await createClient();
  const me = await currentProfile(supabase);
  if (!me || me.role !== "admin" || !me.active) {
    return <p className="text-sm text-stone-600 dark:text-stone-300">Admins only.</p>;
  }
  const sp = await searchParams;
  const preset: RangePreset = PRESETS.includes(sp.preset as RangePreset) ? (sp.preset as RangePreset) : "week";
  const range = resolveRange(preset, sp.from, sp.to);

  // This is an org-wide admin report (gated above). Read with the service-role
  // client so per-member tallies reflect EVERY task, not just the rows the
  // signed-in user can see under RLS.
  const admin = createAdminClient();
  const { data: people } = await admin.from("people").select("id, full_name, email").order("full_name");

  // Page past PostgREST's default row cap so all tasks are counted, not the first
  // 1000. The first page also returns the exact total, so the remaining pages are
  // fetched in parallel instead of one slow round-trip after another.
  const PAGE = 1000;
  const first = await admin
    .from("tasks")
    .select("assignee_id, status, completed_at", { count: "exact" })
    .eq("archived", false)
    .range(0, PAGE - 1);
  if (first.error) throw first.error;
  const tasks: ReportTask[] = [...((first.data ?? []) as ReportTask[])];
  const total = first.count ?? tasks.length;
  const starts: number[] = [];
  for (let from = PAGE; from < total; from += PAGE) starts.push(from);
  const restPages = await Promise.all(
    starts.map((from) =>
      admin.from("tasks").select("assignee_id, status, completed_at").eq("archived", false).range(from, from + PAGE - 1),
    ),
  );
  for (const r of restPages) {
    if (r.error) throw r.error;
    tasks.push(...((r.data ?? []) as ReportTask[]));
  }
  const { members, overall } = aggregateReport(tasks, people ?? [], range);

  const stats = [
    { label: "Completed", value: overall.completed, Icon: CheckCircle2, note: `${range.start} to ${range.end}` },
    { label: "In Progress", value: overall.inProgress, Icon: Clock, note: "Current" },
    { label: "Open", value: overall.open, Icon: Circle, note: "Current" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Reports</h1>
        <div className="flex items-center gap-3">
          <ReportAutoRefresh />
          <ExportReportButton range={{ start: range.start, end: range.end }} />
        </div>
      </div>
      <ReportFilters preset={preset} from={range.start} to={range.end} />
      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map(({ label, value, Icon, note }) => (
          <div key={label} className="card p-4">
            <div className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
              <Icon size={16} aria-hidden="true" /> {label}
            </div>
            <div className="mt-1 text-3xl font-semibold">{value}</div>
            <div className="text-xs text-stone-500 dark:text-stone-400">{note}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-stone-500 dark:text-stone-400">
        Completed is counted for the selected range. In Progress and Open are the current snapshot.
        Click any number to see the tasks behind it.
      </p>
      <ReportTable members={members} range={{ start: range.start, end: range.end }} />
    </div>
  );
}
