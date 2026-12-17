import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { authFile } from "./global-setup";

/**
 * Screenshots of the app's pages at three widths, for a person to compare before and after a restyle. Runs only through
 * `npm run test:visual` (playwright.visual.config.ts); asserts only that each page loaded.
 * VISUAL_OUT: the folder for this run's <route>-<width>.png files. VISUAL_NOW: the browser's fixed time (ISO).
 * For comparable runs, restore the same database dump first and start the web app with the same WEB_FEATURES.
 */
test.skip(process.env.VISUAL !== "1", "Screenshots only: npm run test:visual");

const OUT = path.resolve(process.env.VISUAL_OUT ?? path.join(__dirname, "screenshots", "visual"));
const NOW = new Date(process.env.VISUAL_NOW ?? "2026-12-15T09:00:00Z");

/** Page name → its address. The admin console's pages are read by the platform admin, the rest by the owner. */
const ROUTES: Record<string, string> = {
  overview: "/",
  ads: "/ads",
  social: "/social",
  "social-analytics": "/social/analytics",
  calendar: "/calendar",
  tasks: "/tasks",
  projects: "/projects",
  performance: "/performance",
  competitors: "/competitors",
  crm: "/crm",
  "crm-pipeline": "/crm?tab=pipeline",
  context: "/context",
  connections: "/connections",
  "settings-connections": "/settings?tab=connections",
  "settings-members": "/settings?tab=members",
  "agent-beat": "/agents/beat",
  "agent-spark": "/agents/spark",
  "agent-hum": "/agents/hum",
  products: "/products",
  library: "/library",
  photoshoot: "/photoshoot",
  reels: "/reels",
  digest: "/digest",
  welcome: "/welcome",
};
const ADMIN_ROUTES: Record<string, string> = { admin: "/admin", "admin-people": "/admin/people", "admin-spend": "/admin/spend", "admin-activity": "/admin/activity", "admin-logs": "/admin/logs" };

/** What differs between two runs on the same data: clock times (relative to the server's own time) and the log's lines. */
const masks = (page: Page): Locator[] => [page.locator("time"), page.locator('[role="log"]'), page.locator("[data-visual-mask]")];

/** Opens `url` with a fixed clock and waits until its data has arrived. */
async function open(page: Page, url: string) {
  await page.clock.setFixedTime(NOW);
  // The sidebar's own default by width, whatever an earlier visit saved.
  await page.addInitScript(() => localStorage.removeItem("nav.sidebarCollapsed"));
  await page.goto(url, { waitUntil: "load" });
  // A redirect (to sign-in, or an agent's page whose flag is on) would save another page under this one's name.
  expect(new URL(page.url()).pathname, "stayed on the page").toBe(new URL(url, page.url()).pathname);
  await loaded(page);
}

/** Fonts in, a title there, no placeholder left. Never networkidle: the agent log polls for as long as the page is open. */
async function loaded(page: Page) {
  await expect(page.locator("h1").first()).toBeAttached({ timeout: 60_000 });
  await expect(page.locator('[class*="animate-pulse"]:visible, .skeleton-shimmer:visible')).toHaveCount(0, { timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready);
  // Polled and lazy parts settle: two animation frames are not enough for a late second request.
  await page.waitForTimeout(1500);
  await expect(page.locator('[class*="animate-pulse"]:visible, .skeleton-shimmer:visible')).toHaveCount(0, { timeout: 60_000 });
}

async function shoot(page: Page, name: string) {
  // Not fullPage: the app scrolls inside #content, not the page.
  await page.screenshot({ path: path.join(OUT, `${name}-${test.info().project.name}.png`), animations: "disabled", mask: masks(page), maskColor: "#888888" });
}

/** The rows of a list the page asks for itself (`path`: the end of the API address), to pick a seeded one from. */
async function rows<T>(page: Page, url: string, path: RegExp, pick: (json: unknown) => T[]): Promise<T[]> {
  const asked = page.waitForResponse((r) => path.test(new URL(r.url()).pathname) && r.ok(), { timeout: 60_000 });
  await page.goto(url);
  return pick(await (await asked).json());
}

test.describe("owner", () => {
  test.use({ storageState: authFile("owner") });

  for (const [name, url] of Object.entries(ROUTES)) {
    test(name, async ({ page }) => {
      await open(page, url);
      await shoot(page, name);
      // Longer pages: the rest of the scrolled area too, so cards under the fold are seen.
      if (await page.evaluate(() => { const m = document.getElementById("content"); return !!m && m.scrollHeight - m.clientHeight > 80 && !!(m.scrollTop = m.scrollHeight); })) {
        await loaded(page);
        await shoot(page, `${name}-end`);
      }
    });
  }

  // Layouts kept in the browser, not in the address.
  for (const [name, url, role, label] of [
    ["tasks-board", "/tasks", "radio", "Board"],
    ["tasks-calendar", "/tasks", "radio", "Calendar"],
    ["calendar-month", "/calendar", "tab", "Month"],
  ] as const) {
    test(name, async ({ page }) => {
      await open(page, url);
      // The radio itself is hidden under its label.
      await page.locator("#content").getByRole(role, { name: label, exact: true }).click({ force: true });
      await loaded(page);
      await shoot(page, name);
    });
  }

  test("post", async ({ page }) => {
    const posts = await rows<{ id: string; status: string; title: string }>(page, "/", /^\/api\/.*\/content$/, (j) => (j as { items: [] }).items);
    const post = posts.filter((p) => p.status === "AWAITING_APPROVAL").sort((a, b) => a.title.localeCompare(b.title))[0];
    expect(post, "a seeded post awaiting approval").toBeTruthy();
    for (const [name, url] of [["post-drawer", `/?post=${post.id}`], ["post-edit", `/calendar/${post.id}/edit`], ["post-preview", `/calendar/${post.id}/preview`]]) {
      await open(page, url);
      await shoot(page, name);
    }
  });

  test("task-drawer", async ({ page }) => {
    const tasks = await rows<{ id: string; title: string }>(page, "/tasks", /^\/api\/.*\/tasks$/, (j) => (j as { tasks: [] }).tasks);
    const task = [...tasks].sort((a, b) => a.title.localeCompare(b.title))[0];
    expect(task, "a seeded task").toBeTruthy();
    await open(page, `/tasks?task=${task.id}`);
    await shoot(page, "task-drawer");
  });

  test("state-composer", async ({ page }) => {
    await open(page, "/");
    const box = page.locator("#chat-input");
    // On a narrow window the assistant waits off-screen until its button is pressed.
    const fab = page.getByRole("button", { name: "Ask Bois & Chiffons", exact: true });
    if (await fab.isVisible()) await fab.click();
    await expect(box).toBeInViewport();
    // Past the drawer's slide.
    await page.waitForTimeout(500);
    await shoot(page, "state-composer-empty");
    await box.fill("What should we post this week?");
    await shoot(page, "state-composer");
  });

  test("state-focus", async ({ page, isMobile }) => {
    test.skip(isMobile, "The Overview has no panel cards on a phone");
    await open(page, "/");
    const button = page.locator("[data-panel] button:visible:enabled").first();
    await button.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await shoot(page, "state-focus");
  });
});

test.describe("platform admin", () => {
  test.use({ storageState: authFile("admin") });

  for (const [name, url] of Object.entries(ADMIN_ROUTES)) {
    test(name, async ({ page }) => {
      await open(page, url);
      await shoot(page, name);
    });
  }

  test("admin-workspace", async ({ page }) => {
    await open(page, "/admin/workspaces");
    const href = await page.locator('#content a[href^="/admin/workspaces/"]').first().getAttribute("href");
    await open(page, href!);
    await shoot(page, "admin-workspace");
  });
});
