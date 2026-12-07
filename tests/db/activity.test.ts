import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// Trigger-level guarantees for task_activity. Each test runs in a transaction that is rolled back.
// Direct pg connection has no auth.uid(), so actor_id is expected to be null (system/Claude path).
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

describe("task activity trigger", () => {
  const db = new Client({ connectionString: url });
  let a: string;

  beforeAll(async () => {
    if (!url) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });
  beforeEach(async () => {
    await db.query("begin");
    a = (await db.query("insert into profiles (email, full_name, role) values ('act-a@test.local','Harmonie A','member') returning id")).rows[0].id;
  });
  afterEach(async () => {
    await db.query("rollback");
  });

  const acts = async (taskId: string) =>
    (await db.query("select * from task_activity where task_id=$1 order by created_at, action", [taskId])).rows;

  it("insert logs a single 'created' row with null actor", async () => {
    const t = (await db.query("insert into tasks (title) values ('A1') returning id")).rows[0].id;
    const rows = await acts(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "created", actor_id: null, detail: {} });
  });

  it("status change logs from/to; unrelated update logs nothing", async () => {
    const t = (await db.query("insert into tasks (title) values ('A2') returning id")).rows[0].id;
    await db.query("update tasks set status='done' where id=$1", [t]);
    await db.query("update tasks set title='A2b' where id=$1", [t]);
    const rows = (await acts(t)).filter((r) => r.action !== "created");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "status_changed", detail: { from: "todo", to: "done" } });
  });

  it("assignee change logs readable names", async () => {
    const t = (await db.query("insert into tasks (title) values ('A3') returning id")).rows[0].id;
    await db.query("update tasks set assignee_id=$1 where id=$2", [a, t]);
    await db.query("update tasks set assignee_id=null where id=$1", [t]);
    const rows = (await acts(t)).filter((r) => r.action === "assignee_changed");
    expect(rows).toHaveLength(2);
    const details = rows.map((r) => r.detail);
    expect(details).toContainEqual({ from: null, to: "Harmonie A" });
    expect(details).toContainEqual({ from: "Harmonie A", to: null });
  });

  it("due date change logs text from/to", async () => {
    const t = (await db.query("insert into tasks (title) values ('A4') returning id")).rows[0].id;
    await db.query("update tasks set due_date='2026-12-10' where id=$1", [t]);
    const rows = (await acts(t)).filter((r) => r.action === "due_changed");
    expect(rows).toHaveLength(1);
    expect(rows[0].detail).toEqual({ from: null, to: "2026-12-10" });
  });
});
