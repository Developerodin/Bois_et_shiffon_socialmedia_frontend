"use client";

import { DayStack, type StackPlot, type StackSeries } from "@/components/data/day-stack";
import type { TrendDay } from "@/components/data/trend-chart";
import { ChartCard } from "@/components/data/trend-panel";
import { adsShortReason, adsTrend, campaignDays, partialKey } from "@/components/performance/ads-days";
import { AD_WORDS, type AdBudgetPlatform, type AdsDaysCurrency } from "@/shared";

/**
 * The tab's charts, after the owner's Looker reports (plan R1, owner Q1/Q5): each a DayStack, one y-scale per plot.
 * Google: (a) cost columns and an order value line on one money plot; (b) impressions, clicks and orders, three plots;
 * (c) orders and order value; (d) orders and average CPC. Meta: (e) impressions and order value, each with a dashed
 * trend line, then (a). R4 puts the funnel chart (f) first on Meta: adds to cart, then payment info and orders on one
 * count axis. Figures are picked by key from adsTrend. `notes`: lines under a chart (f's footnotes).
 */
type ChartId = "a" | "b" | "c" | "d" | "e" | "f";
export type PairChart = { id: ChartId; title: string; days: TrendDay[]; weekly: boolean; plots: StackPlot[]; shortReason: (dayIndex: number) => string | null; notes?: string[] };

const ORDER: Record<AdBudgetPlatform, ChartId[]> = { GOOGLE: ["a", "b", "c", "d"], META: ["f", "e", "a"] };
/**
 * Under the funnel chart. Meta's probe (2026-12-14) saw the combined omni add-to-cart count, which the read takes first,
 * while payment info comes from the website pixel: the two don't count the same places.
 */
export const FUNNEL_FOOTNOTE = "Add to carts count every place Meta counts one (website, app and Meta shops); payment info counts the website only (Meta pixel).";
const TITLES: Record<ChartId, string> = {
  a: "Cost and order value",
  b: "Impressions, clicks and orders",
  c: "Orders and order value",
  d: "Orders and average CPC",
  e: "Impressions and order value",
  f: "Adds to cart, payment info and orders",
};

export function pairCharts(c: AdsDaysCurrency, platform: AdBudgetPlatform): PairChart[] {
  const t = adsTrend(c);
  const s = (key: string, draw: StackSeries["draw"], trend?: boolean): StackSeries => ({ ...t.figures.find((f) => f.key === key)!, draw, ...(trend ? { trend } : {}) });
  const plots: Record<ChartId, () => StackPlot[]> = {
    a: () => [{ series: [s("spend", "column"), s("purchaseValue", "line")] }],
    b: () => [{ series: [s("impressions", "line")] }, { series: [s("clicks", "line")] }, { series: [s("purchases", "column")] }],
    c: () => [{ series: [s("purchases", "column")] }, { series: [s("purchaseValue", "line")] }],
    d: () => [{ series: [s("purchases", "column")] }, { series: [s("cpc", "line")] }],
    e: () => [{ series: [s("impressions", "line", true)] }, { series: [s("purchaseValue", "line", true)] }],
    f: () => [{ series: [s("addsToCart", "column")] }, { series: [s("paymentInfo", "line"), s("purchases", "line")] }],
  };
  const shortReason = adsShortReason(c);
  const missing = c.totals.funnelMissing ?? 0;
  const funnelNotes = [
    ...(missing ? [`${AD_WORDS.addsToCart} and payment info: not available for ${campaignDays(missing)}, so a day with one of them has no mark.`] : []),
    FUNNEL_FOOTNOTE,
  ];
  return ORDER[platform].map((id) => ({
    id, title: `${TITLES[id]} per ${t.weekly ? "week" : "day"}`, days: t.days, weekly: t.weekly, plots: plots[id](), shortReason,
    ...(id === "f" ? { notes: funnelNotes } : {}),
  }));
}

/** Two columns once the tab is wide enough (a container query: 48rem, so also beside the open chat at 1440). */
export function AdsPairCharts({ c, platform, dataFrom }: { c: AdsDaysCurrency; platform: AdBudgetPlatform; dataFrom: string | null }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 @min-[48rem]:grid-cols-2">
        {/* Owner 2026-12-14: Meta's funnel chart takes the full width, so its two companions pair up below it (no gap). */}
        {pairCharts(c, platform).map((x) => (
          <div key={x.id} className={x.id === "f" ? "grid min-w-0 @min-[48rem]:col-span-2" : "grid min-w-0"}>
            <ChartCard label={x.title}>
              <DayStack days={x.days} weekly={x.weekly} title={x.title} plots={x.plots} shortReason={x.shortReason} partialKey={partialKey(x.weekly)} dataFrom={dataFrom} />
              {x.notes?.map((n) => <p key={n} className="-mt-2 text-xs text-muted-foreground">{n}</p>)}
            </ChartCard>
          </div>
        ))}
      </div>
    </div>
  );
}
