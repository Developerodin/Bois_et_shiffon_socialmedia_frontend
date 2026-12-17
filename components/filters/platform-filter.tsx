"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { focusAfterRemove, nextActive, platformLabel, popoverPlacement, searchOptions, toggleValue, triggerLabel, type PlatformOption } from "@/lib/platform-filter";
import { menuOrigin, useMenuState } from "@/lib/menu-motion";
import { cn } from "@/lib/utils";

/**
 * A searchable multi-select of platforms (lib/platform-filter.ts builds the options from the server's counts), for any
 * list filtered by platform: the Ideas panel today, the calendar and approvals later.
 *
 * The trigger opens a popover holding a search box and the options. The search box is an ARIA 1.2 combobox driving a
 * multi-select listbox: focus stays in the box; ArrowDown/ArrowUp (wrapping), Home and End move the active option
 * (aria-activedescendant), Enter turns it on or off; typing filters the options. Escape, or Done, closes and gives focus
 * back to the trigger; a press outside closes it, and tabbing past its first or last control closes it and goes back
 * to the trigger. Each option shows how many rows it would show.
 * The popover is portalled to the body and fixed (popoverPlacement), so a short panel on the Overview board, which
 * hides its overflow, never clips it; it follows the trigger on scroll and resize.
 * ponytail: not Radix Popover (not installed); the calendar's day popover and Filters menu are hand-built too.
 */
export function PlatformFilter({
  label = "Platforms",
  options,
  selected,
  onChange,
  className,
}: {
  label?: string;
  options: readonly PlatformOption[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
  className?: string;
}) {
  const [state, setState] = useMenuState();
  const open = state === "open";
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const shown = searchOptions(options, query);
  const on = selected.length > 0;

  // Placed before paint and again on any scroll (capture: the panel's own scroller too) or resize.
  const [place, setPlace] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = btn.current?.getBoundingClientRect();
      if (!r) return;
      const at = popoverPlacement(r, window.innerWidth, window.innerHeight);
      setPlace({ ...at, transformOrigin: menuOrigin(at, r.right) });
    };
    // Scroll and resize fire many times a frame: place once per frame.
    let frame = 0;
    const update = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), place()));
    };
    place();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open]);

  // Focus moves into the search box once the popover is placed and drawn (the frame after it opens).
  const placed = open && place !== null;
  useEffect(() => {
    if (placed) input.current?.focus();
  }, [placed]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !btn.current?.contains(t)) setState("closing");
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open, setState]);

  // The search and the active option are cleared here, not on closing, so the list doesn't refill while it fades.
  const show = () => {
    setQuery("");
    setActive(-1);
    setState("open");
  };
  /** Back to the trigger; `motion`: closed with the pointer. */
  const close = (motion = false) => {
    setState(motion ? "closing" : "closed");
    btn.current?.focus();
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
    if (next >= 0) document.getElementById(optionId(shown[next].value))?.scrollIntoView({ block: "nearest" });
  };

  const listId = `${id}-list`;
  // By option value, not position: the id stays with its option as the search narrows the list.
  const optionId = (value: string) => `${id}-o-${value}`;
  const visible = triggerLabel(selected, label);
  return (
    <div className={cn("shrink-0", className)}>
      <button
        ref={btn}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-pop` : undefined}
        // The name holds the visible words ("Platforms: Instagram +2", for voice control); the full list is its description.
        aria-label={on ? `${label}: ${visible}` : `${label}: all`}
        aria-describedby={selected.length > 1 ? `${id}-chosen` : undefined}
        onClick={(e) => (open ? setState(e.detail ? "closing" : "closed") : show())}
        className={cn(
          "inline-flex h-8 min-w-0 max-w-56 items-center gap-1.5 rounded-control border bg-card pl-3 pr-2 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-muted pointer-coarse:h-11 pointer-coarse:text-sm",
          on ? "border-control text-foreground ring-1 ring-inset ring-control" : "border-input text-muted-foreground",
        )}
      >
        <span className="min-w-0 flex-1 truncate text-left">{visible}</span>
        {selected.length > 1 && (
          <span id={`${id}-chosen`} className="sr-only">
            {selected.map(platformLabel).join(", ")}
          </span>
        )}
        <ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-70" />
      </button>
      {state !== "closed" && place && createPortal(
        <div
          ref={box}
          id={`${id}-pop`}
          role="dialog"
          data-state={open ? "open" : "closed"}
          aria-label={`Filter by ${label.toLowerCase()}`}
          onKeyDown={(e) => {
            // From the search box or a button in it: the peek or drawer around it leaves a prevented Escape alone.
            if (e.key === "Escape") {
              e.preventDefault();
              close();
              return;
            }
            // The popover sits at the end of the body: tabbing out of it goes back to the trigger, not past the page.
            if (e.key !== "Tab") return;
            const f = [...(box.current?.querySelectorAll<HTMLElement>("input, button") ?? [])];
            if ((e.shiftKey && document.activeElement === f[0]) || (!e.shiftKey && document.activeElement === f[f.length - 1])) {
              e.preventDefault();
              close();
            }
          }}
          onBlur={(e) => {
            const to = e.relatedTarget as Node | null;
            if (to && !box.current?.contains(to) && !btn.current?.contains(to)) setState("closing");
          }}
          style={place}
          className="menu-motion fixed z-50 flex flex-col gap-2 overflow-hidden rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-lg"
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
              aria-activedescendant={active >= 0 && shown[active] ? optionId(shown[active].value) : undefined}
              aria-label={`Search ${label.toLowerCase()}`}
              placeholder={`Search ${label.toLowerCase()}`}
              value={query}
              onChange={(e) => (setQuery(e.target.value), setActive(-1))}
              onKeyDown={onKey}
              className="h-9 w-full rounded-control border border-control bg-card pl-8 pr-2 text-sm pointer-coarse:min-h-11 placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <ul id={listId} role="listbox" aria-multiselectable="true" aria-label={label} className="flex max-h-64 min-h-0 shrink flex-col overflow-y-auto">
            {shown.map((o, i) => {
              const picked = selected.includes(o.value);
              return (
                <li
                  key={o.value}
                  id={optionId(o.value)}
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
            <Button size="sm" variant="secondary" onClick={(e) => close(e.detail > 0)}>
              Done
            </Button>
          </div>
        </div>,
        document.body,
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
            className="inline-flex h-7 items-center gap-1 rounded-control border border-control bg-card pl-2.5 pr-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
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

/**
 * One toggle per platform option, its logo and count (Scout's drawer, beside PlatformFilter): the same options, the same
 * selection and the same setter as the menu (toggleValue), so the two can never disagree. Unassigned is a text chip and
 * shows only when some rows are on no platform (platformOptions offers it only then, or while it is chosen). Scrolls
 * sideways in its own row on a narrow drawer, never wrapping.
 */
export function PlatformQuickChips({ options, selected, onChange, className }: { options: readonly PlatformOption[]; selected: readonly string[]; onChange: (next: string[]) => void; className?: string }) {
  if (!options.length) return null;
  return (
    <ul aria-label="Platforms" className={cn("-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5", className)}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <li key={o.value} className="shrink-0">
            <button
              type="button"
              aria-pressed={on}
              aria-label={`${o.label}, ${o.count} ${o.count === 1 ? "idea" : "ideas"}`}
              onClick={() => onChange(toggleValue(selected, o.value))}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-control border px-2.5 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center",
                on ? "border-control bg-card text-foreground ring-1 ring-inset ring-control" : "border-input bg-card text-muted-foreground",
              )}
            >
              {o.icon ? <o.icon aria-hidden className="size-3.5 shrink-0" /> : <span>{o.label}</span>}
              <span className="tabular-nums">{o.count}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
