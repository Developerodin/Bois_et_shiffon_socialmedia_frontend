"use client";

import { useEffect, useRef, type ComponentType } from "react";
import { cn } from "@/lib/utils";

/**
 * Segments for 2–4 choices (Product | Fashion, a filter), or up to 6 with `scrollable`: native radios in labels, so arrow
 * keys move and the group is one tab stop.
 */
export function SegmentedRadios<T extends string>({ label, name, value, onChange, options, size = "default", variant = "accent", scrollable = false, disabled }: {
  /** The group's name for screen readers (the pills say the rest). */
  label: string;
  name: string;
  value: T;
  onChange: (v: T) => void;
  /** `count` shows after the label: "Uploads (3)". `icon` shows before it (a channel's mark). */
  options: readonly { value: T; label: string; count?: number; icon?: ComponentType<{ className?: string }> }[];
  /** "sm": as tall as a small Button (32 px), for a toolbar beside one; 44 px on touch screens. */
  size?: "default" | "sm";
  /** The chosen segment: "accent" white with a light outline; "solid" ink, for a small switch of one panel. */
  variant?: "accent" | "solid";
  /** Too many pills for a narrow row: the group scrolls sideways instead of overflowing (pills keep their size). */
  scrollable?: boolean;
  disabled?: boolean;
}) {
  const row = useRef<HTMLFieldSetElement>(null);
  // A chosen pill outside a scrolled row (a link that sets the filter) is brought to its middle. The row's own scrollLeft,
  // not scrollIntoView, which would move the page too.
  useEffect(() => {
    const el = row.current;
    const pill = scrollable ? el?.querySelector("input:checked")?.closest("label") : null;
    if (!el || !pill) return;
    const r = el.getBoundingClientRect();
    const p = pill.getBoundingClientRect();
    if (p.left < r.left || p.right > r.right) el.scrollLeft += p.left + p.width / 2 - (r.left + r.width / 2);
  }, [scrollable, value]);
  return (
    <fieldset
      ref={row}
      disabled={disabled}
      className={cn(
        "group flex gap-1 self-start rounded-control bg-background p-1 disabled:opacity-50",
        // relative: the sr-only radios (absolutely placed) stay inside the scroller instead of widening the page.
        scrollable && "relative min-w-0 max-w-full overflow-x-auto",
      )}
    >
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            scrollable && "shrink-0",
            "cursor-pointer rounded-inset font-medium text-muted-foreground transition-colors hover:text-foreground group-disabled:cursor-not-allowed group-disabled:hover:text-muted-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background",
            // White on the page grey is only 1.08:1, so the outline and the ink text are what show the choice: never drop them.
            variant === "solid"
              ? "has-[:checked]:bg-primary has-[:checked]:text-primary-foreground"
              : "has-[:checked]:bg-card has-[:checked]:ring-1 has-[:checked]:ring-inset has-[:checked]:ring-border has-[:checked]:text-foreground",
            "pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center",
            // sm: one line, so a toolbar row too narrow for every pill scrolls sideways rather than wrapping "To review (232)".
            size === "sm" ? "whitespace-nowrap px-3 py-1 text-xs" : "px-4 py-1.5 text-sm",
          )}
        >
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="peer sr-only" />
          {o.icon && <o.icon aria-hidden className="mr-1.5 inline size-3.5 shrink-0 align-[-2px]" />}
          {o.label}
          {o.count === undefined ? null : ` (${o.count})`}
        </label>
      ))}
    </fieldset>
  );
}
