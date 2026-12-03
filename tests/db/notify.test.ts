import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// Review Focus #4: assignment ALWAYS yields task + notification_log in the same transaction.
// The email send is out of band (pg_net fire-and-forget + Edge Function), so these tests assert
// the synchronous guarantees only; they never depend on the function being reachable.
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

describe("assignment notification trigger", () => {
  const db = new Client({ connectionString: url });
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
    a = (await db.query("insert into profiles (email, full_name, role) values ('n-a@test.local','Nia A','member') returning id")).rows[0].id;
    b = (await db.query("insert into profiles (email, full_name, role) values ('n-b@test.local','Ben B','member') returning id")).rows[0].id;
  });
  afterEach(async () => {
    await db.query("rollback");
  });

  const logs = async (taskId: string) =>
    (await db.query("select * from notification_log where task_id=$1 order by created_at", [taskId])).rows;

  it("insert with assignee creates task + pending log row in the same txn", async () => {
    const t = await db.query("insert into tasks (title, assignee_id) values ('T1',$1) returning id", [a]);
    const rows = await logs(t.rows[0].id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "pending", email: "n-a@test.local", assignee_id: a });
  });

  it("insert without assignee creates no log row", async () => {
    const t = await db.query("insert into tasks (title) values ('T2') returning id");
    expect(await logs(t.rows[0].id)).toHaveLength(0);
  });

  it("update that sets or changes assignee logs; unrelated update does not", async () => {
    const t = (await db.query("insert into tasks (title) values ('T3') returning id")).rows[0].id;
    await db.query("update tasks set assignee_id=$1 where id=$2", [a, t]);
    expect(await logs(t)).toHaveLength(1);
    await db.query("update tasks set title='T3b' where id=$1", [t]);
    expect(await logs(t)).toHaveLength(1);
    await db.query("update tasks set assignee_id=$1 where id=$2", [b, t]);
    const rows = await logs(t);
    expect(rows).toHaveLength(2);
    expect(rows[1].email).toBe("n-b@test.local");
    await db.query("update tasks set assignee_id=null where id=$1", [t]);
    expect(await logs(t)).toHaveLength(2);
  });

  it("assignment succeeds even when the function is unreachable (bad url): task and log persist", async () => {
    await db.query("select set_config('app.notify_url','http://127.0.0.1:1/nope',true)");
    await db.query("select set_config('app.notify_secret','x',true)");
    const t = await db.query("insert into tasks (title, assignee_id) values ('T4',$1) returning id", [a]);
    expect((await db.query("select 1 from tasks where id=$1", [t.rows[0].id])).rowCount).toBe(1);
    expect((await logs(t.rows[0].id))).toHaveLength(1);
  });

  it("a failed log row carries an error and is selectable for retry", async () => {
    const t = (await db.query("insert into tasks (title, assignee_id) values ('T5',$1) returning id", [a])).rows[0].id;
    await db.query("update notification_log set status='failed', error='resend 500' where task_id=$1", [t]);
    const retry = await db.query("select id, task_id, email, error from notification_log where status in ('pending','failed') and task_id=$1", [t]);
    expect(retry.rows).toHaveLength(1);
    expect(retry.rows[0].error).toBe("resend 500");
    expect((await db.query("select 1 from tasks where id=$1", [t])).rowCount).toBe(1);
  });

  it("status is constrained", async () => {
    const t = (await db.query("insert into tasks (title, assignee_id) values ('T6',$1) returning id", [a])).rows[0].id;
    await expect(db.query("update notification_log set status='bogus' where task_id=$1", [t])).rejects.toThrow();
  });
});
