import { describe, it, expect } from "vitest";
import { daysUntilPurge } from "@/lib/trash";

const now = new Date("2026-12-07T12:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();

describe("daysUntilPurge", () => {
  it("returns 30 for null", () => expect(daysUntilPurge(null, now)).toBe(30));
  it("returns 30 for just archived", () => {
    const n = daysUntilPurge(ago(0), now);
    expect(n).toBeLessThanOrEqual(30);
    expect(n).toBeGreaterThanOrEqual(29);
  });
  it("returns 20 for 10 days ago", () => expect(daysUntilPurge(ago(10), now)).toBe(20));
  it("floors at 0 for 40 days ago", () => expect(daysUntilPurge(ago(40), now)).toBe(0));
});
