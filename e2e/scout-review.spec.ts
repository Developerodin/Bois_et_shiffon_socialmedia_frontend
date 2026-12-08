import { expect as baseExpect, test, type Page } from "@playwright/test";
import { authFile } from "./global-setup";
import { requireThrowawayPort, throwawayPort } from "./support/port-guard";

/**
 * Scout's review mode by keys only (plan 2026-12-07-scout-ideas-ux.md, Phase 4; the one Playwright spec of that plan,
 * owner N2), as the owner on a THROWAWAY stack: it decides ideas, then puts every one it touched back in To review
 * through the bulk route, so the stack's data is as before. Needs the flag `scout-ideas` in the website's WEB_FEATURES
 * and at least 6 ideas in the owner's brand's To review. Run against apps started by hand (never the dev servers on
 * 3100/3101), e.g. web 3971 and server 3970:
 * `PLAYWRIGHT_BASE_URL=http://localhost:3971 E2E_THROWAWAY_PORT=3971 E2E_ROLES=owner npx playwright test -c playwright.t2.config.ts e2e/scout-review.spec.ts`
 */
test.setTimeout(240_000);
const expect = baseExpect.configure({ timeout: 30_000 });
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL ?? "";

test.use({ storageState: authFile("owner"), viewport: { width: 1440, height: 900 } });
requireThrowawayPort(throwawayPort());

/** The ideas this run changed (their PATCH and bulk paths), to put back afterwards. */
function watchDecisions(page: Page) {
  const touched = new Set<string>();
  let base = "";
  page.on("request", (r) => {
    const m = /^(.*\/brands\/[^/]+)\/opportunities\/([^/?]+)$/.exec(new URL(r.url()).pathname);
    if (r.method() === "PATCH" && m && m[2] !== "bulk") {
      base = m[1]!;
      touched.add(decodeURIComponent(m[2]!));
    }
  });
  return { touched, base: () => base };
}

const title = (page: Page) => page.locator("[data-review-title]");

test("a review by keys only: decide, skip, undo, snooze, then Escape back to the same card", async ({ page }) => {
  const seen = watchDecisions(page);
  try {
    await page.goto("/social?agent=scout");
    await page.getByRole("tab", { name: "Outputs" }).click();
    const cards = page.locator('ul[aria-label="Ideas"] > [data-idea-id]');
    await expect(cards.nth(5)).toBeVisible();

    // Start from the third card: focus the first, two steps down, then the Review button by keyboard.
    await cards.first().focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    const third = await cards.nth(2).getAttribute("data-idea-id");
    const review = page.getByRole("button", { name: /^Review ideas \(\d+\)$/ });
    const total = Number((await review.textContent())!.match(/\((\d+)\)/)![1]);
    await review.focus();
    await page.keyboard.press("Enter");

    await expect(title(page)).toBeFocused();
    await expect(page.getByText(`3 of ${total}`, { exact: true })).toBeVisible();
    const first = await title(page).textContent();

    // S: shortlisted, on to the next idea, its title focused.
    await page.keyboard.press("s");
    await expect(title(page)).not.toHaveText(first!);
    await expect(title(page)).toBeFocused();
    await expect(page.getByText("1 decided · 0 skipped")).toBeVisible();
    const second = await title(page).textContent();

    // D: dismissed (no reason in review), then Ctrl+Z (Cmd+Z on a Mac) brings it back as the current idea.
    await page.keyboard.press("d");
    await expect(page.getByText("2 decided · 0 skipped")).toBeVisible();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z");
    await expect(title(page)).toHaveText(second!);
    await expect(title(page)).toBeFocused();
    await expect(page.getByText("1 decided · 0 skipped")).toBeVisible();

    // Right: skipped. Z opens the Snooze menu; Enter on its first item (Tomorrow) snoozes.
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("1 decided · 1 skipped")).toBeVisible();
    await page.keyboard.press("z");
    await expect(page.getByRole("menuitem", { name: /tomorrow/i })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByText("2 decided · 1 skipped")).toBeVisible();
    const last = await title(page).textContent();

    // Escape: back to the list (the drawer stays open), focus on the card of the idea review was on.
    await page.keyboard.press("Escape");
    await expect(title(page)).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Outputs" })).toBeVisible();
    const focused = page.locator('ul[aria-label="Ideas"] > [data-idea-id]:focus');
    await expect(focused).toHaveCount(1);
    await expect(focused).toHaveAttribute("aria-label", last!);
    expect(third).toBeTruthy();
  } finally {
    // Put back what this run changed: every touched idea to To review.
    const ids = [...seen.touched];
    if (ids.length) {
      const res = await page.request.post(`${seen.base()}/opportunities/bulk`, { data: { ids, action: "restore" }, headers: { Origin: ORIGIN } });
      expect(res.ok(), await res.text()).toBe(true);
    }
  }
});
