import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AD_WORDS } from "@/components/performance/ad-words";
import { AdsTiles, ADS_AVERAGES_NOTE, PLATFORM_NOTE } from "@/components/performance/ads-tab";
import { previousRange, tileDelta, tileSets, TILE_ORDER } from "@/components/performance/ads-tiles";
import type { AdsDaysCurrency, AdsDaysDto, AdsFigures, AdsSummaryDto, AdsTotals } from "@/shared";

const totals = (currency: string, spend: string, purchases = 4): AdsTotals => ({ currency, spend, purchases, purchaseValue: "400.00", roas: 4, costPerPurchase: "25.00" });
const figures = (currency: string, clicks: number, impressions: number, cpc: string | null = "1.00"): AdsFigures => ({
  ...totals(currency, "100.00"), clicks, impressions, ctr: impressions ? clicks / impressions : null, cpc, cpm: "5.00",
});
const days = (...c: AdsFigures[]): AdsDaysDto => ({ currencies: c.map((t): AdsDaysCurrency => ({ currency: t.currency, totals: t, days: [] })), synced: {} });
const summary = (over: Partial<AdsSummaryDto> = {}): AdsSummaryDto => ({
  totals: [totals("INR", "900.00"), totals("EUR", "100.00")],
  previous: [totals("EUR", "80.00"), totals("INR", "450.00")],
  previousRange: { from: "2026-10-04", to: "2026-10-31" },
  byPlatform: [{ platform: "GOOGLE", totals: [], previous: [], previousCovered: true }, { platform: "META", totals: [], previous: [], previousCovered: false }],
  previousCovered: false,
  ...over,
});
const labels = (html: string) => [...html.matchAll(/<dt class="[^"]*">([^<]+)<\/dt>/g)].map((m) => m[1]);

describe("ads tiles (R1)", () => {
  it("the previous range is the same length, just before (the server's previousRange rule)", () => {
    expect(previousRange({ from: "2026-11-01", to: "2026-11-28" })).toEqual({ from: "2026-10-04", to: "2026-10-31" });
    expect(previousRange({ from: "2026-03-01", to: "2026-03-01" })).toEqual({ from: "2026-02-28", to: "2026-02-28" });
  });

  it("order and words per tab: Google leads with Cost, Meta with Orders", () => {
    const set = tileSets(summary(), days(figures("INR", 50, 1000)), days(figures("INR", 40, 1000)), "GOOGLE").slice(0, 1);
    expect(labels(renderToStaticMarkup(h(AdsTiles, { sets: set, platform: "GOOGLE" })))).toEqual(["Cost", "Orders", "Order value", "ROAS", "Cost per order", "Clicks", "Impressions", "CTR", "Average CPC"]);
    expect(labels(renderToStaticMarkup(h(AdsTiles, { sets: set, platform: "META" })))).toEqual(["Orders", "Order value", "Cost", "ROAS", "Cost per order", "Clicks", "Impressions", "CTR", "Average CPC"]);
    expect(TILE_ORDER.GOOGLE.map((k) => AD_WORDS[k])).toEqual(["Cost", "Orders", "Order value", "ROAS", "Cost per order", "Clicks", "Impressions", "CTR", "Average CPC"]);
    expect(PLATFORM_NOTE.META).toMatch(/^Meta Ads: orders, order value and ROAS/);
    expect(PLATFORM_NOTE.GOOGLE).toMatch(/^Google Ads: orders are conversions/);
  });

  it("previous figures are matched by currency, never by index, when the spend order swaps", () => {
    const sets = tileSets(summary(), days(figures("EUR", 10, 100), figures("INR", 50, 1000)), days(figures("INR", 25, 1000), figures("EUR", 20, 100)), "GOOGLE");
    expect(sets.map((s) => s.currency)).toEqual(["INR", "EUR"]);
    expect(sets[0].prev?.spend).toBe("450.00");
    expect(sets[0].prev?.clicks).toBe(25);
    expect(sets[1].prev?.spend).toBe("80.00");
    expect(sets[1].prev?.clicks).toBe(20);
    expect(sets[0].now.clicks).toBe(50);
  });

  it("coverage comes from the platform's own byPlatform entry", () => {
    const s = summary();
    expect(tileSets(s, days(), days(), "GOOGLE")[0].compare).toBe(true);
    expect(tileSets(s, days(), days(), "META")[0].compare).toBe(false);
    expect(tileSets({ ...s, byPlatform: [] }, days(), days(), "GOOGLE")[0].compare).toBe(false);
    const html = renderToStaticMarkup(h(AdsTiles, { sets: tileSets(s, days(figures("INR", 50, 1000)), days(figures("INR", 40, 1000)), "META"), platform: "META" }));
    expect(html).not.toContain("was ");
  });

  it("CTR's delta is in points, the others a relative %, with ▲ ▼ in neutral ink", () => {
    const now = figures("INR", 30, 1000); // 3.0 %
    const prev = figures("INR", 28, 1000); // 2.8 %
    expect(tileDelta("ctr", now, prev)).toEqual({ dir: "up", text: "0.20 pts" });
    expect(tileDelta("ctr", prev, now)).toEqual({ dir: "down", text: "0.20 pts" });
    expect(tileDelta("clicks", now, prev)).toEqual({ dir: "up", text: "7%" });
    expect(tileDelta("clicks", prev, now)).toEqual({ dir: "down", text: "7%" });
    expect(tileDelta("clicks", now, now)).toEqual({ dir: null, text: "0%" });
    expect(tileDelta("cpc", { ...now, cpc: null }, prev)).toBeNull();
    expect(tileDelta("ctr", figures("INR", 1441, 100_000), figures("INR", 1411, 100_000))).toEqual({ dir: "up", text: "0.03 pts" }); // never "0.0 pts" for a real move
    const html = renderToStaticMarkup(h(AdsTiles, { sets: tileSets(summary(), days(now), days(prev), "GOOGLE").slice(0, 1), platform: "GOOGLE" }));
    expect(html).toContain('<span aria-hidden="true">▲</span><span class="sr-only">up</span> 0.20 pts · was 2.80%');
    expect(html).toContain('<span aria-hidden="true">▲</span><span class="sr-only">up</span> 100% · was ₹450.00'); // cost 900 vs 450
    expect(html).not.toContain("text-success-ink");
    expect(html).not.toContain("text-warning-ink");
  });

  it("one line under the tiles says the averages are worked out from the totals (Q3)", () => {
    const html = renderToStaticMarkup(h(AdsTiles, { sets: tileSets(summary(), days(), days(), "GOOGLE"), platform: "GOOGLE" }));
    expect(ADS_AVERAGES_NOTE).toBe("Averages are worked out from the totals, so they can differ from reports that add up daily averages.");
    expect(html.split(ADS_AVERAGES_NOTE).length - 1).toBe(1); // once, under every currency's tiles
    expect(html).toContain("In INR");
    expect(html).toContain("In EUR");
  });
});
