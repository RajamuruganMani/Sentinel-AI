import { test, expect } from "@playwright/test";

test("login and incident workflow use the local UI", async ({ page }) => {
  await page.route("**/api/v1/auth/me", async (route) =>
    route.fulfill({ json: {
      id: "00000000-0000-0000-0000-000000000001",
      email: "developer@example.test",
      display_name: "Local Developer",
      role: "DEVELOPER",
      is_active: true,
      created_at: "2026-12-30T00:00:00Z",
      last_login_at: "2026-12-30T00:00:00Z",
    } }),
  );
  await page.route("**/api/v1/auth/login", async (route) =>
    route.fulfill({ json: {
      user: {
        id: "00000000-0000-0000-0000-000000000001",
        email: "developer@example.test",
        display_name: "Local Developer",
        role: "DEVELOPER",
        is_active: true,
        created_at: "2026-12-30T00:00:00Z",
        last_login_at: "2026-12-30T00:00:00Z",
      },
    } }),
  );
  await page.route("**/api/v1/services", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/logs*", (route) => route.fulfill({ json: { items: [], next_cursor: null } }));
  await page.route("**/api/v1/incidents*", (route) => route.fulfill({ json: { items: [], next_cursor: null } }));

  await page.goto("/login");
  await page.getByLabel("Email").fill("developer@example.test");
  await page.locator("#password").fill("test-password");
  await page.locator("#password").press("Enter");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
});

for (const viewport of [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "laptop", width: 1366, height: 768 },
  { name: "desktop", width: 1920, height: 1080 },
]) {
  test(`responsive shell has no page overflow at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: {
      id: "00000000-0000-0000-0000-000000000001",
      email: "viewer@example.test",
      display_name: "Local Viewer",
      role: "VIEWER",
      is_active: true,
      created_at: "2026-12-30T00:00:00Z",
      last_login_at: null,
    } }));
    await page.route("**/api/v1/services", (route) => route.fulfill({ json: [] }));
    await page.route("**/api/v1/incidents*", (route) => route.fulfill({ json: { items: [], next_cursor: null } }));
    await page.route("**/api/v1/logs*", (route) => route.fulfill({ json: { items: [], next_cursor: null } }));

    await page.goto("/incidents");
    await expect(page.getByRole("heading", { name: "Incidents" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);

    if (viewport.width < 640) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await expect(page.getByRole("link", { name: "Logs" })).toBeVisible();
      await page.getByRole("link", { name: "Logs" }).click();
      await expect(page.getByRole("heading", { name: "Logs" })).toBeVisible();
    }
  });
}

test("protected routes redirect unauthenticated direct navigation", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({
    status: 401,
    json: { error: { code: "UNAUTHORIZED", message: "Authentication required.", request_id: "test", details: {} } },
  }));
  await page.route("**/api/v1/auth/refresh", (route) => route.fulfill({
    status: 401,
    json: { error: { code: "UNAUTHORIZED", message: "Session expired.", request_id: "test", details: {} } },
  }));

  for (const route of ["/", "/incidents", "/incident?id=00000000-0000-0000-0000-000000000001", "/logs", "/services", "/settings"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login$/);
  }
});
