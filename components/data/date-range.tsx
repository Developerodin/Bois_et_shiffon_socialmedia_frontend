"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CustomRange } from "@/components/data/custom-range";
import { Strip } from "@/components/data/report-bars";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { Bar } from "@/components/ui/skeleton";
import { heldPresets, PRESETS, presetRange, rangeDays, type DateRange } from "@/lib/data-api";
import { useMenuState } from "@/lib/menu-motion";
import { useMenuPlace } from "@/lib/use-menu-place";
import { cn } from "@/lib/utils";

const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** "3 – 30 Nov 2026": the range's own days, not shifted into the viewer's zone. */
export const rangeLabel = (r: DateRange) => DAY.formatRange(new Date(`${r.from}T00:00:00Z`), new Date(`${r.to}T00:00:00Z`));

const CUSTOM = { value: "custom", label: "Custom" };
const presetChoices = (days: readonly number[]) => days.map((n) => ({ value: String(n), label: n === 365 ? "12 months" : `${n} days` }));
const CHOICES = [...presetChoices(PRESETS), CUSTOM];

/** DateRangeFilter's place while the days aren't known yet: its own choices and a range as long, as bars. */
export function DateRangeBars({ className }: { className?: string }) {
  return (
    <div className={cn("flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-1.5", className)}>
      <Strip words={CHOICES.map((c) => c.label)} />
      <span className="text-sm"><Bar>30 Nov – 27 Dec 2026</Bar></span>
    </div>
  );
}

/** The shared filter: the last 7, 28 or 90 days or 12 months ending on `end` (presetEnd), or Custom: any days up to `end`, at most REPORT_MAX_DAYS. `first`: the first day the source holds; presets that start before it are left out (their days are picked in Custom), and Custom starts there. Not known: every preset. `today`: the brand's day, marked in Custom's calendar. `className`: how its rows sit (justify-end). */
export function DateRangeFilter({ range, end, first, today, onChange, className }: { range: DateRange; end: string; first?: string | null; today?: string; onChange: (r: DateRange) => void; className?: string }) {
  const presets = heldPresets(first, end);
  const picked = range.to !== end ? null : presets.find((n) => n === rangeDays(range));
  const [state, setState] = useMenuState();
  const editing = state === "open";
  const row = useRef<HTMLDivElement>(null);
  // Seven 44 px days and the card's padding: fits a 375 px phone.
  const place = useMenuPlace(editing, row, 344);
  const custom = editing || !picked;

  const choose = (v: string) => {
    if (v === "custom") return setState("open");
    if (editing) setState("closing");
    onChange(presetRange(Number(v), end));
  };
  const close = () => {
    setState("closed");
    row.current?.querySelector<HTMLElement>("input[value=custom]")?.focus();
  };
  useEffect(() => {
    if (!editing) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      // The choices see to themselves: another one closes the card, Custom leaves what is being typed.
      if (!t.closest("[data-custom-range]") && !(row.current?.contains(t) && t.closest("fieldset"))) setState("closing");
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [editing, setState]);

  return (
    <div
      className="flex min-w-0 max-w-full flex-col"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !editing) return;
        e.preventDefault();
        close();
      }}
    >
      <div ref={row} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}>
        {/* Five choices don't fit a phone: they scroll sideways, the chosen one in view. */}
        <SegmentedRadios
          label="Date range"
          name="date-range"
          scrollable
          value={custom ? "custom" : String(picked)}
          onChange={choose}
          onReselect={(v) => { if (v === "custom" && !editing) choose(v); }}
          options={[...presetChoices(presets), CUSTOM]}
        />
        <span className="text-sm text-muted-foreground">{rangeLabel(range)}</span>
      </div>
      {state !== "closed" && place && createPortal(
        <div data-custom-range>
          <CustomRange range={range} end={end} first={first} today={today} open={editing} place={place} onClose={close} onApply={(r) => { close(); onChange(r); }} />
        </div>,
        document.body,
      )}
    </div>
  );
}
