import { test, expect } from "@playwright/test";
import { loadEnv } from "vite";
import { Client } from "pg";

// Same approach as my-tasks.spec.ts: sign up a fresh user via the UI, read/clean up via TEST_DATABASE_URL.
const env = loadEnv("test", process.cwd(), "");
const dbUrl = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

test("create, re-prioritise, complete and archive a task through the UI", async ({ page }) => {
  test.setTimeout(90_000); // long multi-step flow plus dev-server cold compiles
  if (!dbUrl) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
  const stamp = Date.now();
  const email = `e2e-crud-${stamp}@utahreia.org`;
  const title = `Crud-${stamp}`;
  const db = new Client({ connectionString: dbUrl });
  await db.connect();
  try {
    await page.goto("/signup");
    await page.getByPlaceholder("Email").fill(email);
    await page.getByPlaceholder(/Password/).fill("correct-horse-battery");
    await page.getByRole("button", { name: "Sign up" }).click();
    await expect(page).not.toHaveURL(/\/signup/, { timeout: 20_000 });
    const me = (await db.query("select id from profiles where email=$1", [email])).rows[0].id;

    // Create, assigned to self, high priority.
    await page.goto("/my-tasks");
    await page.getByRole("link", { name: "New task" }).click();
    await expect(page).toHaveURL(/\/my-tasks\/new/, { timeout: 20_000 });
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Assignee").selectOption(me);
    await page.getByLabel("Priority").selectOption("high");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/my-tasks$/, { timeout: 20_000 });
    const high = page.getByRole("region", { name: "High priority" });
    const low = page.getByRole("region", { name: "Low priority" });
    await expect(high.getByText(title)).toBeVisible();

    const row = (await db.query("select id, created_by from tasks where title=$1", [title])).rows[0];
    expect(row.created_by).toBe(me);

    // Edit priority High -> Low.
    await page.goto("/my-tasks");
    await page.getByRole("link", { name: title }).click();
    await expect(page).toHaveURL(new RegExp(`/my-tasks/${row.id}`), { timeout: 20_000 });
    await page.getByLabel("Priority").selectOption("low");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/my-tasks$/, { timeout: 20_000 });
    await expect(low.getByText(title)).toBeVisible();
    await expect(high.getByText(title)).toHaveCount(0);

    // Mark done: leaves the active list, completed_at set.
    await page.goto("/my-tasks");
    await page.getByRole("link", { name: title }).click();
    await expect(page).toHaveURL(new RegExp(`/my-tasks/${row.id}`), { timeout: 20_000 });
    await page.getByRole("button", { name: "Mark done" }).click();
    await expect(page).toHaveURL(/\/my-tasks$/, { timeout: 20_000 });
    await expect(page.getByText(title)).toHaveCount(0);
    const done = (await db.query("select status, completed_at from tasks where id=$1", [row.id])).rows[0];
    expect(done.status).toBe("done");
    expect(done.completed_at).not.toBeNull();

    // Moving out of done clears completed_at (edit page reached by URL: done tasks are off the list).
    await page.goto(`/my-tasks/${row.id}`);
    await page.getByLabel("Status").selectOption("in_progress");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/my-tasks$/, { timeout: 20_000 });
    const reopened = (await db.query("select status, completed_at from tasks where id=$1", [row.id])).rows[0];
    expect(reopened.status).toBe("in_progress");
    expect(reopened.completed_at).toBeNull();

    // Archive: row kept (deactivate, not delete) but hidden.
    await page.goto("/my-tasks");
    await page.getByRole("link", { name: title }).click();
    await page.getByRole("button", { name: "Archive" }).click();
    await expect(page).toHaveURL(/\/my-tasks$/, { timeout: 20_000 });
    await expect(page.getByText(title)).toHaveCount(0);
    const arch = (await db.query("select archived from tasks where id=$1", [row.id])).rows[0];
    expect(arch.archived).toBe(true);
  } finally {
    await db.query("delete from tasks where title=$1", [title]);
    await db.end();
  }
});
