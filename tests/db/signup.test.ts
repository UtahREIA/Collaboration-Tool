import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { loadEnv } from "vite";
import { Client } from "pg";

// Signup restriction + profile linking. Each test runs in a rolled-back transaction.
const env = loadEnv("test", process.cwd(), "");
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

const FOUNDERS = ["Chris", "Harmonie", "Angela", "Nafisa", "Uforo", "Kingsley", "David"];

async function createAuthUser(db: Client, email: string) {
  const r = await db.query(
    "insert into auth.users (id, email, aud, role) values (gen_random_uuid(), $1, 'authenticated', 'authenticated') returning id",
    [email],
  );
  return r.rows[0].id as string;
}

describe("restricted signup trigger", () => {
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

  it("seeds 7 admin founders with no auth link", async () => {
    const r = await db.query(
      "select full_name from profiles where role='admin' and auth_user_id is null order by full_name",
    );
    expect(r.rows.map((x) => x.full_name).sort()).toEqual([...FOUNDERS].sort());
  });

  it("rejects an uninvited non-utahreia.org email and creates no profile", async () => {
    await db.query("savepoint s");
    await expect(createAuthUser(db, "random@gmail.com")).rejects.toThrow();
    await db.query("rollback to savepoint s");
    const p = await db.query("select 1 from profiles where email = 'random@gmail.com'");
    expect(p.rowCount).toBe(0);
  });

  it("rejects lookalike domains", async () => {
    for (const e of ["x@utahreia.org.evil.com", "x@notutahreia.org", "x@utahreia.com"]) {
      await db.query("savepoint s");
      await expect(createAuthUser(db, e)).rejects.toThrow();
      await db.query("rollback to savepoint s");
    }
  });

  it("creates a member profile for a new @utahreia.org email (case-insensitive)", async () => {
    const id = await createAuthUser(db, "New.Person@UtahREIA.org");
    const p = await db.query("select role, auth_user_id, active from profiles where lower(email)='new.person@utahreia.org'");
    expect(p.rowCount).toBe(1);
    expect(p.rows[0].role).toBe("member");
    expect(p.rows[0].auth_user_id).toBe(id);
    expect(p.rows[0].active).toBe(true);
  });

  it("links a founder email to the seeded admin profile instead of creating a member", async () => {
    const before = await db.query("select id from profiles where email='chris@utahreia.org'");
    expect(before.rowCount).toBe(1);
    const count0 = (await db.query("select count(*)::int c from profiles")).rows[0].c;
    const id = await createAuthUser(db, "chris@utahreia.org");
    const after = await db.query("select id, role, auth_user_id from profiles where email='chris@utahreia.org'");
    expect(after.rowCount).toBe(1);
    expect(after.rows[0].id).toBe(before.rows[0].id);
    expect(after.rows[0].role).toBe("admin");
    expect(after.rows[0].auth_user_id).toBe(id);
    expect((await db.query("select count(*)::int c from profiles")).rows[0].c).toBe(count0);
  });

  it("allows an invited outside email and creates a member profile", async () => {
    await db.query("insert into invites (email) values ('guest@gmail.com')");
    const id = await createAuthUser(db, "guest@gmail.com");
    const p = await db.query("select role, auth_user_id from profiles where email='guest@gmail.com'");
    expect(p.rows[0].role).toBe("member");
    expect(p.rows[0].auth_user_id).toBe(id);
  });
});
