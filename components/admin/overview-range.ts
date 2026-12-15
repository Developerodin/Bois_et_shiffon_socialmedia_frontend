import { addDays } from "@/lib/zoned-time";
import { OVERVIEW_DEFAULT_DAYS, OVERVIEW_MAX_DAYS, TREND_METRICS, type DateRange, type TrendMetric } from "@/shared";

/** The dates in the URL (Overview, Usage & Spend): `?days=` 7, 30 (the default, left out) or 90, or a custom `?from=&to=`. */
export const RANGE_PRESETS = [7, 30, 90];
export type RangeQuery = { days?: string | string[]; from?: string | string[]; to?: string | string[] };
/** The Overview's URL: the dates, and `?metric=` is the trend shown. */
export type OverviewQuery = RangeQuery & { metric?: string | string[] };
/** For dates the server refused (422). Our own words: the server's are for whoever calls the API. */
export const RANGE_PROBLEM = `These dates can’t be used. Pick a first day on or before the last one, up to today, and at most ${OVERVIEW_MAX_DAYS} days.`;

const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) || undefined;

/**
 * What the URL asks for; `allTime`: the page also takes `?days=all` (then `all` is true and `range` empty). Custom dates go to the server exactly as typed: it alone decides whether a range is valid (422).
 * Presets end today, in UTC like every admin figure. Should this machine's clock run ahead of the server's over
 * midnight, the server refuses tomorrow's date and the page says so until the server's day turns.
 */
export function readRange(query: RangeQuery, now = new Date(), allTime = false) {
  const today = now.toISOString().slice(0, 10);
  const [from, to, asked] = [one(query.from), one(query.to), Number(one(query.days))];
  const custom = !!(from || to);
  const all = allTime && !custom && one(query.days) === "all";
  const days = RANGE_PRESETS.includes(asked) ? asked : OVERVIEW_DEFAULT_DAYS;
  const range: DateRange = custom || all ? { from: from ?? "", to: to ?? "" } : { from: addDays(today, 1 - days), to: today };
  return {
    today,
    range,
    all,
    preset: custom || all ? null : days,
    /** What a change is measured against, in words. */
    versus: custom ? "previous period" : `previous ${days} days`,
    /** The query that brings this view back, without what is at its default. */
    params: {
      days: all ? "all" : custom || days === OVERVIEW_DEFAULT_DAYS ? undefined : String(days),
      from,
      to,
    },
  };
}

export function readOverview(query: OverviewQuery, now = new Date()) {
  const view = readRange(query, now);
  const metric: TrendMetric = TREND_METRICS.find((m) => m === one(query.metric)) ?? "ai";
  return { ...view, metric, params: { ...view.params, metric: metric === "ai" ? undefined : metric } };
}
