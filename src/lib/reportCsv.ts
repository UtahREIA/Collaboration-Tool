export type CsvMember = { name: string; completed: number; inProgress: number; open: number };
export type CsvTotals = { completed: number; inProgress: number; open: number };
const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
export function toReportCsv(members: CsvMember[], overall: CsvTotals, range: { start: string; end: string }): string {
  const rows: string[] = [];
  rows.push(`Report range,${range.start} to ${range.end}`);
  rows.push("Note,Completed is for the range; In Progress and Open are current");
  rows.push("");
  rows.push("Member,Completed,In Progress,Open");
  for (const m of members) rows.push([esc(m.name), m.completed, m.inProgress, m.open].join(","));
  rows.push([esc("Overall"), overall.completed, overall.inProgress, overall.open].join(","));
  return rows.join("\r\n");
}

export type CsvDetailRow = {
  member: string;
  task: string;
  project: string;
  status: string; // Completed | In Progress | Open
  due_date: string | null;
  completed_date: string | null;
};

/** One row per task: the full detail export over the selected range. */
export function toDetailedCsv(details: CsvDetailRow[], range: { start: string; end: string }): string {
  const rows: string[] = [];
  rows.push(`Report range,${range.start} to ${range.end}`);
  rows.push("Note,Completed is for the range; In Progress and Open are current");
  rows.push("");
  rows.push("Member,Task,Project,Status,Due date,Completed date");
  for (const d of details) {
    rows.push(
      [esc(d.member), esc(d.task), esc(d.project), d.status, d.due_date ?? "", d.completed_date ?? ""].join(","),
    );
  }
  return rows.join("\r\n");
}
