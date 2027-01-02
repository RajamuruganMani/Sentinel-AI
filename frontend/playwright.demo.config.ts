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
  testMatch: "public-demo.spec.ts",
  timeout: 30_000,
  webServer: {
    command: "npm run demo:build && npm run demo:preview",
    url: "http://127.0.0.1:4173/Sentinel-AI/",
    reuseExistingServer: false,
    timeout: 180_000,
  },
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    launchOptions: chromeExecutable ? { executablePath: chromeExecutable } : undefined,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
