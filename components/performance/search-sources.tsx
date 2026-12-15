"use client";

import { useCallback, type ReactNode } from "react";
import { money } from "@/components/data/shared";
import { SplitTable } from "@/components/data/split-table";
import { ChooseInConnections } from "@/components/performance/choose-in-connections";
import { request } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { PageSection } from "@/components/ui/page-section";
import { brandApi, rangeQuery, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { cn } from "@/lib/utils";
import { BRANDED_MIN_CLICKS, BRANDED_SHARE, type BrandedRevenueDto, type BrandedRevenuePart, type SearchSourcesDto, type SearchSourceType } from "@/shared";

const NAME: Record<SearchSourceType, string> = { image: "Image search", webMultimodal: "Multimodal (Lens, Circle to Search)", video: "Video search", news: "News search", googleNews: "Google News", discover: "Discover" };
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Two cards from Search Console beside Google Analytics' numbers, read on their own so a failure there leaves the rest of the page alone. */
export function SearchSources({ workspaceId, brandId, range, canManage, seesSales }: { workspaceId: string; brandId: string; range: DateRange; canManage: boolean; /** Adds what the pages earned. */ seesSales: boolean }) {
  const { from, to } = range;
  const asked = `${from}:${to}`;
  const base = brandApi(workspaceId, brandId);
  const fetcher = useCallback(() => request<SearchSourcesDto>(`${base}/search/sources?${rangeQuery(from, to)}`).then((d) => ({ ...d, asked })), [base, from, to, asked]);
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state, { failures: true });

  if (state.kind === "forbidden") return null;
  if (state.kind !== "ready" || !state.data.hasSite) {
    return (
      <PageSection id="website-search" title="Google Search" description="Branded searches, and clicks from images, Lens, video and news, from Search Console.">
        {state.kind === "loading" ? <ListSkeleton label="Loading Search Console clicks" rows={2} /> : state.kind === "error" ? <LoadError message={state.message} onRetry={reload} /> : <ChooseInConnections pick="GOOGLE" canManage={canManage}>No Search Console site chosen yet.</ChooseInConnections>}
      </PageSection>
    );
  }
  const stale = state.data.asked !== asked;
  return (
    <div aria-busy={stale || undefined} className={cn("transition-opacity", stale && "opacity-50")}>
      <SearchSourceCards d={state.data} from={stale ? null : from} revenue={seesSales && state.data.branded ? <BrandedRevenue base={base} range={range} /> : null} />
    </div>
  );
}

/** The two cards: pure given their numbers (exported for tests). `from`: the first day asked for; null while another range loads. */
export function SearchSourceCards({ d, from, revenue }: { d: SearchSourcesDto; from: string | null; revenue?: ReactNode }) {
  const b = d.branded;
  const all = b ? b.branded + b.nonBranded : 0;
  const row = (key: string, name: string, clicks: number) => ({ key, name, value: clicks, cells: [clicks.toLocaleString(), `${Math.round((clicks / all) * 100)}%`] });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 @min-[62rem]/site:grid-cols-2">
      <PageSection id="website-branded" title="Branded traffic" description="Clicks from Google Search, from Search Console: people who searched for your brand, and everyone else.">
        <SplitTable
          hideTitle title="Branded traffic" nameHead="Traffic type" columns={["Clicks", "Share"]}
          rows={b ? [row("branded", "Branded", b.branded), row("non-branded", "Non-branded", b.nonBranded)] : []}
          empty="Google doesn't split the searches for these days. It does so from 21 Feb 2026, for sites with enough searches."
        />
        {b ? (
          <p className="mt-3 text-xs text-muted-foreground">
            {from !== null && b.from > from ? `Counted from ${DAY.format(new Date(`${b.from}T00:00:00Z`))}, the first day Google splits them. ` : ""}Google sorts the searches itself and can get a few wrong.
          </p>
        ) : null}
        {revenue}
      </PageSection>
      <PageSection id="website-search-sources" title="Additional traffic sources" description="Clicks from Google outside its ordinary search results, from Search Console.">
        <SplitTable hideTitle title="Additional traffic sources" nameHead="Source" columns={["Clicks"]} rows={d.sources.map((s) => ({ key: s.type, name: NAME[s.type], value: s.clicks, cells: [s.clicks.toLocaleString()] }))} empty="No clicks from other sources in these days." />
        <p className="mt-3 text-xs text-muted-foreground">Clicks in Google Search aren&apos;t the same as visits in Google Analytics, so don&apos;t add them to the visits above.</p>
      </PageSection>
    </div>
  );
}

const WHY: Record<"not-set-up" | "no-split" | "different-sites", string> = {
  "not-set-up": "Revenue needs both a Google Analytics website and a Search Console site.",
  "no-split": "Google doesn't split these pages' searches, so their revenue can't be sorted.",
  "different-sites": "The Google Analytics website and the Search Console site don't have the same pages, so their numbers can't be put together.",
};

/** What the visits earned, by who finds the page they landed on: read on its own, so the clicks above don't wait for it. */
function BrandedRevenue({ base, range }: { base: string; range: DateRange }) {
  const { from, to } = range;
  const asked = `${from}:${to}`;
  const fetcher = useCallback(() => request<BrandedRevenueDto>(`${base}/search/branded-revenue?${rangeQuery(from, to)}`).then((d) => ({ ...d, asked })), [base, from, to, asked]);
  const { state, reload } = useLoad(fetcher);
  if (state.kind === "forbidden") return null;
  return (
    <div className={cn("mt-5 transition-opacity", state.kind === "ready" && state.data.asked !== asked && "opacity-50")}>
      {state.kind === "loading" ? <ListSkeleton label="Loading revenue" rows={1} /> : state.kind === "error" ? <LoadError message={state.message} onRetry={reload} /> : <BrandedRevenueTable d={state.data} />}
    </div>
  );
}

/** Pure given its numbers (exported for tests). */
export function BrandedRevenueTable({ d }: { d: BrandedRevenueDto }) {
  if (!d.report) return <p className="text-sm text-muted-foreground">{WHY[d.why]}</p>;
  const r = d.report;
  const row = (key: string, name: string, p: BrandedRevenuePart) => ({ key, name, value: p.revenue, cells: [p.purchases.toLocaleString(), money(p.revenue, r.currency)] });
  const most = Math.round(BRANDED_SHARE * 100);
  return (
    <>
      <SplitTable
        title="Revenue from Google Search, by page" nameHead="Landed on" columns={["Purchases", "Revenue"]}
        rows={[row("branded", "Pages found by branded searches", r.branded), row("non-branded", "Pages found by other searches", r.nonBranded), row("unknown", "Can't tell", r.unknown)]}
      />
      <p className="mt-3 text-xs text-muted-foreground">
        Real sales from Google Analytics, {money(r.total.revenue, r.currency)} in all, nothing estimated. Google doesn&apos;t say which search led to a sale, so each page counts whole where at least {most}% of its clicks are of one kind. &ldquo;Can&apos;t tell&rdquo; is the rest: mixed pages, pages with under {BRANDED_MIN_CLICKS} clicks, and sales without a known page. Visits Analytics calls Unassigned aren&apos;t in here.
      </p>
    </>
  );
}
