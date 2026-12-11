"use client";

import { useCallback } from "react";
import { money, Stat } from "@/components/data/shared";
import { SplitTable } from "@/components/data/split-table";
import { request } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { PageSection } from "@/components/ui/page-section";
import { countryName } from "@/lib/country-name";
import { rangeQuery, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { roas } from "@/lib/performance-summary";
import { cn } from "@/lib/utils";
import type { AdsBreakdown, AdsBreakdownDto, AdsSlice, AdsStep } from "@/shared";

/** Under this many purchases a row's cost per purchase and ROAS swing on one sale, so they aren't shown. */
export const MIN_PURCHASES = 10;
const ROWS = 10;
const STEP: Record<AdsStep, string> = { link_click: "Clicked a link in the ad", landing_page_view: "Website opened", add_to_cart: "Added to cart", initiate_checkout: "Started checkout", purchase: "Bought" };
const PLATFORM: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network", messenger: "Messenger", threads: "Threads", whatsapp: "WhatsApp", unknown: "Not known" };

/** "instagram" + "instagram_reels" → "Instagram Reels"; a position Meta adds later still reads. */
export function placementName(platform: string, position: string): string {
  const p = PLATFORM[platform] ?? platform;
  const rest = position.replace(new RegExp(`^${platform}_`), "").replace(/^(an|biz)_/, "").replaceAll("_", " ").trim();
  return !rest || rest === "unknown" ? p : `${p} ${rest}`;
}

const COLUMNS = ["Spend", "Purchases", "Cost per purchase", "ROAS"];
function cells(s: AdsSlice, currency: string): string[] {
  const spend = Number(s.spend);
  const few = s.purchases < MIN_PURCHASES;
  return [money(spend, currency), s.purchases.toLocaleString(), few ? "Too few" : money(spend / s.purchases, currency), few || !spend ? "—" : roas(Number(s.purchaseValue) / spend)];
}

/**
 * Why the Meta ads did what they did: steps to a purchase, placement, age and gender, country. Read live from Meta
 * (GET ads/breakdown, kept 15 minutes on the server) apart from the stored daily figures above, so a Meta outage or an
 * expired login only empties these sections.
 */
export function AdsBreakdownSections({ base, range }: { base: string; range: DateRange }) {
  const { from, to } = range;
  const fetcher = useCallback(() => request<AdsBreakdownDto>(`${base}/ads/breakdown?${rangeQuery(from, to)}`), [base, from, to]);
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state, { failures: true });
  if (state.kind === "forbidden") return null;
  if (state.kind === "loading" || state.kind === "error") {
    return (
      <PageSection id="ads-why" title="Where the results came from">
        {state.kind === "loading" ? <ListSkeleton label="Asking Meta where the results came from" /> : <LoadError message={state.message} onRetry={reload} />}
      </PageSection>
    );
  }
  const b = state.data.breakdown;
  if (!b?.currency) return null; // no account, or no ads in these dates: the section above says so
  const stale = b.range.from !== from || b.range.to !== to;
  return (
    <div aria-busy={stale || undefined} className={cn("flex flex-col gap-4 transition-opacity", stale && "opacity-50")}>
      <AdsBreakdownReport b={b} currency={b.currency} />
    </div>
  );
}

/** Pure given its numbers (exported for tests). */
export function AdsBreakdownReport({ b, currency }: { b: AdsBreakdown; currency: string }) {
  const clicks = b.steps[0].count;
  const spent = <T extends AdsSlice>(list: T[]) => list.filter((x) => Number(x.spend) > 0);
  const placements = spent(b.placements);
  const countries = spent(b.countries);
  // Meta returns age and gender as one list; one table per gender on one shared order keeps ages comparable.
  const ages = [...new Set(b.people.map((p) => p.age))].filter((a) => a !== "Unknown").sort();
  const who = (age: string, gender: string) => b.people.find((p) => p.age === age && p.gender === gender);
  const shown = b.people.filter((p) => ages.includes(p.age) && (p.gender === "female" || p.gender === "male"));
  const top = Math.max(...shown.map((p) => Number(p.spend)), 0);
  const total = (list: AdsSlice[]) => list.reduce((n, p) => n + Number(p.spend), 0);
  const unknown = total(b.people) - total(shown);
  return (
    <>
      <PageSection id="ads-steps" title="From click to purchase" className="flex flex-col gap-4">
        {b.reach !== null ? (
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-muted/40 px-4 py-3 sm:grid-cols-3">
            <Stat label="People reached" value={b.reach.toLocaleString()} />
            <Stat label="Times each person saw an ad" value={b.frequency === null ? "—" : b.frequency.toFixed(1)} />
          </div>
        ) : null}
        <SplitTable
          hideTitle
          title="Steps"
          note="Counted as actions, not people: one person can add to cart twice. Meta can also count a purchase by someone who saw the ad without clicking."
          nameHead="Step"
          columns={["Times", "Of link clicks"]}
          rows={b.steps.map((s) => ({ key: s.step, name: STEP[s.step], value: s.count, cells: [s.count.toLocaleString(), clicks ? `${((s.count / clicks) * 100).toFixed(1)}%` : "—"] }))}
        />
      </PageSection>
      <PageSection id="ads-placements" title="Where the ads showed">
        <SplitTable
          title={placements.length > ROWS ? `Top ${ROWS} of ${placements.length} placements` : "Placements"}
          note={`By spend. Cost per purchase and ROAS need at least ${MIN_PURCHASES} purchases to mean something.`}
          nameHead="Placement"
          columns={COLUMNS}
          rows={placements.slice(0, ROWS).map((p) => ({ key: `${p.platform}/${p.position}`, name: placementName(p.platform, p.position), value: Number(p.spend), cells: cells(p, currency) }))}
        />
      </PageSection>
      <PageSection id="ads-people" title="Who saw and bought" description="Spend by age, women and men on the same scale.">
        <div className="flex flex-col gap-6">
          {(["female", "male"] as const).map((g) => (
            <SplitTable
              key={g}
              title={g === "female" ? "Women" : "Men"}
              nameHead="Age"
              columns={COLUMNS}
              scale={top}
              rows={ages.flatMap((a) => { const p = who(a, g); return p ? [{ key: a, name: a, value: Number(p.spend), cells: cells(p, currency) }] : []; })}
            />
          ))}
          {unknown >= 0.005 ? <p className="text-xs text-muted-foreground">Not shown: {money(unknown, currency)} spent on people whose age or gender Meta doesn&apos;t know.</p> : null}
        </div>
      </PageSection>
      {countries.length > 1 ? (
        <PageSection id="ads-countries" title="Countries">
          <SplitTable title={countries.length > ROWS ? `Top ${ROWS} of ${countries.length} countries` : "By country"} nameHead="Country" columns={COLUMNS}
            rows={countries.slice(0, ROWS).map((c) => ({ key: c.country, name: c.country === "unknown" ? "Not known" : countryName(c.country), value: Number(c.spend), cells: cells(c, currency) }))} />
        </PageSection>
      ) : countries.length === 1 && countries[0].country !== "unknown" ? (
        <p className="px-1 text-sm text-muted-foreground">All spend went to {countryName(countries[0].country)}.</p>
      ) : null}
    </>
  );
}
