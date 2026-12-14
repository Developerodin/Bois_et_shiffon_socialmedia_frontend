import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdsTiles, ADS_AVERAGES_NOTE, PLATFORM_NOTE } from "@/components/performance/ads-tab";
import { tileDelta, tileSets, TILE_ORDER, type TileFigures } from "@/components/performance/ads-tiles";
import type { AdsFigures, AdsReport, AdsSummaryDto, AdsTotals } from "@/shared";

const totals = (currency: string, spend: string, purchases = 4): AdsTotals => ({ currency, spend, purchases, purchaseValue: "400.00", roas: 4, costPerPurchase: "25.00" });
const figures = (currency: string, clicks: number, impressions: number, spend = "100.00"): AdsFigures => ({
  ...totals(currency, spend), clicks, impressions, ctr: impressions ? clicks / impressions : null, cpc: "1.00", cpm: "5.00",
});
const report = (over: Partial<AdsReport> = {}): AdsReport => ({
  now: [figures("EUR", 50, 1000, "900.00")],
  previous: [figures("EUR", 40, 1000, "450.00")],
  counts: { now: { campaigns: 11, active: 8 }, previous: { campaigns: 15, active: 8 } },
  noRate: { now: [], previous: [] },
  ...over,
});
const summary = (over: Partial<AdsSummaryDto> = {}): AdsSummaryDto => ({
  totals: [totals("INR", "90000.00")],
  previous: [totals("INR", "45000.00")],
  previousRange: { from: "2026-10-04", to: "2026-10-31" },
  byPlatform: [{ platform: "GOOGLE", totals: [], previous: [], previousCovered: true }, { platform: "META", totals: [], previous: [], previousCovered: true }],
  previousCovered: true,
  report: report(),
  ...over,
});
const labels = (html: string) => [...html.matchAll(/<dt class="[^"]*">([^<]+)<\/dt>/g)].map((m) => m[1]);
const tiles = (s: AdsSummaryDto, platform: "GOOGLE" | "META") => renderToStaticMarkup(h(AdsTiles, { sets: tileSets(s, platform), platform }));

describe("ads tiles (R2: the summary's report, in euros)", () => {
  it("order and words per tab: Meta leads with #Campaigns, #Active, then Orders; Google keeps Cost first, the counts last", () => {
    expect(labels(tiles(summary(), "META"))).toEqual(["#Campaigns", "#Active", "Add to carts", "Orders", "Order value", "Cost", "ROAS", "Clicks", "Impressions", "CTR", "Average CPC", "Cost per order"]);
    expect(labels(tiles(summary(), "GOOGLE"))).toEqual(["Cost", "Orders", "Order value", "ROAS", "Cost per order", "Clicks", "Impressions", "CTR", "Average CPC", "#Campaigns", "#Active"]);
    expect(TILE_ORDER.META.slice(0, 2)).toEqual(["campaigns", "active"]);
    expect(PLATFORM_NOTE.META).toMatch(/^Meta Ads: orders, order value and ROAS/);
  });

  it("the euro set is first and carries the counts; a currency left without a rate is its own section, no counts, saying why", () => {
    const s = summary({ report: report({ now: [figures("EUR", 50, 1000), figures("USD", 5, 100)], previous: [figures("USD", 4, 100), figures("EUR", 40, 1000)] }) });
    const sets = tileSets(s, "META");
    expect(sets.map((x) => [x.currency, x.now.campaigns, x.prev?.clicks])).toEqual([["EUR", 11, 40], ["USD", undefined, 4]]);
    const html = tiles(s, "META");
    expect(html).toContain("In EUR");
    expect(html).toContain("No euro rate is set for USD on these days, so these amounts stay in USD.");
    expect(html.split("#Campaigns").length - 1).toBe(1);
  });

  it("amounts read in euros; was figures and ▲ ▼ deltas in neutral ink, the counts' too", () => {
    const html = tiles(summary(), "META");
    expect(html).toContain("€900");
    expect(html).not.toContain("₹");
    expect(html).toContain('<span aria-hidden="true">▲</span><span class="sr-only">up</span> 100% · was €450'); // cost 900 vs 450
    expect(html).toContain('<span aria-hidden="true">▼</span><span class="sr-only">down</span> 27% · was 15'); // #Campaigns 11 vs 15
    expect(html).not.toContain("text-success-ink");
    expect(html).not.toContain("about");
  });

  it("#Active with no day held in the period reads —", () => {
    const html = tiles(summary({ report: report({ counts: { now: { campaigns: 0, active: null }, previous: { campaigns: 2, active: 1 } } }) }), "META");
    expect(html).toContain("No day held in these dates");
  });

  it("days without a rate in either period hide the figures' deltas, never the counts'", () => {
    const sets = tileSets(summary({ report: report({ noRate: { now: [], previous: ["2026-10-30"] } }) }), "META");
    expect(sets[0].figureDeltas).toBe(false);
    const html = renderToStaticMarkup(h(AdsTiles, { sets, platform: "META" }));
    expect(html).toContain("27% · was 15");
    expect(html).not.toContain("100% · was €450");
    expect(html).toContain("was €450");
  });

  it("a previous period with every amount unrated: the figures say was —, never an invented €0; the counts compare", () => {
    const s = summary({ report: report({ now: [figures("EUR", 50, 1000)], previous: [figures("INR", 40, 1000)], noRate: { now: [], previous: ["2026-10-05"] } }) });
    const html = tiles(s, "META");
    expect(html).not.toContain("was €0.00");
    expect(html).toMatch(/Cost<\/dt>.*?was —/);
    expect(html).toMatch(/Clicks<\/dt>.*?was —/);
    expect(html).toContain("27% · was 15"); // #Campaigns 11 vs 15
  });

  it("a previous period with no ad days at all (and nothing unrated) still reads 0", () => {
    const html = tiles(summary({ report: report({ previous: [] }) }), "META");
    expect(html).toMatch(/Clicks<\/dt>.*?was 0/);
  });

  it("coverage comes from the platform's own byPlatform entry", () => {
    const s = summary({ byPlatform: [{ platform: "GOOGLE", totals: [], previous: [], previousCovered: true }] });
    expect(tileSets(s, "GOOGLE")[0].compare).toBe(true);
    expect(tileSets(s, "META")[0].compare).toBe(false);
    expect(tiles(s, "META")).not.toContain("was ");
  });

  it("CTR's delta is in points, the others a relative %", () => {
    const f = (clicks: number): TileFigures => figures("EUR", clicks, 1000);
    expect(tileDelta("ctr", f(30), f(28))).toEqual({ dir: "up", text: "0.20 pts" });
    expect(tileDelta("clicks", f(28), f(30))).toEqual({ dir: "down", text: "7%" });
    expect(tileDelta("active", { ...f(1), active: null }, { ...f(1), active: 3 })).toBeNull();
  });

  it("one line under the tiles says the averages are worked out from the totals (Q3)", () => {
    expect(tiles(summary(), "GOOGLE").split(ADS_AVERAGES_NOTE).length - 1).toBe(1);
  });

  it("an older server without the report: the totals alone, no counts", () => {
    const sets = tileSets(summary({ report: undefined }), "META");
    expect(sets.map((x) => [x.currency, x.now.spend, x.now.clicks, x.now.campaigns])).toEqual([["INR", "90000.00", null, undefined]]);
  });

  it("Add to carts (R4): the funnel's count with a delta; — with how many campaign days aren't read when funnelMissing > 0", () => {
    const funnel = (adds: number | null, missing = 0): AdsFigures => ({ ...figures("EUR", 50, 1000, "900.00"), addsToCart: adds, paymentInfo: adds, funnelMissing: missing });
    const tile = (html: string) => html.slice(html.indexOf(">Add to carts<"), html.indexOf(">Orders<"));
    const shown = tile(tiles(summary({ report: report({ now: [funnel(2102)], previous: [funnel(991)] }) }), "META"));
    expect(shown).toContain("2,102");
    expect(shown).toContain('<span aria-hidden="true">▲</span><span class="sr-only">up</span> 112% · was 991');
    const missing = tile(tiles(summary({ report: report({ now: [funnel(null, 3)], previous: [funnel(991)] }) }), "META"));
    expect(missing).toContain("—");
    expect(missing).toContain("Not available for 3 campaign days");
    expect(missing).not.toContain("▲");
    expect(tile(tiles(summary({ report: report({ now: [funnel(null, 1)] }) }), "META"))).toContain("Not available for 1 campaign day<");
    // The period before not all read: "was —", no delta.
    expect(tile(tiles(summary({ report: report({ now: [funnel(10)], previous: [funnel(null, 2)] }) }), "META"))).toContain("was —");
    expect(labels(tiles(summary(), "GOOGLE"))).not.toContain("Add to carts");
  });
});
