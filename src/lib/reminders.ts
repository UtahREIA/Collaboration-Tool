export type DueTask = {
  id: string;
  title: string;
  due_date: string | null;
  assignee_id: string | null;
  assignee: { email: string | null; full_name: string | null } | null;
};
export type PersonDigest = { email: string; name: string; overdue: DueTask[]; today: DueTask[] };

/** Group open, due-or-overdue tasks by assignee (only those with an email). `todayISO` = YYYY-MM-DD. */
export function buildDigests(tasks: DueTask[], todayISO: string): PersonDigest[] {
  const byId = new Map<string, PersonDigest>();
  for (const t of tasks) {
    if (!t.due_date || !t.assignee_id) continue;
    const email = t.assignee?.email ?? null;
    if (!email) continue;
    let d = byId.get(t.assignee_id);
    if (!d) {
      d = { email, name: t.assignee?.full_name || email, overdue: [], today: [] };
      byId.set(t.assignee_id, d);
    }
    if (t.due_date < todayISO) d.overdue.push(t);
    else if (t.due_date === todayISO) d.today.push(t);
  }
  // Drop anyone with nothing to report.
  return [...byId.values()].filter((d) => d.overdue.length + d.today.length > 0);
}

export function digestText(d: PersonDigest, appUrl: string): { subject: string; text: string; html: string } {
  const base = appUrl.replace(/\/$/, "");
  const line = (t: DueTask) => `• ${t.title} (due ${t.due_date}) ${base}/my-tasks/${t.id}`;
  const n = d.overdue.length + d.today.length;
  const subject = `You have ${n} task${n === 1 ? "" : "s"} due`;
  const parts: string[] = [];
  if (d.overdue.length) parts.push(`Overdue:\n${d.overdue.map(line).join("\n")}`);
  if (d.today.length) parts.push(`Due today:\n${d.today.map(line).join("\n")}`);
  const text = `Hi ${d.name},\n\n${parts.join("\n\n")}\n`;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const li = (t: DueTask) => `<li><a href="${base}/my-tasks/${t.id}">${esc(t.title)}</a> — due ${t.due_date}</li>`;
  const sec = (label: string, arr: DueTask[]) =>
    arr.length ? `<p><strong>${label}</strong></p><ul>${arr.map(li).join("")}</ul>` : "";
  const html = `<p>Hi ${esc(d.name)},</p>${sec("Overdue", d.overdue)}${sec("Due today", d.today)}`;
  return { subject, text, html };
}
