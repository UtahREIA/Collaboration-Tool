import { test, expect, type Page } from "@playwright/test";
import { loadEnv } from "vite";
import { Client } from "pg";

// Same approach as task-crud.spec.ts: fresh users via the UI, seed/clean up via TEST_DATABASE_URL.
const env = loadEnv("test", process.cwd(), "");
const dbUrl = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

async function signUp(page: Page, email: string) {
  await page.goto("/signup");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder(/Password/).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).not.toHaveURL(/\/signup/, { timeout: 20_000 });
}

test("a member posts a comment on a task and a second member sees it with the author's name", async ({ page, browser }) => {
  test.setTimeout(120_000); // two sign-ups plus dev-server cold compiles
  if (!dbUrl) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
  const stamp = Date.now();
  const emailA = `e2e-cmt-a-${stamp}@utahreia.org`;
  const emailB = `e2e-cmt-b-${stamp}@utahreia.org`;
  const nameA = `Alice ${stamp}`;
  const title = `Cmt-${stamp}`;
  const body = `First comment ${stamp}`;
  const db = new Client({ connectionString: dbUrl });
  await db.connect();
  const ctxB = await browser.newContext();
  try {
    await signUp(page, emailA);
    const a = (await db.query("update profiles set full_name=$2 where email=$1 returning id", [emailA, nameA])).rows[0].id;
    const taskId = (await db.query("insert into tasks (title, created_by) values ($1, $2) returning id", [title, a])).rows[0].id;

    // Member A opens the task and posts a comment.
    await page.goto(`/my-tasks/${taskId}`);
    await page.getByLabel("Add a comment").fill(body);
    await page.getByRole("button", { name: "Post comment" }).click();
    const thread = page.getByRole("region", { name: "Comments" });
    await expect(thread.getByText(body)).toBeVisible({ timeout: 20_000 });
    await expect(thread.getByText(nameA)).toBeVisible();
    await expect(page.getByLabel("Add a comment")).toHaveValue("");
    const saved = (await db.query("select author_id from task_comments where task_id=$1", [taskId])).rows;
    expect(saved).toHaveLength(1);
    expect(saved[0].author_id).toBe(a);

    // Second comment: newest last.
    const body2 = `Second comment ${stamp}`;
    await page.getByLabel("Add a comment").fill(body2);
    await page.getByRole("button", { name: "Post comment" }).click();
    await expect(thread.getByText(body2)).toBeVisible({ timeout: 20_000 });
    await expect(thread.getByRole("listitem")).toHaveCount(2);
    await expect(thread.getByRole("listitem").last()).toContainText(body2);

    // Member B (separate browser context) opens the same task by URL and sees A's comments and name.
    const pageB = await ctxB.newPage();
    await signUp(pageB, emailB);
    await pageB.goto(`/my-tasks/${taskId}`);
    const threadB = pageB.getByRole("region", { name: "Comments" });
    await expect(threadB.getByText(body)).toBeVisible({ timeout: 20_000 });
    await expect(threadB.getByText(nameA).first()).toBeVisible();
  } finally {
    await ctxB.close();
    const t = await db.query("select id from tasks where title=$1", [title]);
    for (const r of t.rows) await db.query("delete from task_comments where task_id=$1", [r.id]);
    await db.query("delete from tasks where title=$1", [title]);
    await db.end();
  }
});
