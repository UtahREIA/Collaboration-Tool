import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// Local Supabase Postgres only. URL comes from gitignored .env.local (TEST_DATABASE_URL).
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

const TABLES = ["profiles", "invites", "projects", "tasks", "task_comments", "task_recurrence"];
const TASK_COLUMNS = ["priority", "status", "assignee_id", "project_id", "parent_task_id", "archived"];

describe("core schema", () => {
  const client = new Client({ connectionString: url });
  beforeAll(async () => {
    if (!url) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
    await client.connect();
  });
  afterAll(async () => {
    await client.end();
  });

  it.each(TABLES)("table %s exists", async (t) => {
    const { rows } = await client.query(
      "select 1 from information_schema.tables where table_schema='public' and table_name=$1",
      [t],
    );
    expect(rows.length).toBe(1);
  });

  it("tasks has required columns", async () => {
    const { rows } = await client.query(
      "select column_name from information_schema.columns where table_schema='public' and table_name='tasks'",
    );
    const cols = rows.map((r) => r.column_name);
    for (const c of TASK_COLUMNS) expect(cols).toContain(c);
  });

  async function insertRejected(sql: string, params: unknown[]) {
    await client.query("begin");
    try {
      await client.query(sql, params);
      return false;
    } catch {
      return true;
    } finally {
      await client.query("rollback");
    }
  }

  it("priority/status defaults", async () => {
    const { rows } = await client.query(
      "select column_name, column_default from information_schema.columns where table_schema='public' and table_name='tasks' and column_name in ('priority','status')",
    );
    const d = Object.fromEntries(rows.map((r) => [r.column_name, r.column_default]));
    expect(d.priority).toMatch(/'medium'/);
    expect(d.status).toMatch(/'todo'/);
  });

  it("priority/status checks allow exactly the permitted values", async () => {
    for (const [col, ok, bad] of [
      ["priority", ["high", "medium", "low"], "urgent"],
      ["status", ["todo", "in_progress", "done"], "blocked"],
    ] as const) {
      for (const v of ok) {
        expect(await insertRejected(`insert into tasks (title, ${col}) values ('t', $1)`, [v])).toBe(false);
      }
      expect(await insertRejected(`insert into tasks (title, ${col}) values ('t', $1)`, [bad])).toBe(true);
    }
  });

  it("profiles.auth_user_id is nullable and unique", async () => {
    const col = await client.query(
      "select is_nullable from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='auth_user_id'",
    );
    expect(col.rows[0].is_nullable).toBe("YES");
    const u = await client.query(
      `select 1 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum = any(c.conkey)
       where c.conrelid='public.profiles'::regclass and c.contype='u' and array_length(c.conkey,1)=1 and a.attname='auth_user_id'`,
    );
    expect(u.rows.length).toBe(1);
  });

  it.each([
    ["tasks", "assignee_id"],
    ["tasks", "project_id"],
    ["tasks", "status"],
    ["task_comments", "task_id"],
  ])("index exists on %s(%s)", async (t, c) => {
    const { rows } = await client.query(
      "select indexdef from pg_indexes where schemaname='public' and tablename=$1",
      [t],
    );
    expect(rows.some((r) => r.indexdef.includes(`(${c})`))).toBe(true);
  });
});
