import { defineConfig, devices } from "@playwright/test";
import fs from "node:fs";

const chromePaths = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  `${process.env.LOCALAPPDATA ?? ""}\\Google\\Chrome\\Application\\chrome.exe`,
];
const chromeExecutable = chromePaths.find((path) => path && fs.existsSync(path));

export default defineConfig({
  testDir: "./e2e",
  testIgnore: "public-demo.spec.ts",
  timeout: 30_000,
  webServer: process.env.PLAYWRIGHT_LIVE === "true"
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 120_000,
      },
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    launchOptions: chromeExecutable ? { executablePath: chromeExecutable } : undefined,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
