import { describe, it, expect } from "vitest";
import { sanitizeWeekdays } from "@/lib/recurrence";

describe("sanitizeWeekdays", () => {
  it("keeps valid, deduped, sorted weekdays", () => {
    expect(sanitizeWeekdays([1, 1, 8, 3, "5", 0])).toEqual([1, 3, 5]);
  });
  it("returns [] for non-arrays", () => {
    expect(sanitizeWeekdays("x")).toEqual([]);
  });
  it("sorts", () => {
    expect(sanitizeWeekdays([7, 6])).toEqual([6, 7]);
  });
});
