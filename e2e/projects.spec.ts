import { test, expect } from "@playwright/test";
import { loadEnv } from "vite";
import { Client } from "pg";

// Same approach as task-crud.spec.ts: fresh user via the UI, read/clean up via TEST_DATABASE_URL.
const env = loadEnv("test", process.cwd(), "");
const dbUrl = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;

test("create a project, add a task, see it on the board, move it, and find it in My Tasks", async ({ page }) => {
  test.setTimeout(90_000);
  if (!dbUrl) throw new Error("TEST_DATABASE_URL missing (set in .env.local)");
  const stamp = Date.now();
  const email = `e2e-proj-${stamp}@utahreia.org`;
  const projectName = `Proj-${stamp}`;
  const title = `ProjTask-${stamp}`;
  const db = new Client({ connectionString: dbUrl });
  await db.connect();
  try {
    await page.goto("/signup");
    await page.getByPlaceholder("Email").fill(email);
    await page.getByPlaceholder(/Password/).fill("correct-horse-battery");
    await page.getByRole("button", { name: "Sign up" }).click();
    await expect(page).not.toHaveURL(/\/signup/, { timeout: 20_000 });
    const me = (await db.query("select id from profiles where email=$1", [email])).rows[0].id;

    // Create a project through the UI.
    await page.goto("/projects");
    await page.getByLabel("Project name").fill(projectName);
    await page.getByRole("button", { name: "Create project" }).click();
    await page.getByRole("link", { name: projectName }).click();
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+/, { timeout: 20_000 });
    const proj = (await db.query("select id, owner_id from projects where name=$1", [projectName])).rows[0];
    expect(proj.owner_id).toBe(me);

    // Add a task in this project (assigned to self); List view is the default.
    await page.getByLabel("New task title").fill(title);
    await page.getByRole("button", { name: "Add task" }).click();
    await expect(page.getByRole("link", { name: title })).toBeVisible({ timeout: 20_000 });
    const task = (await db.query("select id, assignee_id, project_id from tasks where title=$1", [title])).rows[0];
    expect(task.assignee_id).toBe(me);
    expect(task.project_id).toBe(proj.id);

    // Board view: columns in order, task in To Do.
    await page.getByRole("link", { name: "Board" }).click();
    await expect(page).toHaveURL(/view=board/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["To Do", "In Progress", "Done"]);
    const todo = page.getByRole("region", { name: "To Do" });
    const inProgress = page.getByRole("region", { name: "In Progress" });
    await expect(todo.getByText(title)).toBeVisible();

    // Move to In Progress and persist.
    await todo.getByLabel(`Move ${title}`).selectOption("in_progress");
    await expect(inProgress.getByText(title)).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await expect(page.getByRole("region", { name: "In Progress" }).getByText(title)).toBeVisible();
    expect((await db.query("select status from tasks where id=$1", [task.id])).rows[0].status).toBe("in_progress");

    // Also in My Tasks (assigned to me, not done).
    await page.goto("/my-tasks");
    await expect(page.getByRole("link", { name: title })).toBeVisible();
  } finally {
    await db.query("delete from tasks where title=$1", [title]);
    await db.query("delete from projects where name=$1", [projectName]);
    await db.end();
  }
});
