import { expect, test, type Page } from "@playwright/test";
import { authFile } from "./global-setup";
import { COLLAPSE_SCRIPT_HASH } from "@/lib/sidebar-collapse";

/**
 * The docked sidebar's collapse (owner, 2026-12-14; lib/sidebar-collapse.ts): the button and Ctrl+B / Cmd+B, the choice
 * kept over a reload with no flash, the rail's tooltips, and the default by width (a collapsed rail at 1024-1279 px,
 * expanded from 1280). Read-only: it changes only this browser's localStorage.
 */
test.setTimeout(120_000);

/** The two sidebars that share the rail (components/shell/rail.tsx): the same checks run on each, as the account that sees it. */
const SIDEBARS = {
  shell: { role: "owner", path: "/", nav: "Workspace", link: /^Wave/, tip: "Wave · Content calendar", menu: /select business/i, field: { path: "/", box: "#chat-input" } },
  console: { role: "admin", path: "/admin", nav: "Platform admin", link: "Currency rates", tip: "Currency rates", menu: /account menu/i, field: { path: "/admin/workspaces", box: "#admin-search" } },
} as const;

const KEY = "nav.sidebarCollapsed";
const aside = (page: Page) => page.locator("aside#sidebar");
const width = async (page: Page) => Math.round((await aside(page).boundingBox())?.width ?? 0);

/**
 * Opens `path` with no choice saved (or `saved`), and collects console errors and any CSP report against the pre-paint
 * script while it runs. Other CSP reports are left out: in dev Next's own scripts carry no nonce (as on main).
 */
async function open(page: Page, path: string, saved: "0" | "1" | null = null) {
  const problems: string[] = [];
  const ours = `a hash (${COLLAPSE_SCRIPT_HASH})`;
  page.on("console", (m) => {
    const csp = /Content Security Policy/i.test(m.text());
    if ((csp && m.text().includes(ours)) || (!csp && m.type() === "error")) problems.push(m.text());
  });
  await page.goto("/login");
  await page.evaluate(([k, v]) => (v === null ? localStorage.removeItem(k!) : localStorage.setItem(k!, v)), [KEY, saved]);
  await page.goto(path);
  await expect(page.getByRole("main")).toBeVisible();
  await expect(aside(page)).toBeVisible();
  // Hydrated: Ctrl+B is listened for only then. The workspace's business switcher is a Radix trigger only then (UntilHydrated).
  const toggle = aside(page).locator('button[aria-controls="sidebar"]');
  await expect.poll(() => toggle.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps")))).toBe(true);
  const switcher = aside(page).getByRole("button", { name: /select business/i });
  if (await switcher.count()) await expect(switcher).toHaveAttribute("data-state", /./);
  return problems;
}

for (const [name, s] of Object.entries(SIDEBARS)) {
  const nav = (page: Page) => aside(page).getByRole("navigation", { name: s.nav });

  test.describe(name, () => {
    test.use({ storageState: authFile(s.role) });

    test.describe("at 1440 px", () => {
      test.use({ viewport: { width: 1440, height: 900 } });

      test("Collapse folds the sidebar to a 72 px rail, and a reload keeps it with no flash", async ({ page }) => {
        const problems = await open(page, s.path);
        expect(await width(page)).toBe(232);
        await page.getByRole("button", { name: "Collapse sidebar" }).click();
        await expect.poll(() => width(page)).toBe(72);
        await expect(page.getByRole("button", { name: "Expand sidebar" })).toHaveAttribute("aria-expanded", "false");
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
        await expect.poll(() => width(page)).toBe(72);
        await expect(page.getByRole("button", { name: "Expand sidebar" })).toHaveAttribute("aria-expanded", "false");
        // Collapsed links keep their names.
        await expect(nav(page).getByRole("link", { name: "Overview", exact: true })).toBeVisible();
        expect(problems, "console errors or CSP reports (the pre-paint script must be allowed)").toEqual([]);
      });

      test("Ctrl+B and Cmd+B toggle it, but not while typing", async ({ page }) => {
        await open(page, s.field.path, "0");
        await page.keyboard.press("Control+b");
        await expect.poll(() => width(page)).toBe(72);
        await page.keyboard.press("Meta+b");
        await expect.poll(() => width(page)).toBe(232);
        const box = page.locator(s.field.box);
        await box.click();
        await page.keyboard.press("Control+b");
        await page.keyboard.press("Meta+b");
        await page.waitForTimeout(400);
        expect(await width(page)).toBe(232);
      });

      test("the rail's tooltips show on hover and keyboard focus; Escape and a click hide them", async ({ page }) => {
        await open(page, s.path, "1");
        await nav(page).getByRole("link", { name: s.link }).hover();
        await expect(page.getByRole("tooltip")).toHaveText(s.tip);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("tooltip")).toHaveCount(0);
        await page.keyboard.press("Shift");
        await nav(page).getByRole("link", { name: "Overview", exact: true }).focus();
        await expect(page.getByRole("tooltip")).toHaveText("Overview");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("tooltip")).toHaveCount(0);
        // Next's dev badge sits over the rail's account button.
        await page.addStyleTag({ content: "nextjs-portal { display: none }" });
        const trigger = page.getByRole("button", { name: s.menu });
        await trigger.hover();
        await expect(page.getByRole("tooltip")).toBeVisible();
        await trigger.click();
        await expect(page.getByRole("menu")).toBeVisible();
        await expect(page.getByRole("tooltip")).toHaveCount(0);
      });
    });

    test.describe("at 1024 px", () => {
      test.use({ viewport: { width: 1024, height: 768 } });

      test("the sidebar docks as a collapsed rail by default; an expanded choice holds over a reload", async ({ page }) => {
        const problems = await open(page, s.path);
        await expect.poll(() => width(page)).toBe(72);
        await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeHidden();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.getByRole("button", { name: "Expand sidebar" }).click();
        await expect.poll(() => width(page)).toBe(232);
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-sidebar", "expanded");
        await expect.poll(() => width(page)).toBe(232);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        expect(problems).toEqual([]);
      });
    });

    test.describe("at 1280 px", () => {
      test.use({ viewport: { width: 1280, height: 800 } });

      test("with no choice saved the sidebar is expanded", async ({ page }) => {
        await open(page, s.path);
        await expect.poll(() => width(page)).toBe(232);
      });
    });
  });
}
