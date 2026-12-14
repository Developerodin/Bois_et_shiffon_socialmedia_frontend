import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdsPairCharts, pairCharts } from "@/components/performance/ads-pair-charts";
import { adsTrend } from "@/components/performance/ads-days";
import { addDays } from "@/lib/data-api";
import type { AdsDaysCurrency, AdsFigures, AdsGridDay } from "@/shared";

const f = (i: number): AdsFigures => ({
  currency: "INR", spend: String(100 + i), purchases: i % 3, purchaseValue: String(400 + 10 * i), roas: 4, costPerPurchase: "50.00", impressions: 1000 + i, clicks: 20 + i, ctr: 0.02, cpc: "5.00", cpm: "100.00",
});
const days = (n: number): AdsGridDay[] => Array.from({ length: n }, (_, i) => ({ day: addDays("2026-11-01", i), state: "full", missing: [], figures: f(i) }));
const inr = (n: number, weeks?: AdsDaysCurrency["weeks"]): AdsDaysCurrency => ({ currency: "INR", totals: f(0), days: days(n), ...(weeks ? { weeks } : {}) });
const keys = (c: ReturnType<typeof pairCharts>[number]) => c.plots.map((p) => p.series.map((s) => `${s.key}:${s.draw}`));

describe("the paired charts (R1)", () => {
  it("six charts from one fixture: four on Google, two on Meta, in the plan's order and words", () => {
    const c = inr(30);
    const google = pairCharts(c, "GOOGLE");
    const meta = pairCharts(c, "META");
    expect(google.map((x) => x.title)).toEqual(["Cost and order value per day", "Impressions, clicks and orders per day", "Orders and order value per day", "Orders and average CPC per day"]);
    expect(meta.map((x) => x.title)).toEqual(["Adds to cart, payment info and orders per day", "Impressions and order value per day", "Cost and order value per day"]);
    expect(keys(google[0])).toEqual([["spend:column", "purchaseValue:line"]]); // one plot, one money axis
    expect(keys(google[1])).toEqual([["impressions:line"], ["clicks:line"], ["purchases:column"]]);
    expect(keys(google[2])).toEqual([["purchases:column"], ["purchaseValue:line"]]);
    expect(keys(google[3])).toEqual([["purchases:column"], ["cpc:line"]]);
    expect(keys(meta[0])).toEqual([["addsToCart:column"], ["paymentInfo:line", "purchases:line"]]); // payment info and orders on one axis
    expect(keys(meta[1])).toEqual([["impressions:line"], ["purchaseValue:line"]]);
    const html = renderToStaticMarkup(h(AdsPairCharts, { c, platform: "GOOGLE", dataFrom: null }));
    expect(html.match(/<figure/g)?.length).toBe(4);
    expect(html).toContain("@min-[48rem]:grid-cols-2");
    expect(renderToStaticMarkup(h(AdsPairCharts, { c, platform: "META", dataFrom: null })).match(/<figure/g)?.length).toBe(3);
  });

  it("figures are picked by key from adsTrend, never by position", () => {
    const c = inr(30);
    const t = adsTrend(c);
    for (const chart of [...pairCharts(c, "GOOGLE"), ...pairCharts(c, "META")]) {
      for (const s of chart.plots.flatMap((p) => p.series)) expect(s.values, `${chart.title} ${s.key}`).toEqual(t.figures.find((x) => x.key === s.key)!.values);
    }
  });

  it("weekly past 92 days: the server's weeks, titled per week", () => {
    const weeks = [0, 7, 14].map((d, i) => ({ day: addDays("2026-11-02", d), state: "full" as const, missing: [], figures: f(i), days: 7 }));
    const charts = pairCharts(inr(3, weeks), "GOOGLE");
    expect(charts.map((x) => x.weekly)).toEqual([true, true, true, true]);
    expect(charts[0].title).toBe("Cost and order value per week");
    expect(charts[0].days.map((d) => d.day)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16"]);
  });

  it("the trend option only on impressions and order value (e)", () => {
    const c = inr(30);
    const all = [...pairCharts(c, "GOOGLE"), ...pairCharts(c, "META")];
    const trended = all.flatMap((x) => x.plots.flatMap((p) => p.series.filter((s) => s.trend).map((s) => `${x.title}|${s.key}`)));
    expect(trended).toEqual(["Impressions and order value per day|impressions", "Impressions and order value per day|purchaseValue"]);
  });

  it("no TrendPanel on /ads (owner Q5), and no hex colour in the new chart file", () => {
    for (const file of ["components/performance/ads-days-view.tsx", "components/performance/ads-tab.tsx", "components/performance/ads-pair-charts.tsx"]) {
      expect(readFileSync(path.resolve(__dirname, "..", file), "utf8"), file).not.toMatch(/\bTrendPanel\b/);
    }
    expect(readFileSync(path.resolve(__dirname, "../components/performance/ads-pair-charts.tsx"), "utf8")).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("the funnel chart (f, R4): a day not read has no mark, a synced 0 is 0; the line on unread campaign days; the omni/pixel footnote", () => {
    const withFunnel = (i: number, adds: number | null): AdsFigures => ({ ...f(i), addsToCart: adds, paymentInfo: adds === null ? null : Math.floor(adds / 2), funnelMissing: adds === null ? 2 : 0 });
    const c: AdsDaysCurrency = {
      currency: "EUR",
      totals: { ...f(0), addsToCart: null, paymentInfo: null, funnelMissing: 2 },
      days: [
        { day: "2026-11-01", state: "full", missing: [], figures: withFunnel(0, 12) },
        { day: "2026-11-02", state: "full", missing: [], figures: withFunnel(1, null) },
        { day: "2026-11-03", state: "full", missing: [], figures: withFunnel(2, 0) },
        { day: "2026-11-04", state: "unsynced", missing: ["META"], figures: null },
      ],
    };
    const [funnel] = pairCharts(c, "META");
    const series = funnel.plots.flatMap((p) => p.series);
    expect(series.map((s) => s.label)).toEqual(["Add to carts", "Payment info", "Orders"]);
    expect(series[0].values).toEqual([12, null, 0, null]);
    expect(series[1].values).toEqual([6, null, 0, null]);
    expect(funnel.notes).toEqual([
      "Add to carts and payment info: not available for 2 campaign days, so a day with one of them has no mark.",
      "Add to carts count every place Meta counts one (website, app and Meta shops); payment info counts the website only (Meta pixel).",
    ]);
    const html = renderToStaticMarkup(h(AdsPairCharts, { c, platform: "META", dataFrom: null }));
    expect(html).toContain("not available for 2 campaign days");
    expect(html).toContain("payment info counts the website only");
    // Everything read: the footnote alone; Google has no funnel chart.
    const read = pairCharts({ ...c, totals: { ...c.totals, addsToCart: 12, paymentInfo: 6, funnelMissing: 0 } }, "META")[0];
    expect(read.notes).toHaveLength(1);
    expect(pairCharts(c, "GOOGLE").some((x) => x.id === "f")).toBe(false);
  });
});
