export type ActivityRow = {
  id: string;
  action: string;
  detail: Record<string, unknown>;
  created_at: string;
  actor: { full_name: string | null; email: string; avatar_url: string | null } | null;
};

const STATUS_LABEL: Record<string, string> = { todo: "To do", in_progress: "In progress", done: "Done" };

function who(a: ActivityRow): string {
  return a.actor?.full_name || a.actor?.email || "Someone";
}

/** Human-readable sentence for an activity row (actor name is rendered separately by the component). */
export function describeActivity(a: ActivityRow): string {
  const d = a.detail ?? {};
  const s = (v: unknown) => (v === null || v === undefined || v === "" ? "none" : String(v));
  switch (a.action) {
    case "created":
      return "created this task";
    case "status_changed":
      return `changed status from ${STATUS_LABEL[String(d.from)] ?? s(d.from)} to ${STATUS_LABEL[String(d.to)] ?? s(d.to)}`;
    case "assignee_changed":
      return d.to ? `assigned it to ${s(d.to)}` : `unassigned it (was ${s(d.from)})`;
    case "due_changed":
      return d.to ? `set the due date to ${s(d.to)}` : `cleared the due date`;
    case "project_changed":
      return d.to ? `moved it to ${s(d.to)}` : `removed it from ${s(d.from)}`;
    default:
      return a.action.replace(/_/g, " ");
  }
}

export { who };
