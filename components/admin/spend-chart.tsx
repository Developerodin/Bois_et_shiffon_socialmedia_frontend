import { Table, type Fx } from "@/components/admin/ui";
import { column, niceMax } from "@/components/data/day-bars";

/**
 * One number per day: columns from one baseline. Built to the dataviz spec:
 * bars ≤ 24 px with a 4 px rounded top and square base, a gap between neighbours, recessive grid, three clean
 * y-ticks, only the peak labelled, a per-bar tooltip (the whole column is the hover target) and a table view.
 * The bar colour is --chart-1 (globals.css), validated against both themes' surfaces.
 * Server-rendered SVG, drawn three times on canvases of different widths (same data) so the labels stay near their
 * real size from a phone to a wide monitor; the container's width picks which one shows.
 */
type Point = { day: string; value: number };
type Format = (v: number) => string;

const M = { top: 22, right: 8, bottom: 24, left: 52 };
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const DATE_YEAR = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** How these days are written: "15 Dec", or "15 Dec 2025" when they run over a new year. */
const labelFor = (days: { day: string }[]) => {
  const format = days[0]?.day.slice(0, 4) === days.at(-1)?.day.slice(0, 4) ? DATE : DATE_YEAR;
  return (d: string) => format.format(new Date(`${d}T00:00:00Z`));
};
const usd = (v: number) => (v === 0 ? "$0" : v >= 100 ? `$${v.toFixed(0)}` : v >= 1 ? `$${v.toFixed(2)}` : `$${v.toFixed(v >= 0.01 ? 3 : 4)}`);

const inWords: Format = (v) => v.toLocaleString("en", v >= 1e6 ? { notation: "compact", maximumFractionDigits: 1 } : undefined);

type PlotProps = { points: Point[]; format: Format; label: (day: string) => string; tip: (i: number) => string; whole: boolean; W: number; H: number; ariaLabel: string; className: string };
function Plot({ points, format, label, tip, whole, W, H, ariaLabel, className }: PlotProps) {
  const values = points.map((p) => p.value);
  const top = niceMax(Math.max(...values));
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const band = plotW / points.length;
  const barW = Math.max(1, Math.min(24, band - 2)); // leave at least a 2 px gap
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  const peak = values.indexOf(Math.max(...values));
  // A narrow canvas has room for the first and last date only.
  const xTicks = [...new Set(W < 500 ? [0, points.length - 1] : [0, Math.floor((points.length - 1) / 2), points.length - 1])];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label={ariaLabel}>
      {[0, top / 2, top].filter((t) => !whole || Number.isInteger(t)).map((t) => (
        <g key={t}>
          <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} strokeDasharray={t === 0 ? undefined : "2 4"} />
          <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">
            {format(t)}
          </text>
        </g>
      ))}
      {points.map((p, i) => {
        const v = p.value;
        const x = M.left + i * band + (band - barW) / 2;
        const h = (v / top) * plotH;
        return (
          <g key={p.day} className="group">
            <title>{tip(i)}</title>
            {/* The whole column is the hover target, not just the (often tiny) bar. */}
            <rect x={M.left + i * band} y={M.top} width={band} height={plotH} fill="transparent" />
            {v > 0 ? <path d={column(x, y(v), barW, Math.max(h, 1.5))} className="grow-y fill-[var(--chart-1)] transition-opacity group-hover:opacity-75 motion-reduce:transition-none" style={{ animationDelay: `${Math.min(i * 12, 360)}ms` }} /> : null}
            {i === peak ? (
              <text x={Math.min(Math.max(x + barW / 2, M.left + 16), W - M.right - 16)} y={y(v) - 6} textAnchor="middle" className="fill-foreground text-xs font-medium tabular-nums">
                {format(v)}
              </text>
            ) : null}
          </g>
        );
      })}
      {xTicks.map((i) => (
        <text key={i} x={M.left + i * band + band / 2} y={H - 6} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-xs">
          {label(points[i].day)}
        </text>
      ))}
    </svg>
  );
}

/**
 * The chart for any daily number. `format`: how a value is written; `unit`: what is counted ("AI calls"), which also
 * keeps the axis to whole numbers; `total`: the days add up (not so for people per day or a running total); `tip` and
 * `table` replace the plain day-and-value ones; `bare`: already inside a card, so no box of its own; `height`: of the drawing.
 */
export function DayChart({ points, title, empty, format = inWords, unit, total, tip, table, bare, height = 200 }: {
  points: Point[];
  title: string;
  empty: string;
  format?: Format;
  unit?: string;
  total?: boolean;
  tip?: (i: number) => string;
  table?: { head: string[]; rows: string[][] };
  bare?: boolean;
  height?: number;
}) {
  const label = labelFor(points);
  const values = points.map((p) => p.value);
  const sum = values.reduce((a, b) => a + b, 0);
  if (!points.length || sum === 0) {
    return <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">{empty}</p>;
  }
  const peak = values.indexOf(Math.max(...values));
  const ariaLabel = `${title}: ${total ? `${format(sum)} in all; ` : ""}highest ${format(values[peak])} on ${label(points[peak].day)}. The table below has every day.`;
  const plot = { points, format, label, H: height, whole: !!unit, ariaLabel, tip: tip ?? ((i: number) => `${label(points[i].day)}${unit ? `, ${unit}` : ""}: ${format(values[i])}`) };
  const { head, rows } = table ?? { head: ["Day", unit ? unit[0].toUpperCase() + unit.slice(1) : "Value"], rows: points.map((p) => [label(p.day), format(p.value)]) };

  return (
    <figure className="@container flex flex-col gap-3">
      <figcaption className="sr-only">{title}</figcaption>
      <div className={bare ? undefined : "rounded-xl border border-border bg-card p-3"}>
        <Plot {...plot} W={1120} className="hidden h-auto w-full @4xl:block" />
        <Plot {...plot} W={720} className="hidden h-auto w-full @xl:block @4xl:hidden" />
        <Plot {...plot} W={360} className="h-auto w-full @xl:hidden" />
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer py-1 text-xs text-muted-foreground hover:text-foreground">Show as a table</summary>
        <div className="mt-3">
          <Table head={head} numeric={head.slice(1).map((_, i) => i + 1)} empty="" rows={rows} />
        </div>
      </details>
    </figure>
  );
}

type Day = { day: string; aiUsd: number; apiUsd: number; calls: number };
const spent = (d: Day) => d.aiUsd + d.apiUsd;

/** Spend per day, inside a card: one series (total = AI + other paid APIs), with the split in the tooltip and the table. */
export function SpendChart({ days, fx, title }: { days: Day[]; fx: Fx; title: string }) {
  const label = labelFor(days);
  const rupees = (v: number) => (fx ? ` (₹${(v * fx.rate).toFixed(2)})` : "");
  return (
    <DayChart
      bare
      points={days.map((d) => ({ day: d.day, value: spent(d) }))}
      title={title}
      empty="No spend in this period."
      format={usd}
      total
      tip={(i) => {
        const d = days[i];
        return `${label(d.day)}: ${usd(spent(d))}${rupees(spent(d))} · AI ${usd(d.aiUsd)} · other APIs ${usd(d.apiUsd)} · ${d.calls.toLocaleString("en")} AI calls`;
      }}
      table={{
        head: ["Day", "AI", "Other APIs", "Total", "AI calls"],
        rows: days.filter((d) => spent(d) > 0 || d.calls > 0).map((d) => [label(d.day), usd(d.aiUsd), usd(d.apiUsd), usd(spent(d)), d.calls.toLocaleString("en")]),
      }}
    />
  );
}
