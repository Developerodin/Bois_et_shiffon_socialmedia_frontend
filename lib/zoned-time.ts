/**
 * Wall times in a named zone (the brand's, else the browser's), for date fields that must not depend on where the
 * viewer sits. A datetime-local input holds "YYYY-MM-DDTHH:mm" with no zone: these turn it into the instant (UTC) the
 * server stores, and back. Same rule as the server's zonedInstant (offer-checks.ts): a wall time that doesn't exist in
 * the zone (the spring-forward gap) is refused, never silently shifted.
 */
export const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** `instant` as "YYYY-MM-DDTHH:mm" in `zone`. */
export function wallIn(instant: Date, zone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** The instant a "YYYY-MM-DDTHH:mm" wall time in `zone` names, or null when it isn't one (malformed, or skipped by DST). */
export function instantOf(wall: string, zone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wall)) return null;
  const asUtc = Date.parse(`${wall}:00Z`);
  if (Number.isNaN(asUtc)) return null;
  const offset = (t: number) => Date.parse(`${wallIn(new Date(t), zone)}:00Z`) - Math.floor(t / 60_000) * 60_000;
  // Two passes: the offset at a first guess, then at the instant it gives (they differ only near a DST change).
  for (const guess of [asUtc - offset(asUtc), asUtc - offset(asUtc - offset(asUtc))]) {
    if (wallIn(new Date(guess), zone) === wall) return new Date(guess);
  }
  return null;
}

/** "Tue 9 Dec, 10:00" for `iso` in `zone`, 24-hour, in the viewer's language; the year too when it isn't this year's. */
export function zonedDayTime(iso: string, zone: string, now = new Date()) {
  const year = (d: Date) => d.toLocaleString("en", { timeZone: zone, year: "numeric" });
  const other = year(new Date(iso)) !== year(now);
  return new Date(iso).toLocaleString(undefined, { timeZone: zone, weekday: "short", day: "numeric", month: "short", ...(other ? { year: "numeric" } : {}), hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
