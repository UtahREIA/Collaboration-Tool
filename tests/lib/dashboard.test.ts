import { describe, it, expect } from "vitest";
import { greetingPrefix, firstName, bucketTasks, type TaskLite } from "@/lib/dashboard";

describe("greetingPrefix", () => {
  it("maps hours", () => {
    expect(greetingPrefix(8)).toBe("Good morning");
    expect(greetingPrefix(0)).toBe("Good morning");
    expect(greetingPrefix(12)).toBe("Good afternoon");
    expect(greetingPrefix(13)).toBe("Good afternoon");
    expect(greetingPrefix(18)).toBe("Good evening");
    expect(greetingPrefix(20)).toBe("Good evening");
  });
});

describe("firstName", () => {
  it("derives a name", () => {
    expect(firstName("David C. Igberi")).toBe("David");
    expect(firstName(null, "info@utahreia.org")).toBe("info");
    expect(firstName(null, null)).toBe("there");
    expect(firstName("  ")).toBe("there");
  });
});

describe("bucketTasks", () => {
  const t = (id: string, due: string | null, status = "todo"): TaskLite => ({ id, title: id, due_date: due, status });
  it("buckets open tasks and excludes done", () => {
    const b = bucketTasks(
      [t("a", "2026-12-01"), t("b", "2026-12-07"), t("c", "2026-12-09"), t("d", null), t("e", "2026-12-01", "done"), t("f", "2026-12-07", "done")],
      "2026-12-07",
    );
    expect(b.overdue.map((x) => x.id)).toEqual(["a"]);
    expect(b.today.map((x) => x.id)).toEqual(["b"]);
    expect(b.upcoming.map((x) => x.id)).toEqual(["c"]);
    expect(b.noDate.map((x) => x.id)).toEqual(["d"]);
  });
});
