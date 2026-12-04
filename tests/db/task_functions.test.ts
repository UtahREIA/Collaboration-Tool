import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// Tests for the Claude write path: resolve_person, create_task, people view.
// Each test runs in a transaction that is rolled back. Founders come from migration 0005.
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

describe("task functions", () => {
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

  const profileId = async (email: string) =>
    (await db.query("select id from profiles where email=$1", [email])).rows[0].id;
  const taskCount = async () => Number((await db.query("select count(*) from tasks")).rows[0].count);
  // Run a statement that is expected to raise, inside a savepoint so the txn stays usable.
  async function raises(sql: string, params: unknown[] = []) {
    await db.query("savepoint sp");
    try {
      await db.query(sql, params);
    } catch (e) {
      await db.query("rollback to savepoint sp");
      return (e as Error).message;
    }
    throw new Error("expected statement to raise");
  }

  it("resolve_person matches exact email (case-insensitive)", async () => {
    const r = await db.query("select resolve_person('Chris@UtahREIA.org') as id");
    expect(r.rows[0].id).toBe(await profileId("chris@utahreia.org"));
  });

  it("resolve_person matches full name and first name case-insensitively", async () => {
    const id = await profileId("harmonie@utahreia.org");
    expect((await db.query("select resolve_person('harmonie') as id")).rows[0].id).toBe(id);
    await db.query("update profiles set full_name='Harmonie Smith' where id=$1", [id]);
    expect((await db.query("select resolve_person('HARMONIE SMITH') as id")).rows[0].id).toBe(id);
    expect((await db.query("select resolve_person('Harmonie') as id")).rows[0].id).toBe(id);
  });

  it("resolve_person raises on unknown name", async () => {
    expect(await raises("select resolve_person('Nobody')")).toMatch(/no active profile/i);
  });

  it("resolve_person raises on ambiguous name", async () => {
    await db.query("insert into profiles (full_name,email) values ('Sam Jones','sam1@test.local'),('Sam Park','sam2@test.local')");
    expect(await raises("select resolve_person('Sam')")).toMatch(/ambiguous/i);
  });

  it("resolve_person ignores inactive profiles", async () => {
    await db.query("update profiles set active=false where email='kingsley@utahreia.org'");
    expect(await raises("select resolve_person('Kingsley')")).toMatch(/no active profile/i);
  });

  it("create_task assigns to a named person (Review Focus #2)", async () => {
    const r = await db.query("select create_task('x', 'Harmonie') as id");
    const t = await db.query("select * from tasks where id=$1", [r.rows[0].id]);
    expect(t.rows[0].assignee_id).toBe(await profileId("harmonie@utahreia.org"));
    expect(t.rows[0].title).toBe("x");
  });

  it("create_task with unknown assignee raises and inserts NO task or project", async () => {
    const before = await taskCount();
    const projBefore = Number((await db.query("select count(*) from projects")).rows[0].count);
    expect(await raises("select create_task('x', 'Nobody', 'medium', null, 'Brand New Project')")).toMatch(/no active profile/i);
    expect(await taskCount()).toBe(before);
    expect(Number((await db.query("select count(*) from projects")).rows[0].count)).toBe(projBefore);
  });

  it("create_task with ambiguous assignee raises and inserts no task", async () => {
    await db.query("insert into profiles (full_name,email) values ('Sam Jones','sam1@test.local'),('Sam Park','sam2@test.local')");
    const before = await taskCount();
    expect(await raises("select create_task('x', 'Sam')")).toMatch(/ambiguous/i);
    expect(await taskCount()).toBe(before);
  });

  it("create_task with null or empty assignee creates an unassigned task", async () => {
    for (const a of [null, "", "   "]) {
      const r = await db.query("select create_task('unassigned', $1) as id", [a]);
      const t = await db.query("select assignee_id from tasks where id=$1", [r.rows[0].id]);
      expect(t.rows[0].assignee_id).toBeNull();
    }
  });

  it("create_task defaults priority to medium and status todo", async () => {
    const r = await db.query("select create_task('d') as id");
    const t = await db.query("select priority, status from tasks where id=$1", [r.rows[0].id]);
    expect(t.rows[0]).toEqual({ priority: "medium", status: "todo" });
  });

  it("create_task respects the priority check constraint", async () => {
    const before = await taskCount();
    await raises("select create_task('x', null, 'urgent')");
    expect(await taskCount()).toBe(before);
  });

  it("create_task rejects empty title", async () => {
    await raises("select create_task('  ')");
  });

  it("create_task stores due date, description and reuses or creates projects by name", async () => {
    const a = await db.query("select create_task('a', null, 'high', '2026-12-31', 'Launch', 'desc') as id");
    const b = await db.query("select create_task('b', null, 'low', null, 'launch') as id");
    const rows = (await db.query("select * from tasks where id = any($1)", [[a.rows[0].id, b.rows[0].id]])).rows;
    const ta = rows.find((r) => r.id === a.rows[0].id);
    const tb = rows.find((r) => r.id === b.rows[0].id);
    expect(ta.priority).toBe("high");
    expect(String(ta.due_date.toISOString?.() ?? ta.due_date)).toContain("2026-12-31");
    expect(ta.description).toBe("desc");
    expect(ta.project_id).not.toBeNull();
    expect(tb.project_id).toBe(ta.project_id);
    const n = await db.query("select count(*) from projects where lower(name)='launch'");
    expect(Number(n.rows[0].count)).toBe(1);
  });

  it("people view exposes lookup columns for active and inactive profiles", async () => {
    const r = await db.query("select * from people where email='david@utahreia.org'");
    expect(Object.keys(r.rows[0]).sort()).toEqual(["active", "email", "full_name", "id", "role"]);
  });

  it("functions are not executable by anon/authenticated (controlled write surface)", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.query(`set local role ${role}`);
      expect(await raises("select create_task('x')")).toMatch(/permission denied/i);
      await db.query("reset role");
    }
  });
});
