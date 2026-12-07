import { offsetMinutes } from "@/lib/zoned-time";

const DAY = 86_400_000;

/** A clock change: the first instant on the new offset, and the offsets (minutes from UTC) before and after. */
export type OffsetChange = { at: Date; from: number; to: number };

// One scan per zone and minute: the preview's clock re-renders each minute and asks again with the same answer.
const memo = new Map<string, OffsetChange | null>();

/**
 * The zone's next clock change after `now` (daylight saving, or a one-off like Casablanca's around Ramadan), within a
 * year; null when its offset stays the same. Steps a day at a time (two changes less than a day apart would be missed;
 * no zone has them), then halves the day to the minute. Each step reads the offset through the zone's one cached
 * formatter (offsetMinutes → wallIn). Throws for a zone this browser doesn't know (use usableZone first).
 */
export function nextOffsetChange(zone: string, now: Date = new Date()): OffsetChange | null {
  const key = `${zone}|${Math.floor(now.getTime() / 60_000)}`;
  if (memo.has(key)) return memo.get(key)!;
  if (memo.size > 200) memo.clear();
  // Start on the whole minute: with `now`'s seconds kept, (lo, hi] ends a few ms past a minute and the halving below
  // can stall one minute short of the change, forever.
  let lo = Math.floor(now.getTime() / 60_000) * 60_000;
  const start = offsetMinutes(zone, now);
  let found: OffsetChange | null = null;
  for (let i = 0; i < 366; i++) {
    const hi = lo + DAY;
    const to = offsetMinutes(zone, new Date(hi));
    if (to !== start) {
      // The change is in (lo, hi]: halve to the minute.
      let a = lo;
      let b = hi;
      // Halving a day to the minute takes 11 steps; the cap only guards against a stall like the one above.
      for (let n = 0; b - a > 60_000 && n < 40; n++) {
        const mid = Math.floor((a + b) / 2 / 60_000) * 60_000;
        if (offsetMinutes(zone, new Date(mid)) === start) a = mid;
        else b = mid;
      }
      found = { at: new Date(b), from: start, to: offsetMinutes(zone, new Date(b)) };
      break;
    }
    lo = hi;
  }
  memo.set(key, found);
  return found;
}
