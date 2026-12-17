"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Search, X } from "lucide-react";
import { nextActive } from "@/lib/listbox";
import { fillZoneNames, SUGGESTED_ZONES, searchZones, zoneOffsetLabel, type ZoneEntry } from "@/lib/zone-options";
import { canonicalZone } from "@/lib/zoned-time";
import { cn } from "@/lib/utils";

/** "Kolkata, India, Asia/Kolkata, UTC+05:30": a row's accessible name and its visible parts. */
const rowName = (e: ZoneEntry, offset: string | null) => [e.city, e.country, e.id, offset].filter(Boolean).join(", ");

/**
 * Settings → Time & scheduling: search the time zones by city, country, IANA id or abbreviation and pick one. An ARIA
 * 1.2 combobox over a listbox (as PlatformFilter, inline here: the section doesn't clip it). Focus stays in the box:
 * ArrowDown/ArrowUp (wrapping), Home and End move the active option, Enter picks it, Escape closes (or clears the
 * search when closed), Tab closes. Blank, it suggests the browser's zone (when it isn't the saved one) and a few
 * common ones. Picking only changes the section's draft: nothing is saved without Save.
 * `index`: the search entries (buildZoneIndex), null while they load. Offsets are read at the moment the list opens.
 */
export function ZoneCombobox({ index, value, saved, browser, onPick, disabled }: {
  index: ZoneEntry[] | null;
  /** The zone picked or saved, marked as selected in the list. */
  value: string | null;
  saved: string | null;
  browser: string;
  onPick: (zone: string) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [openedAt, setOpenedAt] = useState(() => new Date());
  // Abbreviations and long names arrive in idle time; the search reads them once they are in.
  const [named, setNamed] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (zone: string) => `${id}-opt-${zone.replace(/[^A-Za-z0-9]/g, "-")}`;

  // Once per index, from when the tab opens; a fill cut short by leaving the tab resumes with the zones not yet named.
  useEffect(() => {
    if (!index) return;
    return fillZoneNames(index, new Date(), () => setNamed((n) => n + 1));
  }, [index]);

  const mine = canonicalZone(browser);
  const { options, more, suggested } = useMemo(() => {
    if (!index) return { options: [] as ZoneEntry[], more: 0, suggested: false };
    if (query.trim()) {
      const r = searchZones(index, query);
      return { options: r.hits, more: r.more, suggested: false };
    }
    const byId = new Map(index.map((e) => [e.id, e]));
    const ids = [...new Set([...(mine !== saved ? [mine] : []), ...SUGGESTED_ZONES])].filter((z) => z !== saved);
    return { options: ids.map((z) => byId.get(z)).filter((e): e is ZoneEntry => !!e), more: 0, suggested: true };
    // `named`: re-run the search once abbreviations and long names are filled in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, query, mine, saved, named]);
  // Offsets only for the rows shown, at the moment the list opened.
  const offsets = useMemo(() => new Map(options.map((e) => [e.id, zoneOffsetLabel(e.id, openedAt)])), [options, openedAt]);

  function show() {
    if (open) return;
    setOpenedAt(new Date());
    setOpen(true);
  }
  function close() {
    setOpen(false);
    setActive(-1);
  }
  function pick(e: ZoneEntry) {
    onPick(e.id);
    setQuery("");
    close();
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      if (open) close();
      else setQuery("");
      return;
    }
    if (e.key === "Enter") {
      if (open && active >= 0 && options[active]) {
        e.preventDefault();
        pick(options[active]);
      }
      return;
    }
    if (e.key === "Tab") return close();
    const next = nextActive(e.key, active, options.length);
    if (next === null) return;
    e.preventDefault();
    show();
    setActive(next);
    if (next >= 0) document.getElementById(optionId(options[next]!.id))?.scrollIntoView({ block: "nearest" });
  }

  const label = suggested ? "Suggested time zones" : "Matching time zones";
  return (
    <div
      ref={box}
      className="relative flex flex-col gap-1.5"
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <label htmlFor={`${id}-input`} className="text-sm font-medium">
        Find a time zone
      </label>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={input}
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 && options[active] ? optionId(options[active].id) : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="City, country or time zone"
          value={query}
          disabled={disabled}
          onFocus={show}
          onClick={show}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(-1);
            show();
          }}
          onKeyDown={onKey}
          className="h-11 w-full rounded-control border border-control bg-card pl-9 pr-11 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        />
        {query && !disabled && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              setActive(-1);
              input.current?.focus();
            }}
            className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
          >
            <X aria-hidden className="size-4" />
          </button>
        )}
      </div>
      <div
        hidden={!open}
        // Opening only: closing is at once, as this is a typing field. Shown again, the motion plays again.
        data-state="open"
        className="menu-motion origin-top absolute inset-x-0 top-full z-20 mt-1 flex flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg"
      >
        {suggested && options.length > 0 && <p className="px-3 pt-2 text-xs font-medium text-muted-foreground" aria-hidden>Suggested</p>}
        <ul id={listId} role="listbox" aria-label={label} className="flex max-h-80 flex-col overflow-y-auto p-1">
          {options.map((e, i) => {
            const offset = offsets.get(e.id) ?? null;
            const yours = suggested && e.id === mine;
            return (
              <li
                key={e.id}
                id={optionId(e.id)}
                role="option"
                aria-selected={e.id === value}
                aria-label={`${rowName(e, offset)}${yours ? ", your browser's time zone" : ""}`}
                onPointerDown={(ev) => ev.preventDefault()}
                onClick={() => pick(e)}
                className={cn("flex min-h-11 cursor-default select-none flex-col justify-center rounded-lg px-2 py-1.5", i === active ? "bg-muted" : "hover:bg-muted")}
              >
                <span className="text-sm font-medium">
                  {e.city}
                  {yours && <span className="font-normal text-muted-foreground"> · Your browser</span>}
                </span>
                <span className="truncate text-xs text-muted-foreground">{[e.country, e.id, offset].filter(Boolean).join(" · ")}</span>
              </li>
            );
          })}
        </ul>
        {!index && <p className="px-3 py-2 text-sm text-muted-foreground">Loading time zones…</p>}
        {index && !suggested && options.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">No time zone matches &ldquo;{query.trim()}&rdquo;.</p>}
        {more > 0 && <p className="border-t border-border px-3 py-1.5 text-xs text-muted-foreground">{more} more, keep typing</p>}
      </div>
      <p role="status" className="sr-only">
        {open && query.trim() && index ? `${options.length + more} ${options.length + more === 1 ? "time zone" : "time zones"}` : ""}
      </p>
    </div>
  );
}
