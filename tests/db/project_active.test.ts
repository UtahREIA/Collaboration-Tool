import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// set_project_active RPC (migration 0026): archive / unarchive a project.
// Mirrors the RLS test's auth simulation — seed as superuser, then act as the
// `authenticated` role with a JWT `sub` so auth.uid() / my_profile_id() resolve.
// Each test runs in a transaction that is rolled back.
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

const ADMIN_AUTH = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OWNER_AUTH = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OTHER_AUTH = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("set_project_active", () => {
  const db = new Client({ connectionString: url });
  let ownerId: string;
  let projectId: string;

  beforeAll(async () => {
    if (!url) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });

  beforeEach(async () => {
    await db.query("begin");
    await db.query("insert into profiles (auth_user_id, email, role) values ($1,'pa-admin@test.local','admin')", [ADMIN_AUTH]);
    const o = await db.query("insert into profiles (auth_user_id, email, role) values ($1,'pa-owner@test.local','member') returning id", [OWNER_AUTH]);
    await db.query("insert into profiles (auth_user_id, email, role) values ($1,'pa-other@test.local','member')", [OTHER_AUTH]);
    ownerId = o.rows[0].id;
    projectId = (await db.query("insert into projects (name, owner_id) values ('pa-proj', $1) returning id", [ownerId])).rows[0].id;
  });
  afterEach(async () => {
    await db.query("rollback");
  });

  async function as(sub: string) {
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role: "authenticated" })]);
  }
  async function reset() {
    await db.query("reset role");
  }
  const active = async () => (await db.query("select active from projects where id=$1", [projectId])).rows[0].active as boolean;
  async function call(sub: string, flag: boolean) {
    await db.query("savepoint s");
    try {
      await as(sub);
      await db.query("select set_project_active($1,$2)", [projectId, flag]);
      await reset();
      return null;
    } catch (e) {
      await db.query("rollback to savepoint s");
      await reset();
      return (e as Error).message;
    }
  }

  it("new projects default to active", async () => {
    expect(await active()).toBe(true);
  });

  it("partial index on inactive projects exists", async () => {
    const { rows } = await db.query("select indexdef from pg_indexes where schemaname='public' and tablename='projects' and indexname='projects_active_idx'");
    expect(rows.length).toBe(1);
  });

  it("the owner can archive and unarchive", async () => {
    expect(await call(OWNER_AUTH, false)).toBeNull();
    expect(await active()).toBe(false);
    expect(await call(OWNER_AUTH, true)).toBeNull();
    expect(await active()).toBe(true);
  });

  it("an admin can archive any project", async () => {
    expect(await call(ADMIN_AUTH, false)).toBeNull();
    expect(await active()).toBe(false);
  });

  it("a non-owner member cannot archive", async () => {
    expect(await call(OTHER_AUTH, false)).toMatch(/not permitted/i);
    expect(await active()).toBe(true);
  });
});
