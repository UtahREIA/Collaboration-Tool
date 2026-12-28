import type { Task } from "@/lib/types";
import { priorityRank } from "@/lib/priority";

export type QuickKey = "incomplete" | "completed" | "mine" | "due_this_week" | "due_next_week";
export type SortKey = "due" | "assignee" | "created" | "created_by" | "completed" | "alpha" | "priority";
export type ListParams = { quick: Set<QuickKey>; sort: SortKey; q: string };

const SORT_KEYS: readonly SortKey[] = ["due", "assignee", "created", "created_by", "completed", "alpha", "priority"];
// created (created_at ascending) matches the DB order, so the no-param view is unchanged.
const DEFAULT_SORT: SortKey = "created";

const QUICK_KEYS: readonly QuickKey[] = ["incomplete", "completed", "mine", "due_this_week", "due_next_week"];

export function parseListParams(sp: Record<string, string | string[] | undefined>): ListParams {
  const raw = sp.quick;
  const parts = (Array.isArray(raw) ? raw : raw ? [raw] : []).flatMap((s) => s.split(","));
  const quick = new Set<QuickKey>();
  for (const p of parts) {
    const k = p.trim() as QuickKey;
    if (QUICK_KEYS.includes(k)) quick.add(k);
  }
  const rawSort = Array.isArray(sp.sort) ? sp.sort[0] : sp.sort;
  const sort = SORT_KEYS.includes(rawSort as SortKey) ? (rawSort as SortKey) : DEFAULT_SORT;
  const rawQ = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  const q = (rawQ ?? "").trim();
  return { quick, sort, q };
}

// yyyy-mm-dd + n days, using UTC date math so DST never shifts the result.
function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// Nulls last: both null -> 0; a null -> 1; b null -> -1; else compare.
function cmpNullsLast<T>(a: T | null | undefined, b: T | null | undefined, cmp: (x: T, y: T) => number): number {
  const an = a == null || a === "";
  const bn = b == null || b === "";
  if (an && bn) return 0;
  if (an) return 1;
  if (bn) return -1;
  return cmp(a as T, b as T);
}
const cmpStr = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
const cmpCI = (x: string, y: string) => cmpStr(x.toLowerCase(), y.toLowerCase());

function comparator(sort: SortKey, names: Record<string, string>): (a: Task, b: Task) => number {
  switch (sort) {
    case "due":
      return (a, b) => cmpNullsLast(a.due_date, b.due_date, cmpStr);
    case "created":
      return (a, b) => cmpStr(a.created_at, b.created_at);
    case "created_by":
      return (a, b) => cmpNullsLast(a.created_by && names[a.created_by], b.created_by && names[b.created_by], cmpCI);
    case "assignee":
      return (a, b) => cmpNullsLast(a.assignee_id && names[a.assignee_id], b.assignee_id && names[b.assignee_id], cmpCI);
    case "completed":
      return (a, b) => cmpNullsLast(a.completed_at, b.completed_at, cmpStr);
    case "alpha":
      return (a, b) => cmpCI(a.title, b.title);
    case "priority":
      return (a, b) => priorityRank(a.priority) - priorityRank(b.priority);
  }
}

// Filters (chips AND-combine), then sorts a copy; equal keys keep input order (stable sort).
export function applyListView(
  tasks: Task[],
  params: ListParams,
  ctx: { meId: string; today: string; names?: Record<string, string> },
): Task[] {
  const w1 = addDays(ctx.today, 7);
  const w2 = addDays(ctx.today, 14);
  const q = params.quick;
  const needle = params.q.toLowerCase();
  const filtered = tasks.filter((t) => {
    if (needle && !t.title.toLowerCase().includes(needle)) return false;
    if (q.has("incomplete") && t.status === "done") return false;
    if (q.has("completed") && t.status !== "done") return false;
    if (q.has("mine") && t.assignee_id !== ctx.meId) return false;
    if (q.has("due_this_week") && !(t.due_date && t.due_date >= ctx.today && t.due_date < w1)) return false;
    if (q.has("due_next_week") && !(t.due_date && t.due_date >= w1 && t.due_date < w2)) return false;
    return true;
  });
  const out = filtered.slice();
  out.sort(comparator(params.sort, ctx.names ?? {}));
  return out;
}
