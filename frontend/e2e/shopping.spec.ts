import { expect, test } from "@playwright/test";
import { fillAddress, newCustomer, PASSWORD, signIn, signInAdmin } from "./helpers";

test("a new customer finds a piece, orders it, receives it, and reviews and returns it", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const email = `shopper-${Date.now()}@example.com`;

  await test.step("register", async () => {
    await page.goto("/register");
    await page.getByLabel("Full name").fill("Leela Menon");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input[type=password]").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).not.toHaveURL(/register/);
  });

  await test.step("search and filter", async () => {
    await page.goto("/shop?q=shirt");
    await expect(page.getByTestId("product-card").first()).toBeVisible();
    await page.getByTestId("product-card").getByRole("link", { name: "Atelier Poplin Shirt" }).click();
    await expect(page.getByRole("heading", { name: "Atelier Poplin Shirt", level: 1 })).toBeVisible();
  });

  await test.step("a size is needed before adding", async () => {
    await page.getByRole("button", { name: "Add to bag", exact: true }).click();
    await expect(page.getByText("Choose a size first.").first()).toBeVisible();
    await page.getByRole("button", { name: "Size M", exact: true }).click();
    await page.getByRole("button", { name: "Add to bag", exact: true }).click();
  });

  await test.step("bag: quantity and coupon", async () => {
    await expect(page.getByRole("link", { name: /bag.*1|1.*bag/i }).first()).toBeVisible();
    await page.goto("/cart");
    await expect(page.getByTestId("cart-item")).toHaveCount(1);
    await page.getByRole("button", { name: "One more Atelier Poplin Shirt" }).click();
    await expect(page.getByLabel("Quantity")).toHaveText("2");
    // 2 x 1,650, 5% GST on pieces up to 2,500, delivery free above 2,999
    await expect(page.getByTestId("total")).toHaveText("₹3,465");
    await page.getByLabel("Coupon code").fill("nonsense");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByLabel("Coupon code").fill("LUXORA15");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByText("Coupon LUXORA15")).toBeVisible();
    // 3,300 less 495 is 2,805, plus GST 140.25. Free delivery is judged on the pieces before the coupon.
    await expect(page.getByTestId("total")).toHaveText("₹2,945.25");
  });

  await test.step("check out with cash on delivery", async () => {
    await page.getByRole("link", { name: /check ?out/i }).click();
    await fillAddress(page);
    await expect(page.getByText("14 Carter Road")).toBeVisible();
    await expect(page.getByRole("radio", { name: /Pay online/ })).toBeDisabled();
    await expect(page.getByTestId("total")).toHaveText("₹2,945.25");
    await page.getByRole("button", { name: "Place order" }).click();
    await expect(page.getByRole("heading", { name: /Thank you/ })).toBeVisible();
  });

  let orderNumber = "";
  await test.step("the order can be followed, and the bag is empty", async () => {
    orderNumber = (await page.getByText(/LUX-[A-Z0-9-]+/).first().innerText()).match(/LUX-[A-Z0-9-]+/)![0];
    await page.getByRole("link", { name: /order/i }).and(page.locator(".btn-luxury")).click();
    await expect(page.getByTestId("timeline")).toBeVisible();
    const invoice = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download invoice" }).click();
    expect((await invoice).suggestedFilename()).toContain(orderNumber);
    await page.goto("/cart");
    await expect(page.getByRole("heading", { name: "Your bag is empty" })).toBeVisible();
  });

  const admin = await (await browser.newContext()).newPage();
  await test.step("staff ship and deliver it", async () => {
    await signInAdmin(admin);
    await admin.goto("/admin/orders");
    await admin.getByLabel("Order number, name or email").fill(orderNumber);
    await expect(admin.getByRole("row")).toHaveCount(2);
    await admin.getByRole("button", { name: orderNumber }).click();
    await admin.getByLabel("Move to").selectOption("shipped");
    await admin.getByLabel("Tracking number").fill("TRK-778");
    await admin.getByRole("button", { name: "Update and tell the customer" }).click();
    await expect(admin.getByRole("option", { name: "Delivered" }).last()).toBeAttached();
    await admin.getByLabel("Move to").selectOption("delivered");
    await admin.getByRole("button", { name: "Update and tell the customer" }).click();
    await expect(admin.getByLabel("Move to")).toHaveCount(0);
  });

  await test.step("the customer sees tracking, writes a review and asks for a return", async () => {
    await page.goto("/orders");
    await page.getByRole("link", { name: new RegExp(orderNumber) }).click();
    await expect(page.getByRole("heading", { name: "Delivered", level: 1 })).toBeVisible();
    await expect(page.getByText("TRK-778")).toBeVisible();
    const orderUrl = page.url();

    await page.getByRole("link", { name: "Review it" }).click();
    await page.getByRole("button", { name: "Write a review" }).click();
    await page.getByRole("dialog").getByRole("radio").nth(3).check({ force: true });
    await page.getByLabel("Your review").fill("Crisp, and it holds its shape after washing.");
    await page.getByRole("dialog").locator("button.btn-luxury").click();
    await expect(page.getByText("Crisp, and it holds its shape after washing.")).toBeVisible();

    await page.goto(orderUrl);
    await page.getByRole("button", { name: "Return or exchange" }).click();
    await page.getByRole("dialog").locator("button.btn-luxury").click();
    await expect(page.getByRole("heading", { name: "Return requested", level: 1 })).toBeVisible();
  });

  await test.step("staff complete the return and pay the refund", async () => {
    await admin.goto("/admin/returns");
    for (const label of ["Approve", "Mark as collected", "Refund and restock"]) {
      await admin.getByRole("row").filter({ hasText: orderNumber }).getByRole("button", { name: label }).click();
      await admin.getByRole("dialog").getByRole("button", { name: label }).click();
      await expect(admin.getByRole("dialog")).toHaveCount(0);
    }
    await admin.getByRole("row").filter({ hasText: orderNumber }).getByRole("button", { name: "I have paid this" }).click();
    await expect(admin.getByRole("row").filter({ hasText: orderNumber }).filter({ hasText: "Processed" })).toBeVisible();
  });
});

test("a guest's choice is kept while they sign in", async ({ page, request }) => {
  const email = await newCustomer(request);
  await page.goto("/product/tortoiseshell-sunglasses");
  await page.getByRole("button", { name: "Add to bag", exact: true }).click();
  await expect(page).toHaveURL(/login/);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/login/);
  await expect(async () => {
    await page.goto("/cart");
    await expect(page.getByTestId("cart-item")).toContainText("Tortoiseshell Sunglasses", { timeout: 3000 });
  }).toPass();
});

test("an address added at checkout is the one the order goes to", async ({ page }) => {
  await signIn(page, "tara@luxora.fashion");
  await page.goto("/product/tortoiseshell-sunglasses");
  await page.getByRole("button", { name: "Buy now" }).click();
  await expect(page).toHaveURL(/checkout/);
  await page.getByRole("button", { name: "Use another address" }).click();
  await fillAddress(page, "9 New House Lane");
  await expect(page.getByRole("radio", { name: /9 New House Lane/ })).toBeChecked();
  await page.getByRole("button", { name: "Place order" }).click();
  await page.locator("a.btn-luxury").click();
  await expect(page.getByText("9 New House Lane")).toBeVisible();
});

test("private pages ask you to sign in", async ({ page }) => {
  for (const path of ["/orders", "/account", "/checkout", "/wishlist"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login/);
  }
  await page.goto("/admin/orders");
  await expect(page).toHaveURL(/\/admin\/login/);
});
