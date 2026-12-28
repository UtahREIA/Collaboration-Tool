import { describe, it, expect } from "vitest";
import { applyListView, parseListParams, type ListParams, type QuickKey, type SortKey } from "@/lib/listView";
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
const params = (...q: QuickKey[]): ListParams => ({ quick: new Set(q), sort: "created", q: "" });
const sorted = (sort: SortKey): ListParams => ({ quick: new Set(), sort, q: "" });
const search = (q: string, ...quick: QuickKey[]): ListParams => ({ quick: new Set(quick), sort: "created", q });
const ids = (ts: Task[]) => ts.map((x) => x.id);
const ctx = { meId: me, today };

describe("parseListParams", () => {
  it("parses comma-joined and array quick values, ignoring unknown", () => {
    expect([...parseListParams({ quick: "mine,bogus" }).quick]).toEqual(["mine"]);
    expect([...parseListParams({ quick: ["incomplete", "due_this_week"] }).quick].sort()).toEqual(["due_this_week", "incomplete"]);
    expect(parseListParams({}).sort).toBe("created");
    expect(parseListParams({ sort: "alpha" }).sort).toBe("alpha");
    expect(parseListParams({ sort: "bogus" }).sort).toBe("created");
    expect(parseListParams({ q: "  Call Volume  " }).q).toBe("Call Volume");
    expect(parseListParams({}).q).toBe("");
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
  it("incomplete drops done", () => expect(ids(applyListView(tasks, params("incomplete"), ctx))).toEqual(["b", "c", "d", "e", "f", "g"]));
  it("due_this_week crosses month/year rollover", () => {
    const ts = [t("x", { due_date: "2027-01-02" }), t("y", { due_date: "2027-01-05" })];
    expect(ids(applyListView(ts, params("due_this_week"), { meId: me, today: "2026-12-28" }))).toEqual(["x"]);
  });
  it("completed keeps only done", () => expect(ids(applyListView(tasks, params("completed"), ctx))).toEqual(["a"]));
  it("mine keeps assignee === meId", () => expect(ids(applyListView(tasks, params("mine"), ctx))).toEqual(["b", "d"]));
  it("due_this_week is [today, +7)", () => expect(ids(applyListView(tasks, params("due_this_week"), ctx))).toEqual(["b", "c"]));
  it("due_next_week is [+7, +14)", () => expect(ids(applyListView(tasks, params("due_next_week"), ctx))).toEqual(["d", "e"]));
  it("combined chips intersect", () => {
    expect(ids(applyListView(tasks, params("mine", "due_this_week"), ctx))).toEqual(["b"]);
    expect(applyListView(tasks, params("incomplete", "completed"), ctx)).toEqual([]);
  });
  it("q filters by title substring, case-insensitive", () => {
    const ts = [t("1", { title: "Outbound Call Volume" }), t("2", { title: "Blog post" }), t("3", { title: "call notes" })];
    expect(ids(applyListView(ts, search("call"), ctx))).toEqual(["1", "3"]);
    expect(ids(applyListView(ts, search("xyz"), ctx))).toEqual([]);
  });
  it("q combines with quick chips", () => {
    const ts = [t("1", { title: "Call A", status: "done" }), t("2", { title: "Call B", status: "todo" })];
    expect(ids(applyListView(ts, search("call", "incomplete"), ctx))).toEqual(["2"]);
  });
});

describe("applyListView sort", () => {
  it("due ascending, nulls last", () => {
    const ts = [t("n"), t("b", { due_date: "2026-07-01" }), t("a", { due_date: "2026-06-01" })];
    expect(ids(applyListView(ts, sorted("due"), ctx))).toEqual(["a", "b", "n"]);
  });
  it("alpha is case-insensitive", () => {
    const ts = [t("1", { title: "banana" }), t("2", { title: "Apple" }), t("3", { title: "cherry" })];
    expect(ids(applyListView(ts, sorted("alpha"), ctx))).toEqual(["2", "1", "3"]);
  });
  it("priority high to low", () => {
    const ts = [t("l", { priority: "low" }), t("h", { priority: "high" }), t("m", { priority: "medium" })];
    expect(ids(applyListView(ts, sorted("priority"), ctx))).toEqual(["h", "m", "l"]);
  });
  it("assignee/created_by by name, missing last", () => {
    const names = { u1: "zoe", u2: "Amy" };
    const ts = [t("n"), t("z", { assignee_id: "u1", created_by: "u1" }), t("a", { assignee_id: "u2", created_by: "u2" })];
    expect(ids(applyListView(ts, sorted("assignee"), { ...ctx, names }))).toEqual(["a", "z", "n"]);
    expect(ids(applyListView(ts, sorted("created_by"), { ...ctx, names }))).toEqual(["a", "z", "n"]);
  });
  it("completed ascending, nulls last", () => {
    const ts = [t("n"), t("b", { completed_at: "2026-02-01T00:00:00Z" }), t("a", { completed_at: "2026-01-01T00:00:00Z" })];
    expect(ids(applyListView(ts, sorted("completed"), ctx))).toEqual(["a", "b", "n"]);
  });
  it("created ascending", () => {
    const ts = [t("b", { created_at: "2026-02-01T00:00:00Z" }), t("a", { created_at: "2026-01-01T00:00:00Z" })];
    expect(ids(applyListView(ts, sorted("created"), ctx))).toEqual(["a", "b"]);
  });
  it("sort is stable and does not mutate input", () => {
    const ts = [t("p1", { priority: "high" }), t("p2", { priority: "high" }), t("p3", { priority: "high" })];
    const copy = [...ts];
    expect(ids(applyListView(ts, sorted("priority"), ctx))).toEqual(["p1", "p2", "p3"]);
    expect(ts).toEqual(copy);
  });
});
