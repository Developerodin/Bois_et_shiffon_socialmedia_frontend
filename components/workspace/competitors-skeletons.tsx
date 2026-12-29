import { Control, Line, Two } from "@/components/settings/settings-skeletons";
import { Card } from "@/components/ui/card";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ROWS } from "@/components/ui/skeleton-rows";

/**
 * What /competitors and a competitor's audit show while they load: the list's real heads, with grey bars where the data
 * goes. The route (loading.tsx) and the list's own load draw the same one, so nothing moves between them.
 */

export const SCORES = [
  ["performance", "Perf.", "Performance"],
  ["accessibility", "A11y", "Accessibility"],
  ["bestPractices", "Best pr.", "Best practices"],
  ["seo", "SEO", "SEO"],
] as const;

/**
 * The row's columns from 48rem of panel width (a container query, since the assistant panel and the peek change the
 * room): competitor | AI mentions | four scores | checked | actions. Narrower, a row is a two-line card.
 */
const COLS = "@3xl:grid-cols-[minmax(0,1fr)_3.5rem_repeat(4,4.25rem)_7.5rem_6rem]";
export const COMPETITOR_ROW = cn("relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5", COLS);
export const SCORE_CELLS = "flex flex-wrap items-center gap-x-2 gap-y-1 @3xl:col-span-4 @3xl:col-start-3 @3xl:row-start-1 @3xl:grid @3xl:grid-cols-subgrid";

/** Column labels for sighted readers; each chip and cell names itself for screen readers. Sticks as the page scrolls. */
export const CompetitorHead = () => (
  <div aria-hidden="true" className={cn("sticky top-0 z-10 hidden gap-x-3 border-b border-border bg-card px-4 py-2 text-xs font-medium text-muted-foreground @3xl:grid", COLS)}>
    <span>Competitor</span>
    <span>AI</span>
    {SCORES.map(([key, short]) => (
      <span key={key}>{short}</span>
    ))}
    <span>Checked</span>
    <span />
  </div>
);

/** `canRun`: the viewer may add and audit, so the line above the list has its credits and buttons. */
export const CompetitorsSkeleton = ({ canRun = true }: { canRun?: boolean }) => (
  <LoadingArea label="Loading competitors" className="@container flex flex-col">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
      {canRun ? (
        <>
          <Line w="w-64" h="h-4" />
          <div className="flex flex-wrap gap-1">{["w-10", "w-16", "w-14"].map((w) => <div key={w} className="flex h-8 items-center px-3 pointer-coarse:min-h-11"><Bar className={cn("h-2.5", w)} /></div>)}</div>
        </>
      ) : null}
    </div>
    <CompetitorHead />
    <div className="divide-y divide-border">
      {ROWS.map((r) => (
        <div key={r} className={COMPETITOR_ROW}>
          <Two a="w-36" b="w-28" />
          <div className="col-span-2 row-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 @3xl:contents">
            <Bar className="h-2.5 w-6 @3xl:col-start-2 @3xl:row-start-1" />
            <div className={SCORE_CELLS}>{SCORES.map(([key]) => <Bar key={key} className="h-5 w-12" />)}</div>
            <Bar className="h-2.5 w-20 @3xl:col-start-7 @3xl:row-start-1" />
          </div>
          {canRun ? (
            <div className="col-start-2 row-start-1 flex justify-end gap-0.5 @3xl:col-start-8">
              {[0, 1].map((i) => <div key={i} className="grid size-9 place-items-center pointer-coarse:size-11"><Bar className="size-4" /></div>)}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  </LoadingArea>
);

/** A competitor's audit, the same while the list and then the audit are read; `full` on its own page, without the name and links. */
export const AuditSkeleton = ({ canRun, full = false }: { canRun: boolean; full?: boolean }) => (
  <LoadingArea label="Loading the audit" className="flex flex-col gap-6 px-6 py-6">
    <div className={cn("flex flex-wrap justify-between gap-4", full ? "items-center" : "items-start")}>
      {full ? <Line w="w-64" /> : <div><Line w="w-48" h="h-8" /><div className="mt-1"><Line w="w-64" /></div></div>}
      <div className="flex flex-wrap gap-2">{full ? null : <><Control className="h-8 w-24" w="w-14" /><Control className="h-8 w-24" w="w-14" /></>}{canRun ? <Control className="h-8 w-44" w="w-32" /> : null}</div>
    </div>
    <div className="flex flex-wrap gap-5 rounded-xl border border-border p-4">{[0, 1, 2, 3, 4].map((i) => <Line key={i} w="w-24" h="h-[18px]" />)}</div>
    <div className="rounded-xl border border-border p-4">
      <Line w="w-28" />
      <div className="mt-2"><Line w="w-full" /><Line w="w-2/3" /></div>
      <div className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-[9rem_1fr]">
        {Array.from({ length: 8 }, (_, i) => <div key={i} className="contents"><Line w="w-24" /><Line w={i % 2 ? "w-1/2" : "w-3/4"} /></div>)}
      </div>
    </div>
    <div className="rounded-xl border border-border p-4"><Line w="w-32" /><div className="mt-2 flex flex-col gap-1.5">{ROWS.map((r) => <Line key={r} w="w-3/4" />)}</div></div>
  </LoadingArea>
);

/** /competitors' loading state. The viewer's permissions aren't known yet and are taken as yes. */
export function CompetitorsLoading() {
  return (
    <div className="flex w-full flex-col gap-5">
      <Card className="overflow-clip"><CompetitorsSkeleton /></Card>
    </div>
  );
}
