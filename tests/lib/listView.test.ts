import { describe, it, expect } from "vitest";
import { applyListView, parseListParams, type ListParams, type QuickKey } from "@/lib/listView";
import type { Task } from "@/lib/types";

const today = "2026-06-15";
const me = "me-id";

function t(id: string, over: Partial<Task> = {}): Task {
  return {
    id, title: id, description: null, assignee_id: null, project_id: "p", priority: "medium",
    status: "todo", due_date: null, parent_task_id: null, created_by: null,
    created_at: "2026-01-01T00:00:00Z", completed_at: null, archived: false, archived_at: null,
    ...over,
  } as Task;
}
const params = (...q: QuickKey[]): ListParams => ({ quick: new Set(q), sort: "manual" });
const ids = (ts: Task[]) => ts.map((x) => x.id);
const ctx = { meId: me, today };

describe("parseListParams", () => {
  it("parses comma-joined and array quick values, ignoring unknown", () => {
    expect([...parseListParams({ quick: "mine,bogus" }).quick]).toEqual(["mine"]);
    expect([...parseListParams({ quick: ["incomplete", "due_this_week"] }).quick].sort()).toEqual(["due_this_week", "incomplete"]);
    expect(parseListParams({}).sort).toBe("manual");
  });
});

describe("applyListView", () => {
  const tasks = [
    t("a", { status: "done" }),
    t("b", { status: "todo", assignee_id: me, due_date: "2026-06-15" }),
    t("c", { status: "in_progress", due_date: "2026-06-21" }),
    t("d", { status: "todo", assignee_id: me, due_date: "2026-06-22" }),
    t("e", { status: "todo", due_date: "2026-06-28" }),
    t("f", { status: "todo", due_date: "2026-06-29" }),
    t("g", { status: "todo", due_date: "2026-06-14" }),
  ];
  it("no chips returns all in order", () => expect(ids(applyListView(tasks, params(), ctx))).toEqual(ids(tasks)));
  it("incomplete drops done", () => expect(ids(applyListView(tasks, params("incomplete"), ctx))).not.toContain("a"));
  it("completed keeps only done", () => expect(ids(applyListView(tasks, params("completed"), ctx))).toEqual(["a"]));
  it("mine keeps assignee === meId", () => expect(ids(applyListView(tasks, params("mine"), ctx))).toEqual(["b", "d"]));
  it("due_this_week is [today, +7)", () => expect(ids(applyListView(tasks, params("due_this_week"), ctx))).toEqual(["b", "c"]));
  it("due_next_week is [+7, +14)", () => expect(ids(applyListView(tasks, params("due_next_week"), ctx))).toEqual(["d", "e"]));
  it("combined chips intersect", () => {
    expect(ids(applyListView(tasks, params("mine", "due_this_week"), ctx))).toEqual(["b"]);
    expect(applyListView(tasks, params("incomplete", "completed"), ctx)).toEqual([]);
  });
});
