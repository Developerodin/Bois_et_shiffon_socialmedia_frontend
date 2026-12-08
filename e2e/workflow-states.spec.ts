import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { authFile } from "./global-setup";

/**
 * The "Create with agents" dialog in each workflow state, opened by its link (/calendar?workflow=<id>), at 1440 and
 * 390 px, as the owner. Read-only: the workflows are seeded rows (server scripts/e2e/seed-workflow-states.mts, no jobs,
 * so nothing runs), and any write from the page is refused here and fails the test.
 * Needs E2E_WF_SEED=<path to the seed's seeded.json> and E2E_WF_BRAND=<workspaceId>/<brandId> (the seeded business).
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
  failed: { title: /^Planner failed$/, badge: /^A step failed$/, buttons: ["Close", "Cancel workflow", paid("Try again")] },
  cancelled: { title: /^Workflow cancelled$/, badge: /^Cancelled$/, buttons: ["Close"], absent: ["Cancel workflow", paid("Try again")] },
  done: { title: /^3 drafts ready · 1 needs attention · 1 approved$/, badge: /^Done/, buttons: ["Close", "Review drafts"], absent: ["Cancel workflow"] },
  // Nothing was made: the pill must not say posts await approval.
  "done-empty": { title: /^No drafts were made$/, badge: /^Done/, badgeNot: /await approval/i, buttons: ["Close"], absent: ["Review drafts", "Cancel workflow"] },
  attention: { title: /needs your attention$/, badge: /^Needs attention$/, buttons: ["Close", "Cancel workflow"] },
};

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
        await page.goto(`/calendar?workflow=${id}`);
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByRole("heading", { name: "Create with agents" })).toBeVisible({ timeout: 60_000 });
        await expect(dialog.getByRole("status").first()).toHaveText(want.title, { timeout: 30_000 });
        // The pill: the element right after the dialog's title.
        const badge = dialog.locator("h2 + *").first();
        await expect(badge).toHaveText(want.badge);
        if (want.badgeNot) expect.soft(await badge.innerText(), "status pill wording").not.toMatch(want.badgeNot);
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
  });
}
