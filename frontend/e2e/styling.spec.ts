import { expect, test } from "@playwright/test";
import { newCustomer, signIn } from "./helpers";

test("the stylist suggests real pieces within the budget, and links to them", async ({ page }) => {
  await page.goto("/stylist");
  await page.getByLabel("Your question").fill("Suggest a classy office outfit under ₹2000");
  await page.getByRole("button", { name: "Send" }).click();
  const reply = page.getByTestId("stylist-reply");
  await expect(reply).toBeVisible();
  const total = Number((await reply.getByText(/The whole outfit is/).innerText()).replace(/\D/g, ""));
  expect(total).toBeGreaterThan(0);
  expect(total).toBeLessThanOrEqual(2000);
  await reply.locator('a[href^="/product/"]').first().click();
  await expect(page.getByRole("button", { name: "Add to bag", exact: true })).toBeVisible();
});

test("an outfit can be built, added to the bag, saved and shared", async ({ page, request, browser }) => {
  await signIn(page, await newCustomer(request));
  await page.goto("/outfit-builder");
  await page.getByRole("button", { name: /Atelier Poplin Shirt/ }).click();
  await page.getByRole("button", { name: "Bottom", exact: true }).click();
  await page.getByRole("button", { name: /Pleated Wide-Leg Trousers/ }).click();
  await expect(page.getByTestId("outfit-total")).toHaveText("₹5,440");

  await page.getByRole("button", { name: "Add all to bag" }).click();
  await expect(page.getByText("Choose a size for each piece first.")).toBeVisible();
  for (const name of ["Atelier Poplin Shirt", "Pleated Wide-Leg Trousers"]) await page.getByLabel(`Size of ${name}`).selectOption("M");
  await page.getByRole("button", { name: "Add all to bag" }).click();
  await expect(page.getByRole("link", { name: /bag.*2|2.*bag/i }).first()).toBeVisible();

  await page.getByRole("button", { name: "Save and share" }).click();
  await page.getByLabel("Name").fill("Monday");
  const saved = page.waitForResponse((r) => r.url().endsWith("/ai/outfits") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Save outfit" }).click();
  const { share_token } = await (await saved).json();
  await expect(page.getByRole("button", { name: "Share the link" })).toBeVisible();

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/look/${share_token}`);
  await expect(guest.getByRole("heading", { name: "Monday" })).toBeVisible();
  await expect(guest.getByTestId("product-card")).toHaveCount(2);

  // A dress takes the place of the top and trousers.
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Dress", exact: true }).click();
  await page.getByTestId("rail-item").first().click();
  await expect(page.getByLabel(/^Size of/)).toHaveCount(1);
});

test("the style quiz makes a profile and can be taken again", async ({ page, request }) => {
  await signIn(page, await newCustomer(request));
  await page.goto("/quiz");
  await page.getByRole("button", { name: /^Minimalist/ }).click();
  await expect(page.getByText("2 of 6")).toBeVisible();
  await page.getByRole("button", { name: "Ivory" }).click();
  await page.getByRole("button", { name: "Black" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Office" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "₹2,500 to ₹6,000" }).click();
  await page.getByRole("button", { name: /^Relaxed/ }).click();
  await page.getByRole("button", { name: /^Formal/ }).click();
  await page.getByRole("button", { name: "See my style" }).click();
  await expect(page.getByRole("heading", { name: "Minimalist, with a note of formal" })).toBeVisible();
  await expect(page.getByTestId("product-card").first()).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Take it again" }).click();
  await expect(page.getByText("1 of 6")).toBeVisible();
});

test("the size finder suggests a size and explains it", async ({ page }) => {
  await page.goto("/product/aurelia-ivory-silk-gown");
  await page.getByRole("button", { name: "Find my size" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Height/).fill("165");
  await dialog.getByLabel(/^Weight/).fill("58");
  await dialog.getByRole("button", { name: /size/i }).last().click();
  await expect(dialog.getByTestId("recommended-size")).toHaveText(/^(XS|S|M|L|XL)$/);
});

test("virtual try-on says plainly that it is not set up", async ({ page }) => {
  await signIn(page, "meera@luxora.fashion");
  await page.goto("/try-on");
  await expect(page.getByRole("heading", { name: "Try-on is not switched on yet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Make the preview" })).toHaveCount(0);
});
