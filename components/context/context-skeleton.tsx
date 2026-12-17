import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge, Control, Line } from "@/components/settings/settings-skeletons";
import { PageHeader } from "@/components/ui/page-header";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ROWS } from "@/components/ui/skeleton-rows";

/** What Business context shows while it loads, for the route and the board alike. */

/** Two cards once the page's column has room (it is narrower than the window beside the docked assistant), else stacked. */
export const COLUMNS = "grid grid-cols-[minmax(0,1fr)] items-start gap-6 @2xl:grid-cols-[18rem_minmax(0,1fr)]";
export const STATUS_ROW = "flex flex-wrap items-center justify-between gap-3 rounded-card border border-card-line bg-card px-6 py-3";
export const SIDE_CARD = "flex flex-col gap-5 rounded-card border border-card-line bg-card p-5 sm:p-6";
export const DOC_CARD = "flex min-w-0 flex-col gap-5 rounded-card border border-card-line bg-card p-5 sm:p-6 lg:p-8";
export const DOC_HEADER = "flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5";
/** Side by side while the card is stacked over the document, so the block stays short; one per line beside it. */
export const NAMES = "flex flex-wrap gap-x-4 gap-y-2 text-sm @2xl:flex-col";

export const ContextHeader = () => (
  <PageHeader show title="Business context">
    Agents work from the latest version of each document. Fix anything
    Research got wrong; agents use your edit on their next run.
  </PageHeader>
);

/** The competitors' place in the left card: its heading and link are there before the names. */
export function CompetitorFrame({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="context-competitors-h" className="flex flex-col gap-3 border-t border-border pt-5">
      <h3 id="context-competitors-h" className="text-section">Competitor research</h3>
      {children}
      <Link
        href="/competitors"
        className="inline-flex w-fit items-center gap-2 rounded py-1 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
      >
        Manage competitors <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </section>
  );
}

export const NameBars = () => ROWS.map((i) => <Line key={i} w={i % 2 ? "w-32" : "w-24"} />);

/** Under the header. `run`, `competitors`: what the viewer may see here; the route takes both as yes. */
export function ContextLoading({ run = true, competitors = true }: { run?: boolean; competitors?: boolean }) {
  return (
    <LoadingArea label="Loading business context" className="flex flex-col gap-6">
      <div className={STATUS_ROW}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Line w="w-36" />
          <Line w="w-24" h="h-4" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {run ? <Control className="h-8 w-40" w="w-28" /> : null}
          <Control className="h-8 w-32" w="w-20" />
        </div>
      </div>
      <div className="@container">
        <div className={COLUMNS}>
          <div className={SIDE_CARD}>
            <div>
              <p className="text-card-title"><Bar className="inline-block h-4 w-32" /></p>
              <Line w="w-28" h="h-[26px]" />
            </div>
            <div className="flex flex-col gap-1.5 @2xl:hidden">
              <p className="text-section">Source documents</p>
              <Control className="h-10 justify-start" w="w-40" />
            </div>
            <div className="hidden flex-col gap-2 @2xl:flex">
              <p className="text-section">Source documents</p>
              <div className="-mx-3 flex flex-col gap-1">
                {[...ROWS, 3, 4].map((i) => (
                  <div key={i} className="flex min-h-14 items-center gap-3 px-3 py-2">
                    <Bar className="size-4" />
                    <div className="min-w-0 flex-1"><Line w={i % 2 ? "w-20" : "w-28"} /></div>
                    <Badge w="w-14" />
                  </div>
                ))}
              </div>
            </div>
            {competitors ? (
              <div inert>
                <CompetitorFrame><div className={NAMES}><NameBars /></div></CompetitorFrame>
              </div>
            ) : null}
          </div>
          <div className={DOC_CARD}>
            <div className={DOC_HEADER}>
              <div className="flex flex-col gap-2">
                <Line w="w-48" h="h-[26px]" />
                <div className="flex items-center gap-3">
                  <Badge w="w-14" />
                  <Bar className="w-40" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Control className="h-11 w-20" w="w-8" />
                <Control className="h-11 w-36" w="w-20" />
              </div>
            </div>
            <div>
              {["w-full", "w-11/12", "w-full", "w-2/3", "w-full", "w-5/6", "w-full", "w-1/2"].map((w, i) => (
                <div key={i} className={cn(i % 4 === 0 && i > 0 && "mt-4")}><Line w={w} h="h-7" /></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </LoadingArea>
  );
}

/** The route's: the header, then the same. */
export const ContextRouteLoading = () => (
  <div className="mx-auto flex max-w-6xl flex-col gap-6">
    <ContextHeader />
    <ContextLoading />
  </div>
);
