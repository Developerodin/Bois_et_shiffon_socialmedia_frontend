// Before/after screenshots for design work (e2e/visual.spec.ts): `npm run test:visual`, against a web app and server
// started by hand on a throwaway database (no webServer: the default config's would probe 3100/3101, the owner's dev
// servers). Start the web app with VISUAL=1, which hides Next's dev badge, and with SERVER_URL set to the throwaway
// server: without it the web app would read the owner's server on 3101, so next.config.ts refuses to start. It compares
// nothing and so never gates: scripts/visual-diff.mjs reports what changed between two runs.
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL;
if (!baseURL) throw new Error("Set PLAYWRIGHT_BASE_URL to the web app to photograph (a throwaway stack, not 3100).");
if (new URL(baseURL).port === "3100") throw new Error("Port 3100 is the owner's dev server: start a throwaway stack.");
// Read by the spec, also in the worker processes (they load this file too).
process.env.VISUAL = "1";

const at = (width: number, height: number) => ({ ...devices["Desktop Chrome"], viewport: { width, height } });

export default defineConfig({
  testDir: "./e2e",
  testMatch: "visual.spec.ts",
  globalSetup: "./e2e/global-setup.ts",
  workers: 1,
  reporter: "list",
  timeout: 120_000,
  outputDir: process.env.E2E_OUT ?? "test-results",
  use: { baseURL, contextOptions: { reducedMotion: "reduce" } },
  projects: [
    { name: "1440", use: at(1440, 900) },
    { name: "1024", use: at(1024, 768) },
    // A touch screen, so pointer-coarse: styles apply.
    { name: "390", use: { ...at(390, 844), isMobile: true, hasTouch: true } },
  ],
});
