export function greetingPrefix(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function firstName(fullName?: string | null, email?: string | null): string {
  const n = (fullName && fullName.trim()) || "";
  if (n) return n.split(/\s+/)[0];
  if (email) return email.split("@")[0];
  return "there";
}

export type TaskLite = { id: string; title: string; due_date: string | null; status: string };
export type Buckets = { overdue: TaskLite[]; today: TaskLite[]; upcoming: TaskLite[]; noDate: TaskLite[] };

/** Bucket OPEN tasks (status !== 'done') by due date relative to `todayISO` (YYYY-MM-DD). */
export function bucketTasks(tasks: TaskLite[], todayISO: string): Buckets {
  const b: Buckets = { overdue: [], today: [], upcoming: [], noDate: [] };
  for (const t of tasks) {
    if (t.status === "done") continue;
    if (!t.due_date) b.noDate.push(t);
    else if (t.due_date < todayISO) b.overdue.push(t);
    else if (t.due_date === todayISO) b.today.push(t);
    else b.upcoming.push(t);
  }
  return b;
}
