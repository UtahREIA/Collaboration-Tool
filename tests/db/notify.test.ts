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

  it("with notify_config.notify_url set, an assignment enqueues exactly one pg_net request (proves http_post is called)", async () => {
    // pg_net queues the request inside the txn and only sends after COMMIT, so the queue row is
    // visible here without committing (and without racing the pg_net worker).
    await db.query("delete from notify_config");
    await db.query("insert into notify_config (key,value) values ('notify_url','http://127.0.0.1:1/nope'),('notify_secret','x')");
    const before = (await db.query("select count(*)::int n from net.http_request_queue")).rows[0].n;
    const t = await db.query("insert into tasks (title, assignee_id) values ('T4',$1) returning id", [a]);
    const after = (await db.query("select count(*)::int n from net.http_request_queue")).rows[0].n;
    expect(after - before).toBe(1);
    const q = await db.query("select url, convert_from(body,'UTF8')::jsonb body from net.http_request_queue order by id desc limit 1");
    expect(q.rows[0].url).toBe("http://127.0.0.1:1/nope");
    expect(q.rows[0].body).toMatchObject({ task_id: t.rows[0].id, email: "n-a@test.local", title: "T4" });
    const h = await db.query("select (headers->>'x-notify-secret') h from net.http_request_queue order by id desc limit 1");
    expect(h.rows[0].h).toBe("x");
    expect((await logs(t.rows[0].id))[0].status).toBe("pending");
  });

  it("no notify_config.notify_url: no request enqueued, log stays pending", async () => {
    await db.query("delete from notify_config");
    const before = (await db.query("select count(*)::int n from net.http_request_queue")).rows[0].n;
    const t = await db.query("insert into tasks (title, assignee_id) values ('T4b',$1) returning id", [a]);
    expect((await db.query("select count(*)::int n from net.http_request_queue")).rows[0].n).toBe(before);
    expect((await logs(t.rows[0].id))[0].status).toBe("pending");
  });

  it("enqueue failure marks the log 'failed' with an 'enqueue:' error while the task row persists", async () => {
    await db.query("delete from notify_config");
    await db.query("insert into notify_config (key,value) values ('notify_url','not a url')");
    const t = await db.query("insert into tasks (title, assignee_id) values ('T4c',$1) returning id", [a]);
    expect((await db.query("select 1 from tasks where id=$1", [t.rows[0].id])).rowCount).toBe(1);
    const rows = await logs(t.rows[0].id);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("failed");
    expect(rows[0].error).toMatch(/^enqueue:/);
  });

  it("assignee with no email: log row is 'failed' with 'no email', task persists", async () => {
    // profiles.email is NOT NULL, so exercise the defensive branch by relaxing it inside this rolled-back txn.
    await db.query("alter table profiles alter column email drop not null");
    const c = (await db.query("insert into profiles (full_name, role) values ('No Mail','member') returning id")).rows[0].id;
    const t = await db.query("insert into tasks (title, assignee_id) values ('T4d',$1) returning id", [c]);
    const rows = await logs(t.rows[0].id);
    expect(rows[0]).toMatchObject({ status: "failed", error: "no email" });
  });

  it("a failed log row (set directly) keeps its error, is selectable for retry, and the task is untouched", async () => {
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
