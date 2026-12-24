"use client";

import { useEffect, type ComponentType, type ReactNode } from "react";
import { useIndicator } from "@/components/ui/use-indicator";
import { cn } from "@/lib/utils";

/**
 * Segments for 2–4 choices (Product | Fashion, a filter), or up to 6 with `scrollable`: native radios in labels, so arrow
 * keys move and the group is one tab stop. The pill glides to the chosen segment (useIndicator); until it is placed (the
 * server's HTML, a group still hidden) the chosen segment draws it itself.
 */
export function SegmentedRadios<T extends string>({ label, name, value, onChange, onReselect, options, size = "default", variant = "accent", scrollable = false, disabled }: {
  /** The group's name for screen readers (the pills say the rest). */
  label: string;
  name: string;
  value: T;
  onChange: (v: T) => void;
  /** The chosen one pressed again, which a radio says nothing about: for a choice that opens something. */
  onReselect?: (v: T) => void;
  /** `count` shows after the label: "Uploads (3)". `icon` shows before it (a channel's mark). `note`: more about it, as a tooltip and
   * for screen readers, with a small dot on the icon where `dot` is given: "warn" filled, "off" hollow. */
  options: readonly { value: T; label: ReactNode; count?: number; icon?: ComponentType<{ className?: string }>; note?: string; dot?: "warn" | "off" }[];
  /** "sm": as tall as a small Button (32 px), for a toolbar beside one; 44 px on touch screens. */
  size?: "default" | "sm";
  /** The chosen segment: "accent" white with a light outline; "solid" ink, for a small switch of one panel. */
  variant?: "accent" | "solid";
  /** Too many pills for a narrow row: the group scrolls sideways instead of overflowing (pills keep their size). */
  scrollable?: boolean;
  disabled?: boolean;
}) {
  const { ref: row, style: glide } = useIndicator<HTMLFieldSetElement>(value, "box");
  const pillPlaced = glide.opacity === 1;
  // Labels that change under the same choice move it too. Counts are left out: they tick while someone reads the row.
  const labels = options.map((o) => o.label).join("|");
  // A chosen pill outside a scrolled row (a link that sets the filter) is brought to its middle. The row's own scrollLeft,
  // not scrollIntoView, which would move the page too.
  useEffect(() => {
    const el = row.current;
    const pill = scrollable ? el?.querySelector("input:checked")?.closest("label") : null;
    if (!el || !pill) return;
    const r = el.getBoundingClientRect();
    const p = pill.getBoundingClientRect();
    if (p.left < r.left || p.right > r.right) el.scrollLeft += p.left + p.width / 2 - (r.left + r.width / 2);
  }, [row, scrollable, value, labels]);
  return (
    <fieldset
      ref={row}
      disabled={disabled}
      className={cn(
        // relative: the pill is placed in the group, and the sr-only radios (absolutely placed) stay inside the scroller
        // instead of widening the page.
        "group relative flex gap-1 self-start rounded-control bg-background p-1 disabled:opacity-50",
        scrollable && "min-w-0 max-w-full overflow-x-auto",
      )}
    >
      <legend className="sr-only">{label}</legend>
      <span
        aria-hidden="true"
        className={cn("slide-indicator pointer-events-none absolute left-0 top-0 rounded-inset [--slide-width:250ms]", variant === "solid" ? "bg-primary" : "bg-card ring-1 ring-inset ring-border")}
        style={glide}
      />
      {options.map((o) => (
        <label
          key={o.value}
          title={o.note}
          className={cn(
            scrollable && "shrink-0",
            "relative cursor-pointer rounded-inset font-medium text-muted-foreground transition-colors hover:text-foreground group-disabled:cursor-not-allowed group-disabled:hover:text-muted-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background",
            // White on the page grey is only 1.08:1, so the outline and the ink text are what show the choice: never drop them.
            variant === "solid"
              ? "has-[:checked]:text-primary-foreground"
              : "has-[:checked]:ring-inset has-[:checked]:text-foreground",
            !pillPlaced && (variant === "solid" ? "has-[:checked]:bg-primary" : "has-[:checked]:bg-card has-[:checked]:ring-1 has-[:checked]:ring-border"),
            // The text turns while the ink passes under it (it is halfway after about 35 ms), so it never stays light on light.
            variant === "solid" && pillPlaced && "delay-[20ms] duration-[40ms] motion-reduce:transition-none",
            "pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center",
            // sm: one line, so a toolbar row too narrow for every pill scrolls sideways rather than wrapping "To review (232)".
            size === "sm" ? "whitespace-nowrap px-3 py-1 text-xs" : "px-4 py-1.5 text-sm",
          )}
        >
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} onClick={onReselect && value === o.value ? () => onReselect(o.value) : undefined} className="peer sr-only" />
          {o.icon && (o.dot ? (
            <span aria-hidden className="relative mr-1.5 inline-block size-3.5 shrink-0 align-[-2px]">
              <o.icon className="block size-3.5" />
              <span data-dot={o.dot} className={cn("absolute -right-1 -bottom-0.5 size-2 rounded-full border-[1.5px]", o.dot === "warn" ? "border-card bg-warning" : "border-control bg-card")} />
            </span>
          ) : (
            <o.icon aria-hidden className="mr-1.5 inline size-3.5 shrink-0 align-[-2px]" />
          ))}
          {o.label}
          {o.count === undefined ? null : ` (${o.count})`}
          {o.note && <span className="sr-only">, {o.note.toLowerCase()}</span>}
        </label>
      ))}
    </fieldset>
  );
}
