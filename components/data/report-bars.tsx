import { Line } from "@/components/settings/settings-skeletons";
import { Bar } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * The loading shapes of what the reports are made of (trend-panel.tsx, split-table.tsx, the tab strips), drawn with the
 * app's one Bar. They go inside a LoadingArea, which says what loads.
 */

/** A report card, as ChartCard's. */
export const CARD = "flex flex-col gap-5 rounded-card border border-card-line bg-card px-5 py-4";

/** A tab strip's or a segmented control's place: its words drawn as bars, so each is as wide as it will be. */
export function Strip({ words, size }: { words: readonly string[]; size?: "sm" }) {
  return (
    <div aria-hidden="true" className="flex max-w-full gap-1 self-start overflow-hidden rounded-control bg-background p-1">
      {words.map((w) => (
        <span key={w} className={cn("shrink-0 whitespace-nowrap font-medium pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center", size === "sm" ? "px-3 py-1 text-xs" : "px-4 py-1.5 text-sm")}>
          <Bar>{w}</Bar>
        </span>
      ))}
    </div>
  );
}

/** A chart's place: its hairlines and the bars of its axis words, never a shape that could be read as data. */
export function PlotBars({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col justify-between py-5", className)}>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-2">
          <Bar className="h-2.5 w-6" />
          <div className="h-px flex-1 bg-border" />
        </div>
      ))}
    </div>
  );
}

/** The small charts' grid, shared with TrendPanel. Never one chart alone on the last row (ten go two by two). */
export const trendGrid = (count: number) =>
  cn("grid grid-cols-[minmax(0,1fr)] gap-3", count % 2 === 0 && "@min-[30rem]:grid-cols-2", count > 2 && count % 3 !== 1 && "@min-[44rem]:grid-cols-3");

/** TrendPanel's place. `figures`: their names; `about`: the days are said under the title; `byDay`: the closed table under it. */
export function TrendBars({ figures, about = false, byDay = false }: { figures: readonly string[]; about?: boolean; byDay?: boolean }) {
  return (
    <div className="@container flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <Line w="w-36" h="h-[22px]" />
            {about ? <Line w="w-44" h="h-4" /> : null}
          </div>
          {figures.length > 1 ? <Strip words={figures} size="sm" /> : null}
        </div>
        {/* The big chart (trend-chart.tsx): 280 px, or 220 and a reading line where it is narrow, and its focus ring's room. */}
        <PlotBars className="h-[252px] @min-[31.25rem]:h-[292px]" />
      </div>
      {figures.length > 1 ? (
        <div className={trendGrid(figures.length)}>
          {figures.map((f) => (
            <div key={f} className="min-w-0 rounded-xl border border-border px-3 pb-2 pt-2.5">
              <p className="text-xs font-medium leading-6 text-muted-foreground">{f}</p>
              <Line w="w-24" />
              <PlotBars className="h-[116px]" />
            </div>
          ))}
        </div>
      ) : null}
      {byDay ? <p className="py-1 text-xs text-muted-foreground">By day</p> : null}
    </div>
  );
}

/** A table's place: its heads ("": not known yet) over a few rows. `share`: the room of RowBar under a name. */
export function TableBars({ head, rows = 5, share = false }: { head: readonly string[]; rows?: number; share?: boolean }) {
  const [name, ...columns] = head;
  return (
    <div className="min-w-0 overflow-hidden text-xs font-medium text-muted-foreground">
      <div className="flex items-center gap-6 border-b border-border py-2">
        <div className="min-w-36 flex-1">{name || <Line w="w-14" h="h-4" />}</div>
        {columns.map((c, i) => <div key={i} className="shrink-0 whitespace-nowrap">{c || <Line w="w-14" h="h-4" />}</div>)}
      </div>
      <div className="divide-y divide-border">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex gap-6 py-2">
            <div className={cn("min-w-36 flex-1", share && "pb-2.5")}><Line w="w-48" /></div>
            {columns.map((c, i) => <div key={i} className="flex h-5 shrink-0 items-center whitespace-nowrap">{c ? <Bar>{c}</Bar> : <Bar className="w-14" />}</div>)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A list's place: a few rows of a line over a smaller one. */
export function ListBars({ rows = 3 }: { rows?: number }) {
  return (
    <div className="divide-y divide-border">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex flex-col gap-0.5 py-2">
          <Line w="w-72" />
          <Line w="w-40" h="h-4" />
        </div>
      ))}
    </div>
  );
}
