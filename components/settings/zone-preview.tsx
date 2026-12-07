"use client";

import { useEffect, useState } from "react";
import { nextOffsetChange } from "@/lib/zone-info";
import { formatter, offsetOf, savedText, usableZone } from "@/lib/zoned-time";
import type { ZoneEntry } from "@/lib/zone-options";
import { zoneCity } from "@/shared";

/** The current minute, kept fresh by a timer aligned to the next minute (only the component that shows it re-renders). */
function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      setNow(new Date());
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000));
    };
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000));
    return () => window.clearTimeout(timer);
  }, []);
  return now;
}

/**
 * The zone's clock now (24-hour, with its short name), its offset from UTC and its next clock change: a leaf, so the
 * minute's tick re-renders only these lines. A zone this browser can't format says so instead.
 */
export function ZoneClock({ zone }: { zone: string }) {
  const now = useMinute();
  const usable = usableZone(zone);
  if (!usable) return <p className="text-sm text-muted-foreground">This browser can&rsquo;t show this time zone&rsquo;s clock.</p>;
  let change = null;
  try {
    change = nextOffsetChange(usable, now);
  } catch {
    // No clock-change line: the time and offset still show.
  }
  const day = change ? formatter("en-GB", { timeZone: usable, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(change.at) : null;
  return (
    <>
      <p className="text-base font-medium tabular-nums">{savedText(now.toISOString(), usable)}</p>
      <p className="text-sm text-muted-foreground">
        {offsetOf(usable, now)}
        {" · "}
        {change ? `Clocks change to ${offsetOf(usable, change.at)} on ${day}` : "No daylight saving"}
      </p>
    </>
  );
}

/** The zone the section shows (picked, else saved, else UTC): where it is, its id, and its clock. */
export function ZonePreview({ zone, entry, note }: { zone: string; entry: ZoneEntry | undefined; note?: React.ReactNode }) {
  const city = zone === "UTC" ? "UTC" : (entry?.city ?? zoneCity(zone));
  const place = zone === "UTC" ? "Coordinated Universal Time" : entry?.country;
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-muted/60 p-4">
      <p className="font-display text-lg font-medium">
        {city}
        {place ? <span className="font-normal text-muted-foreground">, {place}</span> : null}
      </p>
      <p className="font-mono text-xs text-muted-foreground">{zone}</p>
      <ZoneClock zone={zone} />
      {note ? <div className="mt-1 text-sm text-muted-foreground">{note}</div> : null}
    </div>
  );
}
