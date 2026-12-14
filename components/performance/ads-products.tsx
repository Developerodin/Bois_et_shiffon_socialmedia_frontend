"use client";

import { useState } from "react";
import { campaignQuery, type CampaignRef } from "@/components/performance/ads-days";
import { footerLines, productFigures, sortedFor, type ProductWindow, type ProductsView } from "@/components/performance/ads-products-lines";
import { CampaignSection } from "@/components/performance/campaign-section";
import { STOCK } from "@/components/products/stock-words";
import { Thumb } from "@/components/products/thumb";
import { ListSkeleton } from "@/components/settings/shared";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import type { AdsCampaignProduct } from "@/shared";

const REASONS: Record<NonNullable<ProductsView["reason"]>, string> = {
  removed: "This campaign was removed, so its products aren't read.",
  not_connected: "Its ad account isn't connected any more.",
  not_read_yet: "Products are read once a day with the Google Ads sync. Check back tomorrow.",
  no_products: "Google reported no products for this campaign in the last 30 days.",
  not_read: "Products aren't available for this campaign yet.",
};
const NOT_READ: ProductsView = { products: null, reason: "not_read" };
const FIRST = 10;
const MAX = 200;
const WINDOWS = [{ value: "30", label: "30 days" }, { value: "7", label: "7 days" }] as const;

/**
 * The products a Google campaign advertised (ads/products, stored once a day by the Google Ads sync), under Targeting
 * in the campaign panel. Meta campaigns have no section (release 1). The 30/7-day switch and "Show all" are local: no
 * request. The skeleton holds 10 rows and the switch, so the days chart below doesn't jump when the list arrives.
 */
export function CampaignProducts({ base, campaign }: { base: string; campaign: CampaignRef }) {
  if (campaign.platform !== "GOOGLE") return null;
  return (
    <CampaignSection<ProductsView>
      id="campaign-products"
      title="Products"
      url={`${base}/ads/products?${campaignQuery(campaign)}`}
      notFound={NOT_READ}
      skeleton={
        <div className="flex flex-col gap-3">
          <div aria-hidden className="h-8 w-40 animate-pulse rounded-full bg-border motion-reduce:animate-none" />
          <ListSkeleton label="Loading the campaign's products" rows={FIRST} rowClass="h-10" />
        </div>
      }
      reason={(d) => (d.products ? null : REASONS[d.reason ?? "not_read"])}
    >
      {(d) => <ProductList products={d.products!} />}
    </CampaignSection>
  );
}

function ProductList({ products }: { products: NonNullable<ProductsView["products"]> }) {
  const [win, setWin] = useState<ProductWindow>("30");
  const [all, setAll] = useState(false);
  const list = sortedFor(products.list, win);
  const shown = all ? list : list.slice(0, FIRST);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <SegmentedRadios size="sm" label="Products over" name="campaign-products-window" value={win} onChange={setWin} options={WINDOWS} />
      <ul className="flex min-w-0 flex-col divide-y divide-border">
        {shown.map((p, i) => (
          <ProductRow key={`${p.productId ?? "x"}:${p.name}:${i}`} p={p} win={win} currency={products.currency} />
        ))}
      </ul>
      {list.length > FIRST && !all ? (
        <button type="button" onClick={() => setAll(true)} className="self-start text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline">
          Show all ({list.length.toLocaleString()})
        </button>
      ) : null}
      {list.length >= MAX ? <p className="text-xs text-muted-foreground">Top {MAX} by cost</p> : null}
      <div className="text-xs text-muted-foreground">
        {footerLines(products).map((f, i) => (
          <p key={i} className="text-pretty">{f}</p>
        ))}
      </div>
    </div>
  );
}

function ProductRow({ p, win, currency }: { p: AdsCampaignProduct; win: ProductWindow; currency: string }) {
  const f = productFigures(p, win, currency);
  const unmatched = p.productId === null && !p.removed;
  return (
    // Figures right of the name when the panel is wide, under it on a phone: never a sideways scroll.
    <li className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 py-2 @md:grid-cols-[auto_minmax(0,1fr)_auto]">
      <div className="row-span-2 self-start @md:row-span-1">
        <Thumb url={p.imageUrl} />
      </div>
      <div className="flex min-w-0 flex-col">
        <p className="flex min-w-0 items-baseline gap-1 text-sm">
          <span data-testid="product-name" className="truncate font-medium text-foreground" title={p.name}>{p.name}</span>
          {p.variants > 1 ? <span className="shrink-0 text-xs text-muted-foreground">· {p.variants.toLocaleString()} variants</span> : null}
        </p>
        {p.stock === "out" || unmatched ? (
          <p className="text-xs text-muted-foreground">
            {p.stock === "out" ? <span className="font-medium text-warning-ink">{STOCK.out}</span> : null}
            {unmatched ? <span>Not in your catalogue</span> : null}
          </p>
        ) : null}
      </div>
      <div className="col-start-2 flex flex-wrap items-baseline gap-x-2 text-xs tabular-nums text-muted-foreground @md:col-start-3 @md:row-start-1 @md:flex-col @md:items-end @md:gap-0 @md:text-right">
        <span className="text-sm font-medium text-foreground">{f.cost}</span>
        {f.clicks ? <span>{f.clicks}</span> : null}
        {f.conversions ? <span>{f.conversions}</span> : null}
      </div>
    </li>
  );
}
