import { test, expect } from "@playwright/test";

// The authenticated app shell is built in a later task, so these assert that a Supabase
// SESSION is established (left /signup, auth cookie set), not that a specific page renders.
async function hasSessionCookie(page: import("@playwright/test").Page) {
  const cookies = await page.context().cookies();
  return cookies.some((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name));
}

test("@utahreia.org user signs up and gets an authenticated session", async ({ page }) => {
  const email = `e2e-${Date.now()}@utahreia.org`;
  await page.goto("/signup");
  await page.getByPlaceholder("Full name").fill("E2E Person");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder(/Password/).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).not.toHaveURL(/\/signup/);
  await expect.poll(() => hasSessionCookie(page)).toBe(true);
});

test("outside email is rejected and no session is created", async ({ page }) => {
  await page.goto("/signup");
  await page.getByPlaceholder("Email").fill(`outsider-${Date.now()}@gmail.com`);
  await page.getByPlaceholder(/Password/).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/signup/);
  expect(await hasSessionCookie(page)).toBe(false);
});

test("existing user can log in", async ({ page }) => {
  const email = `e2e-login-${Date.now()}@utahreia.org`;
  await page.goto("/signup");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder(/Password/).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect.poll(() => hasSessionCookie(page)).toBe(true);
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await expect.poll(() => hasSessionCookie(page)).toBe(true);
});
