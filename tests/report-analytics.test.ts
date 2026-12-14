import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdsBreakdownReport, placementName } from "@/components/performance/ads-breakdown";
import { reportNote } from "@/components/performance/ads-tab";
import { WebsiteReport } from "@/components/performance/website-tab";
import type { AdsBreakdown, AdsSlice, SiteAnalytics } from "@/shared";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const slice = (spend: string, purchases: number, value = "0"): AdsSlice => ({ spend, impressions: 10, linkClicks: 5, purchases, purchaseValue: value });

const site = (over: Partial<SiteAnalytics> = {}): SiteAnalytics => ({
  currency: "EUR", timeZone: "Europe/Paris", range: { from: "2026-12-01", to: "2026-12-02" }, previousRange: { from: "2026-11-29", to: "2026-11-30" },
  totals: { users: 80, newUsers: 70, sessions: 100, engagementRate: 0.645, purchases: 4, revenue: 800 },
  previous: { users: 70, newUsers: 60, sessions: 50, engagementRate: 0.6, purchases: 2, revenue: 400 },
  days: [{ day: "2026-12-01", sessions: 60, purchases: 3, revenue: 600 }, { day: "2026-12-02", sessions: 40, purchases: 1, revenue: 200 }],
  channels: [{ name: "Unassigned", sessions: 55, purchases: 1, revenue: 100 }, { name: "Direct", sessions: 45, purchases: 3, revenue: 700 }],
  pages: [], countries: [], devices: [{ name: "mobile", sessions: 100, purchases: 4, revenue: 800 }],
  steps: [{ step: "view_item", users: 50 }, { step: "add_to_cart", users: 5 }, { step: "begin_checkout", users: 6 }, { step: "purchase", users: 4 }],
  readAt: "2026-12-03T08:00:00.000Z", ...over,
});
const website = (r: SiteAnalytics) => text(renderToStaticMarkup(createElement(WebsiteReport, { name: "Shop", r })));

describe("Website", () => {
  it("compares with the period before and explains a large Unassigned share", () => {
    const html = website(site());
    expect(html).toContain("+100% · was 50");
    expect(html).toContain("55% of visits are “Unassigned”");
    expect(html).toContain("Phone");
    expect(html).toContain("never add their purchases together");
  });

  it("shows no purchase or revenue words to people who can't see sales", () => {
    const bare = { purchases: null, revenue: null };
    const html = website(site({
      totals: { ...site().totals, ...bare }, previous: { ...site().previous, ...bare }, steps: null,
      days: site().days.map((d) => ({ ...d, ...bare })), channels: site().channels.map((c) => ({ ...c, ...bare })), devices: [],
    }));
    expect(html).toContain("Visits");
    expect(html).not.toMatch(/Purchases|Revenue|Steps to a purchase/);
  });

  it("no visits at all reads as zeros, not as broken figures", () => {
    const zero = { users: 0, newUsers: 0, sessions: 0, engagementRate: null, purchases: 0, revenue: 0 };
    const html = website(site({ totals: zero, previous: zero, channels: [], devices: [], days: [{ day: "2026-12-01", sessions: 0, purchases: 0, revenue: 0 }], steps: site().steps!.map((s) => ({ ...s, users: 0 })) }));
    expect(html).not.toMatch(/NaN|Infinity/);
  });
});

describe("Meta breakdown", () => {
  const b: AdsBreakdown = {
    currency: "INR", range: { from: "2026-12-01", to: "2026-12-02" }, reach: 1000, frequency: 3.23,
    steps: [{ step: "link_click", count: 200 }, { step: "landing_page_view", count: 100 }, { step: "add_to_cart", count: 10 }, { step: "initiate_checkout", count: 5 }, { step: "purchase", count: 2 }],
    placements: [{ platform: "facebook", position: "feed", ...slice("1000", 10, "9000") }, { platform: "instagram", position: "instagram_reels", ...slice("500", 9, "9000") }, { platform: "threads", position: "threads_feed", ...slice("0", 0) }],
    people: [{ age: "25-34", gender: "female", ...slice("100", 1) }, { age: "25-34", gender: "male", ...slice("50", 0) }, { age: "Unknown", gender: "unknown", ...slice("1", 0) }],
    countries: [{ country: "FR", ...slice("1500", 19) }, { country: "GB", ...slice("0", 0) }], readAt: "2026-12-03T08:00:00.000Z",
  };
  const html = text(renderToStaticMarkup(createElement(AdsBreakdownReport, { b, currency: "INR" })));

  it("gives a cost per purchase from 10 purchases, else says too few", () => {
    expect(html).toContain("9.00×");
    expect(html).toMatch(/Instagram reels ₹500\.00 9 Too few —/);
    expect(html).not.toContain("Threads feed"); // nothing spent there
    expect(html).toContain("50.0%");
    expect(html).toContain("All spend went to France.");
  });

  it("says how the money was converted: euros at the period's rates, or left in the account's currency without a rate (R2)", () => {
    const render = (over: Partial<AdsBreakdown>) => text(renderToStaticMarkup(createElement(AdsBreakdownReport, { b: { ...b, ...over }, currency: over.currency ?? b.currency! })));
    expect(render({ currency: "EUR", converted: "range_average" })).toContain("Amounts in euros at the period's rates (each day's rate, weighted by its spend).");
    expect(render({ converted: null })).toContain("No euro rate is set for INR for these days, so these amounts are in INR.");
    expect(html).not.toMatch(/period's rates|No euro rate/); // a euro account, or an older server: no line
  });

  it("names Meta's placements, one it adds later included", () => {
    expect([placementName("instagram", "instagram_stories"), placementName("audience_network", "an_classic"), placementName("unknown", "unknown"), placementName("facebook", "new_spot")])
      .toEqual(["Instagram stories", "Audience Network classic", "Not known", "Facebook new spot"]);
  });
});

it("the report note: euros at the day's set rate; days without a rate named, a few then a count; only the period before: changes hidden", () => {
  const base = { totals: [], previous: [], previousRange: { from: "2026-11-01", to: "2026-11-07" }, byPlatform: [], previousCovered: true };
  const report = (now: string[], previous: string[] = []) => ({ ...base, report: { now: [], previous: [], counts: { now: { campaigns: 0, active: null }, previous: { campaigns: 0, active: null } }, noRate: { now, previous } } });
  expect(reportNote(base)).toBeNull();
  expect(reportNote(report([]))).toBe("In euros, each day at the rate set for that day.");
  expect(reportNote(report(["2026-11-09"]))).toMatch(/No euro rate is set for 1 day \(9 Nov 2026\): those amounts are shown in their own currency, and the changes are hidden\.$/);
  const seven = ["01", "02", "03", "04", "05", "06", "07"].map((d) => `2026-11-${d}`);
  expect(reportNote(report(seven))).toMatch(/7 days \(1 Nov 2026, 2 Nov 2026, 3 Nov 2026, 4 Nov 2026, 5 Nov 2026, and 2 more\)/);
  expect(reportNote(report([], ["2026-10-30"]))).toMatch(/period before have no euro rate, so the changes are hidden\.$/);
});
