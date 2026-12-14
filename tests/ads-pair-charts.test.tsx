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
    expect(meta.map((x) => x.title)).toEqual(["Impressions and order value per day", "Cost and order value per day"]);
    expect(keys(google[0])).toEqual([["spend:column", "purchaseValue:line"]]); // one plot, one money axis
    expect(keys(google[1])).toEqual([["impressions:line"], ["clicks:line"], ["purchases:column"]]);
    expect(keys(google[2])).toEqual([["purchases:column"], ["purchaseValue:line"]]);
    expect(keys(google[3])).toEqual([["purchases:column"], ["cpc:line"]]);
    expect(keys(meta[0])).toEqual([["impressions:line"], ["purchaseValue:line"]]);
    const html = renderToStaticMarkup(h(AdsPairCharts, { c, platform: "GOOGLE", dataFrom: null }));
    expect(html.match(/<figure/g)?.length).toBe(4);
    expect(html).toContain("@min-[56rem]:grid-cols-2");
    expect(renderToStaticMarkup(h(AdsPairCharts, { c, platform: "META", dataFrom: null })).match(/<figure/g)?.length).toBe(2);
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
});
