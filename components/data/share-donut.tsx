"use client";

import { useState } from "react";
import { RollingNumber } from "@/components/data/rolling-number";

export type Share = { key: string; name: string; value: number };

/** The slices drawn on their own; the rest are one "Other". */
const TOP = 5;

/**
 * A whole split by name, for the donut: the largest five, then one "Other" for the rest and for what `total` counts but
 * no row names. Empty when there is no split to show (nothing counted, or one slice is all of it): the table says it.
 */
export function donutShares(rows: Share[], total = 0): { slices: Share[]; total: number } {
  const ranked = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const sum = ranked.reduce((n, r) => n + r.value, 0);
  const whole = Math.max(total, sum);
  const top = ranked.slice(0, TOP);
  const rest = whole - top.reduce((n, r) => n + r.value, 0);
  const slices = rest > 0 ? [...top, { key: "other", name: "Other", value: rest }] : top;
  // What no row names doesn't make a split of one row.
  return ranked.length > 1 ? { slices, total: whole } : { slices: [], total: whole };
}

/** "54%", "0.5%", "<0.1%": a small slice never reads as nothing. */
export function shareText(share: number): string {
  const p = share * 100;
  if (p > 0 && p < 0.1) return "<0.1%";
  return `${p < 10 ? Number(p.toFixed(1)) : Math.round(p)}%`;
}

/** The colour of the `i`-th slice, largest first: five of their own, then the grey of "Other" (globals.css --chart-*). */
export const sliceColour = (i: number) => (i < TOP ? `var(--chart-${i + 1})` : "var(--chart-other)");

/** Each row's slice colour, in the rows' own order, for the table beside the donut. */
export function shareColours(rows: Share[]): string[] {
  const ranked = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  return rows.map((r) => sliceColour(r.value > 0 ? ranked.indexOf(r) : TOP));
}

const R = 70;
const INNER = 48;
const C = 80;
/** Half the 2 px gap between slices. */
const GAP = 1;

/** A ring slice from `from` to `to` (shares of the circle, from the top), each side moved in by half the gap. */
function arc(from: number, to: number): string {
  const at = (r: number, turn: number, shift: number) => {
    const a = turn * 2 * Math.PI + shift / r;
    return `${(C + r * Math.sin(a)).toFixed(2)},${(C - r * Math.cos(a)).toFixed(2)}`;
  };
  // A slice thinner than the gap is drawn without one, so it never vanishes or turns inside out.
  const gap = (to - from) * 2 * Math.PI * INNER > 3 * GAP ? GAP : 0;
  const large = to - from > 0.5 ? 1 : 0;
  return `M${at(R, from, gap)}A${R},${R} 0 ${large} 1 ${at(R, to, -gap)}L${at(INNER, to, -gap)}A${INNER},${INNER} 0 ${large} 0 ${at(INNER, from, gap)}Z`;
}

/**
 * Shares of one whole: a donut, largest first, a colour a slice and grey for "Other", with
 * the total in the middle, and a key with each name and share. Pointing at a slice or its key row shows its number
 * in the middle. The table beside it carries every number; nothing is drawn when there is no split (donutShares).
 */
export function ShareDonut({ title, what, rows, total }: { title: string; /** What is counted, under the total ("visits"). */ what: string; rows: Share[]; /** The page's own total, shown in the middle: rows can add up to a little less or more. */ total?: number }) {
  const [on, setOn] = useState<number | null>(null);
  const { slices, total: whole } = donutShares(rows, total);
  if (!slices.length) return null;
  const lit = on === null ? undefined : slices[on];
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((n, x) => n + x.value, 0) / whole);
  // By place, like the list: "Other" is last, and only then grey.
  const ink = (i: number) => sliceColour(slices[i].key === "other" && i === slices.length - 1 ? TOP : i);
  return (
    <figure data-draw aria-label={title} className="flex flex-wrap items-center gap-x-6 gap-y-4" onPointerLeave={() => setOn(null)}>
      <div className="relative mx-auto size-40 shrink-0">
        <svg data-mark="turn" viewBox="0 0 160 160" className="size-full" aria-hidden="true">
          {slices.map((s, i) => (
            <path key={i} d={arc(starts[i], starts[i] + s.value / whole)} style={{ fill: ink(i) }} opacity={lit && lit !== s ? 0.35 : 1} className="transition-opacity motion-reduce:transition-none" onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)} />
          ))}
        </svg>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          {/* Kept while a slice is read, so the total doesn't roll again after it. */}
          <span className="text-lg font-semibold leading-tight tabular-nums">{lit?.value.toLocaleString()}<RollingNumber className={lit ? "hidden" : "block"} text={(total || whole).toLocaleString()} /></span>
          <span className="text-xs text-muted-foreground">{lit ? shareText(lit.value / whole) : what}</span>
        </div>
      </div>
      <ul className="flex min-w-40 flex-1 flex-col text-sm">
        {slices.map((s, i) => (
          <li
            // By place: Google can send two rows with one name, or one called "other".
            key={i}
            onPointerEnter={() => setOn(i)}
            className="flex items-baseline gap-2 px-1 py-1"
          >
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px]" style={{ background: ink(i) }} />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{s.name}</span>
            <span className="tabular-nums text-muted-foreground"><RollingNumber text={shareText(s.value / whole)} /></span>
            <span className="sr-only">, {s.value.toLocaleString()} {what}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
