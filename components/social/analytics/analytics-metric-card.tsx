import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { RollingNumber } from "@/components/data/rolling-number";
import { Line } from "@/components/settings/settings-skeletons";
import { Bar } from "@/components/ui/skeleton";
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

const CARD = "rounded-card border border-card-line bg-card px-4 py-3.5";
const LABEL = "text-xs font-medium text-muted-foreground";
const FIGURE = "mt-1 font-semibold leading-tight tracking-tight tabular-nums";
const FITTED = "block text-[clamp(1.125rem,16cqi,1.5rem)] [overflow-wrap:anywhere]";

/**
 * One figure: its name, the number, how it moved against the previous equal period (only when that can be said: see
 * lib/analytics-channels previousPeriod) and a line on what it counts. Three looks that never mix: a number (0 is a
 * real 0), "—" with "Not available" when the platform gave none, and the grid's skeleton while loading.
 * `plain`: no card of its own, for a figure inside another card.
 *
 * The report tabs' figures (website, search, ads, sales) add: `format` (money, a rate), `before` with `delta` (the previous period, in neutral ink: "+12% · was 1,234"), `missing` (why
 * there is no number), and `fit`: the figure's size follows the card's width, so a large rupee amount stays on one line.
 */
export function AnalyticsMetricCard({ label, value, hint, comparison, days, plain = false, format = fmt, before, delta, missing: why = "Not available", fit = false }: {
  label: string; value: number | null; hint?: string; comparison?: Comparison | null; days?: number; plain?: boolean;
  format?: (v: number) => string; before?: string; delta?: ReactNode; missing?: string; fit?: boolean;
}) {
  const missing = value == null;
  const figure = missing ? "—" : <RollingNumber className="block" text={format(value)} />;
  return (
    <div data-card={plain ? undefined : ""} className={cn("flex min-w-0 flex-col", !plain && CARD)} title={hint || undefined}>
      <dt className={LABEL}>{label}</dt>
      <dd className={cn(FIGURE, fit ? "[container-type:inline-size]" : "text-2xl", missing && "text-muted-foreground")}>
        {fit ? <span className={FITTED}>{figure}</span> : figure}
      </dd>
      {comparison && !missing && days ? <Change value={value} comparison={comparison} days={days} /> : null}
      {missing ? <dd className="mt-1 text-xs text-muted-foreground">{why}</dd> : hint && !plain ? <dd className="mt-1 text-xs leading-snug text-muted-foreground text-pretty">{hint}</dd> : null}
      {before !== undefined ? <dd className="mt-1 text-xs tabular-nums text-muted-foreground">{delta ? <>{delta} · </> : null}was {before}</dd> : null}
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

/** The figures' place while they load (in a LoadingArea): the same cards by name, a bar for each number and, without a `hint`, for the line under it. */
export function AnalyticsMetricGridSkeleton({ figures, fit = false }: { figures: readonly { label: string; hint?: string }[]; fit?: boolean }) {
  const number = <Bar>{"\u00a0".repeat(8)}</Bar>;
  return (
    <div className="@container/metrics">
      <div className={cn("grid grid-cols-2 gap-3", WIDE[Math.min(figures.length, 6)])}>
        {figures.map((f) => (
          <div key={f.label} className={cn("flex min-w-0 flex-col", CARD)}>
            <p className={LABEL}>{f.label}</p>
            <div className={cn(FIGURE, fit ? "[container-type:inline-size]" : "text-2xl")}>{fit ? <span className={FITTED}>{number}</span> : number}</div>
            {f.hint ? <p className="mt-1 text-xs leading-snug text-muted-foreground text-pretty">{f.hint}</p> : <div className="mt-1"><Line w="w-20" h="h-4" /></div>}
          </div>
        ))}
      </div>
    </div>
  );
}
