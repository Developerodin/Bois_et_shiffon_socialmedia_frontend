"use client";

import { useState } from "react";
import { money } from "@/components/data/shared";
import { campaignFix, campaignQuery, type CampaignRef } from "@/components/performance/ads-days";
import { CampaignSection } from "@/components/performance/campaign-section";
import { ListSkeleton } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { rangeQuery, type DateRange } from "@/lib/data-api";
import type { AdCreative, AdsCreativesDto } from "@/shared";

const NONE: AdsCreativesDto = { creatives: null };
/** Ads shown before "Show all". */
const FEW = 4;
const FORMAT: Record<NonNullable<AdCreative["format"]>, string> = { image: "Picture", video: "Video", carousel: "Carousel", catalogue: "Catalogue", flexible: "Several versions" };

/** A Meta campaign's ads, what people see and what each one did, read live when the panel opens and on a new range. */
export function CampaignCreatives({ base, campaign, range, canManage }: { base: string; campaign: CampaignRef; range: DateRange; canManage: boolean }) {
  return (
    <CampaignSection<AdsCreativesDto>
      id="campaign-creatives"
      title="Ads"
      url={`${base}/ads/creatives?${rangeQuery(range.from, range.to)}&${campaignQuery(campaign)}`}
      notFound={NONE}
      fix={campaignFix(campaign, canManage)}
      skeleton={<ListSkeleton label="Loading the campaign's ads" rows={2} rowClass="h-48" />}
      reason={(d) => (!d.creatives ? "This campaign's ads can't be read for these dates." : d.creatives.ads.length ? null : "Meta lists no ads for these dates. Ads deleted there can be missing.")}
    >
      {(d) => <AdCards c={d.creatives!} />}
    </CampaignSection>
  );
}

/** Pure given its numbers (exported for tests). */
export function AdCards({ c }: { c: NonNullable<AdsCreativesDto["creatives"]> }) {
  const [all, setAll] = useState(false);
  const currency = c.currency ?? "EUR";
  return (
    <div className="flex flex-col items-start gap-3">
      <ul className="grid w-full grid-cols-[minmax(0,1fr)] gap-3 @min-[26rem]:grid-cols-2 @min-[48rem]:grid-cols-3">
        {(all ? c.ads : c.ads.slice(0, FEW)).map((ad) => <AdCard key={ad.adId} ad={ad} currency={currency} alone={c.whole && c.ads.length + c.more === 1} gone={c.looks && ad.on === null} />)}
      </ul>
      {c.ads.length > FEW ? <Button size="sm" variant="outline" aria-expanded={all} onClick={() => setAll((a) => !a)}>{all ? "Show fewer" : `Show all ${c.ads.length}`}</Button> : null}
      <p className="text-xs text-muted-foreground">
        {c.ads.length > 1 ? `Highest cost first${c.more ? `; ${c.more.toLocaleString()} more that cost less aren't listed` : ""}. ` : ""}
        {!c.whole ? "Meta doesn't list every ad this campaign had, so these add up to less than its results below." : c.ads.length + c.more === 1 ? "This campaign has one ad, so its results are the campaign's, below." : ""}
        {c.ads.some((a) => a.format === "catalogue") ? " In a catalogue ad Meta picks the products for each person, so its picture is only an example." : ""}
        {c.looks ? "" : " Meta didn't send the pictures and texts this time."}
      </p>
    </div>
  );
}

/** `alone`: the campaign's only ad has no figures of its own, as the campaign's totals below are the same ones. `gone`: Meta's list of the campaign's ads came without this one. */
function AdCard({ ad, currency, alone, gone }: { ad: AdCreative; currency: string; alone: boolean; gone: boolean }) {
  const [failed, setFailed] = useState(false);
  const [spend, value] = [Number(ad.spend), Number(ad.purchaseValue)];
  const figures: [string, string][] = [
    ["Cost", money(ad.spend, currency)],
    ["Orders", ad.purchases.toLocaleString()],
    ["Order value", money(ad.purchaseValue, currency)],
    ["ROAS", spend ? `${(value / spend).toFixed(2)}×` : "—"],
    ["Clicks", ad.clicks.toLocaleString()],
    ["CTR", ad.impressions ? `${((ad.clicks / ad.impressions) * 100).toFixed(2)}%` : "—"],
  ];
  const about = [ad.format && FORMAT[ad.format], ad.on === null ? null : ad.on ? "On" : "Off"].filter(Boolean).join(" · ");
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-card border border-card-line bg-card">
      <div className="relative grid aspect-square place-items-center bg-muted px-3 text-center text-xs text-muted-foreground">
        {ad.picture && !failed
          // eslint-disable-next-line @next/next/no-img-element -- Meta's own short-lived link
          ? <img src={ad.picture} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="absolute inset-0 size-full object-contain" />
          : gone ? "No picture: archived or deleted on Meta" : "No picture"}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
        <div className="min-w-0">
          <h4 className="truncate text-sm font-medium text-foreground" title={ad.name}>{ad.name || "Unnamed ad"}</h4>
          {ad.adSet ? <p className="truncate text-xs text-muted-foreground" title={ad.adSet}>{ad.adSet}</p> : null}
          {about ? <p className="text-xs text-muted-foreground">{about}</p> : null}
        </div>
        {ad.title ? <p className="line-clamp-2 text-xs font-medium">{ad.title}</p> : null}
        {ad.text ? <p className="line-clamp-3 text-xs text-muted-foreground" title={ad.text}>{ad.text}</p> : null}
        {alone ? null : <dl className="mt-auto grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-border pt-2">
          {figures.map(([label, v]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="truncate text-sm font-medium tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>}
        {ad.link ? <a href={ad.link} target="_blank" rel="noopener noreferrer" className="text-xs underline underline-offset-4">See the ad on Meta<span className="sr-only">: {ad.name} (opens in a new tab)</span></a> : null}
      </div>
    </li>
  );
}
