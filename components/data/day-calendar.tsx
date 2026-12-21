"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { selectClass } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { dayKey, gridStep, monthGrid } from "@/lib/calendar-month";
import { cn } from "@/lib/utils";

const upTo = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * One month to pick a day from, between `min` and `max` (YYYY-MM-DD). Unlike the browser's own picker it lists only the
 * years and months in between. Arrow keys move by day and week, into the next month too; focus starts on `value`, or on
 * the nearest day that can be picked. `today`: the brand's day, marked when it is known.
 */
export function DayCalendar({ id, label, value, min, max, today, onPick }: { id: string; label: string; value: string; min: string; max: string; today?: string; onPick: (day: string) => void }) {
  const clamp = (d: string) => (d < min ? min : d > max ? max : d);
  const [cursor, setCursor] = useState(() => clamp(value || max));
  const box = useRef<HTMLDivElement>(null);
  const focusDay = (d: string) => box.current?.querySelector<HTMLElement>(`[data-day="${d}"]`)?.focus();
  const opened = useRef(cursor);
  useEffect(() => focusDay(opened.current), []);

  const [y, m, d] = cursor.split("-").map(Number) as [number, number, number];
  const [minY, minM] = min.split("-").map(Number) as [number, number];
  const [maxY, maxM] = max.split("-").map(Number) as [number, number];
  // `month` from 1, and 0 or 13 for the years beside it; the day stays unless that month is shorter.
  const show = (year: number, month: number) => setCursor(clamp(dayKey(new Date(year, month - 1, Math.min(d, new Date(year, month, 0).getDate())))));
  const first = y === minY && m === minM;
  const last = y === maxY && m === maxM;
  const grid = monthGrid(y, m - 1);
  const keys = grid.map(dayKey);
  const arrow = "w-9 shrink-0 px-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 pointer-coarse:w-11";

  return (
    <div ref={box} id={id} role="group" aria-label={`${label} calendar`} className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        {/* aria-disabled, not disabled: a disabled button would drop the keyboard focus it has. */}
        <Button type="button" variant="ghost" className={arrow} aria-label="Previous month" aria-disabled={first} onClick={() => first || show(y, m - 1)}>
          <ChevronLeft aria-hidden />
        </Button>
        <select aria-label="Month" value={m} onChange={(e) => show(y, Number(e.target.value))} className={cn(selectClass, "min-w-0 flex-1")}>
          {upTo(y === minY ? minM : 1, y === maxY ? maxM : 12).map((n) => <option key={n} value={n}>{new Date(y, n - 1, 1).toLocaleDateString(undefined, { month: "long" })}</option>)}
        </select>
        <select aria-label="Year" value={y} onChange={(e) => show(Number(e.target.value), m)} className={cn(selectClass, "w-24 shrink-0")}>
          {upTo(minY, maxY).map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <Button type="button" variant="ghost" className={arrow} aria-label="Next month" aria-disabled={last} onClick={() => last || show(y, m + 1)}>
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <div
        role="grid"
        aria-label={new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
        onKeyDown={(e) => {
          // A grid of 15 days around the focused one: any arrow has a day to go to, whatever the month.
          const step = gridStep(7, e.key, 15);
          if (step === null) return;
          e.preventDefault();
          const next = clamp(dayKey(new Date(y, m - 1, d + step - 7)));
          flushSync(() => setCursor(next));
          focusDay(next);
        }}
      >
        <div role="row" className="grid grid-cols-7">
          {grid.slice(0, 7).map((day) => (
            <span key={day.getDay()} role="columnheader" aria-label={day.toLocaleDateString(undefined, { weekday: "long" })} className="py-1 text-center text-xs text-muted-foreground">
              {day.toLocaleDateString(undefined, { weekday: "short" })}
            </span>
          ))}
        </div>
        {upTo(0, keys.length / 7 - 1).map((w) => (
          <div key={w} role="row" className="grid grid-cols-7">
            {keys.slice(w * 7, w * 7 + 7).map((k, i) => {
              const day = grid[w * 7 + i];
              return day.getMonth() !== m - 1 ? <span key={k} role="gridcell" /> : (
                <span key={k} role="gridcell" aria-selected={k === value}>
                  <button
                    type="button"
                    data-day={k}
                    disabled={k < min || k > max}
                    tabIndex={k === cursor ? 0 : -1}
                    aria-label={day.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                    aria-current={k === today ? "date" : undefined}
                    onClick={() => onPick(k)}
                    className={cn(
                      "h-9 w-full rounded-lg text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:h-11",
                      k === value ? "bg-primary text-primary-foreground" : "enabled:hover:bg-muted",
                      k === today && "font-semibold underline underline-offset-4",
                    )}
                  >
                    {day.getDate()}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
