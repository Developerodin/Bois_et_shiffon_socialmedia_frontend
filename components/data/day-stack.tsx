"use client";

import { memo, useId, useMemo, type PointerEvent } from "react";
import { bandAt, DAY_YEAR, docked, FALLBACK_W, lineRuns, PARTIAL_OPACITY, spansYears, tickLabel, tipLeft, useDayFocus, useWidth, when, xTickIndexes } from "@/components/data/day-axis";
import { column, dayLabel, M } from "@/components/data/day-bars";
import { isPartial, trendScale, type TrendDay, type TrendFigure } from "@/components/data/trend-chart";
import { fitAt, trendFit, trendWords, type TrendFit } from "@/components/data/trend-fit";

/**
 * Figures per day (or Monday week) as plots stacked on one day axis (owner Q1): one y-scale per plot, never two on
 * one. Same-unit series share a plot (cost columns and an order value line on one money axis); other pairs are plots
 * one above the other, with one crosshair through all of them. The series of a plot take --chart-1, --chart-2,
 * --chart-3 in order, each with a named key.
 *
 * The dataviz mark specs (DESIGN_SYSTEM §Charts): columns ≤ 24 px with a 4 px rounded top, a 2 px line, 8 px points
 * and a 10 px focus dot with a surface ring, 1 px grid lines in --border, only the peak column and the last line value
 * labelled. A partial point (a platform not all synced, a week the range cuts) is drawn at 60 %, an unsynced one not at
 * all (never a zero); a synced day with nothing in it is a 1 px tick on the baseline. One canvas per plot as wide as
 * its box (measured), so axis text is 12 px at every width. The pointer anywhere in a day's band, or ←/→, Home/End
 * once the chart has focus, reads a day (Esc stops); the readout floats beside the crosshair, or is one fixed line
 * above the plots where there is no room (a phone), and is announced (aria-live) naming every series.
 *
 * `trend` on a series: a dashed least-squares line (trend-fit.ts) keyed "Trend" with its words, fitted once with the
 * points. The still marks are a memoised layer; reading a day redraws only the crosshair (as trend-chart.tsx).
 * Ceiling: a few hundred points per series (366 days; weeks past 92 days).
 */
/** `draw` (not `mark`: TrendFormat.mark already writes the labels): columns or a line. */
export type StackSeries = TrendFigure & { draw: "column" | "line"; trend?: boolean };
export type StackPlot = { series: StackSeries[] };
/** The name a series goes by on one day (a partial day's "ROAS (Meta only)"); null: its label. */
export type PartialName = (seriesKey: string, dayIndex: number) => string | null;

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"];
const color = (j: number) => COLORS[j % COLORS.length];
const T = 14;
/** Plot heights inside the margins, near the owner's Looker charts: a lone plot gets the whole height. */
const ALONE_H = 180;
const COLUMN_H = 120;
const LINE_H = 96;
const GAP_H = 6;
/** About 7 px a character at 12 px. */
const textW = (s: string) => 7 * s.length;

const nameOf = (s: StackSeries, i: number, partialName?: PartialName) => partialName?.(s.key, i) ?? s.label;
const reading = (s: StackSeries, i: number) => (s.values[i] === null ? "—" : s.format(s.values[i]!));
const allSeries = (plots: StackPlot[]) => plots.flatMap((p) => p.series);
/** A day with nothing read: its figures aren't known (not synced), as opposed to a figure it doesn't have. */
const unread = (d: TrendDay, i: number, plots: StackPlot[]) => !d.read && allSeries(plots).every((s) => s.values[i] === null);

/** What the readout says in words: the screen-reader announcement. */
export function spokenDay(days: TrendDay[], plots: StackPlot[], i: number, weekly: boolean, withYear: boolean, partialName?: PartialName): string {
  const d = days[i];
  const at = when(d, weekly, withYear);
  if (unread(d, i, plots)) return `${at}: ${(d.missing ?? "no figures").toLowerCase()}.`;
  const parts = allSeries(plots).map((s) => `${nameOf(s, i, partialName)} ${reading(s, i)}`);
  return `${at}: ${parts.join(", ")}.${d.partial ? ` ${d.partial}.` : ""}`;
}

type Fits = (TrendFit | null)[][];

/** Everything the plots' geometry needs: one left and right margin for all, so the days line up. */
function layout(days: TrendDay[], plots: StackPlot[], W: number) {
  const wide = W >= 500;
  const shaped = plots.map((p, k) => {
    const scale = trendScale(p.series.flatMap((s) => s.values), { whole: p.series.every((s) => s.whole) });
    const axisMax = Math.max(Math.abs(scale.top), Math.abs(scale.bottom));
    const ticks = scale.ticks.map((v) => ({ v, text: p.series[0].axis(v, axisMax) }));
    const innerH = plots.length === 1 ? ALONE_H : p.series.some((s) => s.draw === "column") ? COLUMN_H : LINE_H;
    const H = T + innerH + (k === plots.length - 1 ? M.bottom + 2 : GAP_H);
    const y = (v: number) => T + ((scale.top - v) / (scale.top - scale.bottom)) * innerH;
    // The last value of each line, in the right margin past its point (never on the line); one label per height.
    const ends: { j: number; at: number; text: string }[] = [];
    if (wide) {
      p.series.forEach((s, j) => {
        const at = s.values.findLastIndex((v) => v !== null);
        if (s.draw !== "line" || at < 0) return;
        const text = s.mark(s.values[at]!, false);
        if (ends.some((e) => Math.abs(y(p.series[e.j].values[e.at]!) - y(s.values[at]!)) < 14)) return;
        ends.push({ j, at, text });
      });
    }
    return { scale, ticks, innerH, H, y, ends, zero: y(Math.max(scale.bottom, Math.min(0, scale.top))) };
  });
  const L = Math.max(M.left, 12 + Math.max(...shaped.flatMap((s) => s.ticks.map((t) => textW(t.text)))));
  const R = Math.max(M.right, ...shaped.flatMap((s) => s.ends.map((e) => 10 + textW(e.text))));
  const plotW = Math.max(1, W - L - R);
  const band = plotW / Math.max(1, days.length);
  const cx = (i: number) => L + i * band + band / 2;
  return { shaped, L, R, plotW, band, cx, wide };
}
type Layout = ReturnType<typeof layout>;

/** One plot's still marks: grid, ticks, columns, lines, trend lines and (on the last plot) the day ticks. */
const PlotMarks = memo(function PlotMarks({ days, plot, k, last, geo, fits, weekly, W, clip }: {
  days: TrendDay[]; plot: StackPlot; k: number; last: boolean; geo: Layout; fits: Fits; weekly: boolean; W: number; clip: string;
}) {
  const { L, R, band, cx, plotW } = geo;
  const { ticks, y, innerH, H, zero } = geo.shaped[k];
  const dim = days.map(isPartial);
  const cols = plot.series.flatMap((s, j) => (s.draw === "column" ? [j] : []));
  const barW = Math.max(1, Math.min(24, (band - 2 - 2 * (cols.length - 1)) / Math.max(1, cols.length)));
  const groupW = cols.length * barW + (cols.length - 1) * 2;
  const withYear = spansYears(days);
  return (
    <>
      <clipPath id={clip}><rect x={L} y={T} width={plotW} height={innerH} /></clipPath>
      {ticks.map(({ v, text }, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={1} />
          <text data-tick="" x={L - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">{text}</text>
        </g>
      ))}
      {cols.map((j, c) => {
        const s = plot.series[j];
        return (
          <g key={s.key}>
            {s.values.map((v, i) => {
              if (v === null) return null;
              const x = L + i * band + (band - groupW) / 2 + c * (barW + 2);
              // Synced with nothing in it: a 1 px tick on the baseline, so it reads apart from an unsynced day.
              if (v <= 0) return <rect key={i} x={x} y={zero - 1} width={barW} height={1} fill={color(j)} opacity={PARTIAL_OPACITY} />;
              return <path key={i} d={column(x, y(v), barW, Math.max(zero - y(v), 1.5))} data-mark="column" fill={color(j)} opacity={dim[i] ? PARTIAL_OPACITY : 1} />;
            })}
          </g>
        );
      })}
      {plot.series.map((s, j) => {
        if (s.draw !== "line") return null;
        return (
          <g key={s.key} data-mark="line">
            {lineRuns(s.values, dim).map((run) =>
              run.idx.length === 1 ? (
                <circle key={`p${run.idx[0]}`} cx={cx(run.idx[0])} cy={y(s.values[run.idx[0]]!)} r={4} fill={color(j)} className="stroke-card" strokeWidth={2} opacity={run.dim ? PARTIAL_OPACITY : 1} />
              ) : (
                <path key={`l${run.idx[0]}`} d={run.idx.map((i, n) => `${n ? "L" : "M"}${cx(i).toFixed(1)},${y(s.values[i]!).toFixed(1)}`).join("")} fill="none" stroke={color(j)} strokeOpacity={run.dim ? PARTIAL_OPACITY : 1} strokeWidth={band < 2 ? 1.25 : 2} strokeLinejoin="round" strokeLinecap="round" />
              ),
            )}
          </g>
        );
      })}
      {plot.series.map((s, j) => {
        const fit = fits[k][j];
        if (!fit) return null;
        return (
          <path key={`t${s.key}`} data-mark="trend" clipPath={`url(#${clip})`} d={`M${cx(fit.first).toFixed(1)},${y(fitAt(fit, days, fit.first)).toFixed(1)}L${cx(fit.last).toFixed(1)},${y(fitAt(fit, days, fit.last)).toFixed(1)}`} fill="none" stroke={color(j)} strokeWidth={1.5} strokeDasharray="4 2" />
        );
      })}
      {last
        ? xTickIndexes(days, W, plotW, weekly).map((i) => (
            <text key={i} x={days.length === 1 ? cx(i) : i === 0 ? L : i === days.length - 1 ? W - R : cx(i)} y={H - 6} textAnchor={days.length === 1 ? "middle" : i === 0 ? "start" : i === days.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-xs">
              {tickLabel(days[i].day, weekly, withYear)}
            </text>
          ))
        : null}
    </>
  );
});

/** A series' key: a small column, a short line, or the dashed trend. */
function Key({ mark, j, light }: { mark: "column" | "line" | "trend"; j: number; light?: boolean }) {
  return (
    <svg aria-hidden="true" width={12} height={12} viewBox="0 0 12 12" className="shrink-0" opacity={light ? PARTIAL_OPACITY : undefined}>
      {mark === "column" ? <path d={column(3, 2, 6, 10)} fill={color(j)} /> : <line x1={0} x2={12} y1={6} y2={6} stroke={color(j)} strokeWidth={mark === "trend" ? 1.5 : 2} strokeDasharray={mark === "trend" ? "4 2" : undefined} />}
    </svg>
  );
}

export function DayStack({ days, weekly, title, plots, partialName, shortReason, partialKey, dataFrom }: {
  days: TrendDay[]; weekly: boolean; title: string; plots: StackPlot[];
  /** A series' name on one day, where it differs from its label. */ partialName?: PartialName;
  /** The phone's docked line: why a day is partial, short ("not all synced", "3 days"); null when it isn't. */ shortReason?: (dayIndex: number) => string | null;
  /** What lighter ink means, said when a point is partial. */ partialKey?: string;
  /** The first day the stored history holds, said when the points start before it. */ dataFrom?: string | null;
}) {
  const { ref, width } = useWidth();
  const id = useId();
  const series = allSeries(plots);
  const lastWithData = Math.max(-1, ...series.map((s) => s.values.findLastIndex((v) => v !== null)));
  const { at, setFocus, props } = useDayFocus(days.length, lastWithData);
  const W = Math.max(width ?? FALLBACK_W, 280);
  const fits = useMemo<Fits>(() => plots.map((p) => p.series.map((s) => (s.trend ? trendFit(days, s.values) : null))), [days, plots]);
  const geo = useMemo(() => layout(days, plots, W), [days, plots, W]);
  if (lastWithData < 0) return <p className="text-xs text-muted-foreground">No synced days in these dates yet.</p>;

  const unit = weekly ? "week" : "day";
  const withYear = spansYears(days);
  const names = series.map((s) => `${s.label} (${s.draw === "column" ? "columns" : "line"})`).join(", ");
  const label = `${title}: ${names}, ${dayLabel(days[0].day)} to ${dayLabel(days[days.length - 1].day)}. Use the left and right arrow keys to read each ${unit}.`;
  const from = dataFrom && dataFrom > days[0].day ? dataFrom : null;
  const { L, plotW, cx } = geo;
  const dock = docked(plotW);
  const fd = at === null ? null : days[at];
  const pick = (e: PointerEvent<SVGSVGElement>) => setFocus(bandAt(e, W, L, geo.band, days.length));
  const light = (i: number) => isPartial(days[i]);

  return (
    <figure data-draw className="flex min-w-0 flex-col gap-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <span>
          <span className="font-medium text-foreground">{title}</span>
          {weekly ? " · Monday-to-Sunday weeks, as the range is over 92 days" : null}
          {from ? ` · Data from ${DAY_YEAR.format(new Date(`${from}T00:00:00Z`))}` : null}
        </span>
        {partialKey && days.some(isPartial) ? (
          <span className="flex items-center gap-1.5">
            <Key mark="column" j={0} light />
            {partialKey}
          </span>
        ) : null}
      </figcaption>
      <div role="group" aria-label={label} tabIndex={0} {...props} className="relative -mx-1.5 rounded-md p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <p className="sr-only" aria-live="polite">{at === null ? "" : spokenDay(days, plots, at, weekly, withYear, partialName)}</p>
        <div ref={ref} className="relative w-full">
          {dock ? (
            // Always reserved, so nothing moves on a tap.
            <p aria-hidden="true" className="h-5 truncate text-xs tabular-nums">
              {fd ? (
                <>
                  <span className="font-medium">{when(fd, weekly, withYear)}</span>
                  <span className="text-muted-foreground">{(unread(fd, at!, plots) ? ["Not synced yet"] : [...series.map((s) => reading(s, at!)), ...(shortReason?.(at!) ? [shortReason(at!)!] : fd.partial ? ["Partial"] : [])]).map((s) => ` · ${s}`).join("")}</span>
                </>
              ) : (
                <span className="text-muted-foreground">Tap a {unit} to read it</span>
              )}
            </p>
          ) : null}
          {!dock && fd ? (
            <div aria-hidden="true" className="pointer-events-none absolute top-5 z-10 w-48 rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md" style={{ left: tipLeft(cx(at!), L, plotW, W) }}>
              <p className="font-medium">{when(fd, weekly, withYear)}</p>
              {unread(fd, at!, plots) ? (
                <p className="mt-1 text-muted-foreground">Not synced yet</p>
              ) : (
                <dl className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-0.5">
                  {plots.flatMap((p) => p.series.map((s, j) => (
                    <div key={s.key} className="contents">
                      <dt className="order-2 flex items-center gap-1.5 text-muted-foreground"><Key mark={s.draw} j={j} light={light(at!)} />{nameOf(s, at!, partialName)}</dt>
                      <dd className="order-1 text-right font-semibold tabular-nums">{s.values[at!] === null ? "—" : s.format(s.values[at!]!)}</dd>
                    </div>
                  )))}
                </dl>
              )}
              {fd.partial ? <p className="mt-1 text-muted-foreground">{fd.partial}</p> : null}
            </div>
          ) : null}
          {plots.map((p, k) => {
            const g = geo.shaped[k];
            return (
              <div key={k} className={k ? "mt-1" : undefined}>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  {p.series.map((s, j) => (
                    <span key={s.key} className="flex items-center gap-1.5">
                      <Key mark={s.draw} j={j} />
                      {s.label}
                      {fits[k][j] ? (
                        <span className="flex items-center gap-1.5 pl-1.5">
                          <Key mark="trend" j={j} />
                          Trend: {trendWords(fits[k][j]!, days, s, weekly)}
                        </span>
                      ) : null}
                    </span>
                  ))}
                </p>
                <svg viewBox={`0 0 ${W} ${g.H}`} width={W} height={g.H} className="block h-auto max-w-full touch-pan-y" aria-hidden="true" onPointerMove={pick} onPointerDown={pick} onPointerCancel={() => setFocus(null)}>
                  <PlotMarks days={days} plot={p} k={k} last={k === plots.length - 1} geo={geo} fits={fits} weekly={weekly} W={W} clip={`${id}-clip-${k}`} />
                  {at === null ? (
                    <g data-mark="late">
                      {p.series.map((s) => {
                        if (s.draw !== "column") return null;
                        // The peak column, labelled above it.
                        const peak = s.values.reduce<number>((b, v, i) => (v !== null && (b < 0 || v > s.values[b]!) ? i : b), -1);
                        if (peak < 0 || !(s.values[peak]! > 0)) return null;
                        const text = s.mark(s.values[peak]!, W < 500);
                        return (
                          <text key={s.key} x={Math.min(Math.max(cx(peak), L + textW(text) / 2), W - geo.R - textW(text) / 2)} y={g.y(s.values[peak]!) - 6} textAnchor="middle" className="fill-foreground text-xs font-medium tabular-nums">
                            {text}
                          </text>
                        );
                      })}
                      {g.ends.map((e) => (
                        <text key={e.j} x={cx(e.at) + 8} y={g.y(p.series[e.j].values[e.at]!)} dy="0.32em" textAnchor="start" className="fill-foreground text-xs font-medium tabular-nums">{e.text}</text>
                      ))}
                    </g>
                  ) : (
                    <>
                      <line data-cross="" x1={cx(at)} x2={cx(at)} y1={T - 4} y2={T + g.innerH} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth={1} />
                      {p.series.map((s, j) => (s.draw === "line" && s.values[at] !== null ? <circle key={s.key} cx={cx(at)} cy={g.y(s.values[at]!)} r={5} fill={color(j)} className="stroke-card" strokeWidth={2} /> : null))}
                    </>
                  )}
                </svg>
              </div>
            );
          })}
        </div>
      </div>
    </figure>
  );
}

