import { describe, it, expect } from "vitest";
import { progress } from "@/lib/subtasks";

describe("progress", () => {
  it("handles an empty list", () => {
    expect(progress([])).toEqual({ done: 0, total: 0 });
  });
  it("counts done subtasks", () => {
    expect(progress([{ status: "done" }, { status: "todo" }, { status: "done" }])).toEqual({ done: 2, total: 3 });
  });
});
