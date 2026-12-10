import type { Task } from "@/lib/types";

export type QuickKey = "incomplete" | "completed" | "mine" | "due_this_week" | "due_next_week";
// Task 8 widens this union and implements sorting; for now sort is a passthrough default.
export type SortKey = "manual";
export type ListParams = { quick: Set<QuickKey>; sort: SortKey };

const QUICK_KEYS: readonly QuickKey[] = ["incomplete", "completed", "mine", "due_this_week", "due_next_week"];

export function parseListParams(sp: Record<string, string | string[] | undefined>): ListParams {
  const raw = sp.quick;
  const parts = (Array.isArray(raw) ? raw : raw ? [raw] : []).flatMap((s) => s.split(","));
  const quick = new Set<QuickKey>();
  for (const p of parts) {
    const k = p.trim() as QuickKey;
    if (QUICK_KEYS.includes(k)) quick.add(k);
  }
  return { quick, sort: "manual" };
}

// yyyy-mm-dd + n days, using UTC date math so DST never shifts the result.
function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// Filter only (chips AND-combine); original order is preserved.
export function applyListView(tasks: Task[], params: ListParams, ctx: { meId: string; today: string }): Task[] {
  const w1 = addDays(ctx.today, 7);
  const w2 = addDays(ctx.today, 14);
  const q = params.quick;
  return tasks.filter((t) => {
    if (q.has("incomplete") && t.status === "done") return false;
    if (q.has("completed") && t.status !== "done") return false;
    if (q.has("mine") && t.assignee_id !== ctx.meId) return false;
    if (q.has("due_this_week") && !(t.due_date && t.due_date >= ctx.today && t.due_date < w1)) return false;
    if (q.has("due_next_week") && !(t.due_date && t.due_date >= w1 && t.due_date < w2)) return false;
    return true;
  });
}
