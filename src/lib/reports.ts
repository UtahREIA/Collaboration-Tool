export type RangePreset = "day" | "week" | "month" | "year" | "custom";
export type DateRange = { start: string; end: string }; // YYYY-MM-DD inclusive (UTC)

export function resolveRange(preset: RangePreset, from?: string, to?: string, now: Date = new Date()): DateRange {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const y = now.getUTCFullYear(), m = now.getUTCMonth(), d = now.getUTCDate();
  const today = iso(now);
  switch (preset) {
    case "day":
      return { start: today, end: today };
    case "week": {
      const dow = (now.getUTCDay() + 6) % 7; // Mon=0
      return { start: iso(new Date(Date.UTC(y, m, d - dow))), end: iso(new Date(Date.UTC(y, m, d - dow + 6))) };
    }
    case "month":
      return { start: iso(new Date(Date.UTC(y, m, 1))), end: iso(new Date(Date.UTC(y, m + 1, 0))) };
    case "year":
      return { start: `${y}-01-01`, end: `${y}-12-31` };
    case "custom":
      return { start: from || today, end: to || today };
  }
}

export type Bucket = "completed" | "inProgress" | "open";

/**
 * Which report column a task belongs to, or null if it belongs to none
 * (e.g. a task completed outside the range). Mirrors aggregateReport so the
 * drill-down drawer and detailed CSV stay consistent with the tallies.
 */
export function taskBucket(status: string, completedAt: string | null, range: DateRange): Bucket | null {
  if (status === "done") {
    return completedAt && completedAt.slice(0, 10) >= range.start && completedAt.slice(0, 10) <= range.end
      ? "completed"
      : null;
  }
  if (status === "in_progress") return "inProgress";
  if (status === "todo") return "open";
  return null;
}

export type ReportTask = { assignee_id: string | null; status: string; completed_at: string | null };
export type Person = { id: string; full_name: string | null; email: string };
export type MemberRow = { id: string; name: string; completed: number; inProgress: number; open: number };
export type Totals = { completed: number; inProgress: number; open: number };

export function aggregateReport(
  tasks: ReportTask[],
  people: Person[],
  range: DateRange,
): { members: MemberRow[]; overall: Totals } {
  const inRange = (ts: string | null) => !!ts && ts.slice(0, 10) >= range.start && ts.slice(0, 10) <= range.end;
  const map = new Map<string, MemberRow>(
    people.map((p) => [p.id, { id: p.id, name: p.full_name || p.email, completed: 0, inProgress: 0, open: 0 }]),
  );
  const overall: Totals = { completed: 0, inProgress: 0, open: 0 };
  for (const t of tasks) {
    const row = t.assignee_id ? map.get(t.assignee_id) : undefined;
    if (t.status === "done") {
      if (inRange(t.completed_at)) {
        overall.completed++;
        if (row) row.completed++;
      }
    } else if (t.status === "in_progress") {
      overall.inProgress++;
      if (row) row.inProgress++;
    } else if (t.status === "todo") {
      overall.open++;
      if (row) row.open++;
    }
  }
  return { members: [...map.values()], overall };
}
