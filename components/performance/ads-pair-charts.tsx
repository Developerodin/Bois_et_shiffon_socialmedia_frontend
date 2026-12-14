"use client";

import { DayStack, type StackPlot, type StackSeries } from "@/components/data/day-stack";
import type { TrendDay } from "@/components/data/trend-chart";
import { ChartCard } from "@/components/data/trend-panel";
import { adsShortReason, adsTrend, partialKey } from "@/components/performance/ads-days";
import type { AdBudgetPlatform, AdsDaysCurrency } from "@/shared";

/**
 * The tab's charts, after the owner's Looker reports (plan R1, owner Q1/Q5): each a DayStack, one y-scale per plot.
 * Google: (a) cost columns and an order value line on one money plot; (b) impressions, clicks and orders, three plots;
 * (c) orders and order value; (d) orders and average CPC. Meta: (e) impressions and order value, each with a dashed
 * trend line, then (a). R4 adds the funnel chart first on Meta. Figures are picked by key from adsTrend.
 */
type ChartId = "a" | "b" | "c" | "d" | "e";
export type PairChart = { id: ChartId; title: string; days: TrendDay[]; weekly: boolean; plots: StackPlot[]; shortReason: (dayIndex: number) => string | null };

const ORDER: Record<AdBudgetPlatform, ChartId[]> = { GOOGLE: ["a", "b", "c", "d"], META: ["e", "a"] };
const TITLES: Record<ChartId, string> = {
  a: "Cost and order value",
  b: "Impressions, clicks and orders",
  c: "Orders and order value",
  d: "Orders and average CPC",
  e: "Impressions and order value",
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
  };
  const shortReason = adsShortReason(c);
  return ORDER[platform].map((id) => ({ id, title: `${TITLES[id]} per ${t.weekly ? "week" : "day"}`, days: t.days, weekly: t.weekly, plots: plots[id](), shortReason }));
}

/** Two columns once the tab is wide enough (a container query: 48rem, so also beside the open chat at 1440). */
export function AdsPairCharts({ c, platform, dataFrom }: { c: AdsDaysCurrency; platform: AdBudgetPlatform; dataFrom: string | null }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 @min-[48rem]:grid-cols-2">
        {pairCharts(c, platform).map((x) => (
          <ChartCard key={x.id} label={x.title}>
            <DayStack days={x.days} weekly={x.weekly} title={x.title} plots={x.plots} shortReason={x.shortReason} partialKey={partialKey(x.weekly)} dataFrom={dataFrom} />
          </ChartCard>
        ))}
      </div>
    </div>
  );
}
