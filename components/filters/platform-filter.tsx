"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { focusAfterRemove, nextActive, platformLabel, searchOptions, toggleValue, triggerLabel, type PlatformOption } from "@/lib/platform-filter";
import { cn } from "@/lib/utils";

/**
 * A searchable multi-select of platforms (lib/platform-filter.ts builds the options from the server's counts), for any
 * list filtered by platform: the Ideas panel today, the calendar and approvals later.
 *
 * The trigger opens a popover holding a search box and the options. The search box is an ARIA 1.2 combobox driving a
 * multi-select listbox: focus stays in the box; ArrowDown/ArrowUp (wrapping), Home and End move the active option
 * (aria-activedescendant), Enter turns it on or off; typing filters the options. Escape, or Done, closes and gives focus
 * back to the trigger; a press outside or tabbing out closes it. Each option shows how many rows it would show.
 * ponytail: not Radix Popover (not installed); the calendar's day popover and Filters menu are built the same way.
 * `popoverClassName` places it: the caller knows how much room its container has (390 px: span the toolbar).
 */
export function PlatformFilter({
  label = "Platforms",
  options,
  selected,
  onChange,
  wrapperClassName,
  popoverClassName = "left-0 w-72",
}: {
  label?: string;
  options: readonly PlatformOption[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
  wrapperClassName?: string;
  popoverClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const shown = searchOptions(options, query);
  const on = selected.length > 0;

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open]);

  const close = (focusTrigger: boolean) => {
    setOpen(false);
    setQuery("");
    setActive(-1);
    if (focusTrigger) btn.current?.focus();
  };
  const toggle = (value: string) => onChange(toggleValue(selected, value));

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0 && shown[active]) toggle(shown[active].value);
      return;
    }
    const next = nextActive(e.key, active, shown.length);
    if (next === null) return;
    e.preventDefault();
    setActive(next);
    if (next >= 0) document.getElementById(`${id}-o${next}`)?.scrollIntoView({ block: "nearest" });
  };

  const listId = `${id}-list`;
  return (
    <div className={cn("shrink-0", wrapperClassName)}>
      <button
        ref={btn}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-pop` : undefined}
        aria-label={on ? `${label}: ${selected.map(platformLabel).join(", ")}` : `${label}: all`}
        onClick={() => (open ? close(false) : setOpen(true))}
        className={cn(
          "inline-flex h-8 min-w-0 max-w-56 items-center gap-1.5 rounded-full border bg-card pl-3 pr-2 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-muted pointer-coarse:h-11 pointer-coarse:text-sm",
          on ? "border-control text-foreground ring-1 ring-inset ring-control" : "border-input text-muted-foreground",
        )}
      >
        <span className="min-w-0 flex-1 truncate text-left">{triggerLabel(selected, label)}</span>
        <ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-70" />
      </button>
      {open && (
        <div
          ref={box}
          id={`${id}-pop`}
          role="dialog"
          aria-label={`Filter by ${label.toLowerCase()}`}
          onKeyDown={(e) => {
            // From the search box or a button in it: the peek or drawer around it leaves a prevented Escape alone.
            if (e.key !== "Escape") return;
            e.preventDefault();
            close(true);
          }}
          onBlur={(e) => {
            const to = e.relatedTarget as Node | null;
            if (to && !box.current?.contains(to) && !btn.current?.contains(to)) close(false);
          }}
          className={cn("absolute top-full z-30 mt-1 flex flex-col gap-2 rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-lg", popoverClassName)}
        >
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={input}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={active >= 0 && shown[active] ? `${id}-o${active}` : undefined}
              aria-label={`Search ${label.toLowerCase()}`}
              placeholder={`Search ${label.toLowerCase()}`}
              value={query}
              onChange={(e) => (setQuery(e.target.value), setActive(-1))}
              onKeyDown={onKey}
              className="h-9 w-full rounded-lg border border-input bg-card pl-8 pr-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <ul id={listId} role="listbox" aria-multiselectable="true" aria-label={label} className="flex max-h-64 flex-col overflow-y-auto">
            {shown.map((o, i) => {
              const picked = selected.includes(o.value);
              return (
                <li
                  key={o.value}
                  id={`${id}-o${i}`}
                  role="option"
                  aria-selected={picked}
                  // Keeps focus in the search box (the combobox), as the keyboard path does.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => (setActive(i), toggle(o.value))}
                  className={cn(
                    "flex h-9 cursor-default select-none items-center gap-2 rounded-lg px-2 text-sm pointer-coarse:h-11",
                    i === active ? "bg-muted" : "hover:bg-muted",
                  )}
                >
                  <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded border", picked ? "border-foreground bg-foreground text-background" : "border-input")}>
                    {picked && <Check className="size-3" />}
                  </span>
                  {o.icon ? <o.icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> : <span aria-hidden className="size-3.5 shrink-0" />}
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {o.count}
                    <span className="sr-only"> {o.count === 1 ? "match" : "matches"}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          {shown.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">{options.length ? <>No {label.toLowerCase()} match &ldquo;{query.trim()}&rdquo;.</> : <>No {label.toLowerCase()} yet.</>}</p>}
          <p role="status" className="sr-only">
            {query ? `${shown.length} ${shown.length === 1 ? "option" : "options"}` : ""}
          </p>
          <div className="flex justify-end gap-2 border-t border-border pt-2">
            {on && (
              <Button size="sm" variant="ghost" onClick={() => (onChange([]), input.current?.focus())}>
                Clear
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => close(true)}>
              Done
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The chosen platforms as chips, each with its own remove button, then Clear all. After a remove, focus goes to the
 * next chip (else the one before); after the last one or Clear all, to `fallback` (the filter's trigger, say).
 */
export function PlatformChips({ selected, onChange, fallback, className }: { selected: readonly string[]; onChange: (next: string[]) => void; fallback: () => HTMLElement | null; className?: string }) {
  const chips = useRef<(HTMLButtonElement | null)[]>([]);
  const [focusAt, setFocusAt] = useState<number | null>(null);
  useEffect(() => {
    if (focusAt === null) return;
    (focusAt >= 0 ? chips.current[focusAt] : fallback())?.focus();
    setFocusAt(null);
  }, [focusAt, fallback]);
  if (!selected.length) return null;
  return (
    <ul aria-label="Active filters" className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {selected.map((v, i) => (
        <li key={v}>
          <button
            ref={(el) => void (chips.current[i] = el)}
            type="button"
            aria-label={`Remove ${platformLabel(v)} filter`}
            onClick={() => {
              onChange(selected.filter((s) => s !== v));
              setFocusAt(focusAfterRemove(i, selected.length));
            }}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-control bg-card pl-2.5 pr-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9"
          >
            {platformLabel(v)}
            <X aria-hidden className="size-3.5 text-muted-foreground" />
          </button>
        </li>
      ))}
      <li>
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => (onChange([]), setFocusAt(-1))}>
          Clear all
        </Button>
      </li>
    </ul>
  );
}
