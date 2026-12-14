// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdsTab } from "@/components/performance/ads-tab";
import type { AdsFigures, AdsTotals, DataSourceDto } from "@/shared";

/** The tab on R2's summary report: three requests (no previous-days one), tiles in euros with the counts, the caption. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const source: DataSourceDto = { id: "s1", kind: "GOOGLE_ADS", status: "ACTIVE", lastResult: null, sync: null, syncedThrough: "2026-11-30", reportsInZone: "Europe/Paris" } as DataSourceDto;
const t = (spend: string, currency = "INR"): AdsTotals => ({ currency, spend, purchases: 4, purchaseValue: "400.00", roas: 4, costPerPurchase: "25.00" });
const f = (clicks: number, spend = "100.00"): AdsFigures => ({ ...t(spend, "EUR"), clicks, impressions: 1000, ctr: clicks / 1000, cpc: "1.00", cpm: "5.00" });
const answer = (noRate: string[] = []) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    const u = new URL(String(url), "http://x");
    if (u.pathname.endsWith("/ads/summary")) {
      return json({
        totals: [t("10000.00")], previous: [t("8000.00")], previousRange: { from: "2026-10-04", to: "2026-10-31" },
        byPlatform: [{ platform: "GOOGLE", totals: [], previous: [], previousCovered: true }], previousCovered: true,
        report: { now: [f(50)], previous: [f(40, "80.00")], counts: { now: { campaigns: 3, active: 2 }, previous: { campaigns: 4, active: 2 } }, noRate: { now: noRate, previous: [] } },
      });
    }
    if (u.pathname.endsWith("/ads/campaigns")) return json({ campaigns: [] });
    if (u.pathname.endsWith("/ads/days")) return json({ currencies: [{ currency: "EUR", totals: f(50), days: [] }], synced: { GOOGLE: { from: "2026-06-01", through: "2026-11-30" } } });
    return json({ connections: [], providers: [], budgets: [], pacing: [] });
  }));
  return asked;
};
const tab = () => createElement(AdsTab, { workspaceId: "w", brandId: "b", platform: "GOOGLE", range: { from: "2026-11-01", to: "2026-11-28" }, sources: [source], canManage: false, canSetBudgets: false, onSourceChanged: () => {} });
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
