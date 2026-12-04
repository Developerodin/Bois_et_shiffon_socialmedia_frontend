"use client";

import { useId, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { selectClass } from "@/components/settings/shared";
import { findZones, zoneOptions } from "@/lib/zone-options";
import { cn } from "@/lib/utils";

/** Every zone the browser knows, as one native select (the campaign dialog's compact picker). */
export function ZoneSelect({ value, onChange, label }: { value: string; onChange: (zone: string) => void; label?: string }) {
  const [zones] = useState(() => zoneOptions(value));
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} required className={selectClass}>
      {zones.map((z) => (
        <option key={z.id} value={z.id}>{z.label}</option>
      ))}
    </select>
  );
}

/**
 * A searchable zone list: type a city, region or name ("kolkata", "eastern"), then pick from the zones that match.
 * A native list box under the search field, so keyboard and screen readers work as for any select.
 */
export function ZonePicker({ value, onChange, disabled }: { value: string; onChange: (zone: string) => void; disabled?: boolean }) {
  const [all] = useState(() => zoneOptions(value));
  const [query, setQuery] = useState("");
  const hits = useMemo(() => findZones(all, query), [all, query]);
  // The picked zone stays listed while a search hides it, so the list never shows a selection it doesn't hold.
  const shown = hits.some((z) => z.id === value) ? hits : [...all.filter((z) => z.id === value), ...hits];
  const searchId = useId();
  const listId = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={searchId} className="text-sm font-medium">
        Search time zones
      </label>
      <Input id={searchId} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="City or region, like Kolkata or Paris" disabled={disabled} aria-controls={listId} />
      <select
        id={listId}
        aria-label="Matching time zones"
        size={8}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={cn(selectClass, "h-auto py-1")}
      >
        {shown.map((z) => (
          <option key={z.id} value={z.id}>
            {z.label}
          </option>
        ))}
      </select>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {hits.length === 0 ? "No time zone matches." : `${hits.length} ${hits.length === 1 ? "zone matches" : "zones match"}`}
      </p>
    </div>
  );
}
