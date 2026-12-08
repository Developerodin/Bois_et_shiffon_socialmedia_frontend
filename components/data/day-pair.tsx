"use client";

import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { column, dayLabel, M } from "@/components/data/day-bars";
import { money } from "@/components/data/shared";
import { partialNote, type DayPoint } from "@/components/performance/ads-days";

/**
 * Spend and ROAS per day (or per Monday week) as two plots stacked on one day axis (owner B1): spend columns on top,
 * the ROAS line below, never one plot with two y-scales (dataviz: one axis). DayBars' pieces (day-bars.tsx:
 * column, dayLabel, the margins, --chart-1) and the dataviz mark specs: columns ≤ 24 px with a 4 px rounded top and a
 * 2 px gap, a 2 px line, an 8 px focus dot with a 2 px surface ring, solid hairline grids, only the peak spend and the
 * last ROAS labelled (not on the phone canvas, where it would sit on the line). One shared crosshair and tooltip for both plots: the pointer anywhere in a day's band, or the
 * arrow keys (Home / End) once the chart has focus; the tooltip's text is also announced (aria-live). A partial day
 * (a platform not synced yet) is a lighter column, explained by the key under the plots and in the tooltip; an
 * unsynced day has no column and no point, never a zero. The Days table is the chart's table view.
 */
const SPEND_H = 136;
const ROAS_H = 100;
const ROAS_TOP = 12;

/**
 * A tighter axis top than DayBars' niceMax (1, 2, 5 steps): €208 tops at €250, not €500, so the columns use the
 * plot. Every step halves to a clean middle tick (125, 150, 200, 300, 400). niceMax itself is left alone: DayBars and
 * the admin spend chart use it.
 */
function axisTop(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * p >= v) ?? 10) * p;
}

/** Spend axis ticks: whole currency under 10,000, compact past it (€12K), one style per axis. */
const spendTick = (v: number, top: number, currency: string) =>
  v.toLocaleString(undefined, { style: "currency", currency, maximumFractionDigits: 0, ...(top >= 10_000 ? { notation: "compact" as const } : {}) });
/** ROAS as people read it: "2.40×" (axis ticks drop trailing zeros: 2.5×, 0.75×). */
const times = (v: number, tick = false) => `${tick ? Number(v.toFixed(2)).toString() : v.toFixed(2)}×`;

function Plots({ points, W, focus, currency, onFocus, tip, className }: {
  points: DayPoint[]; W: number; focus: number | null; currency: string; onFocus: (i: number) => void;
  /** The tooltip, given the focused day's centre as a percentage of this canvas's width. */
  tip: (leftPct: number) => ReactNode; className: string;
}) {
  const spendTop = axisTop(Math.max(0, ...points.map((p) => p.spend ?? 0)));
  const roasTop = axisTop(Math.max(0, ...points.map((p) => p.roas ?? 0)));
  // The left margin fits the longest tick label (about 7 units a character at 12 px), never under DayBars' 44.
  const L = Math.max(M.left, 12 + 7 * Math.max(...[0, spendTop / 2, spendTop].map((t) => spendTick(t, spendTop, currency).length), times(roasTop, true).length));
  const plotW = W - L - M.right;
  const band = plotW / points.length;
  const barW = Math.max(1, Math.min(24, band - 2));
  const spendPlotH = SPEND_H - M.top - 6;
  const roasPlotH = ROAS_H - ROAS_TOP - M.bottom;
  const ys = (v: number) => M.top + spendPlotH - (v / spendTop) * spendPlotH;
  const yr = (v: number) => ROAS_TOP + roasPlotH - (v / roasTop) * roasPlotH;
  const cx = (i: number) => L + i * band + band / 2;
  const peak = points.reduce((best, p, i) => ((p.spend ?? 0) > (points[best]?.spend ?? 0) ? i : best), 0);
  const lastRoas = points.findLastIndex((p) => p.roas !== null);
  const xTicks = [...new Set(W < 500 ? [0, points.length - 1] : [0, Math.floor((points.length - 1) / 2), points.length - 1])];
  // The ROAS line, broken wherever a day has no ROAS (nothing spent, or not synced).
  const segments: { i: number; v: number }[][] = [];
  points.forEach((p, i) => {
    if (p.roas === null) return void segments.push([]);
    if (!segments.length) segments.push([]);
    segments[segments.length - 1].push({ i, v: p.roas });
  });
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    onFocus(Math.min(points.length - 1, Math.max(0, Math.floor((x - L) / band))));
  };
  const cross = (y1: number, y2: number) => (focus === null ? null : <line x1={cx(focus)} x2={cx(focus)} y1={y1} y2={y2} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth={1} />);
  const grid = (y: number) => <line x1={L} x2={W - M.right} y1={y} y2={y} stroke="var(--border)" strokeWidth={1} />;
  return (
    <div className={`relative ${className}`}>
      {focus !== null ? tip((cx(focus) / W) * 100) : null}
      <p aria-hidden="true" className="text-xs text-muted-foreground">Spend ({currency})</p>
      <svg viewBox={`0 0 ${W} ${SPEND_H}`} className="h-auto w-full touch-pan-y" aria-hidden="true" onPointerMove={pick} onPointerDown={pick}>
        {[0, spendTop / 2, spendTop].map((t) => (
          <g key={t}>
            {grid(ys(t))}
            <text x={L - 8} y={ys(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">{spendTick(t, spendTop, currency)}</text>
          </g>
        ))}
        {cross(M.top - 4, ys(0))}
        {points.map((p, i) => {
          const v = p.spend ?? 0;
          const x = L + i * band + (band - barW) / 2;
          return v > 0 ? (
            <path key={p.day} d={column(x, ys(v), barW, Math.max((v / spendTop) * spendPlotH, 1.5))} className="fill-[var(--chart-1)]" opacity={p.state === "partial" ? 0.35 : focus === null || focus === i ? 1 : 0.75} />
          ) : null;
        })}
        {points[peak]?.spend ? (
          <text x={Math.min(Math.max(cx(peak), L + 24), W - M.right - 24)} y={ys(points[peak].spend!) - 6} textAnchor="middle" className="fill-foreground text-xs font-medium tabular-nums">
            {money(points[peak].spend, currency)}
          </text>
        ) : null}
      </svg>
      <p aria-hidden="true" className="mt-1 text-xs text-muted-foreground">ROAS (purchase value ÷ spend)</p>
      <svg viewBox={`0 0 ${W} ${ROAS_H}`} className="h-auto w-full touch-pan-y" aria-hidden="true" onPointerMove={pick} onPointerDown={pick}>
        {[0, roasTop / 2, roasTop].map((t) => (
          <g key={t}>
            {grid(yr(t))}
            <text x={L - 8} y={yr(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">{times(t, true)}</text>
          </g>
        ))}
        {cross(2, yr(0))}
        {segments.filter((s) => s.length).map((s) =>
          s.length === 1 ? (
            <circle key={s[0].i} cx={cx(s[0].i)} cy={yr(s[0].v)} r={2} className="fill-[var(--chart-1)]" />
          ) : (
            <path key={s[0].i} d={s.map((pt, k) => `${k ? "L" : "M"}${cx(pt.i)},${yr(pt.v)}`).join(" ")} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ),
        )}
        {lastRoas >= 0 && focus === null && W >= 500 ? (
          <text x={Math.min(cx(lastRoas), W - M.right)} y={yr(points[lastRoas].roas!) - 7 < 10 ? yr(points[lastRoas].roas!) + 15 : yr(points[lastRoas].roas!) - 7} textAnchor="end" className="fill-foreground text-xs font-medium tabular-nums">
            {times(points[lastRoas].roas!)}
          </text>
        ) : null}
        {focus !== null && points[focus] && points[focus].roas !== null ? (
          <circle cx={cx(focus)} cy={yr(points[focus].roas!)} r={4} className="fill-[var(--chart-1)] stroke-card" strokeWidth={2} />
        ) : null}
        {xTicks.map((i) => (
          <text key={i} x={i === 0 ? L : i === points.length - 1 ? W - M.right : cx(i)} y={ROAS_H - 6} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-xs">
            {dayLabel(points[i].day)}
          </text>
        ))}
      </svg>
    </div>
  );
}

/** What the tooltip says, in words (also the screen-reader announcement). */
function spoken(p: DayPoint, currency: string, weekly: boolean) {
  const when = weekly ? `Week of ${dayLabel(p.day)}${p.days !== undefined && p.days < 7 ? `, ${p.days} days in range` : ""}` : dayLabel(p.day);
  if (p.state === "unsynced") return `${when}: not synced yet.`;
  return `${when}: spend ${money(p.spend, currency)}, ROAS ${p.roas === null ? "none" : times(p.roas)}.${p.state === "partial" ? ` ${partialNote(p.missing)}.` : ""}`;
}

/** The tooltip: values lead (strong), the series name follows with a short line key in the series colour. */
function Tip({ p, currency, weekly, left }: { p: DayPoint; currency: string; weekly: boolean; left: number }) {
  const when = weekly ? `Week of ${dayLabel(p.day)}${p.days !== undefined && p.days < 7 ? ` (${p.days} days)` : ""}` : dayLabel(p.day);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-0 z-10 w-44 rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md"
      // Kept inside the chart: centred on the day, pushed in at either edge.
      style={{ left: `clamp(0px, calc(${left}% - 5.5rem), calc(100% - 11rem))` }}
    >
      <p className="font-medium">{when}</p>
      {p.state === "unsynced" ? (
        <p className="mt-1 text-muted-foreground">Not synced yet</p>
      ) : (
        <dl className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-0.5">
          <dt className="order-2 flex items-center gap-1.5 text-muted-foreground"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--chart-1)]" />Spend</dt>
          <dd className="order-1 text-right font-semibold tabular-nums">{money(p.spend, currency)}</dd>
          <dt className="order-4 flex items-center gap-1.5 text-muted-foreground"><span className="inline-block h-0.5 w-2.5 rounded-full bg-[var(--chart-1)]" />ROAS</dt>
          <dd className="order-3 text-right font-semibold tabular-nums">{p.roas === null ? "—" : times(p.roas)}</dd>
        </dl>
      )}
      {p.state === "partial" ? <p className="mt-1 text-muted-foreground">{partialNote(p.missing)}</p> : null}
    </div>
  );
}

/** `weekly`: the points are Monday weeks (ranges over 92 days, owner B2). Says so when no day has a figure. */
export function DayPair({ points, currency, weekly, title }: { points: DayPoint[]; currency: string; weekly: boolean; title: string }) {
  const [focus, setFocus] = useState<number | null>(null);
  if (!points.some((p) => p.spend !== null)) return <p className="text-xs text-muted-foreground">No synced days in these dates yet.</p>;
  const lastWithData = points.findLastIndex((p) => p.spend !== null);
  const at = focus !== null && focus < points.length ? focus : null;
  const unit = weekly ? "week" : "day";
  const onKey = (e: KeyboardEvent) => {
    let to: number | null = null;
    if (e.key === "Home") to = 0;
    else if (e.key === "End") to = points.length - 1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") to = at === null ? lastWithData : at + (e.key === "ArrowLeft" ? -1 : 1);
    else if (e.key === "Escape" && at !== null) to = -1;
    if (to === null) return;
    e.preventDefault();
    if (to === -1) return setFocus(null);
    setFocus(Math.min(points.length - 1, Math.max(0, to)));
  };
  const tip = (left: number) => (at === null ? null : <Tip p={points[at]} currency={currency} weekly={weekly} left={left} />);
  const label = `${title}, in ${currency}, ${dayLabel(points[0].day)} to ${dayLabel(points[points.length - 1].day)}. Use the left and right arrow keys to read each ${unit}.`;
  return (
    <figure className="@container flex flex-col gap-1.5">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <span>
          <span className="font-medium text-foreground">{title}</span>
          {weekly ? " · Monday-to-Sunday weeks, as the range is over 92 days" : null}
        </span>
        <span className="flex items-center gap-3">
          {points.some((p) => p.state === "partial") ? (
            <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--chart-1)] opacity-35" />Partial {unit}: a platform not synced yet</span>
          ) : null}
        </span>
      </figcaption>
      <div
        role="group"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKey}
        // A finger lifting fires pointerleave: keep the tapped day's tooltip until another tap or a blur.
        onPointerLeave={(e) => e.pointerType !== "touch" && setFocus(null)}
        onBlur={() => setFocus(null)}
        className="relative -m-1.5 rounded-md p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <p className="sr-only" aria-live="polite">{at === null ? "" : spoken(points[at], currency, weekly)}</p>
        {/* Four canvases so the axis text stays near 12 px: a phone, a side panel, the tab beside the chat, the tab alone. */}
        <Plots points={points} W={960} focus={at} currency={currency} onFocus={setFocus} tip={tip} className="hidden @4xl:block" />
        <Plots points={points} W={720} focus={at} currency={currency} onFocus={setFocus} tip={tip} className="hidden @2xl:block @4xl:hidden" />
        <Plots points={points} W={520} focus={at} currency={currency} onFocus={setFocus} tip={tip} className="hidden @sm:block @2xl:hidden" />
        <Plots points={points} W={360} focus={at} currency={currency} onFocus={setFocus} tip={tip} className="@sm:hidden" />
      </div>
    </figure>
  );
}
