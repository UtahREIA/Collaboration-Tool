import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import CalendarNav from "@/components/CalendarNav";
import { parseMonth, monthRange, monthMatrix, ymLabel } from "@/lib/calendar";

type CalTask = { id: string; title: string; due_date: string; status: string; priority: string };

const DOT: Record<string, string> = {
  urgent: "bg-red-500",
  high: "bg-orange-500",
  medium: "bg-amber-500",
  low: "bg-stone-400",
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return null;

  const sp = await searchParams;
  const ym = parseMonth(typeof sp.month === "string" ? sp.month : undefined);
  const range = monthRange(ym);

  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, due_date, status, priority")
    .eq("archived", false)
    .gte("due_date", range.start)
    .lte("due_date", range.end);
  if (error) throw error;

  const byDay: Record<string, CalTask[]> = {};
  for (const t of (data ?? []) as CalTask[]) (byDay[t.due_date] ??= []).push(t);

  const weeks = monthMatrix(ym);
  const monthPrefix = `${ym.year}-${String(ym.month + 1).padStart(2, "0")}-`;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{ymLabel(ym)}</h1>
        <CalendarNav ym={ym} />
      </div>
      <div className="mt-4 overflow-x-auto">
        <div className="card min-w-[720px] overflow-hidden">
          <div className="grid grid-cols-7 border-b border-stone-200 dark:border-stone-700">
            {WEEKDAYS.map((d) => (
              <div key={d} className="px-2 py-1 text-xs font-semibold uppercase text-stone-600 dark:text-stone-300">{d}</div>
            ))}
          </div>
          {weeks.map((row, wi) => (
            <div key={wi} className="grid grid-cols-7">
              {row.map((day) => {
                const inMonth = day.startsWith(monthPrefix);
                const tasks = byDay[day] ?? [];
                return (
                  <div key={day} className="min-h-[96px] border-b border-r border-stone-200 p-1 dark:border-stone-700">
                    <div className={`text-xs ${inMonth ? "font-medium" : "text-stone-400 dark:text-stone-500"}`}>{Number(day.slice(8))}</div>
                    <ul className="mt-1 flex flex-col gap-1">
                      {tasks.map((t) => (
                        <li key={t.id}>
                          <Link
                            href={`/my-tasks/${t.id}`}
                            className="flex items-center gap-1 rounded bg-stone-100 px-1 py-0.5 text-xs hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700"
                          >
                            <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${DOT[t.priority] ?? "bg-stone-400"}`} />
                            <span className={`truncate ${t.status === "done" ? "line-through text-stone-500" : ""}`}>{t.title}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
