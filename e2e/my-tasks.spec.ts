import { test, expect } from "@playwright/test";
import { loadEnv } from "vite";
import { Client } from "pg";

// Seeds via the local test DB connection (same TEST_DATABASE_URL the db tests use). No service-role key.
const env = loadEnv("test", process.cwd(), "");
const dbUrl = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

test("My Tasks shows the assignee's tasks under their priority group, hides archived and others'", async ({ page }) => {
  if (!dbUrl) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
  const email = `e2e-mytasks-${Date.now()}@utahreia.org`;
  await page.goto("/signup");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder(/Password/).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).not.toHaveURL(/\/signup/, { timeout: 20_000 });

  const db = new Client({ connectionString: dbUrl });
  await db.connect();
  const stamp = Date.now();
  try {
    const me = (await db.query("select id from profiles where email=$1", [email])).rows[0].id;
    const other = (await db.query("select id from profiles where email='chris@utahreia.org'")).rows[0].id;
    const ins = (title: string, assignee: string, priority: string, due: string | null, archived = false) =>
      db.query(
        "insert into tasks (title, assignee_id, priority, due_date, archived, created_by) values ($1,$2,$3,$4,$5,$2)",
        [title, assignee, priority, due, archived],
      );
    await ins(`Low-${stamp}`, me, "low", "2026-12-20");
    await ins(`HighLate-${stamp}`, me, "high", "2026-12-30");
    await ins(`HighEarly-${stamp}`, me, "high", "2026-12-10");
    await ins(`Archived-${stamp}`, me, "high", null, true);
    await ins(`NotMine-${stamp}`, other, "high", null);
  } finally {
    await db.end();
  }

  await page.goto("/my-tasks");
  const high = page.getByRole("region", { name: "High priority" });
  const low = page.getByRole("region", { name: "Low priority" });
  await expect(high.getByText(`HighEarly-${stamp}`)).toBeVisible();
  await expect(high.getByText(`HighLate-${stamp}`)).toBeVisible();
  await expect(low.getByText(`Low-${stamp}`)).toBeVisible();
  await expect(page.getByText(`Archived-${stamp}`)).toHaveCount(0);
  await expect(page.getByText(`NotMine-${stamp}`)).toHaveCount(0);
  const rows = await high.getByRole("listitem").allInnerTexts();
  expect(rows[0]).toContain(`HighEarly-${stamp}`);
  expect(rows[1]).toContain(`HighLate-${stamp}`);
});
