"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { dayLabel } from "@/components/data/day-bars";

/**
 * What the charts with one point per day (or Monday week) share: the spend and ROAS pair (day-pair.tsx) and the trend
 * chart (trend-chart.tsx). The axis top and day ticks, the line's runs, the readout's place and wording, the measured
 * canvas, and the pointer and arrow keys that read a day.
 */

/** A point's day, or its week's Monday with how many of the week's days are in the range. */
export type AxisDay = { day: string; days?: number };

/** The floating readout card's width (12rem) and its gap from the crosshair. */
const TIP_W = 192;
const TIP_GAP = 12;
/** Before the box is measured (server render, tests): a desktop-ish width. */
export const FALLBACK_W = 720;
/** A partial day's or week's ink: 3.34:1 on the card (WCAG 1.4.11's 3:1 for graphics); other full days while hovering. */
export const PARTIAL_OPACITY = 0.6;

/**
 * A tighter axis top than DayBars' niceMax (1, 2, 5 steps): €208 tops at €250, not €500, so the columns use the
 * plot. Every step halves to a clean middle tick (125, 150, 200, 300, 400). niceMax itself is left alone: DayBars and
 * the admin spend chart use it.
 */
export function axisTop(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * p >= v) ?? 10) * p;
}

/** True when the plot is too narrow for the readout card beside the crosshair on either side: a docked line instead. */
export const docked = (plotW: number) => plotW < 2 * (TIP_W + TIP_GAP);

/**
 * The floating readout's left edge (px in the canvas): right of the crosshair in the plot's left 55 %, else left of
 * it; never over the y-ticks (from `L`) and never past the canvas.
 */
export function tipLeft(cx: number, L: number, plotW: number, W: number): number {
  const left = cx < L + 0.55 * plotW ? cx + TIP_GAP : cx - TIP_GAP - TIP_W;
  return Math.max(L, Math.min(left, W - TIP_W));
}

const MONTH_YEAR = new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric", timeZone: "UTC" });
export const DAY_YEAR = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const spansYears = (points: AxisDay[]) => points.length > 0 && points[0].day.slice(0, 4) !== points[points.length - 1].day.slice(0, 4);

/** An x-tick: with the year when the points span two calendar years ("Dec 2025" for weeks, "20 Dec 2025" for days). */
export function tickLabel(day: string, weekly: boolean, withYear: boolean): string {
  if (!withYear) return dayLabel(day);
  return (weekly ? MONTH_YEAR : DAY_YEAR).format(new Date(`${day}T00:00:00Z`));
}

/**
 * Which points get an x-tick: the first and last (and the middle from 500 px); daily from 720 px, each Monday instead
 * (thinned to one label per ~70 px) so a day can be looked up.
 */
export function xTickIndexes(points: AxisDay[], W: number, plotW: number, weekly: boolean): number[] {
  const n = points.length;
  if (!weekly && W >= 720 && n > 7) {
    const mondays = points.flatMap((p, i) => (new Date(`${p.day}T00:00:00Z`).getUTCDay() === 1 ? [i] : []));
    const every = Math.max(1, Math.ceil(mondays.length / Math.max(1, Math.floor(plotW / 70))));
    const picked = mondays.filter((_, k) => k % every === 0);
    if (picked.length >= 2) return picked;
  }
  return [...new Set(W < 500 ? [0, n - 1] : [0, Math.floor((n - 1) / 2), n - 1])];
}

/**
 * A line as runs of the same ink: broken at a null (never joined across, never a zero), and lighter between points
 * where either end is partial (`dim`). A run of one point is a lone dot.
 */
export function lineRuns(values: (number | null)[], dim: boolean[]): { idx: number[]; dim: boolean }[] {
  const runs: { idx: number[]; dim: boolean }[] = [];
  let prev: number | null = null;
  values.forEach((v, i) => {
    if (v === null) return void (prev = null);
    if (prev === null) runs.push({ idx: [i], dim: dim[i] });
    else {
      const light = dim[prev] || dim[i];
      const last = runs[runs.length - 1];
      if (last.idx.length === 1) last.dim = light;
      if (last.dim === light) last.idx.push(i);
      else runs.push({ idx: [prev, i], dim: light });
    }
    prev = i;
  });
  return runs;
}

const DAY_WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const DAY_WEEKDAY_YEAR = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** How many days of a week the range holds, when it cuts the week: "3 days". */
const cutTo = (p: AxisDay) => (p.days !== undefined && p.days < 7 ? `${p.days} ${p.days === 1 ? "day" : "days"}` : null);
/** The readout's day as the Days table writes it ("Sun 22 Nov"), or "Week of 30 Nov (3 days)". */
export function when(p: AxisDay, weekly: boolean, withYear: boolean) {
  if (weekly) return `Week of ${tickLabel(p.day, false, withYear)}${cutTo(p) ? ` (${cutTo(p)})` : ""}`;
  return (withYear ? DAY_WEEKDAY_YEAR : DAY_WEEKDAY).format(new Date(`${p.day}T00:00:00Z`));
}

/** The box's width in px, measured; null until it is (server render), then kept up to date. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(Math.floor(el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

/**
 * Which point of a day chart is being read, and the keys and leaving that move it: Left and Right a point at a time
 * (from `start`, the last with data, when none is read yet), Home and End, Escape to stop. Spread `props` on the
 * chart's focusable box.
 */
export function useDayFocus(count: number, start: number) {
  const [focus, setFocus] = useState<number | null>(null);
  const at = focus !== null && focus < count ? focus : null;
  const onKeyDown = (e: KeyboardEvent) => {
    let to: number | null = null;
    if (e.key === "Home") to = 0;
    else if (e.key === "End") to = count - 1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") to = at === null ? start : at + (e.key === "ArrowLeft" ? -1 : 1);
    else if (e.key === "Escape" && at !== null) to = -1;
    if (to === null) return;
    e.preventDefault();
    if (to === -1) return setFocus(null);
    setFocus(Math.min(count - 1, Math.max(0, to)));
  };
  return {
    at,
    setFocus,
    props: {
      onKeyDown,
      // A finger lifting fires pointerleave: keep the tapped day's readout until another tap or a blur.
      onPointerLeave: (e: PointerEvent) => void (e.pointerType !== "touch" && setFocus(null)),
      onBlur: () => setFocus(null),
    },
  };
}

/** The point under the pointer on a `W` wide canvas whose bands start at `L`: anywhere in a day's band reads that day. */
export function bandAt(e: PointerEvent<SVGSVGElement>, W: number, L: number, band: number, count: number): number {
  const r = e.currentTarget.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * W;
  return Math.min(count - 1, Math.max(0, Math.floor((x - L) / band)));
}
