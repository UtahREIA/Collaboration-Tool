import { describe, it, expect } from "vitest";
import { describeRecurrence, RULES, sanitizeWeekdays } from "@/lib/recurrence";

describe("RULES", () => {
  it("includes yearly and custom", () => {
    expect(RULES).toEqual(["none", "daily", "weekly", "monthly", "yearly", "custom"]);
  });
});

describe("describeRecurrence", () => {
  it("none", () => expect(describeRecurrence("none")).toBe("Does not repeat"));
  it("daily", () => expect(describeRecurrence("daily")).toBe("Daily"));
  it("weekly with weekdays", () => expect(describeRecurrence("weekly", null, null, [1, 3])).toBe("Weekly on Mon, Wed"));
  it("weekly without weekdays", () => expect(describeRecurrence("weekly")).toBe("Weekly"));
  it("monthly", () => expect(describeRecurrence("monthly")).toBe("Monthly"));
  it("yearly", () => expect(describeRecurrence("yearly")).toBe("Yearly"));
  it("custom days", () => expect(describeRecurrence("custom", 3, "day")).toBe("Every 3 days"));
  it("custom single unit", () => expect(describeRecurrence("custom", 1, "month")).toBe("Every month"));
  it("custom weeks", () => expect(describeRecurrence("custom", 2, "week")).toBe("Every 2 weeks"));
  it("custom weeks with weekdays", () =>
    expect(describeRecurrence("custom", 2, "week", [1, 3])).toBe("Every 2 weeks on Mon, Wed"));
  it("custom months", () => expect(describeRecurrence("custom", 6, "month")).toBe("Every 6 months"));
  it("weekdays ignored for non-week custom units", () =>
    expect(describeRecurrence("custom", 2, "day", [1])).toBe("Every 2 days"));
  it("custom with missing interval falls back", () => expect(describeRecurrence("custom")).toBe("Custom"));
});

describe("sanitizeWeekdays (still exported)", () => {
  it("works", () => expect(sanitizeWeekdays([3, 1, 1, 9])).toEqual([1, 3]));
});
