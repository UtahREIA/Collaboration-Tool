import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// Trigger-level guarantees for tasks.completed_by (migration 0025). Each test runs
// in a transaction that is rolled back. A direct pg connection has no auth.uid(),
// so the "acting profile" is null here (the connector / system path); tests that
// need an explicit completer pass it in the statement, which the trigger preserves.
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

describe("tasks.completed_by stamping", () => {
  const db = new Client({ connectionString: url });
  let p: string;

  beforeAll(async () => {
    if (!url) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });
  beforeEach(async () => {
    await db.query("begin");
    p = (await db.query("insert into profiles (email, full_name, role) values ('cb-p@test.local','Kingsley S','member') returning id")).rows[0].id;
  });
  afterEach(async () => {
    await db.query("rollback");
  });

  const completedBy = async (id: string) =>
    (await db.query("select completed_by from tasks where id=$1", [id])).rows[0].completed_by as string | null;

  it("column exists on tasks", async () => {
    const { rows } = await db.query(
      "select 1 from information_schema.columns where table_schema='public' and table_name='tasks' and column_name='completed_by'",
    );
    expect(rows.length).toBe(1);
  });

  it("system completion (no auth) leaves completed_by null", async () => {
    const t = (await db.query("insert into tasks (title) values ('C1') returning id")).rows[0].id;
    await db.query("update tasks set status='done' where id=$1", [t]);
    expect(await completedBy(t)).toBeNull();
  });

  it("an explicit completer is preserved on the transition into done", async () => {
    const t = (await db.query("insert into tasks (title) values ('C2') returning id")).rows[0].id;
    await db.query("update tasks set status='done', completed_by=$1 where id=$2", [p, t]);
    expect(await completedBy(t)).toBe(p);
  });

  it("an explicit completer is preserved when inserting a done task", async () => {
    const t = (await db.query("insert into tasks (title, status, completed_by) values ('C3','done',$1) returning id", [p])).rows[0].id;
    expect(await completedBy(t)).toBe(p);
  });

  it("reopening a done task clears completed_by", async () => {
    const t = (await db.query("insert into tasks (title, status, completed_by) values ('C4','done',$1) returning id", [p])).rows[0].id;
    await db.query("update tasks set status='todo' where id=$1", [t]);
    expect(await completedBy(t)).toBeNull();
  });

  it("editing another field on a done task keeps completed_by", async () => {
    const t = (await db.query("insert into tasks (title, status, completed_by) values ('C5','done',$1) returning id", [p])).rows[0].id;
    await db.query("update tasks set title='C5b' where id=$1", [t]);
    expect(await completedBy(t)).toBe(p);
  });
});
