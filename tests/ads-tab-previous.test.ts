// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdsTab } from "@/components/performance/ads-tab";
import type { AdsFigures, AdsTotals, DataSourceDto } from "@/shared";

/** The tiles' previous-period request (R1): its URL, and that its failure never blanks the tab. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const source: DataSourceDto = { id: "s1", kind: "GOOGLE_ADS", status: "ACTIVE", lastResult: null, sync: null, syncedThrough: "2026-11-30", reportsInZone: "Europe/Paris" } as DataSourceDto;
const t = (spend: string): AdsTotals => ({ currency: "EUR", spend, purchases: 4, purchaseValue: "400.00", roas: 4, costPerPurchase: "25.00" });
const f = (clicks: number): AdsFigures => ({ ...t("100.00"), clicks, impressions: 1000, ctr: clicks / 1000, cpc: "1.00", cpm: "5.00" });
const answer = (previousDays: "ok" | "fail") => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    const u = new URL(String(url), "http://x");
    if (u.pathname.endsWith("/ads/summary")) return json({ totals: [t("100.00")], previous: [t("80.00")], previousRange: { from: "2026-10-04", to: "2026-10-31" }, byPlatform: [{ platform: "GOOGLE", totals: [], previous: [], previousCovered: true }], previousCovered: true });
    if (u.pathname.endsWith("/ads/campaigns")) return json({ campaigns: [] });
    if (u.pathname.endsWith("/ads/days")) {
      const before = u.searchParams.get("from") === "2026-10-04";
      if (before && previousDays === "fail") return json({ detail: "Something went wrong." }, 500);
      return json({ currencies: [{ currency: "EUR", totals: f(before ? 40 : 50), days: [] }], synced: { GOOGLE: { from: "2026-06-01", through: "2026-11-30" } } });
    }
    return json({ connections: [], providers: [], budgets: [], pacing: [] });
  }));
  return asked;
};
const tab = () => createElement(AdsTab, { workspaceId: "w", brandId: "b", platform: "GOOGLE", range: { from: "2026-11-01", to: "2026-11-28" }, sources: [source], canManage: false, canSetBudgets: false, onSourceChanged: () => {} });
const tile = async (label: string) => (await screen.findByText(label, { selector: "dt" })).parentElement!;

it("asks ads/days for the same length just before, for this platform, beside the other three", async () => {
  const asked = answer("ok");
  render(tab());
  await waitFor(() => expect(asked.filter((u) => u.includes("/ads/days"))).toHaveLength(2));
  expect(asked).toContain("/api/v1/workspaces/w/brands/b/ads/days?from=2026-10-04&to=2026-10-31&platform=GOOGLE");
  expect(within(await tile("Clicks")).getByText(/was 40/).textContent).toMatch(/25% · was 40$/);
});

it("when that request fails the tab still shows, and the four tiles from it say was —", async () => {
  answer("fail");
  render(tab());
  expect(within(await tile("Clicks")).getByText(/was/).textContent).toBe("was —");
  expect(within(await tile("CTR")).getByText(/was/).textContent).toBe("was —");
  expect(within(await tile("Cost")).getByText(/was/).textContent).toMatch(/25% · was €80\.00$/);
  expect(screen.queryByText("Something went wrong.")).toBeNull();
});
