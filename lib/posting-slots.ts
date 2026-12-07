import { typedTime } from "@/lib/time-input";
import { addDays, instantOf, zoneDay } from "@/lib/zoned-time";
import { DEFAULT_POSTING_TIME, zoneCity, type PostingSlots } from "@/shared";

/** The next `weekday` (0 = Sunday) from today in `zone`, at `time` there: a real instant to show "your time" beside a
 * brand-local posting time (its offset on that date, so a DST change is honoured). Null if that wall time doesn't exist. */
export function nextWeekdayAt(weekday: number, time: string, zone: string, now = new Date()): Date | null {
  let day = zoneDay(now, zone);
  for (let i = 0; i < 7 && new Date(`${day}T00:00:00Z`).getUTCDay() !== weekday; i++) day = addDays(day, 1);
  return instantOf(`${day}T${time}`, zone);
}

/** What the schedule editor holds: the ticked weekdays (0 = Sunday) and the time as typed. */
export type ScheduleDraft = { days: number[]; time: string };

/**
 * What saving `draft` would store: null when no day is ticked (channel defaults: the server keeps no time then, so the
 * time goes back to 09:00, deliberately), the days sorted with the normalised time, or undefined when the time isn't
 * a 24-hour time.
 */
export function draftValue(draft: ScheduleDraft): PostingSlots | null | undefined {
  if (!draft.days.length) return null;
  const time = typedTime(draft.time);
  return time ? { days: [...new Set(draft.days)].sort((a, b) => a - b), time } : undefined;
}

/** True when saving `draft` would change what is stored. An untyped-out draft with no days equals "channel defaults". */
export function scheduleDirty(draft: ScheduleDraft, saved: PostingSlots | null): boolean {
  const v = draftValue(draft);
  return v === undefined || JSON.stringify(v) !== JSON.stringify(saved);
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
/** Monday first, as the calendar shows the week. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const dayName = (d: number) => DAY_NAMES[d]!;

/** "Kolkata time", or "UTC": a zone as the summary names it (as the server's zoneName in server/brand-zone.ts). */
export const zoneTimeName = (zone: string) => (zone === "UTC" ? "UTC" : `${zoneCity(zone)} time`);

/**
 * The schedule in plain sentences, for Settings → Time & scheduling: the first is the one shown, the rest sit behind
 * "How the Planner picks dates". Source of truth: the server's
 * server/content/calendar.ts nextSlot and WEEKDAYS_BY_CHANNEL (preferred days replace each channel's usual days; one
 * post per channel a day; 30 days searched outside a dated campaign; a campaign with an end date takes the preferred
 * days first, then any free day in it; YouTube is never dated). Change these words when that code changes.
 */
export function scheduleSummary(slots: PostingSlots | null, zone: string): string[] {
  const where = zoneTimeName(zone);
  const tail = ["YouTube videos are never dated.", "Posts already on the calendar keep their date."];
  if (!slots) {
    return [
      `No days chosen, so the Planner dates posts on each channel's usual days at ${DEFAULT_POSTING_TIME} ${where}.`,
      "Campaigns with an end date can take any day in the campaign.",
      ...tail,
    ];
  }
  const ordered = WEEK_ORDER.filter((d) => slots.days.includes(d));
  const days = ordered.length === 7 ? "every day" : `on ${new Intl.ListFormat("en-GB", { type: "conjunction" }).format(ordered.map(dayName))}`;
  return [
    `The Planner dates the posts it plans ${days} at ${slots.time} ${where}.`,
    "At most one post per channel a day. Campaigns with an end date use these days first, then any free day in the campaign.",
    "Posts can stay undated if no free day is left in the next 30 days.",
    ...tail,
  ];
}
