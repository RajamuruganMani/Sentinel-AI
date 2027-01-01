import { test, expect } from "@playwright/test";

test.describe("isolated live test database", () => {
  test.skip(process.env.PLAYWRIGHT_LIVE !== "true", "Live mode is opt-in and requires sentinel_test.");

  test("login, overview and logout against the disposable database", async ({ page }) => {
    const email = process.env.PLAYWRIGHT_TEST_EMAIL;
    const password = process.env.PLAYWRIGHT_TEST_PASSWORD;
    test.skip(!email || !password, "Disposable test account credentials are required.");

    await page.goto("/login");
    await page.getByLabel("Email").fill(email!);
    await page.locator("#password").fill(password!);
    await page.locator("#password").press("Enter");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();

    await page.goto("/incidents");
    await page.getByRole("button", { name: "Create incident" }).click();
    await page.getByLabel("Title").fill("E2E synthetic incident");
    await page.getByLabel("Window start").fill("2026-12-30T10:00");
    await page.getByLabel("Window end").fill("2026-12-30T10:10");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText("E2E synthetic incident").first()).toBeVisible();

    await page.goto("/logs");
    await page.getByRole("button", { name: "Import logs" }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: "e2e-events.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("INFO synthetic browser integration event"),
    });
    await page.getByLabel("Target service").selectOption({ label: "E2E Order Service (e2e-order-service)" });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByText(/Successful import|Partial import|Duplicate-only import|Processing completed|Ingestion failed/)).toBeVisible();
    await expect(page.getByText("Accepted")).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
  });
});
