"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { DAY_YEAR, spansYears, when } from "@/components/data/day-axis";
import { TrendChart, type TrendDay, type TrendFigure } from "@/components/data/trend-chart";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import { Table } from "@/components/ui/responsive-table";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { cn } from "@/lib/utils";

const dayYear = (d: string) => DAY_YEAR.format(new Date(`${d}T00:00:00Z`));

/**
 * A page's daily figures: one big chart with a button per figure, and under it a small chart for each, whose title
 * opens it big. The figure shown is remembered per page in this browser (`id`), so a reload keeps it; one that is no
 * longer there falls back to the first. `main`: the figures the buttons offer, when there are too many for a row; any
 * other one picked from its small chart joins them while it is shown. One figure: just the chart.
 * `table`: a "By day" table of every figure under the charts, for a page that has no days table of its own.
 */
export function TrendPanel({ id, days, figures, main, weekly = false, partialKey, dataFrom, note, actions, heading: Heading = "h3", table = false }: {
  id: string; days: TrendDay[]; figures: TrendFigure[]; main?: string[]; weekly?: boolean;
  /** What a lighter line means, said when a day is partial. */ partialKey?: string;
  /** The first day the stored history holds, said when the chart starts before it. */ dataFrom?: string | null;
  note?: ReactNode; /** On the title's row. */ actions?: ReactNode; heading?: "h2" | "h3"; table?: boolean;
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
  const from = dataFrom && dataFrom > days[0].day ? dataFrom : null;
  const title = `${shown.label} per ${unit}`;
  const open = (k: string) => {
    pick(k);
    top.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <div className="@container flex min-w-0 flex-col gap-4">
      <div ref={top} className="flex min-w-0 scroll-mt-4 flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <Heading className={Heading === "h2" ? "font-display text-lg font-medium leading-tight" : "text-base font-semibold leading-tight"}>{title}</Heading>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {dayYear(days[0].day)} – {dayYear(days[days.length - 1].day)}
              {weekly ? " · Monday-to-Sunday weeks, as the range is over 92 days" : null}
              {from ? ` · Data from ${dayYear(from)}` : null}
            </p>
          </div>
          {actions}
        </div>
        {offered.length > 1 ? <SegmentedRadios label="Figure in the big chart" name={`trend-${id}`} size="sm" scrollable value={shown.key} onChange={pick} options={offered.map((f) => ({ value: f.key, label: f.label }))} /> : null}
        <TrendChart key={key} size="big" days={days} figure={shown} weekly={weekly} title={`${title}, ${dayYear(days[0].day)} to ${dayYear(days[days.length - 1].day)}`} />
        {partialKey && days.some((d) => d.partial) ? (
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
            <li key={f.key} className={cn("min-w-0 break-inside-avoid rounded-xl border border-border px-3 pb-2 pt-2.5", f.key === key && "border-control ring-1 ring-inset ring-control")}>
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
      {table ? <DayTable days={days} figures={figures} weekly={weekly} /> : null}
    </div>
  );
}

/** The report tabs' card around a trend panel, as PageSection's. */
export function ChartCard({ label, children }: { label: string; children: ReactNode }) {
  return <section aria-label={label} className="flex flex-col gap-5 rounded-2xl border border-border bg-card px-5 py-4 shadow-sm">{children}</section>;
}

/** The charts' table view, newest first: every figure in full, a dash where a day has none. */
function DayTable({ days, figures, weekly }: { days: TrendDay[]; figures: TrendFigure[]; weekly: boolean }) {
  const withYear = spansYears(days);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-1 text-xs text-muted-foreground hover:text-foreground print:hidden">By {weekly ? "week" : "day"}</summary>
      <div className="mt-2">
        <Table
          head={[weekly ? "Week" : "Day", ...figures.map((f) => f.label)]}
          numeric={figures.map((_, i) => i + 1)}
          rows={days.map((d, i) => [`${when(d, weekly, withYear)}${d.partial ? ` (${d.partial})` : ""}`, ...figures.map((f) => (f.values[i] === null ? "—" : f.format(f.values[i]!)))]).reverse()}
        />
      </div>
    </details>
  );
}
