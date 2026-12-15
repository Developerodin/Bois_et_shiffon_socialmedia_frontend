import { expect, test, type Page } from "@playwright/test";
import { authFile } from "./global-setup";

test.describe.configure({ mode: "serial" });

// Business context, Products, Connections, Website and Performance tasks left the sidebar (owner, 2026-12-14).
const MAIN = ["Overview"];
// Pulse (Finance) was removed (owner, 2026-12-14).
const AGENTS = ["Pace", "Wave", "Beat", "Surge", "Drift", "Spark", "Echo", "Hum"];
// lib/nav.ts, for the owner under any WEB_FEATURES: Echo is always Soon (no web inbox yet); Wave,
// Hum (the owner holds members.read), Surge and Drift never are, nor is Pace when listed. Pace is listed only with the ads
// flag (FLAGGED). Spark and Beat depend on the crm and tasks flags, so they are not checked.
const SOON = ["Echo"];
const LIVE = ["Pace", "Wave", "Hum", "Surge", "Drift"];
const FLAGGED = ["Pace"];
const CONNECT_BUTTON = /^(re)?connect\b|^disconnect\b/i;
// The account menu's pages; Content calendar and Growth reports left it (owner, 2026-12-14): Wave and Surge reach them.
const MORE = ["Agent log", "Settings"];
const NOT_IN_MENU = ["Content calendar", "Growth reports"];

const sidebar = (page: Page) => page.getByRole("navigation", { name: "Workspace" });
/** A sidebar row by its label; agent rows also read their "Soon" tag and role. */
const navLink = (page: Page, name: string) => sidebar(page).getByRole("link", { name: new RegExp(`^${name}( |$)`) });
const panel = (page: Page) => page.getByRole("complementary", { name: "Bois & Chiffons" });
const accountMenu = (page: Page) => page.getByRole("button", { name: "Account menu" });

async function openAccountMenu(page: Page) {
  await accountMenu(page).click();
  await expect(page.getByRole("menu")).toBeVisible();
}

test.describe("owner", () => {
  test.use({ storageState: authFile("owner"), viewport: { width: 1440, height: 900 } });

  test("sidebar lists the Overview, then the agents in the owner's order", async ({ page }) => {
    await page.goto("/connections");
    const nav = sidebar(page);
    for (const name of MAIN) await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    for (const name of ["Business context", "Products", "Connections", "Website", "Performance tasks"]) await expect(nav.getByRole("link", { name, exact: true })).toHaveCount(0);
    await expect(navLink(page, "Wave")).toBeVisible();
    // No "Your agents" heading (owner, 2026-12-14): the agents are the list after the Overview's.
    await expect(nav.getByText("Your agents", { exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: /^Pulse/ })).toHaveCount(0);
    const listed = (await nav.locator("ul[data-agents] > li a").allInnerTexts()).map((t) => t.trim().split(/\s/)[0]);
    expect(listed).toEqual(AGENTS.filter((n) => !FLAGGED.includes(n) || listed.includes(n)));
    for (const name of AGENTS) {
      const row = navLink(page, name);
      if (FLAGGED.includes(name) && !listed.includes(name)) continue;
      await expect(row).toBeVisible();
      if (SOON.includes(name)) await expect(row.getByText("Soon", { exact: true })).toBeVisible();
      else if (LIVE.includes(name)) await expect(row.getByText("Soon", { exact: true })).toHaveCount(0);
    }
  });

  test("every sidebar and account-menu entry opens a page", async ({ page }) => {
    await page.goto("/connections");
    const names = [...MAIN, ...AGENTS];
    for (const name of names) {
      const link = navLink(page, name);
      if (FLAGGED.includes(name) && !(await link.count())) continue;
      const href = await link.getAttribute("href");
      await link.click();
      await page.waitForURL((u) => `${u.pathname}${u.search}` === href);
      await expect(page.getByRole("main"), `${name} → ${href}`).toBeVisible();
    }
    await openAccountMenu(page);
    for (const name of NOT_IN_MENU) await expect(page.getByRole("menuitem", { name, exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    for (const name of MORE) {
      await openAccountMenu(page);
      const item = page.getByRole("menuitem", { name, exact: true });
      const href = await item.getAttribute("href");
      await item.click();
      await page.waitForURL((u) => `${u.pathname}${u.search}` === href);
      await expect(page.getByRole("main"), `${name} → ${href}`).toBeVisible();
    }
  });

  test("the workspace at / has no chat column of its own", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Agents", level: 2, exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Chat", exact: true })).toHaveCount(0);
    await expect(panel(page).getByRole("textbox")).toBeVisible();
    await expect(page.getByRole("textbox", { name: /^Message (Bois & Chiffons|your CMO)$/ })).toHaveCount(1);
  });

  test("switching business moves the panel to the new business and drops the old thread", async ({ page }) => {
    await page.goto("/connections");
    const switcher = page.getByRole("button", { name: "Select business" });
    await switcher.click();
    const names = (await page.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
    await page.keyboard.press("Escape");

    // The switcher shows the business's initial, then its name (and its action, for screen readers); the panel's "Working on" line names the business it is talking about.
    const showing = (name: string) => expect(switcher).toHaveText(new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(, select business)?$`));
    const chip = panel(page).getByText("Working on", { exact: false });
    const choose = async (i: number) => {
      await switcher.click();
      await page.getByRole("menuitem").nth(i).click();
      await showing(names[i]);
      await expect(chip).toContainText(names[i]);
      await expect(panel(page).getByRole("textbox")).toBeVisible();
    };

    // Start from a business whose panel shows an earlier conversation (needs one: see e2e/README.md).
    let from = -1;
    let messages: string[] = [];
    for (let i = 0; i < names.length && from < 0; i++) {
      await choose(i);
      const items = panel(page).locator("ol > li");
      if ((await items.count()) > 0) {
        from = i;
        messages = (await items.allInnerTexts()).map((t) => t.trim()).filter(Boolean);
      }
    }
    expect(from, "a business with an earlier Bois & Chiffons conversation").toBeGreaterThanOrEqual(0);

    const to = names.findIndex((n) => n !== names[from]);
    expect(to).toBeGreaterThanOrEqual(0);
    await choose(to);
    // Only the thread counts: the empty state's suggestions may repeat what was asked before.
    const after = (await panel(page).locator("ol > li").allInnerTexts()).map((t) => t.trim());
    for (const m of messages) expect(after).not.toContain(m);
  });

  test("a non-admin has no Admin entry, and the console's addresses answer as any missing page does", async ({ page }) => {
    await page.goto("/connections");
    await openAccountMenu(page);
    await expect(page.getByRole("menuitem", { name: "Admin", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    const answer = async (path: string) => {
      const res = await page.goto(path);
      await expect(page.getByRole("heading", { name: "This page doesn’t exist." })).toBeVisible();
      // What the person sees. The page's source still names the route's own files (Next), as any route does.
      return { status: res!.status(), title: await page.title(), text: await page.locator("main").innerText() };
    };
    const missing = await answer("/no-such-page-xyz");
    expect(missing.status).toBe(404);
    for (const path of ["/admin", "/admin/people", "/admin/workspaces/w1", "/admin/zzz"]) expect(await answer(path), path).toEqual(missing);
  });
});

test.describe("owner connections", () => {
  test.use({ storageState: authFile("owner"), viewport: { width: 1440, height: 900 } });

  test("/connections offers Connect or Reconnect", async ({ page }) => {
    await page.goto("/connections");
    await expect(page.getByRole("main").getByRole("listitem").first()).toBeVisible();
    await expect(page.getByRole("button", { name: CONNECT_BUTTON }).first()).toBeVisible();
  });
});

test.describe("viewer", () => {
  test.use({ storageState: authFile("viewer"), viewport: { width: 1440, height: 900 } });

  test("/connections offers no Connect, Reconnect or Disconnect", async ({ page }) => {
    await page.goto("/connections");
    await expect(page.getByRole("heading", { name: "Connections", level: 1 })).toBeVisible();
    // Wait for the list itself, or an empty button count proves nothing. A Viewer has none of CONNECTIONS_READ, so the
    // page shows its locked state instead of the list (46cf064); either way nothing offers Connect.
    await expect(page.getByRole("main").getByRole("listitem").first().or(page.getByText("Your role cannot see this business's connections."))).toBeVisible();
    await expect(page.getByRole("button", { name: CONNECT_BUTTON })).toHaveCount(0);
  });
});

test.describe("platform admin", () => {
  test.use({ storageState: authFile("admin"), viewport: { width: 1440, height: 900 } });

  test("every workspace address opens the console", async ({ page }) => {
    for (const path of ["/", "/settings", "/calendar", "/welcome"]) {
      // A real redirect, sent before any workspace screen.
      expect((await page.request.get(path, { maxRedirects: 0 })).status(), path).toBe(307);
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/admin$/);
    }
  });

  test("the console has its own navigation and none of the workspace's parts", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("navigation", { name: "Platform admin" }).getByRole("link")).toHaveText(["Overview", "Workspaces", "People", "Plans & Billing", "Usage & Spend", "Currency rates", "Activity", "Logs", "AI Models"]);
    await expect(page.getByRole("navigation", { name: "Workspace" })).toHaveCount(0);
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /select business|search|notifications|create|credits|^logs$|^more$|ask bois/i })).toHaveCount(0);
    await openAccountMenu(page);
    await expect(page.getByRole("menuitem")).toHaveText(["Sign out"]);
  });

  test("a missing workspace offers the way back to the console", async ({ page }) => {
    await page.goto("/admin/workspaces/no-such-workspace");
    await page.getByRole("link", { name: "Back to the console" }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });
});

test.describe("1100 px window", () => {
  test.use({ storageState: authFile("owner"), viewport: { width: 1100, height: 900 } });

  test("the assistant is a sheet opened from the floating button", async ({ page }) => {
    await page.goto("/connections");
    await expect(page.getByRole("main")).toBeVisible();
    // The sidebar docks from 1024 px, as a collapsed rail below 1280 until the person expands it (owner, 2026-12-14).
    await expect(page.locator("aside#sidebar")).toBeVisible();
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeHidden();
    await expect(panel(page)).toBeHidden();
    await page.getByRole("button", { name: "Ask Bois & Chiffons", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("textbox")).toBeVisible();
  });
});
