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

/** The years a date field takes (the inputs' min and max): a 6-digit year typed into a native field is refused. */
export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;

/**
 * What a "YYYY-MM-DDTHH:mm" wall time in `zone` is: a real instant, not a date at all ("invalid": malformed, a year outside
 * MIN_YEAR..MAX_YEAR, month 13, Feb 30, hour 24…), or a calendar-valid time the zone skips ("gap": the spring-forward hour).
 * A gap is never shifted to a nearby time. In the fall-back hour (a time that happens twice) the later one is taken.
 */
export function checkWall(wall: string, zone: string): { ok: true; at: Date } | { ok: false; reason: "invalid" | "gap" } {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(wall);
  if (!m) return { ok: false, reason: "invalid" };
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  const u = new Date(asUtc);
  // A component round trip: Date.UTC rolls Feb 30 over to Mar 2 (and Date.parse accepts it), so compare each part back.
  if (y < MIN_YEAR || y > MAX_YEAR || h > 23 || mi > 59 || u.getUTCFullYear() !== y || u.getUTCMonth() !== mo - 1 || u.getUTCDate() !== d) return { ok: false, reason: "invalid" };
  const offset = (t: number) => Date.parse(`${wallIn(new Date(t), zone)}:00Z`) - Math.floor(t / 60_000) * 60_000;
  // Two passes: the offset at a first guess, then at the instant it gives (they differ only near a DST change).
  for (const guess of [asUtc - offset(asUtc), asUtc - offset(asUtc - offset(asUtc))]) {
    if (wallIn(new Date(guess), zone) === wall) return { ok: true, at: new Date(guess) };
  }
  return { ok: false, reason: "gap" };
}

/** The instant a "YYYY-MM-DDTHH:mm" wall time in `zone` names, or null when it isn't one (see checkWall for why). */
export function instantOf(wall: string, zone: string): Date | null {
  const c = checkWall(wall, zone);
  return c.ok ? c.at : null;
}

/** "Thu, 3 Dec" (in the viewer's language): the day `iso` falls on in `zone`, as a post's day is shown beside the calendar. */
export const shortDay = (iso: string, zone: string): string => new Date(iso).toLocaleDateString(undefined, { timeZone: zone, weekday: "short", day: "numeric", month: "short" });

/** The day (YYYY-MM-DD) `instant` falls on in `zone`: a calendar day key in that zone. */
export const zoneDay = (instant: Date, zone: string): string => wallIn(instant, zone).slice(0, 10);

/**
 * The first instant of `day` (YYYY-MM-DD) in `zone`: its midnight, or its first real hour when midnight is in a DST gap
 * (as the server's dayBounds in post-date.ts).
 */
export function dayStart(day: string, zone: string): Date {
  for (const hm of ["00:00", "01:00", "02:00"]) {
    const at = instantOf(`${day}T${hm}`, zone);
    if (at) return at;
  }
  return new Date(`${day}T00:00:00Z`);
}

// Browsers can still report a zone by its old name (Chrome: "Asia/Calcutta"): shown by today's.
const RENAMED: Record<string, string> = { "Asia/Calcutta": "Asia/Kolkata", "Asia/Saigon": "Asia/Ho_Chi_Minh", "Asia/Katmandu": "Asia/Kathmandu", "Asia/Rangoon": "Asia/Yangon", "Europe/Kiev": "Europe/Kyiv" };

/** The zone's current name ("Asia/Calcutta" → "Asia/Kolkata"). */
export const canonicalZone = (zone: string) => RENAMED[zone] ?? zone;

/** "Asia/Kolkata (UTC+05:30)": the zone and its offset from UTC at `at` (the offset changes with DST). */
export function zoneLabel(zone: string, at: Date = new Date()): string {
  return `${canonicalZone(zone)} (${offsetOf(zone, at)})`;
}

const offsetOf = (zone: string, at: Date) => {
  const name = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  return `UTC${name === "GMT" ? "+00:00" : name.slice(3)}`;
};

/** The zone's short name at `at` where English has one ("IST", "CET", "EST"), else its offset ("UTC+09:00"). */
export function zoneShort(zone: string, at: Date = new Date()): string {
  for (const locale of ["en-US", "en-GB", "en-IN"]) {
    const name = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value;
    if (name && !name.startsWith("GMT")) return name;
  }
  return offsetOf(zone, at);
}

/** "Thu, 3 Dec 2026 · 14:30 IST": a saved instant in `zone`, 24-hour, with the zone's short name. */
export function savedText(iso: string, zone: string): string {
  const at = new Date(iso);
  const [date, time] = wallIn(at, zone).split("T") as [string, string];
  const [y, mo, d] = date.split("-").map(Number) as [number, number, number];
  const day = new Date(Date.UTC(y, mo - 1, d));
  const part = (o: Intl.DateTimeFormatOptions) => day.toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  return `${part({ weekday: "short" })}, ${d} ${part({ month: "short" })} ${y} · ${time} ${zoneShort(zone, at)}`;
}

/** "Thu 3 December 2026, 14:30" for a valid wall time (24-hour), as typed: no zone conversion. */
export function wallText(wall: string): string {
  const [date, time] = wall.split("T") as [string, string];
  const [y, mo, d] = date.split("-").map(Number) as [number, number, number];
  const day = new Date(Date.UTC(y, mo - 1, d));
  const part = (o: Intl.DateTimeFormatOptions) => day.toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  return `${part({ weekday: "short" })} ${d} ${part({ month: "long" })} ${y}, ${time}`;
}

/** "Tue 9 Dec, 10:00" for `iso` in `zone`, 24-hour, in the viewer's language; the year too when it isn't this year's. */
export function zonedDayTime(iso: string, zone: string, now = new Date()) {
  const year = (d: Date) => d.toLocaleString("en", { timeZone: zone, year: "numeric" });
  const other = year(new Date(iso)) !== year(now);
  return new Date(iso).toLocaleString(undefined, { timeZone: zone, weekday: "short", day: "numeric", month: "short", ...(other ? { year: "numeric" } : {}), hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
