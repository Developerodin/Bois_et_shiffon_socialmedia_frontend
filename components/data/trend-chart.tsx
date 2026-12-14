"use client";

import { memo, useEffect } from "react";
import { RollingNumber } from "@/components/data/rolling-number";
import { money } from "@/components/data/shared";
import {
  axisTop, bandAt, docked, FALLBACK_W, lineRuns, PARTIAL_OPACITY, spansYears, tickLabel, tipLeft, useDayFocus, useWidth, when, xTickIndexes, type AxisDay,
} from "@/components/data/day-axis";
import { purchasesShown } from "@/shared";

/** One day (or Monday week) of a trend. `partial`: why its figures are short ("1 day missing"); `missing`: why it has none. */
/** `read`: the day's numbers are held, so a figure it lacks doesn't exist (no purchase: no cost per purchase) rather than being unknown. */
export type TrendDay = AxisDay & { partial?: string | null; missing?: string | null; read?: boolean };
/** Drawn lighter: figures that are short, or a week the range cuts (its readout says "(3 days)"). */
export const isPartial = (d: TrendDay) => !!d.partial || (d.days !== undefined && d.days < 7);

/** How a figure is written: in full (readout), on the axis (`top`: the axis's largest tick) and beside the line. */
export type TrendFormat = {
  format: (v: number) => string;
  axis: (v: number, top: number) => string;
  /** The last and peak values' labels; a small chart has less room. */
  mark: (v: number, small: boolean) => string;
  /** An amount or a count: filled to zero. Rates, averages and positions aren't. */
  area?: boolean;
  /** Counted in whole things, so the axis has no half ticks. */
  whole?: boolean;
  /** Lower is better and 1 is the best there is (a search position): 1 at the top. */
  invert?: boolean;
};
/** One figure over the chart's days: `values` in the days' order, null where it isn't known. */
export type TrendFigure = TrendFormat & {
  key: string;
  label: string;
  values: (number | null)[];
  /** The figure over the whole range, as the tiles say it ("1,234 in all"). */
  total?: string;
};

// ---- formats ------------------------------------------------------------------------------------------------------

const compact = (v: number, opts: Intl.NumberFormatOptions = {}) => v.toLocaleString(undefined, { notation: "compact", maximumFractionDigits: 1, ...opts });
const big = (v: number) => Math.abs(v) >= 10_000;
/**
 * An axis tick is a step of 1, 1.5, 2, 2.5… or half of one, so it is written in full: two decimals in compact form
 * ("1.25M", in India "1.25L"), up to four without ("0.125"). Fewer would name another height than the line's.
 */
const tick = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 4 });
const compactTick = (v: number, opts: Intl.NumberFormatOptions = {}) => compact(v, { maximumFractionDigits: 2, ...opts });

export const COUNT: TrendFormat = {
  format: (v) => v.toLocaleString(),
  axis: (v, top) => (big(top) ? compactTick(v) : tick(v)),
  mark: (v, small) => (small && big(v) ? compact(v) : v.toLocaleString()),
  area: true,
  whole: true,
};
/** Ad purchases: Google's can be fractional (2.5). */
export const PURCHASES: TrendFormat = { ...COUNT, format: (v) => purchasesShown(v).toLocaleString(), mark: (v) => purchasesShown(v).toLocaleString() };
/** Money in one currency. Cents on the axis only where its ticks need them. */
export const moneyFormat = (currency: string): TrendFormat => {
  const whole = (v: number, digits = 0) => v.toLocaleString(undefined, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
  return {
    format: (v) => money(v, currency),
    axis: (v, top) =>
      big(top) ? compactTick(v, { style: "currency", currency })
      : Number.isInteger(v) && Number.isInteger(top / 2) ? whole(v)
      : v.toLocaleString(undefined, { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 4 }),
    mark: (v, small) => (small && big(v) ? compact(v, { style: "currency", currency }) : whole(v, Math.abs(v) < 100 && !Number.isInteger(v) ? 2 : 0)),
    area: true,
  };
};
/** An average amount (cost per purchase, CPC, CPM): money, but not a quantity to fill. */
export const averageMoney = (currency: string): TrendFormat => ({ ...moneyFormat(currency), area: false });
/** A share from 0 to 1. `digits`: as the page's tiles write it. */
export const percentFormat = (digits = 1): TrendFormat => {
  const pct = (v: number) => `${(v * 100).toFixed(digits)}%`;
  return { format: pct, axis: (v) => `${tick(v * 100)}%`, mark: pct };
};
/** Return on ad spend: "3.20×". */
export const TIMES: TrendFormat = { format: (v) => `${v.toFixed(2)}×`, axis: (v) => `${tick(v)}×`, mark: (v) => `${v.toFixed(2)}×` };
/** A Google position: 1 is the best, at the top. */
export const POSITION: TrendFormat = { format: (v) => v.toFixed(1), axis: tick, mark: (v) => v.toFixed(1), invert: true };

// ---- geometry -----------------------------------------------------------------------------------------------------

/**
 * The y-axis for a figure's values: `best` drawn at the top, `worst` at the bottom, and three ticks from the bottom
 * up. Zero at the bottom, except a position (1 at the top) and amounts that went below zero (refunds over sales).
 */
export function trendScale(values: (number | null)[], { invert, whole }: Pick<TrendFormat, "invert" | "whole"> = {}): { top: number; bottom: number; ticks: number[] } {
  const known = values.filter((v) => v !== null);
  const max = Math.max(0, ...known);
  if (invert) {
    // Odd, so the middle tick is a whole position too.
    const bottom = [3, 5, 7, 9, 11, 15, 21, 31, 41, 51, 61, 81, 101].find((n) => n >= max) ?? axisTop(max);
    return { top: 1, bottom, ticks: [bottom, (1 + bottom) / 2, 1] };
  }
  let top = axisTop(max);
  while (whole && top % 2) top = axisTop(top + 1);
  const min = Math.min(0, ...known);
  if (min < 0) {
    const bottom = -axisTop(-min);
    if (max === 0) return { top: 0, bottom, ticks: [bottom, bottom / 2, 0] };
    return { top, bottom, ticks: [bottom, 0, top] };
  }
  return { top, bottom: 0, ticks: [0, top / 2, top] };
}

/** About 7 px a character at 12 px. */
const textW = (s: string) => 7 * s.length;

/**
 * Where the peak's label sits: centred above its point, moved inside the plot and clear of the last value's label
 * (which starts right of the last point). Null when there is nothing to add: the peak is the last value, or every
 * value is the same.
 */
export function peakSpot({ peak, last, text, cx, y, L, right }: { peak: number; last: number; text: string; cx: (i: number) => number; y: (i: number) => number; L: number; right: number }): { x: number; y: number } | null {
  if (peak < 0 || peak === last || y(peak) === y(last)) return null;
  const half = textW(text) / 2;
  const at = { x: Math.min(Math.max(cx(peak), L + half), right - half), y: y(peak) - 9 };
  const lastStarts = cx(last) + 8;
  if (at.x + half > lastStarts - 4 && Math.abs(at.y - y(last)) < 16) at.x = lastStarts - 4 - half;
  return at.x - half < L - 4 ? null : at;
}

/**
 * The gaps a rate's line is dashed across, as the known days on either side: days that were read but have no such
 * figure (no purchase, so no cost per purchase). Never over a day that wasn't read, and not for an amount
 * or a count, where no figure can only mean that.
 */
export function bridges(days: TrendDay[], { values, area }: Pick<TrendFigure, "values" | "area">): [number, number][] {
  if (area) return [];
  const known = values.flatMap((v, i) => (v === null ? [] : [i]));
  return known.slice(1).map((to, k): [number, number] => [known[k], to]).filter(([from, to]) => to - from > 1 && days.slice(from + 1, to).every((d) => d.read));
}

type Plot = { days: TrendDay[]; figure: TrendFigure; weekly: boolean; small: boolean; W: number };

function layout({ days, figure, small, W }: Plot) {
  const { values } = figure;
  const H = small ? 116 : W < 500 ? 220 : 280;
  const T = 24;
  const B = 24;
  const scale = trendScale(values, figure);
  const axisMax = Math.max(Math.abs(scale.top), Math.abs(scale.bottom));
  const ticks = scale.ticks.map((v) => ({ v, text: figure.axis(v, axisMax) }));
  const L = Math.max(small ? 24 : 32, 12 + textW(ticks.reduce((a, t) => (t.text.length > a.length ? t.text : a), "")));
  const last = values.findLastIndex((v) => v !== null);
  const tight = small || W < 500;
  const lastText = last >= 0 ? figure.mark(values[last]!, tight) : "";
  const R = 14 + textW(lastText);
  const plotW = Math.max(1, W - L - R);
  const plotH = H - T - B;
  const band = plotW / Math.max(1, days.length);
  const cx = (i: number) => L + i * band + band / 2;
  const py = (v: number) => T + ((scale.top - v) / (scale.top - scale.bottom)) * plotH;
  const best = values.reduce<number>((at, v, i) => (v === null || (at >= 0 && (figure.invert ? v >= values[at]! : v <= values[at]!)) ? at : i), -1);
  const peakText = best >= 0 ? figure.mark(values[best]!, tight) : "";
  const peak = peakSpot({ peak: best, last, text: peakText, cx, y: (i) => py(values[i]!), L, right: W - R });
  return { H, T, B, L, R, plotW, band, cx, py, ticks, last, lastText, peak, peakText, zero: py(figure.invert ? scale.bottom : 0) };
}

// ---- drawing ------------------------------------------------------------------------------------------------------

/**
 * The still part: hairlines, the area, the line and the day ticks. Memoised, so reading a day redraws only the
 * crosshair over it. A run is one path however many days it has (366 days × 10 small charts).
 */
const Marks = memo(function Marks(plot: Plot) {
  const { days, figure, weekly, small, W } = plot;
  const { H, L, R, plotW, band, cx, py, ticks, last, zero } = layout(plot);
  const { values } = figure;
  const joined = bridges(days, figure);
  const withYear = spansYears(days);
  const xTicks = small ? [...new Set([0, days.length - 1])] : xTickIndexes(days, W, plotW, weekly);
  return (
    <>
      {ticks.map(({ v, text }, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={py(v)} y2={py(v)} stroke="var(--border)" strokeWidth={1} />
          <text x={L - 8} y={py(v)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">{text}</text>
        </g>
      ))}
      <g data-mark="line">
        {joined.length ? <path data-bridge="" d={joined.map(([a, b]) => `M${cx(a).toFixed(1)},${py(values[a]!).toFixed(1)}L${cx(b).toFixed(1)},${py(values[b]!).toFixed(1)}`).join("")} fill="none" stroke="var(--chart-1)" strokeOpacity={0.5} strokeWidth={1.25} strokeDasharray="2 3" /> : null}
        {lineRuns(values, days.map(isPartial)).map(({ idx, dim }) => {
          const opacity = dim ? PARTIAL_OPACITY : 1;
          if (idx.length === 1) {
            const i = idx[0];
            return i === last ? null : <circle key={i} cx={cx(i)} cy={py(values[i]!)} r={small ? 3 : 4} className="fill-[var(--chart-1)] stroke-card" strokeWidth={2} opacity={opacity} />;
          }
          const line = idx.map((i, k) => `${k ? "L" : "M"}${cx(i).toFixed(1)},${py(values[i]!).toFixed(1)}`).join("");
          return (
            <g key={`${idx[0]}-${dim}`}>
              {figure.area ? <path d={`${line}V${zero.toFixed(1)}H${cx(idx[0]).toFixed(1)}Z`} className="fill-[var(--chart-1)]" opacity={0.1} /> : null}
              <path d={line} fill="none" stroke="var(--chart-1)" strokeOpacity={opacity} strokeWidth={band < 2 ? 1.25 : 2} strokeLinejoin="round" strokeLinecap="round" />
            </g>
          );
        })}
        {last >= 0 ? <circle cx={cx(last)} cy={py(values[last]!)} r={4} className="fill-[var(--chart-1)] stroke-card" strokeWidth={2} fillOpacity={isPartial(days[last]) ? PARTIAL_OPACITY : 1} /> : null}
      </g>
      {xTicks.map((i) => (
        // The ends' labels keep inside the plot; a Monday's sits under its point.
        <text key={i} x={days.length === 1 ? cx(i) : i === 0 ? L : i === days.length - 1 ? W - R : cx(i)} y={H - 5} textAnchor={days.length === 1 ? "middle" : i === 0 ? "start" : i === days.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-xs">
          {tickLabel(days[i].day, weekly || small, withYear)}
        </text>
      ))}
    </>
  );
});

/** What a day reads as: its value, or why it has none. */
const reading = (d: TrendDay, v: number | null, f: TrendFigure) => (v === null ? d.missing ?? "No figure" : f.format(v));

/** A label on the plot, with a surface halo so the line or a hairline behind it never runs through the figures. */
function PlotLabel({ x, y, anchor, children }: { x: number; y: number; anchor: "start" | "middle"; children: string }) {
  return (
    <text x={x} y={y} dy={anchor === "start" ? "0.32em" : undefined} textAnchor={anchor} className="fill-foreground stroke-card text-xs font-medium tabular-nums" strokeWidth={3} style={{ paintOrder: "stroke" }}>
      {children}
    </text>
  );
}

/**
 * One figure per day (or Monday week) as a line on its own axis: 2 px (thinner where a day has under 2 px), a light fill to zero for amounts and counts, three
 * hairlines, only the peak and the last value labelled. A day without a figure is a gap, never a zero: a rate's is dashed
 * across (bridges), a day that wasn't read is left open; a lone day between gaps is a dot; a partial day's line is lighter (day-stack.tsx's ink).
 *
 * `big`: the pointer or the arrow keys read a day: a card beside the crosshair, or one fixed line above the plot where
 * there is no room for a card (a phone); also announced. `small`: the pointer reads a day in the line above the plot,
 * which otherwise says the range's figure; not a tab stop, as its title opens it big.
 */
export function TrendChart({ days, figure, weekly = false, size, title }: { days: TrendDay[]; figure: TrendFigure; weekly?: boolean; size: "big" | "small"; /** Names the big chart for screen readers. */ title?: string }) {
  const small = size === "small";
  const { ref, width } = useWidth();
  const W = Math.max(width ?? (small ? 260 : FALLBACK_W), 200);
  const { values } = figure;
  const known = values.some((v) => v !== null);
  const { at, setFocus, props } = useDayFocus(days.length, values.findLastIndex((v) => v !== null));
  // A small chart can't be focused, so it never blurs: a tap anywhere else brings its total back.
  const reads = small && at !== null;
  useEffect(() => {
    if (!reads) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setFocus(null); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [reads, ref, setFocus]);
  const plot = { days, figure, weekly, small, W };
  const { H, T, B, L, plotW, band, cx, py, last, lastText, peak, peakText } = layout(plot);
  const withYear = spansYears(days);
  const day = at === null ? null : days[at];
  const value = at === null ? null : values[at];
  const read = day ? `${when(day, weekly, withYear)} · ${reading(day, value, figure)}${value !== null && day.partial ? ` · ${day.partial}` : ""}` : null;
  const dock = small || docked(plotW);

  const canvas = (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      className="block h-auto max-w-full touch-pan-y"
      aria-hidden="true"
      onPointerMove={(e) => setFocus(bandAt(e, W, L, band, days.length))}
      onPointerDown={(e) => setFocus(bandAt(e, W, L, band, days.length))}
      onPointerLeave={small ? props.onPointerLeave : undefined}
      // The page scrolled under the finger: it wasn't a tap.
      onPointerCancel={() => setFocus(null)}
    >
      <rect width={W} height={H} fill="transparent" />
      <Marks {...plot} />
      {at === null ? (
        <g data-mark="late">
          {peak ? <PlotLabel x={peak.x} y={peak.y} anchor="middle">{peakText}</PlotLabel> : null}
          {last >= 0 ? <PlotLabel x={cx(last) + 8} y={py(values[last]!)} anchor="start">{lastText}</PlotLabel> : null}
        </g>
      ) : (
        <>
          <line x1={cx(at)} x2={cx(at)} y1={T - 8} y2={H - B} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth={1} />
          {value !== null ? <circle cx={cx(at)} cy={py(value)} r={5} className="fill-[var(--chart-1)] stroke-card" strokeWidth={2} /> : null}
        </>
      )}
    </svg>
  );
  const empty = <p className="grid place-items-center rounded-lg bg-muted/40 px-3 text-center text-xs text-muted-foreground" style={{ height: small ? 116 : 160 }}>No figures for these days.</p>;

  if (small) {
    return (
      <div className="flex flex-col gap-1">
        <p className="h-5 truncate text-sm tabular-nums">{read}<RollingNumber className={read ? "hidden" : "block truncate font-medium"} text={figure.total ?? ""} /></p>
        <div ref={ref}>{known ? canvas : empty}</div>
      </div>
    );
  }
  return (
    <div
      {...(known ? { role: "group", tabIndex: 0, ...props, "aria-label": `${title ?? figure.label}. Use the left and right arrow keys to read each ${weekly ? "week" : "day"}.` } : {})}
      className="relative -mx-1.5 rounded-md p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <p className="sr-only" aria-live="polite">{read ? `${read}.` : ""}</p>
      <div ref={ref} className="relative">
        {known && dock ? (
          // Always reserved, so nothing moves on a tap.
          <p aria-hidden="true" className="h-5 truncate text-xs tabular-nums print:hidden">{read ? <span className="font-medium">{read}</span> : <span className="text-muted-foreground">Tap a {weekly ? "week" : "day"} to read it</span>}</p>
        ) : null}
        {known && !dock && day ? (
          <div aria-hidden="true" className="pointer-events-none absolute top-2 z-10 w-48 rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md" style={{ left: tipLeft(cx(at!), L, plotW, W) }}>
            <p className="text-muted-foreground">{when(day, weekly, withYear)}</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">{reading(day, value, figure)}</p>
            {value !== null ? <p className="text-muted-foreground">{figure.label}{day.partial ? ` · ${day.partial}` : ""}</p> : null}
          </div>
        ) : null}
        {known ? canvas : empty}
      </div>
    </div>
  );
}
