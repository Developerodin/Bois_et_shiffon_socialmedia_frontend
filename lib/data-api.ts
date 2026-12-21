// The Performance data tabs' routes and shared helpers. The DTOs are in @/shared (data-sources.ts).

import { useEffect, useRef } from "react";
import { SEARCH_RANGE_MAX_DAYS, type DateRange } from "@/shared";
import { brandBase } from "@/lib/tasks-api";
import { addDays } from "@/lib/zoned-time";

/** The brand's API root the data routes hang off. */
export const brandApi = brandBase;
export const rangeQuery = (from: string, to: string) => `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

/** A focus within this long of the last load doesn't load again (switching windows back and forth). */
const FOCUS_FRESH_MS = 60_000;

/** Data screens don't poll: they load once and again when the window gets focus back, unless they loaded in the last minute.
 * `failures`: a failed load counts as one too, for a screen that reads a provider live (each try spends its allowance). */
export function useReloadOnFocus(reload: () => void, state: { kind: string }, { failures = false } = {}) {
  const loadedAt = useRef(0);
  useEffect(() => {
    if (state.kind === "ready" || (failures && state.kind === "error")) loadedAt.current = Date.now();
  }, [state, failures]);
  useEffect(() => {
    const onFocus = () => {
      if (Date.now() - loadedAt.current < FOCUS_FRESH_MS) return;
      reload();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reload]);
}

// ---- Date range: brand-local YYYY-MM-DD days carried in ?from&to ----

export type { DateRange };
/** 365 = "12 months" (the last 365 days); custom ranges go to SEARCH_RANGE_MAX_DAYS (366, a leap year's 12 months). */
export const PRESETS = [7, 28, 90, 365] as const;
export const DEFAULT_DAYS = 28;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
// Defined in zoned-time (no React there), so a server component reaching it through calendar-filter still builds.
export { addDays };
/** Days in the range, both ends counted. */
export const rangeDays = (r: DateRange) => Math.round((ms(r.to) - ms(r.from)) / 86_400_000) + 1;

/** Every day of the range, in order. */
export const daysOf = (r: DateRange): string[] => Array.from({ length: rangeDays(r) }, (_, i) => addDays(r.from, i));

/** Today's date in `timeZone` (an unknown zone falls back to UTC). */
export function zoneToday(timeZone: string | null | undefined, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timeZone || undefined }).format(now);
  } catch {
    return iso(now.getTime());
  }
}

/**
 * The day the presets end on: yesterday in the brand's zone, or the source's `syncedThrough` when that is earlier.
 * Today is partial for Sales and missing for Ads (Meta syncs to yesterday) and Search (Google lags 2–3 days), so a
 * range ending today always pulled the totals down against the full previous period.
 */
export function presetEnd(today: string, syncedThrough?: string | null): string {
  const yesterday = addDays(today, -1);
  return syncedThrough && syncedThrough < yesterday ? syncedThrough : yesterday;
}

/** The `days` days ending on `end`, both counted; the server compares with the same number of days before. */
export const presetRange = (days: number, end: string): DateRange => ({ from: addDays(end, -(days - 1)), to: end });

/** The presets a source has every day of; 7 days always stays. `first`: its first day; not known (still loading, or that read failed) keeps them all. */
export const heldPresets = (first: string | null | undefined, end: string): number[] => PRESETS.filter((n) => n === PRESETS[0] || !first || presetRange(n, end).from >= first);

/** Everything held, offered in place of the presets left out: only when that is more than the longest one kept. */
export function allHeld(first: string | null | undefined, end: string): DateRange | null {
  const kept = heldPresets(first, end);
  return first && kept.length < PRESETS.length && rangeDays({ from: first, to: end }) > kept[kept.length - 1] ? { from: first, to: end } : null;
}

/**
 * The part of `asked` a source holds: from its first day to `end`, the last one read; the last 7 days when it holds fewer, or nothing yet.
 * As asked when it holds all of it, none of it (the tab then says why there are no numbers), or its first day isn't known.
 * `sinceFirst` false: a view without the choice of everything held (allHeld) shows its longest preset for one it doesn't hold all of.
 */
export function heldRange(asked: DateRange, first: string | null | undefined, end: string, sinceFirst = true): DateRange {
  if (first && first > end) return presetRange(PRESETS[0], end);
  if (asked.from > end) return asked;
  // A preset from a view with later days (or a link to it) is the same preset here.
  const r = asked.to > end && PRESETS.some((n) => n === rangeDays(asked)) ? presetRange(rangeDays(asked), end) : asked;
  if (!first || r.to < first) return r;
  if (!sinceFirst && r.to === end && r.from < first && PRESETS.some((n) => n === rangeDays(r))) return presetRange(heldPresets(first, end).at(-1)!, end);
  const to = r.to > end ? end : r.to;
  if (r.from >= first) return { from: r.from, to };
  const week = presetRange(PRESETS[0], end);
  return to === end && first > week.from ? week : { from: first, to };
}

/** Tells the page the first day a tab's source holds, once an answer has it. A later answer without one (that read failed) changes nothing. */
export function useFirstDay(first: string | null | undefined, onFirstDay: ((day: string) => void) | undefined) {
  useEffect(() => {
    if (first) onFirstDay?.(first);
  }, [first, onFirstDay]);
}

/**
 * The range the Performance page opens on with no ?from&to (performance-tabs: readRange's fallback on presetEnd), for
 * callers that link to it without the tab's state: the DEFAULT_DAYS days ending yesterday in the brand's zone, or on
 * `syncedThrough` when that is earlier.
 */
export const defaultRange = (timeZone: string | null | undefined, syncedThrough?: string | null, now = new Date()): DateRange =>
  presetRange(DEFAULT_DAYS, presetEnd(zoneToday(timeZone, now), syncedThrough));

/** The range in the URL when it is real, in order and at most SEARCH_RANGE_MAX_DAYS (366) days; else the 28 days ending on `end`. */
export function readRange(params: URLSearchParams, end: string): DateRange {
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const ok = DAY.test(from) && DAY.test(to) && !Number.isNaN(ms(from)) && !Number.isNaN(ms(to)) && from <= to && rangeDays({ from, to }) <= SEARCH_RANGE_MAX_DAYS;
  return ok ? { from, to } : presetRange(DEFAULT_DAYS, end);
}

/** The same URL with this range in it, other parameters kept. */
export function withRange(href: string, r: DateRange): string {
  const url = new URL(href);
  url.searchParams.set("from", r.from);
  url.searchParams.set("to", r.to);
  return url.toString();
}

/** "+12%" / "−3%" against the previous period; null when there is nothing to compare with. */
export function change(now: number | null | undefined, before: number | null | undefined): string | null {
  if (now == null || before == null || before === 0) return null;
  const p = Math.round(((now - before) / Math.abs(before)) * 100);
  return `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}%`;
}
