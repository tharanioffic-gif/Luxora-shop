import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { newCustomer, signIn, signInAdmin } from "./helpers";

const PHOTO = fileURLToPath(new URL("../public/images/women-editorial.webp", import.meta.url));

test("customers cannot open the admin area", async ({ page }) => {
  await signIn(page, "rohan@luxora.fashion");
  await page.goto("/admin/overview");
  await expect(page.getByRole("heading", { name: "Overview" })).toHaveCount(0);
  await expect(page).not.toHaveURL(/overview/);
});

test("every admin screen loads real data", async ({ page }) => {
  await signInAdmin(page);
  await expect(page.getByTestId("revenue")).toHaveText(/^₹[1-9]/);
  const failed: string[] = [];
  page.on("response", (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`));
  page.on("pageerror", (e) => failed.push(e.message));
  for (const name of ["Orders", "Returns and refunds", "Products and stock", "Categories and collections", "Customers", "Coupons and newsletter", "Analytics", "Moderation", "Audit log"]) {
    await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByRole("status", { name: "Loading" })).toHaveCount(0);
  }
  await page.goto("/admin/analytics");
  for (const period of ["Daily", "Weekly", "Annual"]) {
    await page.getByRole("button", { name: period }).click();
    await expect(page.getByRole("button", { name: period })).toHaveAttribute("aria-pressed", "true");
  }
  const csv = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export products as CSV" }).click();
  expect((await csv).suggestedFilename()).toBe("luxora-products.csv");
  expect(failed).toEqual([]);
});

test("staff add a product with a photo and a coupon, and shoppers can use both", async ({ page, request, browser }) => {
  const id = Date.now().toString().slice(-6);
  await signInAdmin(page);
  await page.goto("/admin/products");
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByLabel("Name", { exact: true }).fill(`Test Waistcoat ${id}`);
  await page.getByLabel("SKU").fill(`TEST-${id}`);
  await page.getByLabel("Description", { exact: true }).fill("A waistcoat that exists to be tested.");
  await page.getByLabel("Price (₹)", { exact: true }).fill("2000");
  await page.getByLabel("Category").selectOption({ label: "Tops" });
  await page.setInputFiles('input[type="file"]', PHOTO);
  await expect(page.getByRole("button", { name: "Remove photo" })).toBeVisible();
  await page.getByLabel("Colour", { exact: true }).last().fill("Black");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Size", exact: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Save product" }).click();
  await page.getByLabel("Search name or SKU").fill(`TEST-${id}`);
  await expect(page.getByRole("row").filter({ hasText: `Test Waistcoat ${id}` })).toContainText("30");

  // Saving again without changes must keep the same variants and stock.
  await page.getByRole("row").filter({ hasText: `Test Waistcoat ${id}` }).getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Save product" }).click();
  await page.getByLabel("Search name or SKU").fill(`TEST-${id}`);
  await expect(page.getByRole("row").filter({ hasText: `Test Waistcoat ${id}` })).toContainText("30");

  await page.goto("/admin/marketing");
  await page.getByRole("button", { name: "Add coupon" }).click();
  await page.getByLabel("Code").fill(`half${id}`);
  await page.getByLabel("Percent", { exact: true }).fill("50");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: `HALF${id}` })).toContainText("Active");

  const shopper = await (await browser.newContext()).newPage();
  await signIn(shopper, await newCustomer(request));
  await shopper.goto(`/shop?q=Test Waistcoat ${id}`);
  await shopper.getByTestId("product-card").getByRole("link", { name: `Test Waistcoat ${id}` }).click();
  await shopper.getByRole("button", { name: "Size S", exact: true }).click();
  await shopper.getByRole("button", { name: "Add to bag", exact: true }).click();
  await expect(shopper.getByRole("link", { name: /bag.*1|1.*bag/i }).first()).toBeVisible();
  await shopper.goto("/cart");
  await shopper.getByLabel("Coupon code").fill(`HALF${id}`);
  await shopper.getByRole("button", { name: "Apply" }).click();
  // 1,000 after the coupon, 5% GST, 149 delivery
  await expect(shopper.getByTestId("total")).toHaveText("₹1,199");
});

test("a community post is shared, reported and removed", async ({ page, request, browser }) => {
  const caption = `Sunday look ${Date.now()}`;
  await signIn(page, await newCustomer(request, "Poster Person"));
  await page.goto("/community");
  await page.getByRole("button", { name: "Share a look" }).click();
  await page.setInputFiles('[role="dialog"] input[type="file"]', PHOTO);
  await expect(page.getByAltText("Your look")).toBeVisible();
  await page.getByLabel("Caption").fill(caption);
  await page.getByLabel(/Pieces you are wearing/).selectOption({ label: "Sovereign Wool Blazer" });
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByTestId("post").filter({ hasText: caption })).toContainText("Sovereign Wool Blazer");

  const other = await (await browser.newContext()).newPage();
  await signIn(other, await newCustomer(request, "Other Person"));
  await other.goto("/community");
  const post = other.getByTestId("post").filter({ hasText: caption });
  await post.getByRole("button", { name: "Like" }).click();
  await expect(post.getByRole("button", { name: "Unlike" })).toContainText("1");
  await post.getByRole("button", { name: "0 comments" }).click();
  await post.getByLabel("Add a comment").fill("Lovely proportions.");
  await post.getByRole("button", { name: "Send" }).click();
  await expect(post.getByText("Lovely proportions.")).toBeVisible();
  await post.getByRole("button", { name: "Report this look" }).click();
  await other.getByRole("button", { name: "Send report" }).click();
  await expect(other.getByRole("dialog")).toHaveCount(0);

  const admin = await (await browser.newContext()).newPage();
  await signInAdmin(admin);
  await admin.goto("/admin/moderation");
  const row = admin.getByRole("row").filter({ hasText: caption });
  await expect(row).toContainText("Reported");
  await row.getByRole("button", { name: "Hide" }).click();
  await expect(row).toContainText("Removed");
  await other.goto("/community");
  await expect(other.getByTestId("post").first()).toBeVisible();
  await expect(other.getByText(caption)).toHaveCount(0);
});
