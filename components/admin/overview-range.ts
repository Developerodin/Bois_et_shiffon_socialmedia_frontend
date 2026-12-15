import { addDays } from "@/lib/zoned-time";
import { OVERVIEW_DEFAULT_DAYS, TREND_METRICS, type DateRange, type TrendMetric } from "@/shared";

/** The Overview's URL: `?days=` 7, 30 (the default, left out) or 90, or a custom `?from=&to=`; `?metric=` is the trend shown. */
export const OVERVIEW_PRESETS = [7, 30, 90];
export type OverviewQuery = { days?: string | string[]; from?: string | string[]; to?: string | string[]; metric?: string | string[] };

const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) || undefined;

/**
 * What the URL asks for. Custom dates go to the server exactly as typed: it alone decides whether a range is valid (422).
 * Presets end today, in UTC like every admin figure. Should this machine's clock run ahead of the server's over
 * midnight, the server refuses tomorrow's date and the page says so until the server's day turns.
 */
export function readOverview(query: OverviewQuery, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const [from, to, asked] = [one(query.from), one(query.to), Number(one(query.days))];
  const custom = !!(from || to);
  const days = OVERVIEW_PRESETS.includes(asked) ? asked : OVERVIEW_DEFAULT_DAYS;
  const range: DateRange = custom ? { from: from ?? "", to: to ?? "" } : { from: addDays(today, 1 - days), to: today };
  const metric: TrendMetric = TREND_METRICS.find((m) => m === one(query.metric)) ?? "ai";
  return {
    today,
    range,
    metric,
    preset: custom ? null : days,
    /** What a change is measured against, in words. */
    versus: custom ? "previous period" : `previous ${days} days`,
    /** The query that brings this view back, without what is at its default. */
    params: {
      days: custom || days === OVERVIEW_DEFAULT_DAYS ? undefined : String(days),
      from,
      to,
      metric: metric === "ai" ? undefined : metric,
    },
  };
}
