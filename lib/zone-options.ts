import { countryName } from "@/lib/country-name";
import { canonicalZone, offsetOf, usableZone, zoneShort } from "@/lib/zoned-time";
import { RENAMED_ZONES, zoneCity } from "@/shared";

/** Intl's long generic name for the zone ("Central European Time"), or undefined when this browser has none. */
export function zoneLongName(timeZone: string, at: number | Date = Date.now()): string | undefined {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: usableZone(timeZone) ?? timeZone, timeZoneName: "longGeneric" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value;
  } catch {
    // An id this browser doesn't know: the city is still readable.
    return undefined;
  }
}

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

/** The options whose id or name holds `query` (case and "_" vs space ignored); all of them for a blank query. */
export function findZones(all: ZoneOption[], query: string): ZoneOption[] {
  const q = query.trim().toLowerCase().replace(/_/g, " ");
  if (!q) return all;
  return all.filter((z) => `${z.id.replace(/_/g, " ")} ${z.label}`.toLowerCase().includes(q));
}

// ---- The time zone search (Settings → Time & scheduling) ----

/** Search text: lower case, accents dropped, "_" read as a space. Matched with includes, never as a pattern. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();

export type ZoneEntry = {
  id: string;
  city: string;
  /** English country name; "" for UTC or a zone the table lacks. */
  country: string;
  countryCode: string;
  /** Folded search keys. `ids` holds today's id and any older spelling ("asia/calcutta"). */
  keys: { city: string; country: string; code: string; ids: string };
  /** Filled in idle time (fillZoneNames): the English abbreviation ("IST", "CET") and long name. */
  abbr?: string;
  long?: string;
};

const OLD_NAMES: Record<string, string[]> = {};
for (const [old, modern] of Object.entries(RENAMED_ZONES)) (OLD_NAMES[modern] ??= []).push(old);

/** The zones shown before anything is typed, after the browser's own (owner, 2026-12-07). */
export const SUGGESTED_ZONES = ["Europe/Paris", "Europe/London", "America/New_York", "America/Los_Angeles", "Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Australia/Sydney"] as const;

/** The search entries for `ids` (UTC added), with no date formatting: cheap enough to build on first focus. */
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

/** One entry's abbreviation and long name. A zone this browser can't format keeps neither. */
function nameEntry(e: ZoneEntry, at: Date) {
  const zone = usableZone(e.id);
  if (!zone) return;
  try {
    const short = zoneShort(zone, at);
    if (!short.startsWith("UTC")) e.abbr = short;
    e.long = e.id === "UTC" ? "Coordinated Universal Time" : zoneLongName(zone, at);
  } catch {
    // Left without names: still found by city, country and id.
  }
}

type Schedule = (work: () => void) => void;
const idle: Schedule = (work) => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => work(), { timeout: 500 });
  else setTimeout(work, 0);
};

/**
 * Adds abbreviations and long names to the index in chunks of `chunk` (about 50 zones, a few ms each), one chunk per
 * idle moment, so the page never stalls; `onDone` runs after the last. Returns a cancel function. `schedule` is for
 * tests (run at once).
 */
export function fillZoneNames(index: ZoneEntry[], at: Date, onDone?: () => void, chunk = 50, schedule: Schedule = idle): () => void {
  let stopped = false;
  let i = 0;
  const step = () => {
    if (stopped) return;
    for (const end = Math.min(i + chunk, index.length); i < end; i++) nameEntry(index[i]!, at);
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
  if (e.abbr && fold(e.abbr) === q) return 3;
  if ((e.long && fold(e.long).includes(q)) || e.keys.city.includes(q) || e.keys.country.includes(q)) return 4;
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
