import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// tasks.estimated_minutes (migration 0027): nullable, non-negative. Each test
// runs in a transaction that is rolled back.
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

describe("tasks.estimated_minutes", () => {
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

  async function rejected(sql: string, params: unknown[]) {
    await db.query("savepoint s");
    try {
      await db.query(sql, params);
      await db.query("release savepoint s");
      return false;
    } catch {
      await db.query("rollback to savepoint s");
      return true;
    }
  }

  it("column exists", async () => {
    const { rows } = await db.query(
      "select 1 from information_schema.columns where table_schema='public' and table_name='tasks' and column_name='estimated_minutes'",
    );
    expect(rows.length).toBe(1);
  });

  it("accepts null and a non-negative integer", async () => {
    expect(await rejected("insert into tasks (title) values ('e-null')", [])).toBe(false);
    expect(await rejected("insert into tasks (title, estimated_minutes) values ('e-30', $1)", [30])).toBe(false);
    expect(await rejected("insert into tasks (title, estimated_minutes) values ('e-0', $1)", [0])).toBe(false);
  });

  it("rejects a negative estimate", async () => {
    expect(await rejected("insert into tasks (title, estimated_minutes) values ('e-neg', $1)", [-5])).toBe(true);
  });
});
