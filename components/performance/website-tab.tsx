"use client";

import { useCallback } from "react";
import Link from "next/link";
import { DayBars } from "@/components/data/day-bars";
import { headlineMoney, money, Stat } from "@/components/data/shared";
import { SplitTable, type SplitRow } from "@/components/data/split-table";
import { request } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { ChooseInConnections } from "@/components/performance/choose-in-connections";
import { PageSection } from "@/components/ui/page-section";
import { brandApi, change, rangeQuery, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { cn } from "@/lib/utils";
import type { SiteAnalytics, SiteAnalyticsDto, SiteRow, SiteStep } from "@/shared";

const num = (n: number | null) => (n === null ? "—" : n.toLocaleString());
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
const STEP: Record<SiteStep, string> = { view_item: "Looked at a product", add_to_cart: "Added to cart", begin_checkout: "Started checkout", purchase: "Bought" };
const DEVICE: Record<string, string> = { mobile: "Phone", desktop: "Computer", tablet: "Tablet", "smart tv": "TV" };
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const span = (r: DateRange) => DAY.formatRange(new Date(`${r.from}T00:00:00Z`), new Date(`${r.to}T00:00:00Z`));

/**
 * The website's numbers from the brand's chosen Google Analytics property (GET google/analytics, read live, kept 15
 * minutes on the server). Nothing is read until someone who manages connections has chosen a property: a Google login
 * often sees other companies' too, so none is suggested as chosen.
 */
export function WebsiteTab({ workspaceId, brandId, range, canManage }: { workspaceId: string; brandId: string; range: DateRange; canManage: boolean }) {
  const base = brandApi(workspaceId, brandId);
  const { from, to } = range;
  const asked = `${from}:${to}`;
  const fetcher = useCallback(() => request<SiteAnalyticsDto>(`${base}/google/analytics?${rangeQuery(from, to)}`).then((d) => ({ ...d, asked })), [base, from, to, asked]);
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state, { failures: true });

  if (state.kind === "loading") return <ListSkeleton label="Loading website numbers" />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t see website numbers.</p>;
  if (state.kind === "error") {
    return (
      <PageSection id="website" title="Website" className="flex flex-col gap-4">
        <LoadError message={state.message} onRetry={reload} />
        {/* Also the way on when the login was disconnected or lost the website. */}
        {canManage ? <p className="text-sm text-muted-foreground">The website is chosen in <Link href="/connections?pick=GOOGLE" className="font-medium text-foreground underline underline-offset-2">Connections</Link>.</p> : null}
      </PageSection>
    );
  }
  const { property, report } = state.data;
  if (!property || !report) {
    return (
      <PageSection id="website" title="Website" description="Visits, where they came from, and what they bought, from Google Analytics.">
        <ChooseInConnections pick="GOOGLE" canManage={canManage}>No website chosen yet.</ChooseInConnections>
      </PageSection>
    );
  }
  // A new range keeps the last figures, dimmed, until its own arrive (as the ads tabs).
  const stale = state.data.asked !== asked;
  return (
    <div aria-busy={stale || undefined} className={cn("flex flex-col gap-4 transition-opacity", stale && "opacity-50")}>
      <WebsiteReport name={property.name} r={report} />
    </div>
  );
}

/** The report itself: pure given its numbers (exported for tests). Sales figures are null for people who can't see sales. */
export function WebsiteReport({ name, r }: { /** Only for people who manage connections. */ name: string | null; r: SiteAnalytics }) {
  const { totals: t, currency } = r;
  // No visits at all before: the property hadn't started counting, so there is nothing to compare with (as the ads tabs).
  const p = r.previous.sessions ? r.previous : null;
  const sales = t.revenue !== null;
  const columns = ["Visits", ...(sales ? ["Purchases", "Revenue"] : [])];
  const rows = (list: SiteRow[], label: (n: string) => string = (n) => n): SplitRow[] =>
    list.map((x) => ({ key: x.name, name: label(x.name), value: x.sessions, cells: [num(x.sessions), ...(sales ? [num(x.purchases), money(x.revenue, currency)] : [])] }));
  const unassigned = r.channels.find((c) => c.name === "Unassigned");
  const share = unassigned && t.sessions ? unassigned.sessions / t.sessions : 0;
  const first = r.steps?.[0].users ?? 0;

  return (
    <>
      <PageSection id="website" title="Website" description={name ? `${name}, from Google Analytics.` : "From Google Analytics."} className="flex flex-col gap-6">
        <p className="-mb-4 text-xs text-muted-foreground">{p ? `Compared with ${span(r.previousRange)}.` : `No visits were counted in ${span(r.previousRange)}, so there's no comparison.`}</p>
        <div className={cn("grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-muted/40 px-4 py-3 [overflow-wrap:anywhere] max-sm:[&_.text-2xl]:text-xl [&>*]:min-w-0", sales ? "sm:grid-cols-3 lg:grid-cols-5" : "sm:grid-cols-3")}>
          <Stat label="Visits" value={num(t.sessions)} before={p ? num(p.sessions) : undefined} delta={change(t.sessions, p?.sessions)} />
          <Stat label="Visitors" value={num(t.users)} before={p ? num(p.users) : undefined} delta={change(t.users, p?.users)} />
          <Stat label="Engaged visits" value={pct(t.engagementRate)} before={p ? pct(p.engagementRate) : undefined} />
          {sales ? (
            <>
              <Stat label="Purchases" value={num(t.purchases)} before={p ? num(p.purchases) : undefined} delta={change(t.purchases, p?.purchases)} />
              <Stat label="Revenue" value={headlineMoney(t.revenue, currency)} before={p ? headlineMoney(p.revenue, currency) : undefined} delta={change(t.revenue, p?.revenue)} />
            </>
          ) : null}
        </div>
        <DayBars days={r.days.map((d) => ({ day: d.day, value: d.sessions }))} what="visits" title="Visits per day" />
        {sales ? <DayBars days={r.days.map((d) => ({ day: d.day, value: d.revenue }))} what={currency} title={`Revenue per day (${currency})`} /> : null}
        <p className="text-xs text-muted-foreground">
          {r.timeZone ? `Days are in ${r.timeZone} time, and yesterday's numbers can still grow. ` : ""}An engaged visit lasted over 10 seconds, saw two pages or more, or ended in a key action.
          {sales ? " Google Analytics and Meta each claim the same sales in their own way, so never add their purchases together. The shop's own total is under Sales." : ""}
        </p>
      </PageSection>

      <PageSection id="website-channels" title="Where visits came from" className="flex flex-col gap-3">
        <SplitTable hideTitle title="Channels" nameHead="Channel" columns={columns} rows={rows(r.channels)} />
        {share >= 0.2 ? (
          <p className="text-sm">
            {Math.round(share * 100)}% of visits are &ldquo;Unassigned&rdquo;: Google couldn&apos;t tell where they came from. That usually means links in ads, emails or posts carry no campaign tags (UTM), or tags Google doesn&apos;t know.
          </p>
        ) : null}
      </PageSection>

      {r.steps ? (
        <PageSection id="website-steps" title="Steps to a purchase">
          <SplitTable
            hideTitle
            title="People at each step"
            note="People can skip a step (buying without the cart), so a later step can be larger."
            nameHead="Step"
            columns={["People", "Of those who looked"]}
            rows={r.steps.map((s) => ({ key: s.step, name: STEP[s.step], value: s.users, cells: [num(s.users), first ? pct(s.users / first) : "—"] }))}
          />
        </PageSection>
      ) : null}

      <PageSection id="website-pages" title="Landing pages" description="The first page of a visit, top 10.">
        <SplitTable hideTitle title="Landing pages" nameHead="Page" columns={columns} rows={rows(r.pages)} />
      </PageSection>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <PageSection id="website-devices" title="Devices">
          <SplitTable hideTitle title="Devices" nameHead="Device" columns={columns} rows={rows(r.devices, (n) => DEVICE[n] ?? n)} />
        </PageSection>
        <PageSection id="website-countries" title="Top countries">
          <SplitTable hideTitle title="Countries" nameHead="Country" columns={columns} rows={rows(r.countries)} />
        </PageSection>
      </div>
    </>
  );
}
