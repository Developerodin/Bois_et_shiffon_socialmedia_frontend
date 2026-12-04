import { canonicalZone } from "@/lib/zoned-time";
import { zoneCity } from "@/shared";

/** "Europe/Paris" → "Paris (Central European Time)"; the city alone when Intl has no name for the zone. */
export function zoneName(timeZone: string) {
  const city = zoneCity(timeZone);
  let name: string | undefined;
  try {
    name = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "longGeneric" }).formatToParts(Date.now()).find((p) => p.type === "timeZoneName")?.value;
  } catch {
    // An id this browser doesn't know: the city is still readable.
  }
  return name && name !== city ? `${city} (${name})` : city;
}

export type ZoneOption = { id: string; label: string };

/**
 * Every zone the browser knows, by readable name and today's id (browsers still list "Asia/Calcutta": offered as
 * "Asia/Kolkata"); `current` is offered by its today's name too, so a zone saved as "Asia/Calcutta" is the one picked.
 */
export const zoneOptions = (current: string): ZoneOption[] =>
  [...new Set([canonicalZone(current), ...Intl.supportedValuesOf("timeZone").map(canonicalZone)])].map((id) => ({ id, label: zoneName(id) })).sort((a, b) => a.label.localeCompare(b.label));

/** The options whose id or name holds `query` (case and "_" vs space ignored); all of them for a blank query. */
export function findZones(all: ZoneOption[], query: string): ZoneOption[] {
  const q = query.trim().toLowerCase().replace(/_/g, " ");
  if (!q) return all;
  return all.filter((z) => `${z.id.replace(/_/g, " ")} ${z.label}`.toLowerCase().includes(q));
}
