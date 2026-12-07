import { modernZoneName, RENAMED_ZONES } from "@/shared";

/**
 * Wall times in a named zone (the brand's, else the browser's), for date fields that must not depend on where the
 * viewer sits. A datetime-local input holds "YYYY-MM-DDTHH:mm" with no zone: these turn it into the instant (UTC) the
 * server stores, and back. Same rule as the server's zonedInstant (offer-checks.ts): a wall time that doesn't exist in
 * the zone (the spring-forward gap) is refused, never silently shifted.
 */
export const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const formatters = new Map<string, Intl.DateTimeFormat>();
/**
 * One Intl.DateTimeFormat per locale and options (zone included), reused: building one costs ~60 µs and a calendar card
 * formats about six times per render (review L1). Formatting with it gives what toLocale*String gives for the same
 * options. The keys are a few zones × a few styles; the map is emptied past 500 as a guard.
 */
export function formatter(locale: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale ?? ""}|${JSON.stringify(options)}`;
  let f = formatters.get(key);
  if (!f) {
    if (formatters.size >= 500) formatters.clear();
    f = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, f);
  }
  return f;
}

/** `instant` as "YYYY-MM-DDTHH:mm" in `zone`. */
export function wallIn(instant: Date, zone: string): string {
  const parts = formatter("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(instant);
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

/** `day` (YYYY-MM-DD) moved by `n` calendar days. Pure, so server components can import it (data-api re-exports it). */
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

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

/**
 * The zone's current name ("Asia/Calcutta" → "Asia/Kolkata"): browsers can still report a zone by its old name, and
 * the server stores today's, through the same map (shared RENAMED_ZONES).
 */
export const canonicalZone = modernZoneName;

/**
 * "Asia/Kolkata (UTC+05:30)": the zone by today's name and its offset from UTC at `at` (the offset changes with DST),
 * read through the name this browser knows (usableZone).
 */
export function zoneLabel(zone: string, at: Date = new Date()): string {
  return `${canonicalZone(zone)} (${offsetOf(usableZone(zone) ?? zone, at)})`;
}

/**
 * The zone's offset from UTC at `at`, in minutes (+330 for Kolkata, +60 or +120 for Paris): its wall clock read as UTC,
 * minus the instant (whole minutes). Throws a RangeError for a zone this browser doesn't know (use usableZone first).
 */
export function offsetMinutes(zone: string, at: Date): number {
  const minute = Math.floor(at.getTime() / 60_000) * 60_000;
  return Math.round((Date.parse(`${wallIn(new Date(minute), zone)}:00Z`) - minute) / 60_000);
}

/** "UTC+05:30", "UTC-04:00", "UTC+00:00": the zone's offset at `at`. */
export const offsetOf = (zone: string, at: Date) => {
  const m = offsetMinutes(zone, at);
  const abs = Math.abs(m);
  return `UTC${m < 0 ? "-" : "+"}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
};

/** The zone's short name at `at` where English has one ("IST", "CET", "EST"), else its offset ("UTC+09:00"). */
export function zoneShort(zone: string, at: Date = new Date()): string {
  return zoneAbbr(zone, at) ?? offsetOf(zone, at);
}

/** zoneShort without the offset fallback: the zone's letters ("IST", "CET"), or undefined when English has none. */
export function zoneAbbr(zone: string, at: Date = new Date()): string | undefined {
  for (const locale of ["en-US", "en-GB", "en-IN"]) {
    const name = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value;
    if (name && !name.startsWith("GMT")) return name;
  }
  return undefined;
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
  return inZone(new Date(iso), zone, "full", { now });
}

/**
 * The brand's zone and the viewer's (their browser's), for showing a time in both (owner, 2026-12-04): the brand's
 * first, the viewer's beside it when their clocks differ.
 */
export type Zones = { brand: string; viewer: string };

/**
 * How a time shows: "time" "09:00"; "dayTime" "4 Dec, 09:00"; "full" "Tue 8 Dec, 10:00" (the year too when it isn't
 * this year's); "clock" the time alone on the brand's today, else dayTime; "date" the brand's day only ("4 Dec 2026"),
 * never a second one.
 */
export type TimeStyle = "time" | "dayTime" | "full" | "clock" | "date";
type FormatOpts = { locale?: string; now?: Date };

const H23 = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;

function inZone(at: Date, zone: string, style: TimeStyle, { locale, now = new Date() }: FormatOpts): string {
  switch (style) {
    case "time":
      return formatter(locale, { timeZone: zone, ...H23 }).format(at);
    case "dayTime":
      return formatter(locale, { timeZone: zone, day: "numeric", month: "short", ...H23 }).format(at);
    case "clock":
      return inZone(at, zone, zoneDay(at, zone) === zoneDay(now, zone) ? "time" : "dayTime", { locale, now });
    case "date":
      return formatter(locale, { timeZone: zone, day: "numeric", month: "short", year: "numeric" }).format(at);
    case "full": {
      const other = zoneDay(at, zone).slice(0, 4) !== zoneDay(now, zone).slice(0, 4);
      return formatter(locale, { timeZone: zone, weekday: "short", day: "numeric", month: "short", ...(other ? { year: "numeric" } : {}), ...H23 }).format(at);
    }
  }
}

/**
 * "3 Dec, 23:30 your time" (the day only when the viewer's day isn't the brand's), or null when both clocks read the
 * same at that instant: zones are compared by their wall time, so "Asia/Calcutta" and "Asia/Kolkata" are one.
 */
export function yourTime(iso: string, z: Zones, opts: FormatOpts = {}): string | null {
  const at = new Date(iso);
  if (wallIn(at, z.brand) === wallIn(at, z.viewer)) return null;
  return `${inZone(at, z.viewer, zoneDay(at, z.brand) === zoneDay(at, z.viewer) ? "time" : "dayTime", opts)} your time`;
}

/** "= 14:30 your time" under a time typed in the brand's zone, or null when the viewer's clock reads the same. */
export function yourTimeHint(iso: string, z: Zones, opts: FormatOpts = {}): string | null {
  const t = yourTime(iso, z, opts);
  return t && `= ${t}`;
}

/** `iso` in the brand's zone, in `style`, then "(14:30 your time)" when the viewer's clock differs ("date": never). */
export function bothTimes(iso: string, z: Zones, style: TimeStyle, opts: FormatOpts = {}): string {
  const main = inZone(new Date(iso), z.brand, style, opts);
  if (style === "date") return main;
  const yours = yourTime(iso, z, opts);
  return yours ? `${main} (${yours})` : main;
}

const knownZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

const OLDER_NAME: Record<string, string> = Object.fromEntries(Object.entries(RENAMED_ZONES).map(([old, modern]) => [modern, old]));

/**
 * A zone this browser can format: the zone itself, else its older name (the server stores today's, "Europe/Kyiv"; a
 * browser with ICU before 2022 knows only "Europe/Kiev", and Intl throws a RangeError on a name it doesn't know), else
 * null. Use it on any zone the server sends before formatting with it.
 */
export function usableZone(zone: string): string | null {
  if (knownZone(zone)) return zone;
  const old = OLDER_NAME[zone];
  return old && knownZone(old) ? old : null;
}

/**
 * The brand's zone from the server's answer ({ timeZone, timeZoneSet }, GET .../time-zone; an older server sends only
 * `timeZone`, null when never set). Unset reads as UTC, as the server judges brand days then, with `set` false so the
 * apps can offer the setting. A zone this browser can't use (by today's name or its older one) reads as UTC too.
 */
export function brandZoneOf(r: { timeZone?: string | null; timeZoneSet?: boolean }): { zone: string; set: boolean } {
  const set = r.timeZoneSet ?? r.timeZone != null;
  const zone = set && r.timeZone ? usableZone(r.timeZone) : null;
  return zone ? { zone, set: true } : { zone: "UTC", set: false };
}
