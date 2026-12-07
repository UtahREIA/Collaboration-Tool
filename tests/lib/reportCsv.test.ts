import { describe, it, expect } from "vitest";
import { toReportCsv } from "@/lib/reportCsv";

const range = { start: "2026-12-01", end: "2026-12-07" };
const overall = { completed: 5, inProgress: 3, open: 2 };

describe("toReportCsv", () => {
  it("has header, member rows, and overall row", () => {
    const csv = toReportCsv(
      [
        { name: "Ann", completed: 2, inProgress: 1, open: 0 },
        { name: "Bob", completed: 3, inProgress: 2, open: 2 },
      ],
      overall,
      range,
    );
    const lines = csv.split("\r\n");
    expect(lines).toContain("Member,Completed,In Progress,Open");
    expect(lines).toContain("Ann,2,1,0");
    expect(lines).toContain("Bob,3,2,2");
    expect(lines).toContain("Overall,5,3,2");
  });

  it("quote-escapes names with commas", () => {
    const csv = toReportCsv([{ name: "Doe, Jane", completed: 1, inProgress: 0, open: 0 }], overall, range);
    expect(csv).toContain('"Doe, Jane",1,0,0');
  });

  it("includes the range dates", () => {
    const csv = toReportCsv([], overall, range);
    expect(csv).toContain("Report range,2026-12-01 to 2026-12-07");
  });
});
