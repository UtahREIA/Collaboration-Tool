export type TaskFilters = { q: string; status: string; priority: string; assignee: string; project: string };
const STATUS = new Set(["todo", "in_progress", "done"]);
const PRIORITY = new Set(["high", "medium", "low"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Coerce raw query params to safe filter values ("" = not applied). */
export function parseTaskFilters(sp: Record<string, string | string[] | undefined>): TaskFilters {
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const pick = (k: string, ok: (v: string) => boolean) => (ok(s(k)) ? s(k) : "");
  return {
    q: s("q").slice(0, 100),
    status: pick("status", (v) => STATUS.has(v)),
    priority: pick("priority", (v) => PRIORITY.has(v)),
    assignee: pick("assignee", (v) => UUID.test(v)),
    project: pick("project", (v) => UUID.test(v)),
  };
}
