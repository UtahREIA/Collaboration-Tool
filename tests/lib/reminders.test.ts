import { describe, it, expect } from "vitest";
import { buildDigests, digestText, type DueTask } from "@/lib/reminders";

const TODAY = "2026-12-07";
const alice = { email: "alice@x.com", full_name: "Alice" };
const bob = { email: "bob@x.com", full_name: "Bob" };
const t = (id: string, due: string | null, aid: string | null, a: DueTask["assignee"]): DueTask => ({
  id, title: `Task ${id}`, due_date: due, assignee_id: aid, assignee: a,
});

describe("buildDigests", () => {
  const tasks = [
    t("1", "2026-12-05", "a", alice),
    t("2", TODAY, "b", bob),
    t("3", "2026-12-09", "a", alice),
    t("4", TODAY, "c", { email: null, full_name: "NoMail" }),
    t("5", TODAY, null, null),
    t("6", "2026-12-20", "d", { email: "d@x.com", full_name: "Dee" }),
  ];
  const out = buildDigests(tasks, TODAY);

  it("one digest per assignee with due items", () => {
    expect(out.map((d) => d.email).sort()).toEqual(["alice@x.com", "bob@x.com"]);
  });
  it("splits overdue and today; excludes future", () => {
    const a = out.find((d) => d.email === "alice@x.com")!;
    const b = out.find((d) => d.email === "bob@x.com")!;
    expect(a.overdue.map((x) => x.id)).toEqual(["1"]);
    expect(a.today).toEqual([]);
    expect(b.today.map((x) => x.id)).toEqual(["2"]);
    expect(b.overdue).toEqual([]);
  });
});

describe("digestText", () => {
  const d = { email: "a@x.com", name: "Al", overdue: [t("1", "2026-12-05", "a", alice)], today: [t("2", TODAY, "a", alice)] };
  it("pluralizes subject", () => {
    expect(digestText(d, "https://app.test/").subject).toBe("You have 2 tasks due");
    expect(digestText({ ...d, today: [] }, "https://app.test").subject).toBe("You have 1 task due");
  });
  it("includes links in text and html", () => {
    const r = digestText(d, "https://app.test/");
    expect(r.text).toContain("https://app.test/my-tasks/1");
    expect(r.text).toContain("Due today:");
    expect(r.html).toContain('href="https://app.test/my-tasks/2"');
  });
});
