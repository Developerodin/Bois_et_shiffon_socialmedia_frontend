"use client";

import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { DAY_YEAR, spansYears, when } from "@/components/data/day-axis";
import { isPartial, TrendChart, type TrendDay, type TrendFigure } from "@/components/data/trend-chart";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import { Table } from "@/components/ui/responsive-table";
import { ScrollTable } from "@/components/ui/scroll-table";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { addDays } from "@/lib/data-api";
import { cn } from "@/lib/utils";

const dayYear = (d: string) => DAY_YEAR.format(new Date(`${d}T00:00:00Z`));

export type Trend = { days: TrendDay[]; figures: TrendFigure[] };

/**
 * A page's daily figures: one big chart with a button per figure, and under it a small chart for each, whose title
 * opens it big. The figure shown is remembered per page in this browser (`id`), so a reload keeps it; one that is no
 * longer there falls back to the first. `main`: the figures the buttons offer, when there are too many for a row; any
 * other one picked from its small chart joins them while it is shown. One figure: just the chart.
 * `dates`: the days the chart covers, said under the title where the page doesn't say them itself.
 * `table`: these days (always days, also under weekly charts) as a closed "By day" table under the charts, for a page that
 * has no days table of its own.
 */
export function TrendPanel({ id, days, figures, main, weekly = false, partialKey, dataFrom, note, actions, heading: Heading = "h3", table, dates = false }: {
  id: string; days: TrendDay[]; figures: TrendFigure[]; main?: string[]; weekly?: boolean;
  /** What a lighter line means, said when a day is partial. */ partialKey?: string;
  /** The first day the stored history holds, said when the chart starts before it. */ dataFrom?: string | null;
  note?: ReactNode; /** On the title's row. */ actions?: ReactNode; heading?: "h2" | "h3"; table?: Trend; dates?: boolean;
}) {
  const { value: wanted, pick } = useStoredChoice<string | null>(`analytics-figure:${id}`, (raw) => raw, null);
  const top = useRef<HTMLDivElement>(null);
  const shown = figures.find((f) => f.key === wanted) ?? figures[0];
  const key = shown?.key;
  // In a row too narrow for every button, the chosen one is brought into view (the row's own scroll, never the page's).
  useEffect(() => {
    const on = top.current?.querySelector(`input[name="trend-${id}"]:checked`)?.closest("label");
    const row = on?.closest("fieldset");
    if (on && row) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [id, key]);
  if (!shown || !days.length) return <p className="text-sm text-muted-foreground">No daily numbers for these days.</p>;

  const unit = weekly ? "week" : "day";
  const offered = main ? figures.filter((f) => main.includes(f.key) || f.key === key) : figures;
  // The range's own ends: a week the range cuts is named by its Monday, and holds its `days` days.
  const [first, end] = [days[0], days[days.length - 1]];
  const starts = weekly ? addDays(first.day, 7 - (first.days ?? 7)) : first.day;
  const ends = weekly ? addDays(end.day, (end.days ?? 7) - 1) : end.day;
  const from = dataFrom && dataFrom > starts ? dataFrom : null;
  const title = `${shown.label} per ${unit}`;
  const about = [
    dates ? `${dayYear(starts)} – ${dayYear(ends)}` : null,
    weekly ? "Monday-to-Sunday weeks, as the range is over 92 days" : null,
    from ? `Data from ${dayYear(from)}` : null,
  ].filter(Boolean).join(" · ");
  const open = (k: string) => {
    pick(k);
    top.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <div className="@container flex min-w-0 flex-col gap-4">
      <div ref={top} className="flex min-w-0 scroll-mt-4 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <Heading className={Heading === "h2" ? "font-display text-lg font-medium leading-tight" : "text-base font-semibold leading-tight"}>{title}</Heading>
            {about ? <p className="mt-0.5 text-xs text-muted-foreground">{about}</p> : null}
          </div>
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            {offered.length > 1 ? <SegmentedRadios label="Figure in the big chart" name={`trend-${id}`} size="sm" scrollable value={shown.key} onChange={pick} options={offered.map((f) => ({ value: f.key, label: f.label }))} /> : null}
            {actions}
          </div>
        </div>
        <div data-draw><TrendChart key={key} size="big" days={days} figure={shown} weekly={weekly} title={`${title}, ${dayYear(starts)} to ${dayYear(ends)}`} /></div>
        {partialKey && days.some(isPartial) ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="inline-block h-0.5 w-3 shrink-0 rounded-full bg-[var(--chart-1)] opacity-60" />
            {partialKey}
          </p>
        ) : null}
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </div>
      {figures.length > 1 ? (
        <ul className={cn(
          "grid grid-cols-[minmax(0,1fr)] gap-3",
          // Never one chart alone on the last row (ten go two by two).
          figures.length % 2 === 0 && "@min-[30rem]:grid-cols-2",
          figures.length > 2 && figures.length % 3 !== 1 && "@min-[44rem]:grid-cols-3",
        )}>
          {figures.map((f) => (
            <li key={f.key} data-draw className={cn("min-w-0 break-inside-avoid rounded-xl border border-border px-3 pb-2 pt-2.5", f.key === key && "border-control ring-1 ring-inset ring-control")}>
              <button
                type="button"
                aria-pressed={f.key === key}
                title={`Show ${f.label} in the big chart`}
                onClick={() => open(f.key)}
                className="rounded-sm text-left text-xs font-medium text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
              >
                {f.label}
              </button>
              {/* Print hides buttons. */}
              <p className="hidden text-xs font-medium print:block">{f.label}</p>
              <TrendChart size="small" days={days} figure={f} weekly={weekly} />
            </li>
          ))}
        </ul>
      ) : null}
      {table ? <ByDay>{() => <DayTable {...table} />}</ByDay> : null}
    </div>
  );
}

/** The report tabs' card around a trend panel, as PageSection's. */
export function ChartCard({ label, children }: { label: string; children: ReactNode }) {
  return <section data-card aria-label={label} className="flex flex-col gap-5 rounded-2xl border border-border bg-card px-5 py-4 shadow-sm">{children}</section>;
}

/**
 * A "By day" table, closed until asked for: its rows are made only while it is open. A long one scrolls in its own box,
 * as the ads Days table (the heads stay in view), and prints whole; closed, the charts are what prints.
 */
export function ByDay({ children }: { children: () => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer py-1 text-xs text-muted-foreground hover:text-foreground print:hidden">By day</summary>
      {open ? <div className="mt-2"><ScrollTable label="By day table, scrolls" className="max-h-[28rem] print:max-h-none print:overflow-visible [&_.overflow-x-auto]:overflow-visible [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_thead]:bg-card [&_thead]:shadow-[0_1px_0_var(--border)]">{children}</ScrollTable></div> : null}
    </details>
  );
}

/** The charts' table view, newest first: every figure in full, a dash where a day has none. Kept as it is while another figure is picked. */
const DayTable = memo(function DayTable({ days, figures }: Trend) {
  const withYear = spansYears(days);
  return (
    <Table
      head={["Day", ...figures.map((f) => f.label)]}
      numeric={figures.map((_, i) => i + 1)}
      rows={days.map((d, i) => [`${when(d, false, withYear)}${d.partial ? ` (${d.partial})` : ""}`, ...figures.map((f) => (f.values[i] === null ? "—" : f.format(f.values[i]!)))]).reverse()}
    />
  );
});
