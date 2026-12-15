"use client";

import { useCallback } from "react";
import { SplitTable } from "@/components/data/split-table";
import { ChooseInConnections } from "@/components/performance/choose-in-connections";
import { request } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { PageSection } from "@/components/ui/page-section";
import { brandApi, rangeQuery, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { cn } from "@/lib/utils";
import type { SearchSourcesDto, SearchSourceType } from "@/shared";

const NAME: Record<SearchSourceType, string> = { image: "Image search", webMultimodal: "Multimodal (Lens, Circle to Search)", video: "Video search", news: "News search", googleNews: "Google News", discover: "Discover" };
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Two cards from Search Console beside Google Analytics' numbers, read on their own so a failure there leaves the rest of the page alone. */
export function SearchSources({ workspaceId, brandId, range, canManage }: { workspaceId: string; brandId: string; range: DateRange; canManage: boolean }) {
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
      <SearchSourceCards d={state.data} from={stale ? null : from} />
    </div>
  );
}

/** The two cards: pure given their numbers (exported for tests). `from`: the first day asked for; null while another range loads. */
export function SearchSourceCards({ d, from }: { d: SearchSourcesDto; from: string | null }) {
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
      </PageSection>
      <PageSection id="website-search-sources" title="Additional traffic sources" description="Clicks from Google outside its ordinary search results, from Search Console.">
        <SplitTable hideTitle title="Additional traffic sources" nameHead="Source" columns={["Clicks"]} rows={d.sources.map((s) => ({ key: s.type, name: NAME[s.type], value: s.clicks, cells: [s.clicks.toLocaleString()] }))} empty="No clicks from other sources in these days." />
        <p className="mt-3 text-xs text-muted-foreground">Clicks in Google Search aren&apos;t the same as visits in Google Analytics, so don&apos;t add them to the visits above.</p>
      </PageSection>
    </div>
  );
}
