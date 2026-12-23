// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { rangeLabel } from "@/components/data/date-range";
import { PerformanceSummary } from "@/components/workspace/performance-summary";

/** The Overview's ad figures end on the last day Meta and Google Ads both have; its sales on yesterday. */
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-21T10:00:00Z") }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const source = (kind: string, syncedThrough: string, over = {}) => ({ id: kind, kind, label: kind, status: "ACTIVE", sync: null, syncedThrough, reportsInZone: null, lastResult: { at: "2026-12-21T04:00:00Z", okAt: "2026-12-21T04:00:00Z", reason: null, count: 1, error: null }, ...over });
async function show(...ads: object[]) {
  const asked: string[] = [];
  const total = { currency: "EUR", spend: "120.00", purchases: 3, purchaseValue: "360.00", roas: 3, costPerPurchase: "40.00" };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(url);
    return new Response(JSON.stringify(url.endsWith("/data-sources") ? { sources: [...ads, source("SHOPIFY_ORDERS", "2026-12-20")], timeZone: "UTC" } : url.includes("/ads/") ? { totals: [total], previous: [], byPlatform: [], previousCovered: true } : { currencies: [], unread: [], comparable: true }), { headers: { "content-type": "application/json" } });
  }));
  const { container } = render(createElement(PerformanceSummary, { base: "/b", ads: true, sales: true }));
  await screen.findByText("Ad spend");
  return { text: container.textContent!, html: container.innerHTML, asked };
}

it("Google Ads two days behind Meta: both to Google's last day, said beside the figures and in their links", async () => {
  const { text, html, asked } = await show(source("META_ADS", "2026-12-20"), source("GOOGLE_ADS", "2026-12-18"));
  expect(asked).toContain("/b/ads/summary?from=2026-11-21&to=2026-12-18&ratio=0");
  expect(asked).toContain("/b/sales/summary?from=2026-11-23&to=2026-12-20");
  expect(text).toContain(`${rangeLabel({ from: "2026-11-21", to: "2026-12-18" })}, the last days synced`);
  expect(html).toContain("from=2026-11-21&amp;to=2026-12-18");
});

it("Google Ads part-way its first sync: Meta alone to its own last day, and said so", async () => {
  const { text, asked } = await show(source("META_ADS", "2026-12-20"), source("GOOGLE_ADS", "2026-07-20", { firstSync: true }));
  expect(asked).toContain("/b/ads/summary?from=2026-11-23&to=2026-12-20&platform=META&ratio=0");
  expect(text).toContain("Google Ads is still being read, so it isn't counted yet");
  expect(text).not.toContain("the last days synced");
});

it("synced to yesterday: no dates of its own; a disconnected account doesn't hold the others back", async () => {
  const { text, asked } = await show(source("META_ADS", "2026-12-20"), source("GOOGLE_ADS", "2026-07-01", { disconnected: true }));
  expect(asked).toContain("/b/ads/summary?from=2026-11-23&to=2026-12-20&ratio=0");
  expect(text).not.toContain("the last days synced");
});
