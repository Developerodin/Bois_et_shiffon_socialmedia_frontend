"use client";

import type { ReactNode } from "react";
import { COUNT, type TrendDay, type TrendFigure } from "@/components/data/trend-chart";
import { TrendPanel } from "@/components/data/trend-panel";
import { daysOf } from "@/lib/data-api";
import type { ChannelDayDto } from "@/shared";

export type ChartSeries = { key: string; label: string; /** The period's own figure, as its tile says it. */ total: number | null; days: ChannelDayDto[] };

/** The series on one list of days, from..to: a day a series has no row or no number for is a gap, never a 0. */
export function channelTrend(series: ChartSeries[], from: string, to: string): { days: TrendDay[]; figures: TrendFigure[] } {
  const days = daysOf({ from, to });
  return {
    days: days.map((day) => ({ day })),
    figures: series.map((s) => {
      const held = new Map(s.days.map((d) => [d.day, d.value]));
      return { key: s.key, label: s.label, values: days.map((d) => held.get(d) ?? null), total: s.total === null ? undefined : `${s.total.toLocaleString()} in the period`, ...COUNT };
    }),
  };
}

/**
 * The channel's daily numbers in one card: the chosen figure big, then a small chart of each (components/data/
 * trend-panel). Only series with a number are passed in; with none the card isn't rendered at all. `channel`: what the
 * chosen figure is remembered under. `note`: a line under the plot (days still counted).
 */
export function AnalyticsChartCard({ channel, series, from, to, note }: { channel: string; series: ChartSeries[]; from: string; to: string; note?: ReactNode }) {
  if (!series.length) return null;
  const trend = channelTrend(series, from, to);
  return (
    <section data-card aria-label="Numbers per day" className="rounded-card border border-card-line bg-card p-4 sm:p-5">
      <TrendPanel id={channel} dates table={trend} {...trend} note={note} />
    </section>
  );
}
