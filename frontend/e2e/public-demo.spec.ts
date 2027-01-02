import { test, expect, type Page } from "@playwright/test";

async function expectNoPageOverflow(page: Page) {
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/Sentinel-AI/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test("credential-free entry and base path are isolated from the backend", async ({ page }) => {
  const externalRequests: string[] = [];
  const realApiRequests: string[] = [];
  const browserErrors: string[] = [];
  const failedRequests: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  page.on("requestfailed", (request) => failedRequests.push(`${request.url()}: ${request.failure()?.errorText}`));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname !== "127.0.0.1") externalRequests.push(request.url());
    if (url.pathname.includes("/api/v1/") || url.hostname === "localhost") {
      realApiRequests.push(request.url());
    }
  });

  await expect(page.getByText("Interactive demo — synthetic data; no live AI or external actions")).toBeVisible();
  await page.getByRole("link", { name: "Launch demo" }).click();
  await expect(page).toHaveURL(/\/Sentinel-AI\/overview\/?$/);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.getByText("Demo · Synthetic")).toBeVisible();
  await expect(page.locator("header").getByText("Overview")).toBeVisible();
  await page.getByRole("link", { name: "Incidents" }).click();
  await expect(page).toHaveURL(/\/Sentinel-AI\/incidents\/$/);
  await expect(page.getByRole("heading", { name: "Incidents" })).toBeVisible();
  expect(browserErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
  expect(realApiRequests).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test("visible links, browser history and demo state work in one tab", async ({ page }) => {
  const clickSidebar = async (label: string, route: string, heading: string) => {
    await page.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(new RegExp(`/Sentinel-AI/${route}/$`));
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  };

  await page.getByRole("link", { name: "Launch demo" }).click();
  await expect(page.locator("header").getByText("Overview")).toBeVisible();
  await page.getByLabel("Demo role").selectOption("DEVELOPER");

  await clickSidebar("Incidents", "incidents", "Incidents");
  await clickSidebar("Logs", "logs", "Logs");
  await clickSidebar("Services", "services", "Services");
  await clickSidebar("Settings", "settings", "Settings");
  await expect(page.getByLabel("Demo role")).toHaveValue("DEVELOPER");

  await page.goBack();
  await expect(page).toHaveURL(/\/Sentinel-AI\/services\/$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/Sentinel-AI\/settings\/$/);
  await page.reload();
  await expect(page.getByLabel("Demo role")).toHaveValue("DEVELOPER");

  await page.getByRole("link", { name: "Overview" }).click();
  await page.getByRole("link", { name: "View all" }).click();
  await expect(page).toHaveURL(/\/Sentinel-AI\/incidents\/$/);
  await page.getByRole("link", { name: "Overview" }).click();
  await page.locator("section").filter({ hasText: "Recent imported logs" }).locator("details summary").first().click();
  await page.getByRole("link", { name: "Open full logs" }).first().click();
  await expect(page).toHaveURL(/\/Sentinel-AI\/logs\/$/);
});

test("repository link stays accessible in expanded, collapsed and mobile sidebars", async ({ page }) => {
  await page.getByRole("link", { name: "Launch demo" }).click();
  const repositoryLink = page.getByRole("link", { name: "View repository" });
  await expect(repositoryLink).toHaveAttribute("href", "https://github.com/RajamuruganMani/Sentinel-AI");
  await expect(repositoryLink).toHaveAttribute("target", "_blank");
  await expect(repositoryLink).toHaveAttribute("rel", "noopener noreferrer");
  await expect(repositoryLink).toBeVisible();

  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(repositoryLink).toBeVisible();
  await expect(repositoryLink.locator("span")).toHaveCount(0);
  await expect(repositoryLink).toHaveAttribute("aria-label", "View repository");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(repositoryLink).toBeVisible();
  await expect(repositoryLink).toContainText("View repository");
  await expectNoPageOverflow(page);
});

test("incident creation persists and lifecycle transition updates the detail", async ({ page }) => {
  await page.goto("/Sentinel-AI/overview/");
  await page.goto("/Sentinel-AI/incidents/");
  await page.getByRole("button", { name: "Create incident" }).click();
  await page.getByLabel("Title").fill("Synthetic browser incident");
  await page.getByLabel("Description").fill("Synthetic lifecycle regression fixture.");
  await page.getByLabel("Severity").selectOption("P2");
  await page.getByLabel("Window start").fill("2027-01-02T05:00");
  await page.getByLabel("Window end").fill("2027-01-02T06:00");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Synthetic browser incident").first()).toBeVisible();

  await page.reload();
  await expect(page.getByText("Synthetic browser incident").first()).toBeVisible();

  await page.getByRole("link", { name: "Synthetic browser incident" }).click();
  await expect(page).toHaveURL(/\/Sentinel-AI\/incident\/\?id=/);
  await page.getByLabel("Valid lifecycle transition").selectOption("INVESTIGATING");
  await expect(page.getByText("INVESTIGATING").first()).toBeVisible();
});

test("Viewer restrictions and role reset behave consistently", async ({ page }) => {
  await page.goto("/Sentinel-AI/overview/");
  await page.getByLabel("Demo role").selectOption("VIEWER");
  await page.goto("/Sentinel-AI/incidents/");
  await expect(page.getByRole("button", { name: "Create incident" })).toHaveCount(0);
  await page.goto("/Sentinel-AI/services/");
  await expect(page.getByRole("button", { name: "Add service" })).toHaveCount(0);

  await page.goto("/Sentinel-AI/settings/");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("main").getByRole("button", { name: "Reset demo" }).click();
  await page.reload();
  await expect(page.getByLabel("Demo role")).toHaveValue("ADMIN");
});

test("bundled imports preserve selections and count stable duplicate records", async ({ page }) => {
  await page.goto("/Sentinel-AI/logs/");
  await page.getByRole("button", { name: "Import logs" }).click();
  await page.getByLabel("Bundled synthetic fixture").selectOption("success-synthetic.jsonl");
  await page.getByLabel("Target service").selectOption("svc-order");
  await page.getByLabel("Import source").selectOption("upload");
  await page.getByLabel("Source timezone").fill("Asia/Kolkata");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Successful import", { exact: true }).last()).toBeVisible();
  let counts = page.locator("section[aria-live='polite'] dd");
  await expect(counts.nth(0)).toHaveText("10");
  await expect(counts.nth(1)).toHaveText("0");
  await expect(counts.nth(2)).toHaveText("0");

  await page.getByRole("button", { name: "Import another sample" }).click();
  await expect(page.getByLabel("Bundled synthetic fixture")).toHaveValue("success-synthetic.jsonl");
  await expect(page.getByLabel("Target service")).toHaveValue("svc-order");
  await expect(page.getByLabel("Import source")).toHaveValue("upload");
  await expect(page.getByLabel("Source timezone")).toHaveValue("Asia/Kolkata");
  await expect(page.getByRole("button", { name: "Import", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Duplicate-only import", { exact: true }).last()).toBeVisible();
  counts = page.locator("section[aria-live='polite'] dd");
  await expect(counts.nth(0)).toHaveText("0");
  await expect(counts.nth(1)).toHaveText("0");
  await expect(counts.nth(2)).toHaveText("10");

  await page.getByRole("button", { name: "Import another sample" }).click();
  await page.getByLabel("Bundled synthetic fixture").selectOption("partial-synthetic.jsonl");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Partial import", { exact: true })).toBeVisible();
  counts = page.locator("section[aria-live='polite'] dd");
  await expect(counts.nth(0)).toHaveText("7");
  await expect(counts.nth(1)).toHaveText("3");
  await expect(counts.nth(2)).toHaveText("0");

  await page.getByRole("button", { name: "Import another sample" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  counts = page.locator("section[aria-live='polite'] dd");
  await expect(counts.nth(0)).toHaveText("0");
  await expect(counts.nth(1)).toHaveText("3");
  await expect(counts.nth(2)).toHaveText("7");

  await page.getByRole("button", { name: "Import another sample" }).click();
  await page.getByLabel("Bundled synthetic fixture").selectOption("duplicate-synthetic.jsonl");
  await page.getByLabel("Target service").selectOption("svc-order");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Duplicate-only import", { exact: true }).last()).toBeVisible();
  counts = page.locator("section[aria-live='polite'] dd");
  await expect(counts.nth(2)).toHaveText("10");

  await page.getByRole("button", { name: "Import another sample" }).click();
  await page.getByLabel("Bundled synthetic fixture").selectOption("rejected-synthetic.jsonl");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Processing completed: all rows were rejected")).toBeVisible();
  counts = page.locator("section[aria-live='polite'] dd");
  await expect(counts.nth(0)).toHaveText("0");
  await expect(counts.nth(1)).toHaveText("6");
  await expect(page.getByText("Missing required logger.").first()).toBeVisible();
});

test("duplicate-only fixture matches seeded logs on its first post-reset import", async ({ page }) => {
  await page.getByRole("link", { name: "Launch demo" }).click();
  await page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("complementary").getByRole("button", { name: "Reset demo" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Demo reset." })).toBeVisible();

  await page.getByRole("link", { name: "Logs" }).click();
  await page.getByRole("button", { name: "Import logs" }).click();
  await page.getByLabel("Bundled synthetic fixture").selectOption("duplicate-synthetic.jsonl");
  await expect(page.getByLabel("Target service")).toHaveValue("svc-order");
  await expect(page.getByLabel("Import source")).toHaveValue("upload");
  await expect(page.getByLabel("Source timezone")).toHaveValue("UTC");
  const initialLogCount = await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem("sentinel-ai.demo-state.v1") ?? "{}");
    return stored.logs?.length;
  });

  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Duplicate-only import", { exact: true })).toBeVisible();
  const counts = page.locator("section[aria-live='polite'] dd");
  await expect(counts.nth(0)).toHaveText("0");
  await expect(counts.nth(1)).toHaveText("0");
  await expect(counts.nth(2)).toHaveText("10");
  const finalLogCount = await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem("sentinel-ai.demo-state.v1") ?? "{}");
    return stored.logs?.length;
  });
  expect(initialLogCount).toBe(70);
  expect(finalLogCount).toBe(initialLogCount);
});

async function createIncidentFromUi(page: Page, title: string) {
  await page.getByRole("link", { name: "Incidents" }).click();
  await page.getByRole("button", { name: "Create incident" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Window start").fill("2027-01-02T05:00");
  await page.getByLabel("Window end").fill("2027-01-02T06:00");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("link", { name: title })).toBeVisible();
}

test("sidebar reset immediately restores seed data, role and persisted state", async ({ page }) => {
  await page.getByRole("link", { name: "Launch demo" }).click();
  await createIncidentFromUi(page, "Reset regression incident");

  await page.getByRole("link", { name: "Services" }).click();
  await page.getByRole("button", { name: "Add service" }).click();
  await page.getByLabel("Name").fill("Reset regression service");
  await page.getByLabel("Slug").fill("reset-regression-service");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Reset regression service")).toBeVisible();

  await page.getByRole("link", { name: "Logs" }).click();
  await page.getByRole("button", { name: "Import logs" }).click();
  await page.getByLabel("Bundled synthetic fixture").selectOption("success-synthetic.jsonl");
  await page.getByLabel("Target service").selectOption("svc-order");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Successful import", { exact: true }).last()).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  await page.getByLabel("Demo role").selectOption("DEVELOPER");
  await page.getByRole("link", { name: "Overview" }).click();
  await page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("complementary").getByRole("button", { name: "Reset demo" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Demo reset." })).toBeVisible();
  await expect(page.getByLabel("Demo role")).toHaveValue("ADMIN");
  const serviceMetric = page.getByText("Registered services", { exact: true }).locator("..").locator("div").nth(1);
  const incidentMetric = page.getByText("Displayed incidents", { exact: true }).locator("..").locator("div").nth(1);
  await expect(serviceMetric).toHaveText("5");
  await expect(incidentMetric).toHaveText("10");

  await page.getByRole("link", { name: "Logs" }).click();
  await page.getByRole("button", { name: "Import logs" }).click();
  await page.getByLabel("Bundled synthetic fixture").selectOption("success-synthetic.jsonl");
  await page.getByLabel("Target service").selectOption("svc-order");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.locator("section[aria-live='polite'] dd").nth(0)).toHaveText("10");
  await page.reload();
  await expect(page.getByLabel("Demo role")).toHaveValue("ADMIN");
});

test("settings reset synchronizes the role and reports success immediately", async ({ page }) => {
  await page.getByRole("link", { name: "Launch demo" }).click();
  await page.getByLabel("Demo role").selectOption("VIEWER");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("main").getByRole("button", { name: "Reset demo" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Demo reset." })).toBeVisible();
  await expect(page.getByRole("main").getByText("ADMIN", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Demo role")).toHaveValue("ADMIN");
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByText("Displayed incidents", { exact: true }).locator("..").locator("div").nth(1)).toHaveText("10");
});

test("reset on a removed incident detail replaces stale content with not-found state", async ({ page }) => {
  await page.getByRole("link", { name: "Launch demo" }).click();
  await createIncidentFromUi(page, "Incident removed by reset");
  await page.getByRole("link", { name: "Incident removed by reset" }).click();
  await expect(page.getByRole("heading", { name: "Incident removed by reset" })).toBeVisible();
  await page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("complementary").getByRole("button", { name: "Reset demo" }).click();
  await expect(page.getByText("The simulated incident was not found.")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Demo reset." })).toBeVisible();
});

test("nested routes work directly and after refresh", async ({ page }) => {
  await page.goto("/Sentinel-AI/incidents/");
  await expect(page.getByRole("heading", { name: "Incidents" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Incidents" })).toBeVisible();

  await page.goto("/Sentinel-AI/incident/?id=inc-001");
  await expect(page.getByRole("heading", { name: "Payment request timeout spike" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Payment request timeout spike" })).toBeVisible();
});

for (const viewport of [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "laptop", width: 1366, height: 768 },
  { name: "desktop", width: 1920, height: 1080 },
]) {
  test(`responsive static demo has no page overflow at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/Sentinel-AI/overview/");
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expectNoPageOverflow(page);

    await page.goto("/Sentinel-AI/incidents/");
    await expect(page.getByRole("heading", { name: "Incidents" })).toBeVisible();
    await expectNoPageOverflow(page);

    await page.goto("/Sentinel-AI/logs/");
    await expect(page.getByRole("heading", { name: "Logs" })).toBeVisible();
    await expectNoPageOverflow(page);

    if (viewport.width < 640) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
    }
  });
}
