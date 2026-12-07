import { countryName } from "@/lib/country-name";
import { canonicalZone, offsetOf, usableZone, zoneAbbr } from "@/lib/zoned-time";
import { RENAMED_ZONES, zoneCity } from "@/shared";

/** Intl's long generic name for the zone ("Central European Time"), or undefined when this browser has none. */
export function zoneLongName(timeZone: string, at: number | Date = Date.now()): string | undefined {
  try {
    return longNameOf(usableZone(timeZone) ?? timeZone, at);
  } catch {
    // An id this browser doesn't know: the city is still readable.
    return undefined;
  }
}

/** zoneLongName for a zone already known usable (usableZone): one formatter, and throws as Intl does. */
const longNameOf = (zone: string, at: number | Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "longGeneric" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value;

/** "Europe/Paris" → "Paris (Central European Time)"; the city alone when Intl has no name for the zone. */
export function zoneName(timeZone: string) {
  const city = zoneCity(timeZone);
  const name = zoneLongName(timeZone);
  return name && name !== city ? `${city} (${name})` : city;
}

/** Every zone this browser knows, by today's IANA name (browsers still list "Asia/Calcutta": given as "Asia/Kolkata"). */
export const allZoneIds = (): string[] => [...new Set(Intl.supportedValuesOf("timeZone").map(canonicalZone))];

export type ZoneOption = { id: string; label: string };

/**
 * Every zone the browser knows, by readable name and today's id; `current` is offered by its today's name too, so a
 * zone saved as "Asia/Calcutta" is the one picked.
 */
export const zoneOptions = (current: string): ZoneOption[] =>
  [...new Set([canonicalZone(current), ...allZoneIds()])].map((id) => ({ id, label: zoneName(id) })).sort((a, b) => a.label.localeCompare(b.label));

// ---- The time zone search (Settings → Time & scheduling) ----

/** Search text: lower case, accents dropped, "_" read as a space. Matched with includes, never as a pattern. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();

export type ZoneEntry = {
  id: string;
  city: string;
  /** English country name; "" for UTC or a zone the table lacks. */
  country: string;
  countryCode: string;
  /**
   * Folded search keys. `ids` holds today's id and any older spelling ("asia/calcutta"). `abbr` and `long` are filled
   * in idle time (fillZoneNames): the English abbreviation ("ist", "cet") and long name ("central european time").
   */
  keys: { city: string; country: string; code: string; ids: string; abbr?: string; long?: string };
};

const OLD_NAMES: Record<string, string[]> = {};
for (const [old, modern] of Object.entries(RENAMED_ZONES)) (OLD_NAMES[modern] ??= []).push(old);

/** The zones shown before anything is typed, after the browser's own (owner, 2026-12-07). */
export const SUGGESTED_ZONES = ["Europe/Paris", "Europe/London", "America/New_York", "America/Los_Angeles", "Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Australia/Sydney"] as const;

/** The search entries for `ids` (UTC added), with no date formatting: cheap enough to build when the tab opens. */
export function indexZones(ids: readonly string[], countries: Readonly<Record<string, string>>): ZoneEntry[] {
  return [...new Set([...ids, "UTC"])].map((id) => {
    const code = countries[id] ?? "";
    const country = code ? countryName(code, "en") : "";
    const city = id === "UTC" ? "UTC" : zoneCity(id);
    // "/" kept and read as a space, so "asia/kol" and "asia kol" both find Asia/Kolkata.
    const ids = [id, ...(OLD_NAMES[id] ?? [])].flatMap((n) => [fold(n), fold(n.replace(/\//g, " "))]).join(" | ");
    return { id, city, country, countryCode: code, keys: { city: fold(city), country: fold(country), code: code.toLowerCase(), ids } };
  });
}

let built: Promise<ZoneEntry[]> | null = null;
/** The search index, built once per page load; the country table is fetched only then (a dynamic import). */
export function buildZoneIndex(): Promise<ZoneEntry[]> {
  built ??= import("@/lib/zone-countries").then(({ ZONE_COUNTRIES }) => indexZones(allZoneIds(), ZONE_COUNTRIES));
  return built;
}

/**
 * One entry's abbreviation and long name, folded for the search. A zone this browser can't format keeps neither. The
 * offset ("UTC+04:00") isn't a name: zoneAbbr skips zoneShort's fallback, which would also fill the shared formatter
 * cache with one formatter per zone.
 */
function nameEntry(e: ZoneEntry, at: Date) {
  const zone = usableZone(e.id);
  if (!zone) return;
  try {
    const abbr = zoneAbbr(zone, at);
    if (abbr && !abbr.startsWith("UTC")) e.keys.abbr = fold(abbr);
    const long = e.id === "UTC" ? "Coordinated Universal Time" : longNameOf(zone, at);
    if (long) e.keys.long = fold(long);
  } catch {
    // Left without names: still found by city, country and id.
  }
}

const named = (e: ZoneEntry) => e.keys.abbr !== undefined || e.keys.long !== undefined;

/** The idle time left in this turn (IdleDeadline's one method). */
type Deadline = { timeRemaining: () => number };
type Schedule = (work: (deadline: Deadline) => void) => void;
const idle: Schedule = (work) => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(work, { timeout: 500 });
  else
    setTimeout(() => {
      const end = performance.now() + 8;
      work({ timeRemaining: () => end - performance.now() });
    }, 0);
};

/** Zones named in every turn, time left or not: a turn forced by the 500 ms timeout (a busy page) still moves on. */
const MIN_PER_TURN = 10;

/**
 * Adds abbreviations and long names to the index, a few ms of zones per idle moment while the browser has time left
 * (at least MIN_PER_TURN), so the page never stalls; `onDone` runs after the last. Entries already named are skipped,
 * so a fill cut short (the tab left) resumes where it stopped. Measured: about 140–410 ms for all ~420 zones in total.
 * Ceiling: on a page that is never idle, every turn is forced by the timeout, so ~42 turns, about 20 s. Returns a
 * cancel function. `schedule` is for tests.
 */
export function fillZoneNames(index: ZoneEntry[], at: Date, onDone?: () => void, schedule: Schedule = idle): () => void {
  let stopped = false;
  let i = 0;
  const skipNamed = () => {
    while (i < index.length && named(index[i]!)) i++;
  };
  const step = (deadline: Deadline) => {
    if (stopped) return;
    skipNamed();
    for (let n = 1; i < index.length; n++) {
      nameEntry(index[i++]!, at);
      skipNamed();
      if (n >= MIN_PER_TURN && deadline.timeRemaining() <= 2) break;
    }
    if (i < index.length) schedule(step);
    else onDone?.();
  };
  schedule(step);
  return () => {
    stopped = true;
  };
}

/** A match's rank, best first: city prefix, country, id, abbreviation, long name (or the city or country within). */
function rank(e: ZoneEntry, q: string): number | null {
  if (e.keys.city.startsWith(q)) return 0;
  if (e.keys.country.startsWith(q) || e.keys.code === q) return 1;
  if (e.keys.ids.includes(q)) return 2;
  if (e.keys.abbr === q) return 3;
  if (e.keys.long?.includes(q) || e.keys.city.includes(q) || e.keys.country.includes(q)) return 4;
  return null;
}

/** The best `limit` matches for `query` and how many more there are; a blank query matches nothing. */
export function searchZones(index: readonly ZoneEntry[], query: string, limit = 8): { hits: ZoneEntry[]; more: number } {
  const q = fold(query);
  if (!q) return { hits: [], more: 0 };
  const scored: { e: ZoneEntry; r: number }[] = [];
  for (const e of index) {
    const r = rank(e, q);
    if (r !== null) scored.push({ e, r });
  }
  scored.sort((a, b) => a.r - b.r || a.e.city.localeCompare(b.e.city) || a.e.id.localeCompare(b.e.id));
  return { hits: scored.slice(0, limit).map((s) => s.e), more: Math.max(0, scored.length - limit) };
}

/** "UTC+05:30" for the zone at `at`, through a name this browser knows; null when it can't be read. */
export function zoneOffsetLabel(id: string, at: Date): string | null {
  const zone = usableZone(id);
  if (!zone) return null;
  try {
    return offsetOf(zone, at);
  } catch {
    return null;
  }
}
