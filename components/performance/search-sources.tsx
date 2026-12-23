"use client";

import { useCallback, type ReactNode } from "react";
import { money } from "@/components/data/shared";
import { TableBars } from "@/components/data/report-bars";
import { SplitTable } from "@/components/data/split-table";
import { ChooseInConnections } from "@/components/performance/choose-in-connections";
import { BRANDED, SearchSourcesSkeleton, SOURCES, SOURCES_GRID } from "@/components/performance/performance-skeletons";
import { request } from "@/components/settings/api";
import { LoadError, useLoad } from "@/components/settings/shared";
import { PageSection } from "@/components/ui/page-section";
import { LoadingArea, useReveal } from "@/components/ui/skeleton";
import { brandApi, rangeQuery, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { cn } from "@/lib/utils";
import { type BrandedRevenueDto, type BrandedRevenuePart, type SearchSourcesDto, type SearchSourceType } from "@/shared";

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
  const reveal = useReveal(state.kind === "loading");

  if (state.kind === "forbidden") return null;
  if (state.kind === "loading") return <SearchSourcesSkeleton />;
  if (state.kind !== "ready" || !state.data.hasSite) {
    return (
      <PageSection id="website-search" title="Google Search" description="Branded searches, and clicks from images, Lens, video and news, from Search Console.">
        {state.kind === "error" ? <LoadError message={state.message} onRetry={reload} problem={{ cause: state.cause, canManage, pick: "GOOGLE" }} /> : <ChooseInConnections pick="GOOGLE" canManage={canManage}>No Search Console site chosen yet.</ChooseInConnections>}
      </PageSection>
    );
  }
  const stale = state.data.asked !== asked;
  return (
    <div aria-busy={stale || undefined} className={cn("transition-opacity", stale && "opacity-50", reveal)}>
      <SearchSourceCards d={state.data} from={stale ? null : from} revenue={seesSales && state.data.branded ? <BrandedRevenue base={base} range={range} canManage={canManage} /> : null} />
    </div>
  );
}

/** The two cards: pure given their numbers (exported for tests). `from`: the first day asked for; null while another range loads. */
export function SearchSourceCards({ d, from, revenue }: { d: SearchSourcesDto; from: string | null; revenue?: ReactNode }) {
  const b = d.branded;
  const all = b ? b.branded + b.nonBranded : 0;
  // `to` before the first day asked: Google has finished none of them.
  const waiting = !!d.to && from !== null && d.to < from ? "Google hasn't finished counting these days yet: it is 2 to 3 days late." : null;
  const until = d.to && !waiting ? `Counted up to ${DAY.format(new Date(`${d.to}T00:00:00Z`))}. Google takes 2 to 3 days to finish counting a day. ` : "";
  const row = (key: string, name: string, clicks: number) => ({ key, name, value: clicks, cells: [clicks.toLocaleString(), `${Math.round((clicks / all) * 100)}%`] });
  return (
    <div className={SOURCES_GRID}>
      <PageSection {...BRANDED}>
        <SplitTable
          hideTitle title="Branded traffic" nameHead="Traffic type" columns={["Clicks", "Share"]}
          rows={b ? [row("branded", "Branded", b.branded), row("non-branded", "Non-branded", b.nonBranded)] : []}
          empty={waiting ?? "Google doesn't split the searches for these days. It does so from 21 Feb 2026, for sites with enough searches."}
        />
        {b ? (
          <p className="mt-3 text-xs text-muted-foreground">
            {from !== null && b.from > from ? `Counted from ${DAY.format(new Date(`${b.from}T00:00:00Z`))}, the first day Google splits them. ` : ""}{until}Google sorts the searches itself and can get a few wrong.
          </p>
        ) : null}
        {revenue}
      </PageSection>
      <PageSection {...SOURCES}>
        <SplitTable hideTitle title="Additional traffic sources" nameHead="Source" columns={["Clicks"]} rows={d.sources.map((s) => ({ key: s.type, name: NAME[s.type], value: s.clicks, cells: [s.clicks.toLocaleString()] }))} empty={waiting ?? "No clicks from other sources in these days."} />
        {d.from || until ? <p className="mt-3 text-xs text-muted-foreground">{d.from ? `Counted from ${DAY.format(new Date(`${d.from}T00:00:00Z`))}. Google has nothing older. ` : ""}{until}</p> : null}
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
function BrandedRevenue({ base, range, canManage }: { base: string; range: DateRange; canManage: boolean }) {
  const { from, to } = range;
  const asked = `${from}:${to}`;
  const fetcher = useCallback(() => request<BrandedRevenueDto>(`${base}/search/branded-revenue?${rangeQuery(from, to)}`).then((d) => ({ ...d, asked })), [base, from, to, asked]);
  const { state, reload } = useLoad(fetcher);
  const reveal = useReveal(state.kind === "loading");
  if (state.kind === "forbidden") return null;
  return (
    <div className={cn("mt-5 transition-opacity", state.kind === "ready" && state.data.asked !== asked && "opacity-50", reveal)}>
      {state.kind === "loading" ? <LoadingArea label="Loading revenue"><TableBars head={["Landed on", "Purchases", "Revenue"]} rows={3} share /></LoadingArea> : state.kind === "error" ? <LoadError message={state.message} onRetry={reload} problem={{ cause: state.cause, canManage, pick: "GOOGLE" }} /> : <BrandedRevenueTable d={state.data} />}
    </div>
  );
}

/** Pure given its numbers (exported for tests). */
export function BrandedRevenueTable({ d }: { d: BrandedRevenueDto }) {
  if (!d.report) return <p className="text-sm text-muted-foreground">{WHY[d.why]}</p>;
  const r = d.report;
  const row = (key: string, name: string, p: BrandedRevenuePart) => ({ key, name, value: p.revenue, cells: [p.purchases.toLocaleString(), money(p.revenue, r.currency)] });
  return (
    <SplitTable
      title="Revenue from Google Search, by page" nameHead="Landed on" columns={["Purchases", "Revenue"]}
      rows={[row("branded", "Pages found by branded searches", r.branded), row("non-branded", "Pages found by other searches", r.nonBranded), row("unknown", "Can't tell", r.unknown)]}
    />
  );
}
