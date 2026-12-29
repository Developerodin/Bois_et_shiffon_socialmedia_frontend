import { Line } from "@/components/settings/settings-skeletons";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingArea } from "@/components/ui/skeleton";
import { navFor } from "@/lib/nav";
import { ROWS } from "@/components/ui/skeleton-rows";
import { cn } from "@/lib/utils";
import { NEEDS_ATTENTION } from "@/shared";

/** The layout follows the room the page has (@container/digest), not the window: the sidebar and the docked assistant take some. */
export const DIGEST_PAGE = "@container/digest flex min-w-0 flex-col gap-5";
export const DIGEST_LINE = "Last week for each business you work on. A new one arrives every Monday.";
export const DIGEST_CARD = "min-w-0 overflow-hidden rounded-card border border-card-line bg-card";
const INSET = "px-4 @min-[40rem]/digest:px-5";
/** Name left, dates right; the dates go under a long name. */
export const DIGEST_TOP = cn("flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 pt-4", INSET);
/** Two figures a row, then all of them on one (five with both ad platforms). */
export const digestFigures = (count: number) => cn("grid grid-cols-2 gap-5 py-4", count > 4 ? "@min-[64rem]/digest:grid-cols-5" : "@min-[56rem]/digest:grid-cols-4", INSET);
export const DIGEST_HEADING = cn("border-t border-border pt-3.5 pb-1", INSET);
/** One matter a line; two columns on a very wide page, the last of an odd number across both. */
export const DIGEST_MATTERS = "grid grid-cols-[minmax(0,1fr)] @min-[80rem]/digest:grid-cols-2";
export const DIGEST_MATTER = cn(
  "flex items-start gap-4 border-t border-border py-3 first:border-t-0 @min-[40rem]/digest:items-center",
  "@min-[80rem]/digest:nth-2:border-t-0 @min-[80rem]/digest:odd:border-r @min-[80rem]/digest:last:odd:col-span-2 @min-[80rem]/digest:last:odd:border-r-0",
  INSET,
);
/** The words, then the link: under them on a narrow page, at the right end of the line otherwise. */
export const DIGEST_MATTER_BODY = "flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1 @min-[40rem]/digest:flex-row @min-[40rem]/digest:items-center";
export const DIGEST_NOTES = cn("border-t border-border pt-3 pb-4 text-meta text-muted-foreground", INSET);

/** The route's: one business's open week. The page itself arrives with its digests. */
export function DigestLoading() {
  return (
    <div className={DIGEST_PAGE}>
      <PageHeader title={navFor("/digest").title} show>{DIGEST_LINE}</PageHeader>
      <LoadingArea label="Loading your digests">
        <div className={DIGEST_CARD}>
          <div className={DIGEST_TOP}>
            <Line w="w-40" h="h-[22px]" />
            <Line w="w-28" h="h-[18px]" />
          </div>
          <div className={digestFigures(4)}>
            {[...ROWS, 3].map((i) => (
              <div key={i}>
                <Line w="w-24" h="h-[18px]" />
                <Line w="w-20" h="h-8" />
                <Line w="w-36" h="h-[18px]" />
              </div>
            ))}
          </div>
          <p className={cn(DIGEST_HEADING, "text-section text-muted-foreground")}>{NEEDS_ATTENTION}</p>
          <div className={DIGEST_MATTERS}>
            {[...ROWS, 3].map((i) => (
              <div key={i} className={DIGEST_MATTER}>
                <div className={DIGEST_MATTER_BODY}>
                  <div className="min-w-0 flex-1">
                    <Line w="w-56" h="h-5" />
                    <Line w="w-72" h="h-5" />
                  </div>
                  <Line w="w-20" h="h-5" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </LoadingArea>
    </div>
  );
}
