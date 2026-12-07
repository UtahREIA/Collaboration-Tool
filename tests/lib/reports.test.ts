import { describe, it, expect } from "vitest";
import { resolveRange, aggregateReport } from "@/lib/reports";

const now = new Date("2026-12-09T12:00:00Z");

describe("resolveRange", () => {
  it("presets", () => {
    expect(resolveRange("day", undefined, undefined, now)).toEqual({ start: "2026-12-09", end: "2026-12-09" });
    expect(resolveRange("week", undefined, undefined, now)).toEqual({ start: "2026-12-07", end: "2026-12-13" });
    expect(resolveRange("month", undefined, undefined, now)).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(resolveRange("year", undefined, undefined, now)).toEqual({ start: "2026-01-01", end: "2026-12-31" });
  });
  it("custom", () => {
    expect(resolveRange("custom", "2026-11-01", "2026-11-15", now)).toEqual({ start: "2026-11-01", end: "2026-11-15" });
    expect(resolveRange("custom", undefined, undefined, now)).toEqual({ start: "2026-12-09", end: "2026-12-09" });
  });
});

describe("aggregateReport", () => {
  const people = [
    { id: "a", full_name: "Alice", email: "a@x.com" },
    { id: "b", full_name: null, email: "b@x.com" },
  ];
  const range = { start: "2026-12-07", end: "2026-12-13" };
  const tasks = [
    { assignee_id: "a", status: "done", completed_at: "2026-12-08T10:00:00Z" },
    { assignee_id: "a", status: "done", completed_at: "2026-11-01T10:00:00Z" },
    { assignee_id: "a", status: "in_progress", completed_at: null },
    { assignee_id: "b", status: "todo", completed_at: null },
    { assignee_id: "b", status: "todo", completed_at: null },
    { assignee_id: null, status: "done", completed_at: "2026-12-10T10:00:00Z" },
  ];
  it("counts per member and overall", () => {
    const { members, overall } = aggregateReport(tasks, people, range);
    expect(members).toEqual([
      { id: "a", name: "Alice", completed: 1, inProgress: 1, open: 0 },
      { id: "b", name: "b@x.com", completed: 0, inProgress: 0, open: 2 },
    ]);
    expect(overall).toEqual({ completed: 2, inProgress: 1, open: 2 });
  });
});
