// Local-only config for the 2026-11-30 YouTube/legal run against the apps on 3500/3501 (started by hand). No global
// setup: it reuses the owner session the other run saved in e2e/.auth/owner.json, so nobody signs in again.
import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  testMatch: ["youtube.spec.ts", "legal-more.spec.ts"],
  workers: 1,
  reporter: "list",
  timeout: 90_000,
  outputDir: process.env.E2E_OUT ?? "../pw-results/yt",
  use: { baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3500", trace: "retain-on-failure", viewport: { width: 1440, height: 900 } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, channel: process.env.PLAYWRIGHT_CHANNEL } }],
});
