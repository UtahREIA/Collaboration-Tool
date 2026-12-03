import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// RLS behavior tests. Each test runs in a transaction that is rolled back.
// Fixtures are seeded as the connection superuser (bypasses RLS), then the session
// switches to the `authenticated` / `anon` role with JWT claims, exactly as PostgREST does.
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

const ADMIN_AUTH = "11111111-1111-4111-8111-111111111111";
const MEMBER_AUTH = "22222222-2222-4222-8222-222222222222";

describe("row-level security", () => {
  const db = new Client({ connectionString: url });
  let adminId: string;
  let memberId: string;
  let projectId: string;
  let taskId: string;

  beforeAll(async () => {
    if (!url) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });

  beforeEach(async () => {
    await db.query("begin");
    const a = await db.query(
      "insert into profiles (auth_user_id, email, role) values ($1,'rls-admin@test.local','admin') returning id",
      [ADMIN_AUTH],
    );
    const m = await db.query(
      "insert into profiles (auth_user_id, email, role) values ($1,'rls-member@test.local','member') returning id",
      [MEMBER_AUTH],
    );
    adminId = a.rows[0].id;
    memberId = m.rows[0].id;
    const p = await db.query(
      "insert into projects (name, owner_id) values ('rls-proj', $1) returning id",
      [adminId],
    );
    projectId = p.rows[0].id;
    const t = await db.query(
      "insert into tasks (title, project_id, created_by) values ('rls-task', $1, $2) returning id",
      [projectId, adminId],
    );
    taskId = t.rows[0].id;
  });
  afterEach(async () => {
    await db.query("rollback");
  });

  async function as(who: "admin" | "member" | "anon") {
    if (who === "anon") {
      await db.query("set local role anon");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "anon" })]);
      return;
    }
    const sub = who === "admin" ? ADMIN_AUTH : MEMBER_AUTH;
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub, role: "authenticated" }),
    ]);
  }
  async function reset() {
    await db.query("reset role");
  }
  // Run a statement under a savepoint; return error message or null.
  async function tryQ(sql: string, params: unknown[] = []) {
    await db.query("savepoint s");
    try {
      const r = await db.query(sql, params);
      await db.query("release savepoint s");
      return { error: null as string | null, rowCount: r.rowCount ?? 0, rows: r.rows };
    } catch (e) {
      await db.query("rollback to savepoint s");
      return { error: (e as Error).message, rowCount: 0, rows: [] as any[] };
    }
  }

  it("is_admin() reflects the caller's profile role", async () => {
    await as("admin");
    expect((await tryQ("select public.is_admin() as v")).rows[0].v).toBe(true);
    await reset();
    await as("member");
    expect((await tryQ("select public.is_admin() as v")).rows[0].v).toBe(false);
    await reset();
    await as("anon");
    expect((await tryQ("select public.is_admin() as v")).rows[0].v).toBe(false);
  });

  it("anon cannot read tasks", async () => {
    await as("anon");
    const r = await tryQ("select * from tasks");
    expect(r.error !== null || r.rowCount === 0).toBe(true);
  });

  it("anon cannot read profiles, projects, comments or invites", async () => {
    await as("anon");
    for (const t of ["profiles", "projects", "task_comments", "invites"]) {
      const r = await tryQ(`select * from ${t}`);
      expect(r.error !== null || r.rowCount === 0).toBe(true);
    }
  });

  it("member can select tasks", async () => {
    await as("member");
    const r = await tryQ("select id from tasks where id = $1", [taskId]);
    expect(r.error).toBeNull();
    expect(r.rowCount).toBe(1);
  });

  it("member cannot see archived tasks, admin can", async () => {
    await reset();
    await db.query("update tasks set archived = true where id = $1", [taskId]);
    await as("member");
    expect((await tryQ("select id from tasks where id = $1", [taskId])).rowCount).toBe(0);
    await reset();
    await as("admin");
    expect((await tryQ("select id from tasks where id = $1", [taskId])).rowCount).toBe(1);
  });

  it("member can insert a task", async () => {
    await as("member");
    const r = await tryQ("insert into tasks (title, created_by) values ('by member', $1)", [memberId]);
    expect(r.error).toBeNull();
    expect(r.rowCount).toBe(1);
  });

  it("member can update a task and insert a project and comment", async () => {
    await as("member");
    expect((await tryQ("update tasks set status='done' where id=$1", [taskId])).rowCount).toBe(1);
    expect((await tryQ("insert into projects (name, owner_id) values ('p2', $1)", [memberId])).error).toBeNull();
    expect(
      (await tryQ("insert into task_comments (task_id, author_id, body) values ($1,$2,'hi')", [taskId, memberId])).error,
    ).toBeNull();
  });

  it("member cannot post a comment as someone else", async () => {
    await as("member");
    const r = await tryQ("insert into task_comments (task_id, author_id, body) values ($1,$2,'spoof')", [taskId, adminId]);
    expect(r.error).not.toBeNull();
  });

  it("REVIEW FOCUS 3: member cannot escalate own role to admin", async () => {
    await as("member");
    const r = await tryQ("update profiles set role='admin' where id = $1", [memberId]);
    expect(r.error !== null || r.rowCount === 0).toBe(true);
    await reset();
    const chk = await db.query("select role from profiles where id=$1", [memberId]);
    expect(chk.rows[0].role).toBe("member");
  });

  it("member cannot change another profile's role", async () => {
    await as("member");
    const r = await tryQ("update profiles set role='member' where id = $1", [adminId]);
    expect(r.error !== null || r.rowCount === 0).toBe(true);
    await reset();
    expect((await db.query("select role from profiles where id=$1", [adminId])).rows[0].role).toBe("admin");
  });

  it("admin can change a profile's role", async () => {
    await as("admin");
    const r = await tryQ("update profiles set role='admin' where id = $1", [memberId]);
    expect(r.error).toBeNull();
    expect(r.rowCount).toBe(1);
  });

  it("member can edit own name but not role", async () => {
    await as("member");
    const r = await tryQ("update profiles set full_name='Me' where id = $1", [memberId]);
    expect(r.error).toBeNull();
    expect(r.rowCount).toBe(1);
  });

  it("member cannot archive someone else's task or project; admin can", async () => {
    await as("member");
    const t = await tryQ("update tasks set archived=true where id=$1", [taskId]);
    expect(t.error !== null || t.rowCount === 0).toBe(true);
    const p = await tryQ("update projects set archived=true where id=$1", [projectId]);
    expect(p.error !== null || p.rowCount === 0).toBe(true);
    await reset();
    expect((await db.query("select archived from tasks where id=$1", [taskId])).rows[0].archived).toBe(false);
    expect((await db.query("select archived from projects where id=$1", [projectId])).rows[0].archived).toBe(false);
    await as("admin");
    expect((await tryQ("update tasks set archived=true where id=$1", [taskId])).rowCount).toBe(1);
    expect((await tryQ("update projects set archived=true where id=$1", [projectId])).rowCount).toBe(1);
  });

  it("only admin may write or read invites", async () => {
    await as("member");
    expect((await tryQ("insert into invites (email) values ('x@test.local')")).error).not.toBeNull();
    expect((await tryQ("select * from invites")).rowCount).toBe(0);
    await reset();
    await as("admin");
    expect((await tryQ("insert into invites (email, invited_by) values ('x@test.local', $1)", [adminId])).error).toBeNull();
  });
  describe("ownership guard (archive+seize bypass)", () => {
    let otherProj: string; // owned by admin, not by member
    let ownProj: string;
    let ownTask: string;
    beforeEach(async () => {
      otherProj = projectId;
      ownProj = (await db.query("insert into projects (name, owner_id) values ('mine', $1) returning id", [memberId])).rows[0].id;
      ownTask = (await db.query("insert into tasks (title, created_by, project_id) values ('mine', $1, $2) returning id", [memberId, projectId])).rows[0].id;
    });

    it("member cannot archive + seize another's project", async () => {
      await as("member");
      const r = await tryQ("update projects set archived=true, owner_id=$1 where id=$2", [memberId, otherProj]);
      expect(r.error !== null || r.rowCount === 0).toBe(true);
      await reset();
      const c = (await db.query("select archived, owner_id from projects where id=$1", [otherProj])).rows[0];
      expect(c.archived).toBe(false);
      expect(c.owner_id).toBe(adminId);
    });

    it("member cannot archive + seize another's task", async () => {
      await as("member");
      const r = await tryQ("update tasks set archived=true, created_by=$1 where id=$2", [memberId, taskId]);
      expect(r.error !== null || r.rowCount === 0).toBe(true);
      await reset();
      const c = (await db.query("select archived, created_by from tasks where id=$1", [taskId])).rows[0];
      expect(c.archived).toBe(false);
      expect(c.created_by).toBe(adminId);
    });

    it("member cannot rewrite owner_id / created_by on another's row", async () => {
      await as("member");
      expect((await tryQ("update projects set owner_id=$1 where id=$2", [memberId, otherProj])).error).not.toBeNull();
      expect((await tryQ("update tasks set created_by=$1 where id=$2", [memberId, taskId])).error).not.toBeNull();
    });

    it("member cannot rewrite owner_id / created_by on their own row either", async () => {
      await as("member");
      expect((await tryQ("update projects set owner_id=$1 where id=$2", [adminId, ownProj])).error).not.toBeNull();
      expect((await tryQ("update tasks set created_by=$1 where id=$2", [adminId, ownTask])).error).not.toBeNull();
    });

    it("member can still archive their OWN project and task", async () => {
      await as("member");
      expect((await tryQ("update projects set archived=true where id=$1", [ownProj])).error).toBeNull();
      expect((await tryQ("update tasks set archived=true where id=$1", [ownTask])).error).toBeNull();
    });

    it("member can still reassign assignee_id and move project_id", async () => {
      await as("member");
      const r = await tryQ("update tasks set assignee_id=$1, project_id=$2 where id=$3", [memberId, ownProj, taskId]);
      expect(r.error).toBeNull();
      expect(r.rowCount).toBe(1);
    });

    it("admin can archive and reassign anyone's rows", async () => {
      await as("admin");
      expect((await tryQ("update projects set archived=true where id=$1", [ownProj])).rowCount).toBe(1);
      expect((await tryQ("update tasks set archived=true, created_by=$1 where id=$2", [adminId, ownTask])).rowCount).toBe(1);
      expect((await tryQ("update tasks set assignee_id=$1 where id=$2", [memberId, taskId])).rowCount).toBe(1);
    });
  });
});
