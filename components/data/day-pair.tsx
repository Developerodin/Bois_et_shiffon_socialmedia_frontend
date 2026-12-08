"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { column, compact, dayLabel, M, niceMax } from "@/components/data/day-bars";
import { money } from "@/components/data/shared";
import { partialNote, type DayPoint } from "@/components/performance/ads-days";
import { roas as roasText } from "@/lib/performance-summary";

/**
 * Spend and ROAS per day (or per Monday week) as two plots stacked on one day axis (owner B1): spend bars on top, the
 * ROAS line below, never one chart with two y-scales. The pieces are DayBars' (components/data/day-bars.tsx: niceMax,
 * column, compact, dayLabel, the margins, --chart-1): same band, same margins, so a bar and its ROAS point line up.
 * One shared crosshair: the pointer or the arrow keys (Home / End) pick a day, and the line above the plots reads it
 * out (aria-live). A partial day (a platform not synced yet) is a lighter bar, said in the readout; an unsynced day has
 * no bar and no point, never a zero. The Days table under it is the chart's table view.
 */
const SPEND_H = 132;
const ROAS_H = 96;

function Plots({ points, W, focus, currency, onFocus, className }: {
  points: DayPoint[]; W: number; focus: number | null; currency: string; onFocus: (i: number) => void; className: string;
}) {
  const plotW = W - M.left - M.right;
  const band = plotW / points.length;
  const barW = Math.max(1, Math.min(24, band - 2));
  const spendTop = niceMax(Math.max(0, ...points.map((p) => p.spend ?? 0)));
  const roasTop = niceMax(Math.max(0, ...points.map((p) => p.roas ?? 0)));
  const spendPlotH = SPEND_H - M.top - 6;
  const roasPlotH = ROAS_H - 10 - M.bottom;
  const ys = (v: number) => M.top + spendPlotH - (v / spendTop) * spendPlotH;
  const yr = (v: number) => 10 + roasPlotH - (v / roasTop) * roasPlotH;
  const cx = (i: number) => M.left + i * band + band / 2;
  const peak = points.reduce((best, p, i) => ((p.spend ?? 0) > (points[best]?.spend ?? 0) ? i : best), 0);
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
    onFocus(Math.min(points.length - 1, Math.max(0, Math.floor((x - M.left) / band))));
  };
  const cross = (y1: number, y2: number) => (focus === null ? null : <line x1={cx(focus)} x2={cx(focus)} y1={y1} y2={y2} stroke="var(--foreground)" strokeOpacity={0.35} strokeWidth={1} />);
  return (
    <div className={className}>
      <svg viewBox={`0 0 ${W} ${SPEND_H}`} className="h-auto w-full touch-pan-y" aria-hidden="true" onPointerMove={pick} onPointerDown={pick}>
        {[0, spendTop / 2, spendTop].map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={ys(t)} y2={ys(t)} stroke="var(--border)" strokeWidth={1} strokeDasharray={t === 0 ? undefined : "2 4"} />
            <text x={M.left - 8} y={ys(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">{compact(t)}</text>
          </g>
        ))}
        {cross(M.top, ys(0))}
        {points.map((p, i) => {
          const v = p.spend ?? 0;
          const x = M.left + i * band + (band - barW) / 2;
          return v > 0 ? (
            <path key={p.day} d={column(x, ys(v), barW, Math.max((v / spendTop) * spendPlotH, 1.5))} className="fill-[var(--chart-1)]" opacity={p.state === "partial" ? 0.4 : focus === null || focus === i ? 1 : 0.8} />
          ) : null;
        })}
        {points[peak]?.spend ? (
          <text x={Math.min(Math.max(cx(peak), M.left + 16), W - M.right - 16)} y={ys(points[peak].spend!) - 6} textAnchor="middle" className="fill-foreground text-xs font-medium tabular-nums">
            {compact(points[peak].spend!)}
          </text>
        ) : null}
        <text x={M.left} y={10} className="fill-muted-foreground text-xs">Spend ({currency})</text>
      </svg>
      <svg viewBox={`0 0 ${W} ${ROAS_H}`} className="h-auto w-full touch-pan-y" aria-hidden="true" onPointerMove={pick} onPointerDown={pick}>
        {[0, roasTop].map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={yr(t)} y2={yr(t)} stroke="var(--border)" strokeWidth={1} strokeDasharray={t === 0 ? undefined : "2 4"} />
            <text x={M.left - 8} y={yr(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">{`${compact(t)}×`}</text>
          </g>
        ))}
        {cross(6, yr(0))}
        {segments.filter((s) => s.length).map((s) =>
          s.length === 1 ? (
            <circle key={s[0].i} cx={cx(s[0].i)} cy={yr(s[0].v)} r={2} className="fill-[var(--chart-1)]" />
          ) : (
            <path key={s[0].i} d={s.map((pt, k) => `${k ? "L" : "M"}${cx(pt.i)},${yr(pt.v)}`).join(" ")} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ),
        )}
        {focus !== null && points[focus]?.roas !== null && points[focus] ? (
          <circle cx={cx(focus)} cy={yr(points[focus].roas!)} r={4} className="fill-[var(--chart-1)] stroke-background" strokeWidth={2} />
        ) : null}
        <text x={M.left} y={4} dy="0.6em" className="fill-muted-foreground text-xs">ROAS</text>
        {xTicks.map((i) => (
          <text key={i} x={cx(i)} y={ROAS_H - 6} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-xs">
            {dayLabel(points[i].day)}
          </text>
        ))}
      </svg>
    </div>
  );
}

/** The readout for the picked day or week. */
function readout(p: DayPoint, currency: string, weekly: boolean) {
  const when = weekly ? `Week of ${dayLabel(p.day)}${p.days !== undefined && p.days < 7 ? ` (${p.days} days in range)` : ""}` : dayLabel(p.day);
  if (p.state === "unsynced") return `${when}: not synced yet`;
  const note = p.state === "partial" ? ` · ${partialNote(p.missing)}` : "";
  return `${when}: spend ${money(p.spend, currency)} · ROAS ${roasText(p.roas)}${note}`;
}

/** `weekly`: the points are Monday weeks (ranges over 92 days). Nothing drawn when no day has a figure. */
export function DayPair({ points, currency, weekly, title }: { points: DayPoint[]; currency: string; weekly: boolean; title: string }) {
  const [focus, setFocus] = useState<number | null>(null);
  if (!points.some((p) => p.spend !== null)) return <p className="text-xs text-muted-foreground">No synced days in these dates yet.</p>;
  const lastWithData = points.findLastIndex((p) => p.spend !== null);
  const at = focus !== null && focus < points.length ? focus : null;
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? points.length - 1 : at === null ? (step ? lastWithData : null) : at + step;
    if (to === null || (!step && e.key !== "Home" && e.key !== "End")) return;
    e.preventDefault();
    setFocus(Math.min(points.length - 1, Math.max(0, to)));
  };
  const label = `${title}: ${weekly ? "weekly" : "daily"} spend in ${currency} and ROAS, ${dayLabel(points[0].day)} to ${dayLabel(points[points.length - 1].day)}. Use the arrow keys to read each ${weekly ? "week" : "day"}.`;
  return (
    <figure className="@container flex flex-col gap-1">
      <figcaption className="text-xs text-muted-foreground">{title}</figcaption>
      <p aria-live="polite" className="min-h-4 text-xs tabular-nums">
        {at === null ? <span className="text-muted-foreground">Point at a {weekly ? "week" : "day"}, or focus the chart and use the arrow keys.</span> : readout(points[at], currency, weekly)}
      </p>
      <div
        role="group"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKey}
        onPointerLeave={() => setFocus(null)}
        onBlur={() => setFocus(null)}
        className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <Plots points={points} W={720} focus={at} currency={currency} onFocus={setFocus} className="hidden @xl:block" />
        <Plots points={points} W={360} focus={at} currency={currency} onFocus={setFocus} className="@xl:hidden" />
      </div>
      {points.some((p) => p.state === "partial") ? <p className="text-xs text-muted-foreground">Lighter bars: a platform hasn&apos;t synced that {weekly ? "week" : "day"} yet.</p> : null}
    </figure>
  );
}
