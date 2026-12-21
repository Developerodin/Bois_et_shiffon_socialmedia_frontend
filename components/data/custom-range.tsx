"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { CalendarDays, CircleAlert } from "lucide-react";
import { DayCalendar } from "@/components/data/day-calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, rangeDays, type DateRange } from "@/lib/data-api";
import { REPORT_MAX_DAYS } from "@/shared";

const at = (d: string) => new Date(`${d}T00:00:00Z`);
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
export const dayText = (d: string) => DAY.format(at(d));

type Side = keyof DateRange;
const SIDES: { side: Side; label: string }[] = [{ side: "from", label: "From" }, { side: "to", label: "To" }];

/** A year being typed reads as 0002, 0020 and 0202 on its way to 2026. */
const typed = (d: string) => d >= "1000";

/** Why one day can't be used, or "" when it can. */
function noData(day: string, end: string, first: string | null): string {
  if (day > end) return `We don't have data after ${dayText(end)}. Please pick that day or earlier.`;
  if (!first || day >= first) return "";
  const missing = day.slice(0, 4) < first.slice(0, 4) ? day.slice(0, 4) : day.slice(0, 7) < first.slice(0, 7) ? MONTH.format(at(day)) : dayText(day);
  return `We don't have data for ${missing}. Our data starts on ${dayText(first)}. Please pick that day or later.`;
}

/** What is wrong with the days and the field it shows under, the one changed last first; null when they can be applied. Nothing passes here that readRange refuses, so an applied range survives a reload. */
function rangeProblem(days: DateRange, changed: Side, end: string, first: string | null): { side: Side; text: string; unfinished?: boolean } | null {
  const sides: Side[] = changed === "from" ? ["from", "to"] : ["to", "from"];
  for (const side of sides) {
    const text = typed(days[side]) ? noData(days[side], end, first) : "";
    if (text) return { side, text };
  }
  const half = sides.find((s) => !typed(days[s]));
  if (half) return { side: half, text: "Please enter the whole date, with all four digits of the year.", unfinished: true };
  if (days.from > days.to) return { side: changed, text: changed === "from" ? `From must be ${dayText(days.to)} or earlier, the day in To.` : `To must be ${dayText(days.from)} or later, the day in From.` };
  if (rangeDays(days) > REPORT_MAX_DAYS) return { side: changed, text: `Please pick ${REPORT_MAX_DAYS.toLocaleString()} days or fewer.` };
  return null;
}

/**
 * The card Custom opens: From and To, typed or picked in a calendar of the days held, and why a day can't be used under
 * its field. Everything opens inside the card, which floats (`place`), so the page never moves. `first`: the first day
 * held; not known, any earlier day can be typed and the calendar goes back a year.
 */
export function CustomRange({ range, end, first: held, today, open, place, onApply, onClose }: { range: DateRange; end: string; first?: string | null; today?: string; open: boolean; place: CSSProperties; onApply: (r: DateRange) => void; onClose: () => void }) {
  const first = held && held <= end ? held : null;
  const start = first ?? addDays(end, -365);
  const [days, setDays] = useState(range);
  const [changed, setChanged] = useState<Side>("from");
  const [left, setLeft] = useState(false); // an unfinished date is only pointed out on leaving it or on Apply
  const [calendar, setCalendar] = useState<Side | null>(null);
  const id = useId();
  const card = useRef<HTMLDivElement>(null);
  const last = useRef<HTMLButtonElement>(null);
  const el = (part: string) => document.getElementById(`${id}-${part}`);
  // The card, not From: focus on a date field opens the system's picker on some phones.
  useEffect(() => card.current?.focus(), []);

  const problem = rangeProblem(days, changed, end, first);
  const shown = problem && (!problem.unfinished || left) ? problem : null;
  const change = (side: Side, day: string) => {
    setDays((d) => ({ ...d, [side]: day }));
    setChanged(side);
    setLeft(false);
  };
  const closeCalendar = (side: Side) => {
    setCalendar(null);
    el(`${side}-open`)?.focus();
  };
  const apply = (e: FormEvent) => {
    e.preventDefault();
    if (!problem) return onApply(days);
    setLeft(true);
    el(problem.side)?.focus();
  };

  return (
    <>
      {/* The card sits at the end of the body: Tab goes round inside it instead of past the page. */}
      <span tabIndex={0} onFocus={() => last.current?.focus()} />
      <div
        ref={card}
        role="dialog"
        aria-label="Custom date range"
        tabIndex={-1}
        data-state={open ? "open" : "closed"}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !calendar) return;
          e.preventDefault();
          e.stopPropagation();
          closeCalendar(calendar);
        }}
        style={place}
        className="menu-motion fixed z-50 overflow-y-auto rounded-2xl border border-border bg-popover p-4 text-sm text-popover-foreground shadow-lg outline-none"
      >
        {/* noValidate: the browser's own message would cover ours. */}
        <form noValidate onSubmit={apply} className="flex flex-col gap-3">
        {SIDES.map(({ side, label }) => {
          const bad = shown?.side === side;
          const min = side === "to" && days.from >= start && days.from <= end ? days.from : start;
          return (
            <div key={side} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-3">
                <label htmlFor={`${id}-${side}`} className="w-10 shrink-0">{label}</label>
                <div className="relative min-w-0 flex-1">
                  {/* No min or max: with both in one year Chrome locks the year, and it couldn't be typed. */}
                  <Input
                    id={`${id}-${side}`}
                    type="date"
                    value={days[side]}
                    aria-invalid={bad || undefined}
                    aria-describedby={bad ? `${id}-problem` : undefined}
                    onChange={(e) => change(side, e.target.value)}
                    // Not on the way to a button: the message would move it from under the pointer.
                    onBlur={(e) => { if (!(e.relatedTarget instanceof HTMLButtonElement)) setLeft(true); }}
                    // Every way to the browser's picker, which lists years without data, leads to ours instead.
                    onClick={(e) => {
                      e.preventDefault();
                      if ((e.nativeEvent as PointerEvent).pointerType === "touch") setCalendar(side);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== " " && e.key !== "F4" && !(e.altKey && e.key === "ArrowDown")) return;
                      e.preventDefault();
                      setCalendar(side);
                    }}
                    className="pr-10 aria-[invalid=true]:border-destructive pointer-coarse:pr-12 [&::-webkit-calendar-picker-indicator]:hidden"
                  />
                  <button
                    id={`${id}-${side}-open`}
                    type="button"
                    aria-label={`${label}: open calendar`}
                    aria-expanded={calendar === side}
                    aria-controls={calendar === side ? `${id}-calendar` : undefined}
                    onClick={() => (calendar === side ? closeCalendar(side) : setCalendar(side))}
                    className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-control text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:w-11"
                  >
                    <CalendarDays aria-hidden className="size-4" />
                  </button>
                </div>
              </div>
              {bad && (
                <p id={`${id}-problem`} role="alert" className="flex items-start gap-2 rounded-inset border border-destructive/40 bg-destructive/5 px-3 py-2 text-pretty">
                  <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
                  {shown.text}
                </p>
              )}
              {calendar === side && (
                <DayCalendar key={side} id={`${id}-calendar`} label={label} value={typed(days[side]) ? days[side] : ""} min={min} max={end} today={today} onPick={(d) => { change(side, d); closeCalendar(side); }} />
              )}
            </div>
          );
        })}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button ref={last} type="submit">Apply</Button>
        </div>
        </form>
      </div>
      <span tabIndex={0} onFocus={() => card.current?.focus()} />
    </>
  );
}
