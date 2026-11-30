// Local-only config for runs against apps started by hand (e.g. web 3900 / API 3901 on a throwaway database): the
// default config's webServer probes 3100/3101, which are the owner's dev servers. Same global sign-in; no webServer.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  workers: 1,
  reporter: "list",
  outputDir: process.env.E2E_OUT ?? "test-results",
  use: { baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3900", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL } }],
});
