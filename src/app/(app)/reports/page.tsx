import { CheckCircle2, Clock, Circle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentProfile } from "@/lib/auth";
import { aggregateReport, resolveRange, type RangePreset, type ReportTask } from "@/lib/reports";
import ReportFilters from "@/components/ReportFilters";
import ExportReportButton from "@/components/ExportReportButton";
import ReportAutoRefresh from "@/components/ReportAutoRefresh";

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

  // Page past PostgREST's default row cap so all tasks are counted, not the first 1000.
  const tasks: ReportTask[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from("tasks")
      .select("assignee_id, status, completed_at")
      .eq("archived", false)
      .range(from, from + 999);
    if (error || !data || data.length === 0) break;
    tasks.push(...(data as ReportTask[]));
    if (data.length < 1000) break;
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
          <ExportReportButton members={members} overall={overall} range={range} />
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
      </p>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-left dark:border-stone-700">
              <th className="p-3">Member</th>
              <th className="p-3">Completed</th>
              <th className="p-3">In Progress</th>
              <th className="p-3">Open</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id} className="border-b border-stone-100 last:border-0 dark:border-stone-800">
                <td className="p-3">{m.name}</td>
                <td className="p-3">{m.completed}</td>
                <td className="p-3">{m.inProgress}</td>
                <td className="p-3">{m.open}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
