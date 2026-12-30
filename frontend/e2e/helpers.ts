import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const PASSWORD = "LuxoraClient@2026";
export const ADMIN = { email: "admin@luxora.fashion", password: "LuxoraAdmin@2026!" };

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input[type=password]").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/login/);
}

export async function signInAdmin(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.locator("input[type=password]").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
}

/** A new customer, made through the API, for tests that are not about registering. */
export async function newCustomer(request: APIRequestContext, name = "Test Customer") {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const res = await request.post("/api/v1/auth/register", { data: { email, password: PASSWORD, full_name: name } });
  expect(res.ok()).toBeTruthy();
  return email;
}

export async function fillAddress(page: Page, line1 = "14 Carter Road") {
  await page.getByLabel("Full name").fill("Test Customer");
  await page.getByLabel("Phone").fill("+91 98200 11111");
  await page.getByLabel("Address", { exact: true }).fill(line1);
  await page.getByLabel("City").fill("Mumbai");
  await page.getByLabel("State").fill("Maharashtra");
  await page.getByLabel("PIN code").fill("400050");
  await page.getByRole("button", { name: "Save address" }).click();
}
