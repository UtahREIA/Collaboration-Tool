import { test, expect } from "@playwright/test";

test("logged-out visit to /my-tasks redirects to /login", async ({ page }) => {
  await page.goto("/my-tasks");
  await expect(page).toHaveURL(/\/login/);
});

test("after login /my-tasks is reachable inside the app shell, and sign-out re-protects it", async ({ page }) => {
  const email = `e2e-guard-${Date.now()}@utahreia.org`;
  await page.goto("/signup");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder(/Password/).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).not.toHaveURL(/\/signup/, { timeout: 20_000 }); // dev server cold-compiles on first hit

  await page.goto("/my-tasks");
  await expect(page).toHaveURL(/\/my-tasks/);
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link", { name: "My Tasks" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Projects" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/my-tasks");
  await expect(page).toHaveURL(/\/login/);
});

test("logged-out visit to a path ending in an image extension letters (no dot) is still guarded", async ({ page }) => {
  await page.goto("/projects/foopng");
  await expect(page).toHaveURL(/\/login/);
});
