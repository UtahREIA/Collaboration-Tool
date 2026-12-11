import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// generate_due_recurrences(run_date). weekdays use Postgres isodow (1=Mon ... 7=Sun).
// Each test runs in a transaction that is rolled back, so seeded rows never persist.
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

// 2026-12-07 is a Monday, 2026-12-10 a Thursday, 2026-12-14 the next Monday.
const MON = "2026-12-07";
const THU = "2026-12-10";
const NEXT_MON = "2026-12-14";

describe("generate_due_recurrences", () => {
  const db = new Client({ connectionString: url });

  beforeAll(async () => {
    if (!url) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });
  beforeEach(async () => {
    await db.query("begin");
  });
  afterEach(async () => {
    await db.query("rollback");
  });

  async function seed(
    rule: string,
    weekdays: number[] | null,
    nextDue: string,
    interval?: { n: number; unit: string },
  ) {
    const person = (await db.query("select id from profiles limit 1")).rows[0].id;
    const { rows } = await db.query(
      `insert into tasks (title, description, assignee_id, priority, status, due_date, created_by, completed_at, archived)
       values ('Recurring parent', 'desc', $1, 'high', 'done', $2, $1, now(), false) returning id`,
      [person, nextDue],
    );
    const id = rows[0].id as string;
    await db.query(
      "insert into task_recurrence (task_id, rule, weekdays, next_due, interval_n, interval_unit) values ($1,$2,$3,$4,$5,$6)",
      [id, rule, weekdays, nextDue, interval?.n ?? null, interval?.unit ?? null],
    );
    return { id, person };
  }
  const generate = async (d: string) =>
    Number((await db.query("select public.generate_due_recurrences($1::date) as n", [d])).rows[0].n);
  const clones = async (parent: string) =>
    (await db.query("select *, due_date::text as due from tasks where title='Recurring parent' and id <> $1 order by due_date", [parent]))
      .rows;
  const nextDue = async (parent: string) =>
    (await db.query("select next_due::text as n, last_generated::text as l from task_recurrence where task_id=$1", [parent])).rows[0];

  it("sanity: fixture dates have the expected isodow", async () => {
    const { rows } = await db.query("select extract(isodow from $1::date) a, extract(isodow from $2::date) b", [MON, THU]);
    expect([Number(rows[0].a), Number(rows[0].b)]).toEqual([1, 4]);
  });

  it("weekly Mon,Thu: one clone with copied fields, next_due -> Thursday", async () => {
    const { id, person } = await seed("weekly", [1, 4], MON);
    expect(await generate(MON)).toBe(1);
    const c = await clones(id);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({
      status: "todo",
      archived: false,
      completed_at: null,
      due: MON,
      title: "Recurring parent",
      description: "desc",
      assignee_id: person,
      priority: "high",
      created_by: person,
    });
    expect(await nextDue(id)).toEqual({ n: THU, l: MON });
    // the clone carries no recurrence rule
    const r = await db.query("select count(*) from task_recurrence where task_id=$1", [c[0].id]);
    expect(Number(r.rows[0].count)).toBe(0);
  });

  it("is idempotent: a second run for the same date creates nothing (Review Focus #5)", async () => {
    const { id } = await seed("weekly", [1, 4], MON);
    const before = Number((await db.query("select count(*) from tasks")).rows[0].count);
    expect(await generate(MON)).toBe(1);
    const afterFirst = Number((await db.query("select count(*) from tasks")).rows[0].count);
    expect(afterFirst).toBe(before + 1);
    expect(await generate(MON)).toBe(0);
    expect(await generate(MON)).toBe(0);
    expect(Number((await db.query("select count(*) from tasks")).rows[0].count)).toBe(afterFirst);
    expect(await nextDue(id)).toEqual({ n: THU, l: MON });
  });

  it("weekly wraps: Thursday run advances to next Monday", async () => {
    const { id } = await seed("weekly", [1, 4], THU);
    expect(await generate(THU)).toBe(1);
    expect((await nextDue(id)).n).toBe(NEXT_MON);
  });

  it("weekly with a single weekday advances a full week", async () => {
    const { id } = await seed("weekly", [1], MON);
    await generate(MON);
    expect((await nextDue(id)).n).toBe(NEXT_MON);
  });

  it("weekly with null weekdays falls back to +7 days", async () => {
    const { id } = await seed("weekly", null, MON);
    await generate(MON);
    expect((await nextDue(id)).n).toBe(NEXT_MON);
  });

  it("not yet due: nothing generated", async () => {
    const { id } = await seed("weekly", [1, 4], THU);
    expect(await generate(MON)).toBe(0);
    expect(await clones(id)).toHaveLength(0);
    expect((await nextDue(id)).n).toBe(THU);
  });

  it("rule 'none' is ignored", async () => {
    const { id } = await seed("none", null, MON);
    expect(await generate(MON)).toBe(0);
    expect(await clones(id)).toHaveLength(0);
  });

  it("daily advances +1 day", async () => {
    const { id } = await seed("daily", null, MON);
    expect(await generate(MON)).toBe(1);
    expect((await nextDue(id)).n).toBe("2026-12-08");
    expect(await generate(MON)).toBe(0);
  });

  it("monthly advances +1 month", async () => {
    const { id } = await seed("monthly", null, "2026-12-15");
    expect(await generate("2026-12-15")).toBe(1);
    expect((await nextDue(id)).n).toBe("2027-01-15");
    expect((await clones(id))[0].due).toBe("2026-12-15");
  });

  it("yearly advances +1 year", async () => {
    const { id } = await seed("yearly", null, "2026-12-15");
    expect(await generate("2026-12-15")).toBe(1);
    expect((await nextDue(id)).n).toBe("2027-12-15");
    expect((await clones(id))[0].due).toBe("2026-12-15");
    expect(await generate("2026-12-15")).toBe(0);
  });

  it("custom every 2 weeks (no weekdays) advances +14 days", async () => {
    const { id } = await seed("custom", null, MON, { n: 2, unit: "week" });
    expect(await generate(MON)).toBe(1);
    expect((await nextDue(id)).n).toBe("2026-12-21");
  });

  it("custom every 3 days advances +3 days", async () => {
    const { id } = await seed("custom", null, MON, { n: 3, unit: "day" });
    expect(await generate(MON)).toBe(1);
    expect((await nextDue(id)).n).toBe("2026-12-10");
  });

  it("custom every 1 month on Jan 31 advances without error", async () => {
    const { id } = await seed("custom", null, "2027-01-31", { n: 1, unit: "month" });
    expect(await generate("2027-01-31")).toBe(1);
    expect((await nextDue(id)).n).toBe("2027-02-28");
  });

  it("custom rule requires a valid interval (check constraint)", async () => {
    await expect(seed("custom", null, MON)).rejects.toThrow();
  });

  it("is not executable by anon or authenticated", async () => {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await db.query("select has_function_privilege($1, 'public.generate_due_recurrences(date)', 'execute') as ok", [role]);
      expect(rows[0].ok).toBe(false);
    }
    const { rows } = await db.query("select has_function_privilege('service_role', 'public.generate_due_recurrences(date)', 'execute') as ok");
    expect(rows[0].ok).toBe(true);
  });
});
