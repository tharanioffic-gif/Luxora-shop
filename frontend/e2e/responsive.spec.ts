import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const PUBLIC = ["/", "/shop", "/product/aurelia-ivory-silk-gown", "/drops", "/stylist", "/outfit-builder", "/community", "/about", "/shipping-returns", "/login", "/register"];
const PRIVATE = ["/account?tab=details", "/orders", "/loyalty", "/wishlist", "/quiz", "/try-on"];

for (const width of [360, 820, 1280]) {
  test(`no page scrolls sideways or logs an error at ${width}px`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 800 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const visit = async (path: string) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
    };
    for (const path of PUBLIC) await visit(path);
    await signIn(page, "ananya@luxora.fashion");
    for (const path of PRIVATE) await visit(path);
    expect(errors).toEqual([]);
  });
}

test("the phone menu and bottom bar reach every part of the shop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: /menu/i }).click();
  await page.getByRole("link", { name: "Outfit builder" }).first().click();
  await expect(page.getByRole("heading", { name: "Outfit builder" })).toBeVisible();
  await page.getByRole("link", { name: "Shop", exact: true }).click();
  await expect(page).toHaveURL(/\/shop/);
});
