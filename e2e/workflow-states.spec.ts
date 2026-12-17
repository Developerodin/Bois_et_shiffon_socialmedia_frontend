import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { authFile } from "./global-setup";

/**
 * The "Create with agents" dialog in each workflow state, opened by its link (/calendar?workflow=<id>), at 1440 and
 * 390 px, as the owner. Read-only: the workflows are seeded rows (server scripts/e2e/seed-workflow-states.mts, no jobs,
 * so nothing runs), and any write from the page is refused here and fails the test.
 * Also what surrounds it: the header's activity menu, the header on a phone, and the workflow card not moving the page.
 * Needs E2E_WF_SEED=<path to the seed's seeded.json> and E2E_WF_BRAND=<workspaceId>/<brandId> (the seeded business), on
 * a plan that pays in credits (not in the server's UNLIMITED_CREDIT_WORKSPACES, which shows no prices).
 * Screenshots go to E2E_SHOT_DIR (default e2e/screenshots/, git-ignored).
 */

const SHOTS = process.env.E2E_SHOT_DIR ?? path.join(__dirname, "screenshots");
const seed = process.env.E2E_WF_SEED ? (JSON.parse(readFileSync(process.env.E2E_WF_SEED, "utf8")) as { workflows: Record<string, string> }) : null;

/**
 * What each seeded state's dialog says: the headline (role=status), the status pill beside the title, and the buttons
 * it offers or must not. `badgeNot`: words the pill must not say in that state (a soft check, so the rest still runs).
 */
/** A paid stage's button: its label, then its price (" · 5 credits") unless the workspace never runs out of credits. */
const paid = (label: string) => new RegExp(String.raw`^${label}( · \d+ credits?)?$`);
const EXPECT: Record<string, { title: RegExp; badge: RegExp; badgeNot?: RegExp; buttons: (string | RegExp)[]; absent?: (string | RegExp)[] }> = {
  scouting: { title: /^Scout is discovering content ideas$/, badge: /^Scout is finding ideas$/, buttons: ["Continue in background", "Cancel workflow"] },
  planning: { title: /^Planner is building your content plan$/, badge: /^Planning posts$/, buttons: ["Continue in background", "Cancel workflow"] },
  // The Brief writer at work: the pill must not say drafts are being written.
  briefing: { title: /^Brief writer is writing the post briefs$/, badge: /./, badgeNot: /drafts/i, buttons: ["Continue in background", "Cancel workflow"] },
  creating: { title: /^Creator is writing the drafts$/, badge: /^Writing drafts$/, buttons: ["Continue in background", "Cancel workflow"] },
  checking: { title: /^Quality is checking the drafts$/, badge: /^Checking drafts$/, buttons: ["Continue in background", "Cancel workflow"] },
  "review-ideas": { title: /^Waiting for your approval$/, badge: /^Ideas ready for your review$/, buttons: ["Review later", "Cancel workflow", paid("Plan 2 ideas")] },
  "review-plan": { title: /^Waiting for your approval$/, badge: /^Plan ready for your review$/, buttons: ["Review later", "Cancel workflow", "Approve the plan (3 posts)"] },
  "review-briefs": { title: /^Waiting for your approval$/, badge: /^Briefs ready for your review$/, buttons: ["Review later", "Cancel workflow", "Approve the briefs"] },
  // Planning again is charged, so its price shows; the free steps' Try again has none.
  failed: { title: /^Planner failed$/, badge: /^A step failed$/, buttons: ["Close", "Cancel workflow", /^Try again · \d+ credits?$/] },
  "failed-brief": { title: /^Brief writer needs your attention$/, badge: /^Needs attention$/, buttons: ["Close", "Cancel workflow", "Try again"], absent: [/^Try again ·/] },
  // Only drafts in review wait, none for the Creator itself: still offered.
  "failed-creator-review": { title: /^Creator needs your attention$/, badge: /^Needs attention$/, buttons: ["Close", "Cancel workflow", "Try again"], absent: [/^Try again ·/] },
  cancelled: { title: /^Workflow cancelled$/, badge: /^Cancelled$/, buttons: ["Close"], absent: ["Cancel workflow", paid("Try again")] },
  done: { title: /^3 drafts ready · 1 needs attention · 1 approved$/, badge: /^Done/, buttons: ["Close", "Review drafts"], absent: ["Cancel workflow"] },
  // Nothing was made: the pill must not say posts await approval.
  "done-empty": { title: /^No drafts were made$/, badge: /^Done/, badgeNot: /await approval/i, buttons: ["Close"], absent: ["Review drafts", "Cancel workflow"] },
  attention: { title: /needs your attention$/, badge: /^Needs attention$/, buttons: ["Close", "Cancel workflow"] },
};

/** The states an agent works in, and where the header's activity menu says each one is. */
const RUNNING: Record<string, string> = {
  scouting: "Stage 1 of 5 · Scout", planning: "Stage 2 of 5 · Planner", briefing: "Stage 3 of 5 · Brief writer", creating: "Stage 4 of 5 · Creator", checking: "Stage 5 of 5 · Quality",
};
/** The feed's row at its full height (three lines and the link), in px. */
const FEED_ROW = 76;

test.use({ storageState: authFile("owner") });
test.skip(!seed || !process.env.E2E_WF_BRAND, "Set E2E_WF_SEED and E2E_WF_BRAND (see the header).");

async function pickBrand(page: Page, baseURL: string | undefined) {
  const [workspaceId, brandId] = process.env.E2E_WF_BRAND!.split("/");
  const r = await page.request.post("/api/v1/me/context", { data: { workspaceId, brandId }, headers: { Origin: new URL(baseURL!).origin } });
  expect(r.status(), "switching to E2E_WF_BRAND").toBe(200);
}

/** Refuses every write the page sends (page views answered 204), and collects console errors and hydration warnings. */
function guard(page: Page) {
  const writes: string[] = [];
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || /hydrat/i.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
  void page.route("**/api/**", (route, req) => {
    if (["GET", "HEAD"].includes(req.method())) return route.continue();
    if (new URL(req.url()).pathname.startsWith("/api/v1/activity/page-views")) return route.fulfill({ status: 204 });
    writes.push(`${req.method()} ${req.url()}`);
    return route.abort();
  });
  return { writes, errors };
}

for (const width of [1440, 390]) {
  test.describe(`workflow dialog at ${width}px`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 } });
    for (const [key, want] of Object.entries(EXPECT)) {
      test(`${key}`, async ({ page, baseURL }) => {
        test.setTimeout(90_000);
        const id = seed!.workflows[key];
        test.skip(!id, `no seeded workflow "${key}"`);
        await pickBrand(page, baseURL);
        const g = guard(page);
        // The agents' events wait until the feed's empty row is measured.
        let sendEvents = () => {};
        const measured = new Promise<void>((resolve) => (sendEvents = resolve));
        if (key in RUNNING) await page.route("**/agent-events?**", async (route) => { await measured; await route.continue(); });
        await page.goto(`/calendar?workflow=${id}`);
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByRole("heading", { name: "Create with agents" })).toBeVisible({ timeout: 60_000 });
        await expect(dialog.getByRole("status").first()).toHaveText(want.title, { timeout: 30_000 });
        // The pill: the element right after the dialog's title.
        const badge = dialog.locator("h2 + *").first();
        await expect(badge).toHaveText(want.badge);
        if (want.badgeNot) expect.soft(await badge.innerText(), "status pill wording").not.toMatch(want.badgeNot);
        if (key in RUNNING) {
          const feed = dialog.getByLabel("Latest activity");
          await expect(feed.getByRole("listitem")).toHaveCount(0);
          expect(await feed.evaluate((ol) => ol.parentElement!.offsetHeight), "the feed's row before any event").toBeGreaterThanOrEqual(FEED_ROW);
          sendEvents();
          await expect(feed.getByRole("listitem").first()).toBeVisible();
          expect(await feed.evaluate((ol) => ol.parentElement!.offsetHeight), "the feed's row with events").toBe(FEED_ROW);
        }
        // The footer's buttons (the dialog's X is also named Close, so the last match is the footer's).
        const action = (b: string | RegExp) => dialog.getByRole("button", { name: b, exact: true }).or(dialog.getByRole("link", { name: b, exact: true }));
        for (const b of want.buttons) await expect(action(b).last()).toBeVisible();
        for (const b of want.absent ?? []) await expect(action(b)).toHaveCount(0);
        // Let the entrance and one-shots settle before the picture.
        await page.waitForTimeout(1200);
        await page.screenshot({ path: path.join(SHOTS, `wf-${key}-${width}.png`), fullPage: false });
        // Nothing wider than the window.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "no sideways scroll").toBe(true);
        expect(g.writes, "writes").toEqual([]);
        expect(g.errors, "console errors / hydration warnings").toEqual([]);
      });
    }

    test("the activity menu names each running workflow's agent and stage", async ({ page, baseURL }) => {
      await pickBrand(page, baseURL);
      const g = guard(page);
      await page.goto("/calendar");
      await page.getByRole("button", { name: /workflows? running/ }).click();
      const running = page.getByRole("menuitem").filter({ hasText: "Running" });
      for (const stage of Object.values(RUNNING)) await expect(running.filter({ hasText: stage }).first()).toBeVisible();
      await page.screenshot({ path: path.join(SHOTS, `wf-activity-${width}.png`) });
      expect(g.writes, "writes").toEqual([]);
      expect(g.errors, "console errors / hydration warnings").toEqual([]);
    });

    // The workflow card sits under the calendar and on top of Channels. 8 px: its header used to grow by a line on a toggle.
    for (const url of ["/calendar", "/social"]) {
      test(`opening and closing the workflow card doesn't scroll ${url}`, async ({ page, baseURL }) => {
        await pickBrand(page, baseURL);
        await page.goto(url);
        const toggle = page.getByRole("region", { name: "Content workflow" }).locator("button[aria-expanded]").first();
        await expect(toggle).toBeVisible({ timeout: 60_000 });
        if ((await toggle.getAttribute("aria-expanded")) === "true") await toggle.click();
        await page.waitForTimeout(1500);
        // Scrolled, with the card's header in view: at the very top nothing could shift. From the top first: after a close
        // that left the page shorter than its scroll, the browser goes back to the old place on the next opening.
        const at = () => toggle.evaluate((b: HTMLElement) => ({ scroll: document.getElementById("content")!.scrollTop + window.scrollY, top: Math.round(b.getBoundingClientRect().top), height: b.offsetHeight }));
        await toggle.evaluate((b) => { const main = document.getElementById("content")!; main.scrollTop = 0; b.scrollIntoView({ block: "center" }); main.scrollBy(0, 20); });
        const closed = await at();
        await toggle.click();
        await page.waitForTimeout(600);
        const open = await at();
        console.log(`${width} ${url}: closed ${JSON.stringify(closed)}, open ${JSON.stringify(open)}`);
        expect(Math.abs(open.scroll - closed.scroll), "scroll on opening").toBeLessThanOrEqual(1);
        expect(open.height, "the card's header").toBe(closed.height);
        await toggle.click();
        await page.waitForTimeout(600);
        const again = await at();
        expect(Math.abs(again.scroll - closed.scroll), "scroll on closing").toBeLessThanOrEqual(1);
      });
    }
  });
}

for (const width of [390, 320]) {
  test(`the header fits a ${width}px phone with the activity indicator showing`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, storageState: authFile("owner"), viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await pickBrand(page, baseURL);
    // The Overview adds Recent to the bar: its fullest.
    for (const url of ["/calendar", "/"]) {
      await page.goto(url);
      await expect(page.getByRole("button", { name: /workflows? running/ })).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(1000);
      const bar = await page.locator("header:has([data-top-more])").evaluate((h) => {
        const tools = [...h.querySelectorAll<HTMLElement>("button, a")].filter((b) => b.checkVisibility() && b.offsetWidth > 1).map((b) => b.getBoundingClientRect());
        return { over: h.scrollWidth - h.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth, tools: tools.length, narrowest: Math.min(...tools.map((r) => Math.round(r.width))), left: Math.round(Math.min(...tools.map((r) => r.left))), right: Math.round(innerWidth - Math.max(...tools.map((r) => r.right))) };
      });
      console.log(`${width} ${url}: ${JSON.stringify(bar)}`);
      await page.screenshot({ path: path.join(SHOTS, `wf-header-${width}${url === "/" ? "-overview" : ""}.png`) });
      expect(bar.over, "the bar's own overflow").toBeLessThanOrEqual(0);
      expect(bar.page, "sideways scroll").toBeLessThanOrEqual(0);
      expect(Math.min(bar.left, bar.right), "every tool inside the window").toBeGreaterThanOrEqual(0);
      if (url === "/calendar") {
        const spare = await page.getByRole("button", { name: "New post", exact: true }).evaluate((b) => b.closest("[data-calendar-card]")!.getBoundingClientRect().right - b.getBoundingClientRect().right);
        expect(spare, "New post inside the calendar's card").toBeGreaterThanOrEqual(0);
      }
    }
    await context.close();
  });
}
