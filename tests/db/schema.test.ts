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
});
