import { Line } from "@/components/settings/settings-skeletons";
import { PageHeader } from "@/components/ui/page-header";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { navFor } from "@/lib/nav";
import { ROWS } from "@/components/ui/skeleton-rows";

export const DIGEST_PAGE = "mx-auto flex max-w-4xl flex-col gap-5";
export const DIGEST_CARD = "min-w-0 rounded-card border border-card-line bg-card px-5 py-4";
export const DIGEST_SECTIONS = "mt-3 grid gap-4 sm:grid-cols-2";

/** The route's: one week with one business. The page itself arrives with its digests. */
export function DigestLoading() {
  return (
    <div className={DIGEST_PAGE}>
      <PageHeader title={navFor("/digest").title} />
      <LoadingArea label="Loading your digests" className="flex flex-col gap-3">
        <Line w="w-44" h="h-7" />
        <div className={DIGEST_CARD}>
          <div className="flex h-6 items-center gap-2">
            <Bar className="w-32" />
            <Bar className="h-2.5 w-36" />
          </div>
          <div className={DIGEST_SECTIONS}>
            {[...ROWS, 3].map((i) => (
              <div key={i}>
                <div className="mb-1"><Line w="w-14" h="h-[18px]" /></div>
                <Line w="w-56" />
                <Line w="w-40" />
              </div>
            ))}
          </div>
        </div>
      </LoadingArea>
    </div>
  );
}
