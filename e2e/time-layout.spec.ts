import path from "node:path";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import { authFile } from "./global-setup";

/**
 * Settings → Time & scheduling layout at the brief's sizes, as the owner, on a THROWAWAY database only: it clears the
 * brand's zone and schedule once, then only reads (ticked days and a picked zone are never saved). Same guards and run
 * as time-scheduling.spec.ts: apps started by hand on 3900/3901, `-c playwright.t2.config.ts`, `E2E_ROLES=owner`,
 * `E2E_TIME_BASE=/api/v1/workspaces/<workspaceId>/brands/<brandId>`. Screenshots `after-<w>x<h>.png` go to E2E_SHOTS.
 * Two columns only at 1640 and 1920: the tab is ≥ 896 px wide AND the assistant docks (xl); everything else stacks.
 */
test.setTimeout(120_000);
const expect = baseExpect.configure({ timeout: 30_000 });
const SHOTS = process.env.E2E_SHOTS ?? path.join(__dirname, "screenshots");
const BASE = process.env.E2E_TIME_BASE ?? "";
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL ?? "";
const onPort3900 = (url: string | undefined) => {
  try {
    return new URL(url ?? "").port === "3900";
  } catch {
    return false;
  }
};

test.use({ storageState: authFile("owner"), timezoneId: "America/New_York", locale: "en-GB" });
test.skip(!onPort3900(ORIGIN), "Set PLAYWRIGHT_BASE_URL to the throwaway web app on port 3900");
test.skip(({ baseURL }) => !onPort3900(baseURL), "The base URL must be the throwaway web app on port 3900");
test.skip(!BASE, "Set E2E_TIME_BASE to the brand's API path");
test.describe.configure({ mode: "serial" });

const SIZES: [number, number][] = [[1640, 900], [1440, 900], [1280, 800], [1024, 768], [768, 1024], [390, 844], [1920, 1080]];
const TWO_COLUMNS = new Set([1640, 1920]);
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

type Rect = { left: number; right: number; top: number; bottom: number; width: number; height: number };

/** Every box the checks need, read in one go. */
function measure(page: Page) {
  return page.evaluate(() => {
    const r = (el: Element | null): Rect | null => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height };
    };
    const card = (id: string) => document.querySelector(`section[aria-labelledby="${id}-h"]`);
    const head = (id: string) => ({ h2: r(document.getElementById(`${id}-h`)), badge: r(card(id)?.firstElementChild?.lastElementChild ?? null) });
    const content = document.getElementById("content")!;
    const aside = document.querySelector('aside[aria-label="Bois & Chiffons"]');
    const asideRect = aside && getComputedStyle(aside).position === "static" ? r(aside) : null;
    return {
      vw: document.documentElement.clientWidth,
      board: r(content.firstElementChild),
      assistant: asideRect,
      zone: r(card("time-zone")),
      schedule: r(card("posting-schedule")),
      zoneHead: head("time-zone"),
      scheduleHead: head("posting-schedule"),
      search: r(card("time-zone")?.querySelector('[role="combobox"]') ?? null),
      time: r(card("posting-schedule")?.querySelector("input:not([type=checkbox])") ?? null),
      chips: [...(card("posting-schedule")?.querySelectorAll("input[type=checkbox]") ?? [])].map((i) => r(i.parentElement)!),
      summary: r(card("posting-schedule")?.querySelector("[aria-live=polite]") ?? null),
      notice: r(document.querySelector("#time-zone-notice > p")),
      overflow: { content: content.scrollWidth - content.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth },
    };
  });
}

async function check(page: Page, w: number) {
  const m = await measure(page);
  const zone = m.zone!;
  const schedule = m.schedule!;
  // Two columns side by side, or stacked.
  if (TWO_COLUMNS.has(w)) {
    expect(Math.abs(zone.top - schedule.top)).toBeLessThanOrEqual(1);
    expect(schedule.left).toBeGreaterThan(zone.right);
  } else {
    expect(schedule.top).toBeGreaterThan(zone.bottom);
  }
  // The width is used: 24 px to the docked assistant, else to the window's edge. Nothing sits under the assistant.
  if (w >= 1280) {
    expect(m.assistant).not.toBeNull();
    expect(m.assistant!.left - m.board!.right).toBeGreaterThanOrEqual(0);
    expect(m.assistant!.left - m.board!.right).toBeLessThanOrEqual(25);
    for (const c of [zone, schedule]) expect(c.right).toBeLessThanOrEqual(m.assistant!.left);
  } else {
    expect(m.vw - m.board!.right).toBeLessThanOrEqual(25);
  }
  expect(m.overflow.content).toBeLessThanOrEqual(0);
  expect(m.overflow.doc).toBeLessThanOrEqual(0);
  // Title and status on one line (the schedule's wraps at 390 only, plan §4.5).
  expect(Math.abs(m.zoneHead.badge!.top - m.zoneHead.h2!.top)).toBeLessThanOrEqual(4);
  if (w !== 390) expect(Math.abs(m.scheduleHead.badge!.top - m.scheduleHead.h2!.top)).toBeLessThanOrEqual(4);
  // Controls keep their size.
  expect(m.search!.height).toBeGreaterThanOrEqual(44);
  expect(m.search!.width).toBeGreaterThanOrEqual(280);
  expect(m.time!.height).toBeGreaterThanOrEqual(44);
  expect(m.chips).toHaveLength(7);
  for (const c of m.chips) {
    expect(c.height).toBeGreaterThanOrEqual(44);
    expect(c.width).toBeGreaterThanOrEqual(48);
  }
  // Text stays readable width.
  expect(m.summary!.width).toBeLessThanOrEqual(680);
  if (m.notice) expect(m.notice.width).toBeLessThanOrEqual(680);
  return m;
}

/** The viewport, then the bottom of the scrolling main area when it scrolls. */
async function shoot(page: Page, name: string) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  const scrolls = await page.evaluate(() => {
    const c = document.getElementById("content")!;
    if (c.scrollHeight <= c.clientHeight) return false;
    c.scrollTop = c.scrollHeight;
    return true;
  });
  if (scrolls) await page.screenshot({ path: path.join(SHOTS, `${name}-bottom.png`) });
  await page.evaluate(() => (document.getElementById("content")!.scrollTop = 0));
}

test("reset the brand's zone and schedule", async ({ page }) => {
  const put = (p: string, body: unknown) => page.request.put(`${BASE}/${p}`, { data: body, headers: { Origin: ORIGIN } });
  expect((await put("time-zone", { timeZone: null })).ok()).toBe(true);
  expect((await put("posting-slots", { postingSlots: null })).ok()).toBe(true);
});

for (const [w, h] of SIZES) {
  test(`layout at ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/settings?tab=timezone");
    const schedule = page.getByRole("region", { name: "Default posting schedule" });
    await expect(schedule).toBeVisible();
    await expect(page.getByRole("region", { name: "Business time zone" }).getByText("Not set · UTC")).toBeVisible();
    await check(page, w);
    await shoot(page, `after-${w}x${h}`);

    // Long values: every day ticked and a long zone picked, not saved (the notice and both ghost buttons show).
    for (const d of DAYS) await schedule.getByRole("checkbox", { name: d }).check({ force: true });
    const box = page.getByRole("combobox", { name: "Find a time zone" });
    await box.fill("New Salem");
    await expect(page.getByRole("option", { name: /New Salem/ }).first()).toBeVisible();
    await box.press("ArrowDown");
    await box.press("Enter");
    await expect(page.locator("#time-zone-notice")).toBeVisible();
    await expect(schedule.getByRole("button", { name: "Use channel defaults" })).toBeVisible();
    await check(page, w);
    await shoot(page, `after-${w}x${h}-states`);
  });
}
