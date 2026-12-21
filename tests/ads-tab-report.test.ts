// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { rangeLabel } from "@/components/data/date-range";
import { AdsTab } from "@/components/performance/ads-tab";
import type { AdBudgetPlatform, AdsDaysDto, AdsFigures, AdsTotals, DataSourceDto } from "@/shared";

/** The tab on R2's summary report: three requests (no previous-days one), tiles in euros with the counts, the caption. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const source: DataSourceDto = { id: "s1", kind: "GOOGLE_ADS", status: "ACTIVE", lastResult: null, sync: null, syncedThrough: "2026-11-30", reportsInZone: "Europe/Paris" } as DataSourceDto;
const t = (spend: string, currency = "INR"): AdsTotals => ({ currency, spend, purchases: 4, purchaseValue: "400.00", roas: 4, costPerPurchase: "25.00" });
const f = (clicks: number, spend = "100.00"): AdsFigures => ({ ...t(spend, "EUR"), clicks, impressions: 1000, ctr: clicks / 1000, cpc: "1.00", cpm: "5.00" });
const answer = (noRate: string[] = [], over: { synced?: AdsDaysDto["synced"]; previousCovered?: boolean; empty?: boolean } = {}) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    const u = new URL(String(url), "http://x");
    if (u.pathname.endsWith("/ads/summary")) {
      return json({
        totals: over.empty ? [] : [t("10000.00")], previous: [t("8000.00")], previousRange: { from: "2026-10-04", to: "2026-10-31" },
        byPlatform: [{ platform: "GOOGLE", totals: [], previous: [], previousCovered: true }], previousCovered: over.previousCovered ?? true,
        report: { now: [f(50)], previous: [f(40, "80.00")], counts: { now: { campaigns: 3, active: 2 }, previous: { campaigns: 4, active: 2 } }, noRate: { now: noRate, previous: [] } },
      });
    }
    if (u.pathname.endsWith("/ads/campaigns")) return json({ campaigns: [] });
    if (u.pathname.endsWith("/ads/days")) return json({ currencies: [{ currency: "EUR", totals: f(50), days: [] }], synced: over.synced ?? { GOOGLE: { from: "2026-06-01", through: "2026-11-30" } } });
    return json({ connections: [], providers: [], budgets: [], pacing: [] });
  }));
  return asked;
};
const tab = (platform: AdBudgetPlatform = "GOOGLE") => createElement(AdsTab, { workspaceId: "w", brandId: "b", platform, range: { from: "2026-11-01", to: "2026-11-28" }, sources: [{ ...source, kind: `${platform}_ADS` }], canManage: false, canSetBudgets: false, onSourceChanged: () => {} });
const tile = async (label: string) => (await screen.findByText(label, { selector: "dt" })).parentElement!;

it("asks summary, campaigns and days once each: no previous-days request; the tiles' was comes from the report", async () => {
  const asked = answer();
  render(tab());
  expect(within(await tile("Clicks")).getByText(/was 40/).textContent).toMatch(/25% · was 40$/);
  expect(within(await tile("Cost")).getByText(/was/).textContent).toMatch(/25% · was €80\.00$/);
  expect(within(await tile("#Campaigns")).getByText(/was/).textContent).toMatch(/25% · was 4$/);
  expect(asked.filter((u) => u.includes("/ads/days"))).toHaveLength(1);
  expect(screen.getByText(/In euros, each day at the rate set for that day\./)).toBeTruthy();
  expect(screen.queryByText(/In the ad account's currency/)).toBeNull();
});

it("names the days without a rate in the caption", async () => {
  answer(["2026-11-03"]);
  render(tab());
  expect(await screen.findByText(/No euro rate is set for 1 day \(3 Nov 2026\)/)).toBeTruthy();
});

it("totals that start after the chosen dates say which days they cover, once", async () => {
  const w = { from: "2026-11-10", through: "2026-11-30" };
  const days = rangeLabel({ from: "2026-11-10", to: "2026-11-28" });
  for (const [platform, synced, text] of [
    ["META", { META: w }, `Totals cover ${days} only. Older data isn't here yet.`],
    ["META", { META: { ...w, historyRead: true } }, `Totals cover ${days} only. Meta has nothing older.`],
    ["GOOGLE", { GOOGLE: w }, `Totals cover ${days} only.`],
  ] as const) {
    answer([], { synced, previousCovered: false });
    render(tab(platform));
    expect((await screen.findByRole("note")).textContent).toBe(text);
    expect(document.body.textContent).not.toMatch(/data from|no comparison/i);
    cleanup();
  }
});

it("days Meta never gave are said beside the totals, only those in the chosen dates", async () => {
  const skipped = [{ from: "2025-03-03", to: "2025-03-09" }, { from: "2026-10-30", to: "2026-11-05" }];
  const gone = `Meta didn't give its numbers for ${rangeLabel({ from: "2026-11-01", to: "2026-11-05" })}, so the totals leave them out. Reach, steps, placements, ages and countries are read live and may include them.`;
  for (const [w, text] of [
    [{ from: "2025-01-01", through: "2026-11-30", skipped }, gone],
    [{ from: "2025-01-01", through: "2026-11-30", skipped: skipped.slice(0, 1) }, null],
  ] as const) {
    answer([], { synced: { META: { ...w, skipped: [...w.skipped] } }, previousCovered: false });
    render(tab("META"));
    await tile("Clicks");
    expect(screen.queryByRole("note")?.textContent ?? null).toBe(text);
    cleanup();
  }
});

it("no spend in the days read doesn't read as no spend in the chosen dates", async () => {
  answer([], { synced: { META: { from: "2026-11-10", through: "2026-11-30" } }, previousCovered: false, empty: true });
  render(tab("META"));
  expect(await screen.findByText("No ad spend in the days covered.")).toBeTruthy();
  expect(screen.getByRole("note").textContent).toBe(`Totals cover ${rangeLabel({ from: "2026-11-10", to: "2026-11-28" })} only. Older data isn't here yet.`);
  cleanup();
  answer([], { empty: true });
  render(tab());
  expect(await screen.findByText("No ad spend in these dates.")).toBeTruthy();
  expect(screen.queryByRole("note")).toBeNull();
});

it("dates before everything read: still to come, or nothing there", async () => {
  const w = { from: "2026-12-01", through: "2026-12-20" };
  for (const [platform, synced, text] of [
    ["META", { META: w }, "Not synced for these dates yet."],
    ["META", { META: { ...w, historyRead: true } }, "No numbers for these dates: Meta has nothing before 1 Dec 2026."],
    ["GOOGLE", { GOOGLE: w }, "No numbers for these dates: Google Ads data starts on 1 Dec 2026."],
  ] as const) {
    answer([], { synced, empty: true });
    render(tab(platform));
    expect(await screen.findByText(text)).toBeTruthy();
    cleanup();
  }
});

it("no such label when only the newest days are missing, or only the period before", async () => {
  answer([], { synced: { META: { from: "2026-10-20", through: "2026-11-26" } }, previousCovered: false });
  render(tab("META"));
  expect(await screen.findByText(/Ad data from 20 Oct 2026, so there's no comparison with/)).toBeTruthy();
  expect(screen.queryByRole("note")).toBeNull();
});
