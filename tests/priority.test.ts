import { describe, it, expect } from "vitest";
import { priorityRank, sortTasks, groupByPriority } from "@/lib/priority";
import type { Task } from "@/lib/types";

const t = (id: string, priority: Task["priority"], due_date: string | null): Task => ({
  id, title: id, description: null, assignee_id: null, project_id: null, priority,
  status: "todo", due_date, estimated_minutes: null, section_id: null, parent_task_id: null, created_by: null,
  created_at: "2026-01-01T00:00:00Z", completed_at: null, archived: false, archived_at: null,
});

describe("priorityRank", () => {
  it("orders high < medium < low", () => {
    expect(priorityRank("high")).toBe(0);
    expect(priorityRank("medium")).toBe(1);
    expect(priorityRank("low")).toBe(2);
  });
});

describe("sortTasks", () => {
  it("puts High before Medium before Low", () => {
    const out = sortTasks([t("l", "low", "2026-01-01"), t("h", "high", "2026-09-01"), t("m", "medium", null)]);
    expect(out.map((x) => x.id)).toEqual(["h", "m", "l"]);
  });
  it("orders earlier due dates first within a priority", () => {
    const out = sortTasks([t("b", "high", "2026-05-02"), t("a", "high", "2026-05-01")]);
    expect(out.map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("puts null due dates last within their priority, not across priorities", () => {
    const out = sortTasks([t("hn", "high", null), t("hd", "high", "2026-05-01"), t("ld", "low", "2020-01-01")]);
    expect(out.map((x) => x.id)).toEqual(["hd", "hn", "ld"]);
  });
  it("does not mutate its input", () => {
    const input = [t("l", "low", null), t("h", "high", null)];
    sortTasks(input);
    expect(input.map((x) => x.id)).toEqual(["l", "h"]);
  });
});

describe("groupByPriority", () => {
  it("returns only non-empty groups in High, Medium, Low order, each sorted", () => {
    const g = groupByPriority([t("l", "low", null), t("h2", "high", "2026-06-01"), t("h1", "high", "2026-05-01")]);
    expect(g.map((x) => x.priority)).toEqual(["high", "low"]);
    expect(g[0].tasks.map((x) => x.id)).toEqual(["h1", "h2"]);
  });
});
