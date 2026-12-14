import { isPartial, type TrendDay, type TrendFormat } from "@/components/data/trend-chart";

/**
 * A straight trend line through a day chart's figure (DayStack's dashed "Trend"): least squares over the FULL points
 * only (a partial day, a week the range cuts and a day without a figure are skipped), x being the real day offset from
 * the first point, so a gap doesn't squeeze the line. Weeks sit 7 days apart, so the slope is always per day.
 * Computed once with the points (DayStack memoises it), never per render. None with fewer than 7 full points.
 */
export type TrendFit = {
  /** Change per day. */
  slope: number;
  /** The fitted value on the first point's day. */
  intercept: number;
  /** The first and last full points: the line is drawn between them. */
  first: number;
  last: number;
};

const MIN_POINTS = 7;
/** Under 5 % of the points' average over the line's span reads as flat. */
const FLAT_SHARE = 0.05;

const offset = (from: string, day: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function trendFit(days: TrendDay[], values: (number | null)[]): TrendFit | null {
  const idx = days.flatMap((d, i) => (values[i] !== null && !isPartial(d) ? [i] : []));
  if (idx.length < MIN_POINTS) return null;
  const xs = idx.map((i) => offset(days[0].day, days[i].day));
  const ys = idx.map((i) => values[i]!);
  const n = idx.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  xs.forEach((x, k) => {
    sxy += (x - mx) * (ys[k] - my);
    sxx += (x - mx) ** 2;
  });
  const slope = sxx === 0 ? 0 : sxy / sxx;
  return { slope, intercept: my - slope * mx, first: idx[0], last: idx[n - 1] };
}

/** The line's value at point `i`. */
export const fitAt = (fit: TrendFit, days: TrendDay[], i: number) => fit.intercept + fit.slope * offset(days[0].day, days[i].day);

/** "rising, about 120 a day" ("a week" in weekly mode), "falling, …", or "flat". A count's step is whole ("about 367", not 366.51). */
export function trendWords(fit: TrendFit, days: TrendDay[], figure: Pick<TrendFormat, "mark" | "whole">, weekly: boolean): string {
  const span = offset(days[fit.first].day, days[fit.last].day);
  const middle = Math.abs(fitAt(fit, days, fit.first) + fitAt(fit, days, fit.last)) / 2;
  const moved = Math.abs(fit.slope * span);
  if (moved === 0 || moved < FLAT_SHARE * middle) return "flat";
  const raw = Math.abs(fit.slope) * (weekly ? 7 : 1);
  const step = figure.whole ? Math.max(1, Math.round(raw)) : raw;
  return `${fit.slope > 0 ? "rising" : "falling"}, about ${figure.mark(step, false)} a ${weekly ? "week" : "day"}`;
}
