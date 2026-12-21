"use client";

import { useState } from "react";
import { Strip } from "@/components/data/report-bars";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { Bar } from "@/components/ui/skeleton";
import { addDays, heldPresets, PRESETS, presetRange, rangeDays, type DateRange } from "@/lib/data-api";
import { cn } from "@/lib/utils";
import { SEARCH_RANGE_MAX_DAYS } from "@/shared";

const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** "3 – 30 Nov 2026": the range's own days, not shifted into the viewer's zone. */
export const rangeLabel = (r: DateRange) => DAY.formatRange(new Date(`${r.from}T00:00:00Z`), new Date(`${r.to}T00:00:00Z`));

const dayText = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));

/** Why a custom range can't be applied, or "" when it can. Same rules as readRange, so an applied range survives a reload. */
function customProblem(from: string, to: string, end: string, first?: string | null): string {
  if (!from || !to) return "Pick both days.";
  if (first && from < first) return `The first day can be ${dayText(first)} at the earliest.`;
  if (from > to) return "The first day must come before the last.";
  if (to > end) return `The last day can be ${dayText(end)} at the latest.`;
  if (rangeDays({ from, to }) > SEARCH_RANGE_MAX_DAYS) return `Pick at most ${SEARCH_RANGE_MAX_DAYS} days.`;
  return "";
}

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

/** The shared filter: the last 7, 28 or 90 days or 12 months ending on `end` (presetEnd), or Custom: any days up to `end`, at most 366. `first`: the first day the source holds; presets that start before it give way to one for everything held, and Custom starts there. Not known: every preset. `className`: how its rows sit (justify-end). */
export function DateRangeFilter({ range, end, first, onChange, className }: { range: DateRange; end: string; first?: string | null; onChange: (r: DateRange) => void; className?: string }) {
  const presets = heldPresets(first, end);
  // Everything held, in place of the presets left out: only when it is more than the longest one kept.
  const all = first && presets.length < PRESETS.length && rangeDays({ from: first, to: end }) > presets[presets.length - 1] ? { from: first, to: end } : null;
  const picked = range.to !== end ? null : all && range.from === all.from ? "all" : presets.find((n) => n === rangeDays(range));
  const [editing, setEditing] = useState(false);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const custom = editing || !picked;
  const problem = customProblem(from, to, end, first);

  const choose = (v: string) => {
    if (v === "custom") {
      setFrom(range.from);
      setTo(range.to);
      setEditing(true);
      return;
    }
    setEditing(false);
    onChange(v === "all" && all ? all : presetRange(Number(v), end));
  };
  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    if (problem) return;
    setEditing(false);
    onChange({ from, to });
  };

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-3">
      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}>
        {/* Five choices don't fit a phone: the control keeps its width (labels on one line) and scrolls sideways (relative: with its sr-only radios inside, which would widen the page). */}
        <div className="relative max-w-full overflow-x-auto overscroll-x-contain">
          <div className="w-max">
            <SegmentedRadios
              label="Date range"
              name="date-range"
              value={custom ? "custom" : String(picked)}
              onChange={choose}
              options={[...presetChoices(presets), ...(all ? [{ value: "all", label: `Since ${dayText(all.from)}` }] : []), CUSTOM]}
            />
          </div>
        </div>
        <span className="text-sm text-muted-foreground">{rangeLabel(range)}</span>
      </div>
      {editing && (
        <form onSubmit={apply} className={cn("flex flex-wrap items-end gap-3", className)} aria-label="Custom date range">
          <label className="flex flex-col gap-1 text-sm">
            From
            <Input type="date" value={from} min={first && first > addDays(end, -365) ? first : addDays(end, -365)} max={end} onChange={(e) => setFrom(e.target.value)} className="w-auto" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            To
            <Input type="date" value={to} min={from || first || undefined} max={end} onChange={(e) => setTo(e.target.value)} className="w-auto" />
          </label>
          <Button type="submit" disabled={!!problem}>Apply</Button>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          {problem && <p className="w-full text-sm text-muted-foreground" role="status">{problem}</p>}
        </form>
      )}
    </div>
  );
}
