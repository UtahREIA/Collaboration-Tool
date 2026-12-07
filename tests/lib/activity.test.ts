import { describe, it, expect } from "vitest";
import { describeActivity, who, type ActivityRow } from "@/lib/activity";

const row = (action: string, detail: Record<string, unknown> = {}, actor: ActivityRow["actor"] = null): ActivityRow => ({
  id: "1",
  action,
  detail,
  created_at: "2026-12-07T00:00:00Z",
  actor,
});

describe("describeActivity", () => {
  it("created", () => expect(describeActivity(row("created"))).toBe("created this task"));
  it("status", () =>
    expect(describeActivity(row("status_changed", { from: "todo", to: "done" }))).toBe("changed status from To do to Done"));
  it("assignee set", () =>
    expect(describeActivity(row("assignee_changed", { from: null, to: "Harmonie" }))).toBe("assigned it to Harmonie"));
  it("assignee cleared", () =>
    expect(describeActivity(row("assignee_changed", { from: "Ben", to: null }))).toBe("unassigned it (was Ben)"));
  it("due set", () =>
    expect(describeActivity(row("due_changed", { from: null, to: "2026-12-10" }))).toBe("set the due date to 2026-12-10"));
  it("due cleared", () =>
    expect(describeActivity(row("due_changed", { from: "2026-12-10", to: null }))).toBe("cleared the due date"));
  it("project set", () =>
    expect(describeActivity(row("project_changed", { from: null, to: "Marketing" }))).toBe("moved it to Marketing"));
  it("project cleared", () =>
    expect(describeActivity(row("project_changed", { from: "Marketing", to: null }))).toBe("removed it from Marketing"));
  it("unknown action", () => expect(describeActivity(row("some_thing"))).toBe("some thing"));
});

describe("who", () => {
  it("falls back to Someone when no actor", () => expect(who(row("created"))).toBe("Someone"));
  it("prefers full name, then email", () => {
    expect(who(row("created", {}, { full_name: "Nia", email: "n@x.y", avatar_url: null }))).toBe("Nia");
    expect(who(row("created", {}, { full_name: null, email: "n@x.y", avatar_url: null }))).toBe("n@x.y");
  });
});
