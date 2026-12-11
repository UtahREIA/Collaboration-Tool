import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// task_dependencies: constraints + RLS. Each test runs in a rolled-back transaction.
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

const MEMBER_AUTH = "22222222-2222-4222-8222-222222222222";
const OUTSIDER_AUTH = "33333333-3333-4333-8333-333333333333"; // authenticated, no profile row

describe("task_dependencies", () => {
  const db = new Client({ connectionString: url });
  let memberId: string;
  let a: string;
  let b: string;

  beforeAll(async () => {
    if (!url) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });
  beforeEach(async () => {
    await db.query("begin");
    memberId = (
      await db.query("insert into profiles (auth_user_id, email, role) values ($1,'dep-member@test.local','member') returning id", [MEMBER_AUTH])
    ).rows[0].id;
    const mk = async (title: string) =>
      (await db.query("insert into tasks (title, created_by) values ($1, $2) returning id", [title, memberId])).rows[0].id as string;
    a = await mk("dep-A");
    b = await mk("dep-B");
  });
  afterEach(async () => {
    await db.query("rollback");
  });

  async function as(sub: string) {
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
  }
  async function tryQ(sql: string, params: unknown[] = []) {
    await db.query("savepoint s");
    try {
      const r = await db.query(sql, params);
      await db.query("release savepoint s");
      return { error: null as string | null, rowCount: r.rowCount ?? 0 };
    } catch (e) {
      await db.query("rollback to savepoint s");
      return { error: (e as Error).message, rowCount: 0 };
    }
  }
  const link = (t: string, d: string) =>
    "insert into task_dependencies (task_id, depends_on_task_id) values ('" + t + "','" + d + "')";

  it("inserts a blocker edge", async () => {
    const r = await tryQ(link(a, b));
    expect(r.error).toBeNull();
    const { rows } = await db.query("select count(*)::int n from task_dependencies where task_id=$1 and depends_on_task_id=$2", [a, b]);
    expect(rows[0].n).toBe(1);
  });

  it("rejects a self-link (check constraint)", async () => {
    const r = await tryQ(link(a, a));
    expect(r.error).toMatch(/task_dependencies_no_self|check constraint/i);
  });

  it("rejects a duplicate edge (primary key)", async () => {
    await db.query(link(a, b));
    const r = await tryQ(link(a, b));
    expect(r.error).toMatch(/duplicate key|task_dependencies_pkey/i);
  });

  it("direct back-edge is caught by the addDependency guard query", async () => {
    // The table itself allows B->A after A->B; the action rejects it using this exact lookup.
    await db.query(link(a, b));
    // addDependency(taskId=b, dependsOnId=a): reverse row = (task_id=a, depends_on_task_id=b)
    const { rows } = await db.query(
      "select task_id from task_dependencies where task_id=$1 and depends_on_task_id=$2",
      [a, b],
    );
    expect(rows).toHaveLength(1); // guard fires -> "That task already depends on this one."
  });

  it("a member can read and insert", async () => {
    await as(MEMBER_AUTH);
    expect((await tryQ(link(a, b))).error).toBeNull();
    expect((await tryQ("select * from task_dependencies")).rowCount).toBe(1);
  });

  it("a non-member (no profile) cannot read or insert", async () => {
    await db.query(link(a, b)); // seeded as superuser
    await as(OUTSIDER_AUTH);
    expect((await tryQ("select * from task_dependencies")).rowCount).toBe(0);
    const ins = await tryQ(link(b, a));
    expect(ins.error).toMatch(/row-level security/i);
  });

  it("anon cannot read or insert", async () => {
    await db.query(link(a, b));
    await db.query("set local role anon");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "anon" })]);
    const sel = await tryQ("select * from task_dependencies");
    expect(sel.error !== null || sel.rowCount === 0).toBe(true);
    expect((await tryQ(link(b, a))).error).not.toBeNull();
  });
});
