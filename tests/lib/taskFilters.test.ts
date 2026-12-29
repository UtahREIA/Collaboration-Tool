import { describe, it, expect } from "vitest";
import { parseTaskFilters } from "@/lib/taskFilters";

const ID = "123e4567-e89b-12d3-a456-426614174000";

describe("parseTaskFilters", () => {
  it("passes valid status and priority", () => {
    const f = parseTaskFilters({ status: "done", priority: "high" });
    expect(f.status).toBe("done");
    expect(f.priority).toBe("high");
  });
  it("ignores invalid values", () => {
    const f = parseTaskFilters({ status: "bogus", priority: "bogus", assignee: "nope", project: "x", label: "y" });
    expect(f).toEqual({ q: "", status: "", priority: "", assignee: "", project: "", label: "" });
  });
  it("accepts a UUID label and rejects a non-UUID", () => {
    expect(parseTaskFilters({ label: ID }).label).toBe(ID);
    expect(parseTaskFilters({ label: "nope" }).label).toBe("");
  });
  it("accepts UUID assignee and project", () => {
    const f = parseTaskFilters({ assignee: ID, project: ID });
    expect(f.assignee).toBe(ID);
    expect(f.project).toBe(ID);
  });
  it("accepts the 'none' sentinel for an unassigned filter", () => {
    expect(parseTaskFilters({ assignee: "none" }).assignee).toBe("none");
    // but only for assignee — project has no unassigned filter
    expect(parseTaskFilters({ project: "none" }).project).toBe("");
  });
  it("caps q at 100 chars", () => {
    expect(parseTaskFilters({ q: "a".repeat(250) }).q).toHaveLength(100);
  });
  it("treats array params as unset", () => {
    const f = parseTaskFilters({ q: ["a", "b"], status: ["done"] });
    expect(f.q).toBe("");
    expect(f.status).toBe("");
  });
});
