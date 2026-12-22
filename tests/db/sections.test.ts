import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// sections + tasks.section_id (migration 0028). A section groups tasks within
// one project; deleting a section un-sections its tasks (FK set null) rather
// than deleting them. Each test runs in a transaction that is rolled back.
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

describe("sections", () => {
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

  it("sections table and tasks.section_id column exist", async () => {
    const t = await db.query("select 1 from information_schema.tables where table_schema='public' and table_name='sections'");
    expect(t.rows.length).toBe(1);
    const c = await db.query(
      "select 1 from information_schema.columns where table_schema='public' and table_name='tasks' and column_name='section_id'",
    );
    expect(c.rows.length).toBe(1);
  });

  it("deleting a section un-sections its tasks, never deletes them", async () => {
    const proj = await db.query("insert into projects (name) values ('sec-proj') returning id");
    const projectId = proj.rows[0].id as string;
    const sec = await db.query("insert into sections (project_id, name, position) values ($1, 'To triage', 0) returning id", [projectId]);
    const sectionId = sec.rows[0].id as string;
    const task = await db.query("insert into tasks (title, project_id, section_id) values ('t1', $1, $2) returning id", [projectId, sectionId]);
    const taskId = task.rows[0].id as string;

    await db.query("delete from sections where id = $1", [sectionId]);

    const { rows } = await db.query("select section_id from tasks where id = $1", [taskId]);
    expect(rows.length).toBe(1); // the task still exists
    expect(rows[0].section_id).toBeNull(); // but is no longer in any section
  });

  it("deleting a project cascades to its sections", async () => {
    const proj = await db.query("insert into projects (name) values ('cascade-proj') returning id");
    const projectId = proj.rows[0].id as string;
    await db.query("insert into sections (project_id, name, position) values ($1, 's', 0)", [projectId]);
    await db.query("delete from projects where id = $1", [projectId]);
    const { rows } = await db.query("select 1 from sections where project_id = $1", [projectId]);
    expect(rows.length).toBe(0);
  });
});
