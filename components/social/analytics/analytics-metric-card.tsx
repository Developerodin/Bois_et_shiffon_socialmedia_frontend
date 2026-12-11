import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { RollingNumber } from "@/components/data/rolling-number";
import { changeLabel, fmt, type Comparison } from "@/lib/analytics-channels";
import { cn } from "@/lib/utils";

/** Columns at the widest, by how many figures there are (static class names, for Tailwind). */
const WIDE: Record<number, string> = {
  1: "",
  2: "@min-[36rem]/metrics:grid-cols-2",
  3: "@min-[36rem]/metrics:grid-cols-3",
  4: "@min-[36rem]/metrics:grid-cols-2 @min-[44rem]/metrics:grid-cols-4",
  5: "@min-[36rem]/metrics:grid-cols-3 @min-[52rem]/metrics:grid-cols-5",
  6: "@min-[36rem]/metrics:grid-cols-3 @min-[60rem]/metrics:grid-cols-6",
};

/**
 * The figures' grid, sized by the space the panel has (a container query on this wrapper, so it also fits a
 * half-width card), never the window: two across, then three, then all of them in one row once each has room.
 */
export function AnalyticsMetricGrid({ count, children, label }: { count: number; children: ReactNode; label?: string }) {
  return (
    <div className="@container/metrics">
      <dl aria-label={label} className={cn("grid grid-cols-2 gap-3", WIDE[Math.min(count, 6)])}>
        {children}
      </dl>
    </div>
  );
}

/**
 * One figure: its name, the number, how it moved against the previous equal period (only when that can be said: see
 * lib/analytics-channels previousPeriod) and a line on what it counts. Three looks that never mix: a number (0 is a
 * real 0), "—" with "Not available" when the platform gave none, and the grid's skeleton while loading.
 * `plain`: no card of its own, for a figure inside another card.
 *
 * The report tabs' figures (website, search, ads, sales) add: `format` (money, a rate), `about` (the same amount in
 * another currency), `before` with `delta` (the previous period, in neutral ink: "+12% · was 1,234"), `missing` (why
 * there is no number), and `fit`: the figure's size follows the card's width, so a large rupee amount stays on one line.
 */
export function AnalyticsMetricCard({ label, value, hint, comparison, days, plain = false, format = fmt, about, before, delta, missing: why = "Not available", fit = false }: {
  label: string; value: number | null; hint?: string; comparison?: Comparison | null; days?: number; plain?: boolean;
  format?: (v: number) => string; about?: string; before?: string; delta?: string | null; missing?: string; fit?: boolean;
}) {
  const missing = value == null;
  const figure = missing ? "—" : <RollingNumber className="block" text={format(value)} />;
  return (
    <div data-card={plain ? undefined : ""} className={cn("flex min-w-0 flex-col", plain ? "" : "rounded-2xl border border-border bg-card px-4 py-3.5")} title={hint || undefined}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1 font-semibold leading-tight tracking-tight tabular-nums", fit ? "[container-type:inline-size]" : "text-2xl", missing && "text-muted-foreground")}>
        {fit ? <span className="block text-[clamp(1.125rem,16cqi,1.5rem)] [overflow-wrap:anywhere]">{figure}</span> : figure}
      </dd>
      {about ? <dd className="text-sm tabular-nums text-muted-foreground">about <RollingNumber text={about} /></dd> : null}
      {comparison && !missing && days ? <Change value={value} comparison={comparison} days={days} /> : null}
      {missing ? <dd className="mt-1 text-xs text-muted-foreground">{why}</dd> : hint && !plain ? <dd className="mt-1 text-xs leading-snug text-muted-foreground text-pretty">{hint}</dd> : null}
      {before !== undefined ? <dd className="mt-1 text-xs tabular-nums text-muted-foreground">{delta ? `${delta} · ` : ""}was {before}</dd> : null}
    </div>
  );
}

function Change({ value, comparison: c, days }: { value: number; comparison: Comparison; days: number }) {
  const before = `previous ${days} days`;
  const tip = `${c.previous.toLocaleString()} in the ${before}`;
  if (c.change === null) {
    return (
      <dd className="mt-1 text-xs text-muted-foreground" title={tip}>
        {value === 0 ? `None in the ${before} either` : `Up from 0 in the ${before}`}
      </dd>
    );
  }
  const label = changeLabel(c.change);
  const up = label.startsWith("+");
  const down = label.startsWith("−");
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  return (
    <dd className="mt-1 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground" title={tip}>
      <span className={cn("inline-flex items-center gap-0.5 font-medium tabular-nums", up ? "text-success-ink" : down ? "text-warning-ink" : "text-foreground")}>
        <Icon aria-hidden className="size-3.5" />
        {label}
      </span>
      <span>vs {before}</span>
    </dd>
  );
}

/** The figures' loading look: the same grid, one grey block per figure to come. */
export function AnalyticsMetricGridSkeleton({ count }: { count: number }) {
  return (
    <div className="@container/metrics" aria-hidden>
      <div className={cn("grid grid-cols-2 gap-3", WIDE[Math.min(count, 6)])}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="h-[6.5rem] animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}
