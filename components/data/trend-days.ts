import type { TrendDay } from "@/components/data/trend-chart";
import { addDays, daysOf, type DateRange } from "@/lib/data-api";
import { ADS_WEEKS_AFTER } from "@/shared";

/** The Monday of a day's week. */
const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

/** What is known of one day: its figures, or null with why; `partial`: why they may be short. */
export type DayRead<T> = { row: T | null; partial?: string | null; missing?: string };

/** Whether a range is drawn as Monday weeks: the ads days' rule. */
export const inWeeks = (range: DateRange) => daysOf(range).length > ADS_WEEKS_AFTER;

/**
 * A range's points for the trend charts, from daily rows: its days, or its Monday weeks when it is longer than
 * ADS_WEEKS_AFTER days (as the server does for the ads days, ads-read.ts weeksOf). `join` adds up a week's rows; a rate is
 * worked out from the sums by the caller, never averaged from days. A week with a day missing or short is partial, as
 * is one the range cuts (its `days` say so); a week without any known day is a gap.
 */
export function trendPoints<T>(range: DateRange, read: (day: string) => DayRead<T>, join: (rows: T[]) => T, weekly = inWeeks(range)): { weekly: boolean; days: TrendDay[]; rows: (T | null)[] } {
  if (!weekly) {
    const list = daysOf(range).map((day) => ({ day, ...read(day) }));
    return { weekly, days: list.map(({ day, partial, missing, row }) => ({ day, partial, missing, read: row !== null })), rows: list.map((d) => d.row) };
  }
  const weeks = new Map<string, DayRead<T>[]>();
  for (const day of daysOf(range)) weeks.set(mondayOf(day), [...(weeks.get(mondayOf(day)) ?? []), read(day)]);
  const list = [...weeks].map(([day, reads]) => {
    const known = reads.flatMap((r) => (r.row === null ? [] : [r.row]));
    const lost = reads.length - known.length;
    const partial = lost ? `${lost} ${lost === 1 ? "day" : "days"} missing` : reads.find((r) => r.partial)?.partial;
    return { day: { day, days: reads.length, partial, missing: reads[0].missing, read: !!known.length }, row: known.length ? join(known) : null };
  });
  return { weekly, days: list.map((w) => w.day), rows: list.map((w) => w.row) };
}
