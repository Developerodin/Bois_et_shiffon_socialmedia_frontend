"use client";

import { useSearchParams } from "next/navigation";
import { DateRangeBars } from "@/components/data/date-range";
import { CARD, ListBars, PlotBars, Strip, TableBars, TrendBars } from "@/components/data/report-bars";
import { ADS_AVERAGES_NOTE, COUNT_WORDS, TILE_ORDER } from "@/components/performance/ads-tiles";
import { Control, Line } from "@/components/settings/settings-skeletons";
import { ListSkeleton } from "@/components/settings/shared";
import { useFeatureOn } from "@/components/shell/features";
import { AnalyticsMetricGridSkeleton } from "@/components/social/analytics/analytics-metric-card";
import { ChannelLoading } from "@/components/social/analytics/analytics-skeletons";
import { BackButton } from "@/components/ui/back-button";
import { PageSection } from "@/components/ui/page-section";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { channelById } from "@/lib/analytics-channels";
import { adsViewsFor, groupsOf, isChannelView, VIEW_LABEL, viewOf, viewsFor, type ReportView } from "@/lib/report-views";
import { cn } from "@/lib/utils";
import { AD_WORDS } from "@/shared";

/**
 * What Growth reports, the Performance report and a page's history show while they load: per view, its real cards and
 * known words, with grey bars where its data goes. The route (loading.tsx), the page's data-sources read and the view's
 * own load draw the same one, so nothing moves between them.
 */

/** The words known before the data, shared by each view and its skeleton. */
export const SIDES = [{ value: "reports", label: "Reports" }, { value: "analytics", label: "Analytics" }] as const;
export const REPORTS = { seo: { id: "seo", title: "SEO health" }, geo: { id: "geo", title: "AI visibility (GEO)" } };
export const SEARCH_WORDS = { clicks: "Clicks", impressions: "Impressions", ctr: "Click-through rate", position: "Average position" };
export const SEARCH_LISTS = { queries: { title: "Top queries", name: "Query" }, pages: { title: "Top pages", name: "Page" } };
export const searchHead = (list: keyof typeof SEARCH_LISTS) => [SEARCH_LISTS[list].name, "Clicks", "Impressions", "CTR", "Position"];
export const AI = { id: "ai", title: "Generative AI in Google", description: "How the site does in Google's AI Overviews and AI Mode, from Search Console. ChatGPT and the Gemini app aren't in these numbers." };
export const AI_WORDS = { clicks: "Clicks from AI results", impressions: "Times shown in AI results", ctr: "Click-through rate", share: "Share of all Google Search clicks" };
export const AI_PAGES = { id: "ai-pages", title: "Pages shown in AI results", description: "Most shown first, up to 25. Google doesn't say which searches led to them." };
export const AI_COLUMNS = ["Impressions", "Clicks", "CTR"];
export const BUSINESS = { id: "business-profile", title: "Business Profile", description: "Calls, directions, website clicks and views of the Google Business Profile, from Google." };
export const BUSINESS_WORDS = { calls: "Calls", directions: "Direction requests", websiteClicks: "Website clicks", searchViews: "Views on Search", mapsViews: "Views on Maps" };
export const NEW_REVIEWS = { id: "business-new-reviews", title: "New reviews per day, last 28 days" };
export const SITE_WORDS = { sessions: "Visits", users: "Visitors", newUsers: "New visitors", engagementRate: "Engaged visits" };
export const SITE_SALES = { purchases: "Purchases", revenue: "Revenue" };
export const SITE_CHANNELS = { id: "website-channels", title: "Where visits came from" };
export const BRANDED = { id: "website-branded", title: "Branded traffic", description: "Clicks from Google Search, from Search Console: people who searched for your brand, and everyone else." };
export const SOURCES = { id: "website-search-sources", title: "Additional traffic sources", description: "Clicks from Google outside its ordinary search results, from Search Console." };
export const SOURCES_GRID = "grid grid-cols-[minmax(0,1fr)] gap-4 @min-[62rem]/site:grid-cols-2";
export const URL_SECTIONS = {
  search: { id: "url-search", title: "Search", description: "Google's days (Pacific time), all spellings of this address together." },
  alerts: { id: "url-alerts", title: "Search traffic alerts", description: "Times this page lost clicks or position in Google in the last year." },
  findings: { id: "url-findings", title: "Findings", description: "Audit findings that listed this page in the last year." },
};

/** About how tall the small line above each view's figures is, by the width it has, so they hardly move when it comes. */
const LINE = {
  website: "h-8 @min-[30rem]:h-4",
  search: "h-21 @min-[30rem]:h-13 @min-[52rem]:h-8",
  ads: "h-36 @min-[30rem]:h-13 @min-[70rem]:h-8",
};
const Above = ({ view }: { view: keyof typeof LINE }) => <div className={cn("px-1", LINE[view])}><Line w="w-full max-w-md" h="h-4" /></div>;

const named = (words: Record<string, string>) => Object.values(words).map((label) => ({ label }));

function ReportsSkeleton() {
  return (
    <LoadingArea label="Loading reports" className="grid items-start gap-4 xl:grid-cols-2">
      {Object.values(REPORTS).map((r) => (
        <PageSection key={r.id} {...r} className="flex flex-col gap-4" description={<Line w="w-44" h="h-8" />} actions={<Control className="h-8 w-36" w="w-24" />}>
          <div>{["w-full", "w-full", "w-full", "w-2/3"].map((w, i) => <Line key={i} w={w} h="h-[23px]" />)}</div>
          <div className="grid grid-cols-3 gap-x-6 gap-y-3 rounded-xl bg-muted/40 px-4 py-3">
            {[0, 1, 2].map((i) => <div key={i}><Line w="w-8" h="h-7" /><Line w="w-20" h="h-4" /></div>)}
          </div>
          <div className="divide-y divide-border">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col gap-1 py-3 pl-7">
                <Bar className="h-[22px] w-16" />
                <Line w="w-64" />
                <Line w="w-full" h="h-10" />
              </div>
            ))}
          </div>
        </PageSection>
      ))}
    </LoadingArea>
  );
}

/** The Search view's numbers. `above`: also the line over them (the site, its last sync), known once the sources are read. */
export function SearchSkeleton({ above = false }: { above?: boolean }) {
  return (
    <LoadingArea label="Loading search numbers" className="@container flex flex-col gap-4">
      {above ? <Above view="search" /> : null}
      <AnalyticsMetricGridSkeleton fit figures={named(SEARCH_WORDS)} />
      <div className={CARD}><TrendBars figures={Object.values(SEARCH_WORDS)} byDay /></div>
      {(["queries", "pages"] as const).map((list) => (
        <PageSection key={list} id={`search-${list}`} title={SEARCH_LISTS[list].title} description={<Line w="w-96" h="h-[21px]" />}>
          <TableBars head={searchHead(list)} share />
        </PageSection>
      ))}
    </LoadingArea>
  );
}

function AiSkeleton() {
  return (
    <LoadingArea label="Loading AI results" className="flex flex-col gap-4">
      <PageSection quiet {...AI} />
      <AnalyticsMetricGridSkeleton fit figures={named(AI_WORDS)} />
      <div className={CARD}><TrendBars figures={[SEARCH_WORDS.clicks, SEARCH_WORDS.impressions, SEARCH_WORDS.ctr]} byDay /></div>
      <PageSection {...AI_PAGES}><TableBars head={["Page", ...AI_COLUMNS]} share /></PageSection>
    </LoadingArea>
  );
}

function BusinessSkeleton() {
  return (
    <LoadingArea label="Loading Business Profile numbers" className="@container flex flex-col gap-4">
      <PageSection quiet {...BUSINESS} />
      <AnalyticsMetricGridSkeleton fit figures={named(BUSINESS_WORDS)} />
      <div className={CARD}><TrendBars figures={Object.values(BUSINESS_WORDS)} byDay /></div>
      <PageSection {...NEW_REVIEWS}><PlotBars className="h-48" /></PageSection>
    </LoadingArea>
  );
}

function WebsiteSkeleton({ sales }: { sales: boolean }) {
  const sold = sales ? Object.values(SITE_SALES) : [];
  return (
    <LoadingArea label="Loading website numbers" className="@container flex flex-col gap-4">
      <Above view="website" />
      <AnalyticsMetricGridSkeleton fit figures={named({ ...SITE_WORDS, ...(sales ? SITE_SALES : {}) })} />
      <div className={CARD}>
        <TrendBars figures={[SITE_WORDS.sessions, ...sold]} byDay />
        <div><Line w="w-full" h="h-4" /><Line w="w-2/3" h="h-4" /></div>
      </div>
      <PageSection {...SITE_CHANNELS}>
        <div className="flex flex-col gap-6 @min-[44rem]:flex-row @min-[44rem]:items-center @min-[44rem]:gap-8">
          <div className="flex shrink-0 flex-col gap-4 @min-[44rem]:w-72">
            <Bar className="mx-auto size-40 rounded-full" />
            <div>{[0, 1, 2, 3, 4].map((i) => <Line key={i} w="w-full" h="h-7" />)}</div>
          </div>
          <div className="min-w-0 flex-1"><TableBars head={["Channel", SITE_WORDS.sessions, ...sold]} rows={6} share /></div>
        </div>
      </PageSection>
    </LoadingArea>
  );
}

/** Search Console's two cards on the Website view, which have a read of their own. */
export function SearchSourcesSkeleton() {
  return (
    <LoadingArea label="Loading Search Console clicks" className={SOURCES_GRID}>
      <PageSection {...BRANDED}><TableBars head={["Traffic type", "Clicks", "Share"]} rows={2} share /></PageSection>
      <PageSection {...SOURCES}><TableBars head={["Source", "Clicks"]} rows={3} share /></PageSection>
    </LoadingArea>
  );
}

/** Each paired chart's height in the tab's order (ads-pair-charts.tsx, with day-stack.tsx's plots and keys). */
const PAIRS = { "google-ads": ["h-[246px]", "h-[458px]", "h-[322px]", "h-[322px]"], ads: ["h-[338px]", "h-[298px]", "h-[246px]"] };

function AdsSkeleton({ view }: { view: keyof typeof PAIRS }) {
  const tiles = TILE_ORDER[view === "ads" ? "META" : "GOOGLE"].map((k) => ({ label: k === "campaigns" || k === "active" ? COUNT_WORDS[k] : AD_WORDS[k] }));
  return (
    <LoadingArea label="Loading ad results" className="@container flex flex-col gap-4">
      <Above view="ads" />
      <AnalyticsMetricGridSkeleton fit figures={tiles} />
      <p className="-mt-1 px-1 text-xs text-muted-foreground">{ADS_AVERAGES_NOTE}</p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 @min-[48rem]:grid-cols-2">
        {PAIRS[view].map((h, i) => (
          <div key={i} className={cn(CARD, "gap-3", view === "ads" && i === 0 && "@min-[48rem]:col-span-2")}>
            <Line w="w-48" h="h-4" />
            <PlotBars className={h} />
          </div>
        ))}
      </div>
      <div className={cn(CARD, "gap-3")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-medium leading-tight">Days</h2>
          <div className="flex flex-wrap items-center gap-2"><Control className="h-8 w-44" w="w-28" /><Control className="h-8 w-40" w="w-24" /></div>
        </div>
        <Line w="w-72" h="h-4" />
        {/* The table scrolls in a box this tall, which the 28 days it opens on fill. */}
        <div className="h-[28rem] overflow-hidden"><TableBars head={Array<string>(7).fill("")} rows={12} /></div>
      </div>
      <PageSection id="ads-campaigns" title="Campaigns" className="pt-2" actions={<Control className="h-7 w-28" w="w-20" />}>
        <TableBars head={Array<string>(7).fill("")} />
      </PageSection>
    </LoadingArea>
  );
}

/** One data view's skeleton. `sales`: the Website view has its two sales figures. A channel's is ChannelSkeleton. */
export function ReportSkeleton({ view, sales = true }: { view: ReportView; sales?: boolean }) {
  switch (view) {
    case "reports": return <ReportsSkeleton />;
    case "website": return <WebsiteSkeleton sales={sales} />;
    case "search": return <SearchSkeleton above />;
    case "ai": return <AiSkeleton />;
    case "business-profile": return <BusinessSkeleton />;
    case "google-ads":
    case "ads": return <AdsSkeleton view={view} />;
    // Posts and Sales are hidden (HIDDEN_VIEWS): no shape of their own until they are shown again.
    default: return <ListSkeleton label={`Loading ${VIEW_LABEL[view].toLowerCase()}`} />;
  }
}

/** A page's history (/performance/url): its sections, under the frame that is already there. */
export function UrlHistorySkeleton() {
  return (
    <LoadingArea label="Loading the page's history" className="flex flex-col gap-6">
      <PageSection {...URL_SECTIONS.search}>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-muted/40 px-4 py-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <div key={i}><Line w="w-16" h="h-8" /><Line w="w-20" h="h-4" /><Line w="w-16" h="h-[18px]" /></div>)}
          </div>
          <Line w="w-12" h="h-6" />
          <TableBars head={searchHead("queries")} />
        </div>
      </PageSection>
      <PageSection {...URL_SECTIONS.alerts}><ListBars rows={1} /></PageSection>
      <PageSection {...URL_SECTIONS.findings}><ListBars /></PageSection>
    </LoadingArea>
  );
}
/** The place of its Open page link and date range. */
export const UrlActionBars = () => <div className="flex flex-wrap items-center gap-3"><Line w="w-20" /><DateRangeBars /></div>;

/** /performance/url's loading state. */
export function UrlHistoryLoading() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <BackButton href="/performance?tab=search" label="Back to search" />
        <h1 className="font-display text-xl font-medium">Page history</h1>
        <UrlActionBars />
      </div>
      <UrlHistorySkeleton />
    </div>
  );
}

/**
 * /performance's and /ads' loading state, as PerformanceTabs lays them out. loading.tsx is given no search params, so the
 * view is read here. The viewer's permissions aren't known yet and are taken as yes: without one, the page opens on the
 * views there are.
 */
export function ReportLoading({ page }: { page: "growth" | "ads" }) {
  const has = { data: useFeatureOn("data"), sales: useFeatureOn("sales"), reviews: useFeatureOn("reviews") };
  const asked = viewOf(useSearchParams());
  const views = page === "ads" ? adsViewsFor({ ads: true }) : viewsFor(has);
  const active = views.find((v) => v === asked) ?? views[0];
  if (views.length === 1) return <div className="mx-auto max-w-6xl"><ReportSkeleton view={active} /></div>;
  const groups = groupsOf(views);
  const group = groups.find((g) => g.views.includes(active));
  return (
    <div className="flex flex-col gap-4">
      <div className="@container flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <Strip words={page === "ads" ? views.map((v) => VIEW_LABEL[v]) : SIDES.map((s) => s.label)} />
          {active === "reports" ? null : (
            <div className="flex w-full min-w-0 @min-[42rem]:w-auto @min-[42rem]:flex-1 @min-[42rem]:justify-end">
              {isChannelView(active) ? <Strip size="sm" words={["7 days", "14 days", "28 days"]} /> : <DateRangeBars className="@min-[42rem]:justify-end" />}
            </div>
          )}
        </div>
        {group ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <Strip words={groups.map((g) => g.label)} />
            {group.views.length > 1 ? <Strip size="sm" words={group.views.map((v) => VIEW_LABEL[v])} /> : null}
          </div>
        ) : null}
      </div>
      {isChannelView(active) ? <div className="@container"><ChannelLoading channel={channelById(active)!} /></div> : <ReportSkeleton view={active} sales={has.sales} />}
    </div>
  );
}
