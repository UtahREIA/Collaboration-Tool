export type TaskFilters = { q: string; status: string; priority: string; assignee: string; project: string; label: string };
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
    // "none" is a sentinel for the Unassigned filter (assignee_id IS NULL).
    assignee: pick("assignee", (v) => v === "none" || UUID.test(v)),
    project: pick("project", (v) => UUID.test(v)),
    label: pick("label", (v) => UUID.test(v)),
  };
}
