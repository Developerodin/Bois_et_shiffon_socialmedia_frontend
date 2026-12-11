"use client";

import type { PointerEvent } from "react";
import { axisTop, bandAt, DAY_YEAR, docked, FALLBACK_W, lineRuns, PARTIAL_OPACITY, spansYears, tickLabel, tipLeft, useDayFocus, useWidth, when, xTickIndexes } from "@/components/data/day-axis";
import { column, dayLabel, M } from "@/components/data/day-bars";
import { money } from "@/components/data/shared";
import { partialKey, partialNote, partialShort, type DayPoint } from "@/components/performance/ads-days";
import { AD_BUDGET_PLATFORMS, AD_PLATFORMS } from "@/shared";

/**
 * Spend and ROAS per day (or per Monday week) as two plots stacked on one day axis (owner B1): spend columns on top,
 * the ROAS line below, never one plot with two y-scales (dataviz: one axis). DayBars' pieces (day-bars.tsx:
 * column, dayLabel, the margins, --chart-1) and the dataviz mark specs: columns ≤ 24 px with a 4 px rounded top and a
 * 2 px gap, a 2 px line, 8 px points and a 10 px focus dot with a 2 px surface ring, solid hairline grids, only the
 * peak spend and the last ROAS labelled (the last ROAS in the right margin, off the line). One canvas as wide as its
 * box (measured), so the axis text is 12 px at every width. One shared crosshair for both plots: the pointer anywhere
 * in a day's band, or the arrow keys (Home / End) once the chart has focus; the readout is also announced (aria-live).
 * The readout floats beside the crosshair, never on the hovered column or the y-ticks; where the plot is too narrow
 * for a card beside it (a phone) it is one fixed line above the plot instead (owner). A partial day or week (a
 * platform not all synced, or a week cut by the range) is a lighter column and a lighter line, explained by the key
 * and the readout; an unsynced day has no column and no point, never a zero (a day synced with no spend has a 1 px
 * baseline tick). The Days table is the chart's table view.
 */
const SPEND_H = 136;
const ROAS_H = 100;
const ROAS_TOP = 12;
const DIM_OPACITY = 0.85;

/** Spend axis ticks: whole currency under 10,000, compact past it (€12K), one style per axis. */
const spendTick = (v: number, top: number, currency: string) =>
  v.toLocaleString(undefined, { style: "currency", currency, maximumFractionDigits: 0, ...(top >= 10_000 ? { notation: "compact" as const } : {}) });
/** ROAS as people read it: "2.40×" (axis ticks drop trailing zeros: 2.5×, 0.75×). */
const times = (v: number, tick = false) => `${tick ? Number(v.toFixed(2)).toString() : v.toFixed(2)}×`;

/** A lighter point: a platform not all synced for it, or a week the range cuts (fewer than 7 of its days inside). */
export const dimmed = (p: DayPoint) => p.state === "partial" || (p.days !== undefined && p.days < 7);

/** The ROAS line's runs (lineRuns): broken where there is no ROAS (nothing spent, or not synced), lighter beside a partial point. */
export const roasRuns = (points: DayPoint[]) => lineRuns(points.map((p) => p.roas), points.map(dimmed));

/** "ROAS (Meta only)" on a partial point: its ROAS is only the synced platforms'. */
const roasName = (p: DayPoint) => {
  const only = AD_BUDGET_PLATFORMS.filter((x) => !p.missing.includes(x));
  return p.missing.length && only.length ? `ROAS (${only.map((x) => AD_PLATFORMS[x].label.replace(/ Ads$/, "")).join(" and ")} only)` : "ROAS";
};

/** What the readout says, in words: the docked line, and the screen-reader announcement. */
export function spoken(p: DayPoint, currency: string, weekly: boolean, withYear = false) {
  const at = when(p, weekly, withYear);
  if (p.state === "unsynced") return `${at}: not synced yet.`;
  return `${at}: spend ${money(p.spend, currency)}, ${roasName(p)} ${p.roas === null ? "none" : times(p.roas)}.${p.state === "partial" ? ` ${partialNote(p.missing)}.` : ""}`;
}

/** The docked line (phones): one fixed-height row, always reserved, so nothing moves on a tap. */
function Readout({ p, currency, weekly, withYear }: { p: DayPoint | null; currency: string; weekly: boolean; withYear: boolean }) {
  const parts = !p ? null : p.state === "unsynced"
    ? [when(p, weekly, withYear), "Not synced yet"]
    : [when(p, weekly, withYear), money(p.spend, currency), p.roas === null ? "no ROAS" : times(p.roas), ...(partialShort(p) ? [partialShort(p)!] : [])];
  return (
    <p aria-hidden="true" className="h-5 truncate text-xs tabular-nums">
      {parts ? (
        <><span className="font-medium">{parts[0]}</span><span className="text-muted-foreground">{parts.slice(1).map((s) => ` · ${s}`).join("")}</span></>
      ) : (
        <span className="text-muted-foreground">Tap a {weekly ? "week" : "day"} to read it</span>
      )}
    </p>
  );
}

/** A series key: a small column for spend (lighter for partial), a short line for ROAS. */
const ColumnKey = ({ light }: { light?: boolean }) => <span className="inline-block h-3 w-2 rounded-t-[2px] bg-[var(--chart-1)]" style={light ? { opacity: PARTIAL_OPACITY } : undefined} />;
const LineKey = () => <span className="inline-block h-0.5 w-3 rounded-full bg-[var(--chart-1)]" />;

/** The floating readout: values lead (strong), the series name follows with its key. */
function Tip({ p, currency, weekly, withYear, left }: { p: DayPoint; currency: string; weekly: boolean; withYear: boolean; left: number }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-5 z-10 w-48 rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md"
      style={{ left }}
    >
      <p className="font-medium">{when(p, weekly, withYear)}</p>
      {p.state === "unsynced" ? (
        <p className="mt-1 text-muted-foreground">Not synced yet</p>
      ) : (
        <dl className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-0.5">
          <dt className="order-2 flex items-center gap-1.5 text-muted-foreground"><ColumnKey light={dimmed(p)} />Spend</dt>
          <dd className="order-1 text-right font-semibold tabular-nums">{money(p.spend, currency)}</dd>
          <dt className="order-4 flex items-center gap-1.5 text-muted-foreground"><LineKey />{roasName(p)}</dt>
          <dd className="order-3 text-right font-semibold tabular-nums">{p.roas === null ? "—" : times(p.roas)}</dd>
        </dl>
      )}
      {p.state === "partial" ? <p className="mt-1 text-muted-foreground">{partialNote(p.missing)}</p> : null}
    </div>
  );
}

function Plots({ points, W, focus, currency, weekly, onFocus }: {
  points: DayPoint[]; W: number; focus: number | null; currency: string; weekly: boolean; onFocus: (i: number) => void;
}) {
  const withYear = spansYears(points);
  const spendTop = axisTop(Math.max(0, ...points.map((p) => p.spend ?? 0)));
  const roasTop = axisTop(Math.max(0, ...points.map((p) => p.roas ?? 0)));
  // The left margin fits the longest tick label (about 7 units a character at 12 px), never under DayBars' 44.
  const L = Math.max(M.left, 12 + 7 * Math.max(...[0, spendTop / 2, spendTop].map((t) => spendTick(t, spendTop, currency).length), times(roasTop, true).length));
  const lastRoas = points.findLastIndex((p) => p.roas !== null);
  const endLabel = lastRoas >= 0 && W >= 500 ? times(points[lastRoas].roas!) : null;
  // The last ROAS sits in the right margin, past its point, so it never lands on the line (M5a).
  const R = endLabel ? Math.max(M.right, 10 + 7 * endLabel.length) : M.right;
  const plotW = W - L - R;
  const band = plotW / points.length;
  const barW = Math.max(1, Math.min(24, band - 2));
  const spendPlotH = SPEND_H - M.top - 6;
  const roasPlotH = ROAS_H - ROAS_TOP - M.bottom;
  const ys = (v: number) => M.top + spendPlotH - (v / spendTop) * spendPlotH;
  const yr = (v: number) => ROAS_TOP + roasPlotH - (v / roasTop) * roasPlotH;
  const cx = (i: number) => L + i * band + band / 2;
  const peak = points.reduce((best, p, i) => ((p.spend ?? 0) > (points[best]?.spend ?? 0) ? i : best), 0);
  const xTicks = xTickIndexes(points, W, plotW, weekly);
  const dock = docked(plotW);
  const pick = (e: PointerEvent<SVGSVGElement>) => onFocus(bandAt(e, W, L, band, points.length));
  const cross = (y1: number, y2: number) => (focus === null ? null : <line x1={cx(focus)} x2={cx(focus)} y1={y1} y2={y2} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth={1} />);
  const grid = (y: number) => <line x1={L} x2={W - R} y1={y} y2={y} stroke="var(--border)" strokeWidth={1} />;
  const fp = focus !== null ? points[focus] : null;
  return (
    <div className="relative">
      {dock ? <Readout p={fp} currency={currency} weekly={weekly} withYear={withYear} /> : null}
      {!dock && fp ? <Tip p={fp} currency={currency} weekly={weekly} withYear={withYear} left={tipLeft(cx(focus!), L, plotW, W)} /> : null}
      <p aria-hidden="true" className="text-xs text-muted-foreground">Spend ({currency})</p>
      <svg viewBox={`0 0 ${W} ${SPEND_H}`} width={W} height={SPEND_H} className="block h-auto max-w-full touch-pan-y" aria-hidden="true" onPointerMove={pick} onPointerDown={pick}>
        {[0, spendTop / 2, spendTop].map((t) => (
          <g key={t}>
            {grid(ys(t))}
            <text x={L - 8} y={ys(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">{spendTick(t, spendTop, currency)}</text>
          </g>
        ))}
        {cross(M.top - 4, ys(0))}
        {points.map((p, i) => {
          const v = p.spend;
          const x = L + i * band + (band - barW) / 2;
          if (v === null) return null;
          // Synced with nothing spent: a 1 px tick on the baseline, so it reads apart from an unsynced day.
          if (v <= 0) return <rect key={p.day} x={x} y={ys(0) - 1} width={barW} height={1} className="fill-[var(--chart-1)]" opacity={PARTIAL_OPACITY} />;
          return (
            <path key={p.day} d={column(x, ys(v), barW, Math.max((v / spendTop) * spendPlotH, 1.5))} data-mark="y" className="fill-[var(--chart-1)]" opacity={dimmed(p) ? PARTIAL_OPACITY : focus === null || focus === i ? 1 : DIM_OPACITY} />
          );
        })}
        {/* While a day is read, its readout carries the figures: the peak label steps aside (it would sit under the card). */}
        {points[peak]?.spend && focus === null ? (
          <text data-mark="late" x={Math.min(Math.max(cx(peak), L + 24), W - R - 24)} y={ys(points[peak].spend!) - 6} textAnchor="middle" className="fill-foreground text-xs font-medium tabular-nums">
            {money(points[peak].spend, currency)}
          </text>
        ) : null}
      </svg>
      <p aria-hidden="true" className="mt-1 text-xs text-muted-foreground">ROAS (purchase value ÷ spend)</p>
      <svg viewBox={`0 0 ${W} ${ROAS_H}`} width={W} height={ROAS_H} className="block h-auto max-w-full touch-pan-y" aria-hidden="true" onPointerMove={pick} onPointerDown={pick}>
        {[0, roasTop / 2, roasTop].map((t) => (
          <g key={t}>
            {grid(yr(t))}
            <text x={L - 8} y={yr(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">{times(t, true)}</text>
          </g>
        ))}
        {cross(2, yr(0))}
        <g data-mark="line">
          {roasRuns(points).map((run) =>
            run.idx.length === 1 ? (
              <circle key={`p${run.idx[0]}`} cx={cx(run.idx[0])} cy={yr(points[run.idx[0]].roas!)} r={4} className="fill-[var(--chart-1)] stroke-card" strokeWidth={2} opacity={run.dim ? PARTIAL_OPACITY : 1} />
            ) : (
              <path key={`l${run.idx[0]}`} d={run.idx.map((i, k) => `${k ? "L" : "M"}${cx(i)},${yr(points[i].roas!)}`).join(" ")} fill="none" stroke="var(--chart-1)" strokeOpacity={run.dim ? PARTIAL_OPACITY : 1} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            ),
          )}
        </g>
        {endLabel && focus === null ? (
          <text data-mark="late" x={cx(lastRoas) + 6} y={yr(points[lastRoas].roas!)} dy="0.32em" textAnchor="start" className="fill-foreground text-xs font-medium tabular-nums">
            {endLabel}
          </text>
        ) : null}
        {fp && fp.roas !== null ? (
          <circle cx={cx(focus!)} cy={yr(fp.roas)} r={5} className="fill-[var(--chart-1)] stroke-card" strokeWidth={2} />
        ) : null}
        {xTicks.map((i) => (
          <text key={i} x={i === 0 ? L : i === points.length - 1 ? W - R : cx(i)} y={ROAS_H - 6} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-xs">
            {tickLabel(points[i].day, weekly, withYear)}
          </text>
        ))}
      </svg>
    </div>
  );
}

/**
 * `weekly`: the points are Monday weeks (ranges over 92 days, owner B2). `dataFrom`: the first day the synced
 * history holds, said in the caption when the points start before it (the blank start is "no data", not €0). Says
 * so when no day has a figure.
 */
export function DayPair({ points, currency, weekly, title, dataFrom }: { points: DayPoint[]; currency: string; weekly: boolean; title: string; dataFrom?: string | null }) {
  const { ref, width } = useWidth();
  const { at, setFocus, props } = useDayFocus(points.length, points.findLastIndex((p) => p.spend !== null));
  if (!points.some((p) => p.spend !== null)) return <p className="text-xs text-muted-foreground">No synced days in these dates yet.</p>;
  const unit = weekly ? "week" : "day";
  const withYear = spansYears(points);
  const label = `${title}, in ${currency}, ${dayLabel(points[0].day)} to ${dayLabel(points[points.length - 1].day)}. Use the left and right arrow keys to read each ${unit}.`;
  const from = dataFrom && dataFrom > points[0].day ? dataFrom : null;
  return (
    <figure data-draw className="flex flex-col gap-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <span>
          <span className="font-medium text-foreground">{title}</span>
          {weekly ? " · Monday-to-Sunday weeks, as the range is over 92 days" : null}
          {from ? ` · Data from ${DAY_YEAR.format(new Date(`${from}T00:00:00Z`))}` : null}
        </span>
        {points.some(dimmed) ? (
          <span className="flex items-center gap-1.5">
            <ColumnKey light />
            {partialKey(weekly)}
          </span>
        ) : null}
      </figcaption>
      <div
        role="group"
        aria-label={label}
        tabIndex={0}
        {...props}
        // Ring room at the sides only: no negative top margin pulling the ring onto the caption (S1).
        className="relative -mx-1.5 rounded-md p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <p className="sr-only" aria-live="polite">{at === null ? "" : spoken(points[at], currency, weekly, withYear)}</p>
        {/* One canvas the box's width, so 1 unit = 1 px and the axis text is 12 px everywhere (M2). */}
        <div ref={ref} className="w-full">
          <Plots points={points} W={Math.max(width ?? FALLBACK_W, 280)} focus={at} currency={currency} weekly={weekly} onFocus={setFocus} />
        </div>
      </div>
    </figure>
  );
}
