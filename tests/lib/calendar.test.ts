import { describe, it, expect } from "vitest";
import { parseMonth, monthRange, shiftMonth, monthMatrix, ymParam, ymLabel } from "@/lib/calendar";

const now = new Date(Date.UTC(2026, 5, 15));

describe("calendar helpers", () => {
  it("parseMonth parses valid and falls back to now", () => {
    expect(parseMonth("2026-03", now)).toEqual({ year: 2026, month: 2 });
    expect(parseMonth(undefined, now)).toEqual({ year: 2026, month: 5 });
    expect(parseMonth("garbage", now)).toEqual({ year: 2026, month: 5 });
    expect(parseMonth("2026-13", now)).toEqual({ year: 2026, month: 5 });
  });
  it("monthRange", () => {
    expect(monthRange({ year: 2026, month: 1 })).toEqual({ start: "2026-02-01", end: "2026-02-28" });
  });
  it("shiftMonth wraps years", () => {
    expect(shiftMonth({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 });
    expect(shiftMonth({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
  });
  it("ymParam and ymLabel", () => {
    expect(ymParam({ year: 2026, month: 2 })).toBe("2026-03");
    expect(ymLabel({ year: 2026, month: 11 })).toBe("December 2026");
  });
  it("monthMatrix is 6x7 Monday-first", () => {
    const m = monthMatrix({ year: 2026, month: 11 });
    expect(m).toHaveLength(6);
    m.forEach((r) => expect(r).toHaveLength(7));
    expect(m[0][0]).toBe("2026-11-30"); // Dec 1 2026 is a Tuesday
    expect(m.flat()).toContain("2026-12-01");
  });
});
