"use client";

import { useState } from "react";
import { selectClass } from "@/components/settings/shared";
import { zoneOptions } from "@/lib/zone-options";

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
