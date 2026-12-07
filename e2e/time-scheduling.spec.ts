import path from "node:path";
import { expect as baseExpect, test, type Page, type Request } from "@playwright/test";
import { authFile } from "./global-setup";

/**
 * Settings → Time & scheduling as the owner (and once as a viewer), on a THROWAWAY database only: it saves and clears
 * the business's time zone and posting schedule. Run against apps started by hand on 3900/3901 (never the dev servers
 * on 3100/3101: it skips unless PLAYWRIGHT_BASE_URL is set and both it and the base URL use port 3900), with
 * `-c playwright.t2.config.ts`, `E2E_ROLES=owner,viewer` and
 * `E2E_TIME_BASE=/api/v1/workspaces/<workspaceId>/brands/<brandId>` (the brand the owner's shell opens). The browser
 * sits in New York, so its zone differs from the business's. Screenshots go to E2E_SHOTS (default e2e/screenshots/).
 * The Planner's use of the zone and the schedule is checked separately (server HANDOVER, 2026-12-07).
 */
test.setTimeout(240_000);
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
// It writes to the brand: only ever against the throwaway apps on 3900, never the dev servers on 3100.
test.skip(!onPort3900(ORIGIN), "Set PLAYWRIGHT_BASE_URL to the throwaway web app on port 3900");
test.skip(({ baseURL }) => !onPort3900(baseURL), "The base URL must be the throwaway web app on port 3900");
test.skip(!BASE, "Set E2E_TIME_BASE to the brand's API path");

/** Clear both settings through the API, as the owner (Origin: the server refuses cookie writes without it). */
async function reset(page: Page) {
  const put = (p: string, body: unknown) => page.request.put(`${BASE}/${p}`, { data: body, headers: { Origin: ORIGIN } });
  expect((await put("time-zone", { timeZone: null })).ok()).toBe(true);
  expect((await put("posting-slots", { postingSlots: null })).ok()).toBe(true);
}

/** The PUTs the page sends, by path end ("time-zone", "posting-slots"). */
function watchPuts(page: Page) {
  const seen: string[] = [];
  page.on("request", (r: Request) => {
    if (r.method() === "PUT") seen.push(new URL(r.url()).pathname.split("/").pop()!);
  });
  return { count: (p: string) => seen.filter((s) => s === p).length };
}

const zoneSection = (page: Page) => page.getByRole("region", { name: "Business time zone" });
const scheduleSection = (page: Page) => page.getByRole("region", { name: "Default posting schedule" });
const box = (page: Page) => page.getByRole("combobox", { name: "Find a time zone" });

async function open(page: Page) {
  await page.goto("/settings?tab=timezone");
  await expect(page.getByRole("tab", { name: "Time & scheduling" })).toHaveAttribute("aria-selected", "true");
  await expect(scheduleSection(page)).toBeVisible();
}

async function pick(page: Page, query: string, option: RegExp) {
  await box(page).fill(query);
  await expect(page.getByRole("option", { name: option }).first()).toBeVisible();
  await box(page).press("ArrowDown");
  await box(page).press("Enter");
}

const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });

test.describe.configure({ mode: "serial" });

test("time zone: unset, pick, save, cancel, unsaved guard", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await reset(page);
  const puts = watchPuts(page);
  await open(page);

  // 1. Nothing saved: UTC, said so, and nothing to save. The browser's zone is a suggestion only.
  await expect(zoneSection(page).getByText("Not set · UTC")).toBeVisible();
  await expect(zoneSection(page).getByText("The calendar and agents use UTC until you save a time zone.")).toBeVisible();
  await expect(scheduleSection(page).getByText("UTC time (no business time zone yet)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save time zone" })).toBeDisabled();
  await box(page).focus();
  await expect(page.getByRole("option", { name: /New York.*your browser/ })).toBeVisible();
  await shot(page, "01-unset-1440");
  await box(page).press("Escape");

  // 2. Pick Kolkata from the keyboard: unsaved, the notice shows, and nothing is sent.
  await pick(page, "kolk", /^Kolkata, India, Asia\/Kolkata, UTC\+05:30/);
  await expect(zoneSection(page).getByText("Unsaved change")).toBeVisible();
  await expect(zoneSection(page).getByText("Posts already scheduled keep their exact moment.", { exact: false })).toBeVisible();
  await expect(zoneSection(page).getByText("Asia/Kolkata", { exact: true })).toBeVisible();
  await shot(page, "02-kolkata-unsaved-1440");
  expect(puts.count("time-zone")).toBe(0);

  // 5. Unsaved: a tab click and a sidebar link to another settings tab both ask first.
  await page.getByRole("tab", { name: "Languages" }).click();
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog", { name: "Discard unsaved changes?" }));
  await expect(dialog).toBeVisible();
  await shot(page, "05-guard-tab-1440");
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByRole("tab", { name: "Time & scheduling" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/tab=timezone/);
  const link = page.locator('a[href="/settings?tab=members"]').first();
  if (await link.isVisible()) {
    await link.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Keep editing" }).click();
    await expect(page).toHaveURL(/tab=timezone/);
    await expect(zoneSection(page).getByText("Unsaved change")).toBeVisible();
  } else test.info().annotations.push({ type: "note", description: "no sidebar link to ?tab=members for this owner" });

  // 3. Save: one PUT, Saved, and the schedule now reads in Kolkata. A refresh keeps it.
  await page.getByRole("button", { name: "Save time zone" }).dblclick();
  await expect(zoneSection(page).getByText("Saved", { exact: true })).toBeVisible();
  expect(puts.count("time-zone")).toBe(1);
  await expect(scheduleSection(page).getByText("Asia/Kolkata time", { exact: true })).toBeVisible();
  await page.reload();
  await expect(zoneSection(page).getByText("Saved", { exact: true })).toBeVisible();
  await expect(scheduleSection(page).getByText("Asia/Kolkata time", { exact: true })).toBeVisible();

  // 4. Paris by country, then Cancel: back to Kolkata, nothing to save.
  await pick(page, "france", /^Paris, France, Europe\/Paris/);
  await expect(zoneSection(page).getByText("will use Europe/Paris", { exact: false })).toBeVisible();
  await expect(scheduleSection(page).getByText("Uses Asia/Kolkata until you save the new time zone", { exact: false })).toBeVisible();
  await zoneSection(page).getByRole("button", { name: "Cancel" }).click();
  await expect(zoneSection(page).getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save time zone" })).toBeDisabled();
});

test("posting schedule: days, 24-hour time, channel defaults, one save each", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const puts = watchPuts(page);
  await open(page);
  const s = scheduleSection(page);
  await expect(s.getByText("Channel defaults", { exact: true })).toBeVisible();
  await expect(s.getByText("each channel's usual days at 09:00 Kolkata time", { exact: false })).toBeVisible();

  // 6 and 7. Mon, Wed, Fri at "1830" typed: shown as 18:30, never AM/PM; saved once.
  for (const d of ["Monday", "Wednesday", "Friday"]) await s.getByRole("checkbox", { name: d }).check({ force: true });
  const time = s.getByLabel("Preferred time");
  await time.fill("1830");
  await time.blur();
  await expect(time).toHaveValue("18:30");
  await expect(s.getByText("The Planner dates the posts it plans on Monday, Wednesday and Friday at 18:30 Kolkata time.")).toBeVisible();
  await shot(page, "06-schedule-unsaved-1440");
  await s.getByRole("button", { name: "Save schedule" }).dblclick();
  await expect(s.getByText("Custom days", { exact: true })).toBeVisible();
  expect(puts.count("posting-slots")).toBe(1);
  await page.reload();
  await expect(scheduleSection(page).getByLabel("Preferred time")).toHaveValue("18:30");
  await expect(scheduleSection(page).getByRole("checkbox", { name: "Wednesday" })).toBeChecked();
  await shot(page, "06-schedule-saved-1440");

  // An invalid time can't be saved; unticking every day equals channel defaults, whatever was typed.
  await scheduleSection(page).getByLabel("Preferred time").fill("25:00");
  await expect(scheduleSection(page).getByText("Enter the time as HH:mm", { exact: false })).toBeVisible();
  await expect(scheduleSection(page).getByRole("button", { name: "Save schedule" })).toBeDisabled();

  // 8. Use channel defaults, then Save: null saved, the defaults summary shows.
  await scheduleSection(page).getByRole("button", { name: "Use channel defaults" }).click();
  await expect(scheduleSection(page).getByText("No days chosen, so", { exact: false })).toBeVisible();
  await scheduleSection(page).getByRole("button", { name: "Save schedule" }).click();
  await expect(scheduleSection(page).getByText("Channel defaults", { exact: true })).toBeVisible();
  await page.reload();
  await expect(scheduleSection(page).getByText("Channel defaults", { exact: true })).toBeVisible();
});

test("responsive: 1280 docked and 390 phone", async ({ page }) => {
  for (const [w, h] of [[1280, 800], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    await scheduleSection(page).getByRole("checkbox", { name: "Tuesday" }).check({ force: true });
    await expect(scheduleSection(page).getByText("Unsaved change")).toBeVisible();
    await box(page).fill("paris");
    await expect(page.getByRole("option", { name: /^Paris, France/ })).toBeVisible();
    await shot(page, `10-open-${w}`);
    // 10. No sideways scroll.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    await box(page).press("Escape");
    await scheduleSection(page).getByRole("button", { name: "Cancel" }).click();
    await shot(page, `10-page-${w}`);
  }
});

test("DST and the year's end in the preview", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const put = (body: unknown) => page.request.put(`${BASE}/time-zone`, { data: body, headers: { Origin: ORIGIN } });
  // 12. Paris the day before spring-forward, and before fall-back.
  expect((await put({ timeZone: "Europe/Paris" })).ok()).toBe(true);
  await page.clock.setFixedTime(new Date("2026-03-28T12:00:00Z"));
  await open(page);
  await expect(zoneSection(page).getByText("Clocks change to UTC+02:00 on Sun, 29 Mar 2026", { exact: false })).toBeVisible();
  await shot(page, "12-dst-spring-1440");
  await page.clock.setFixedTime(new Date("2026-10-24T12:00:00Z"));
  await open(page);
  await expect(zoneSection(page).getByText("Clocks change to UTC+01:00 on Sun, 25 Oct 2026", { exact: false })).toBeVisible();
  // 13. Kiritimati (UTC+14) at 23:30 UTC on 31 Dec: already 1 Jan 2027 there.
  expect((await put({ timeZone: "Pacific/Kiritimati" })).ok()).toBe(true);
  await page.clock.setFixedTime(new Date("2026-12-31T23:30:00Z"));
  await open(page);
  await expect(zoneSection(page).getByText("1 Jan 2027", { exact: false })).toBeVisible();
  await expect(zoneSection(page).getByText("No daylight saving")).toBeVisible();
  await shot(page, "13-year-end-1440");
  // Leave the business on Kolkata, as the Planner check expects.
  expect((await put({ timeZone: "Asia/Kolkata" })).ok()).toBe(true);
});

test.describe("viewer", () => {
  test.use({ storageState: authFile("viewer") });
  test("11. sees the values, can't change them", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    await expect(page.getByRole("button", { name: "Save time zone" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save schedule" })).toHaveCount(0);
    await expect(page.getByText("Ask someone who edits the business context", { exact: false })).toBeVisible();
    await shot(page, "11-viewer-1440");
  });
});
