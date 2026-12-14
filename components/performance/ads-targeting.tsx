"use client";

import { useCallback } from "react";
import { campaignQuery, type CampaignRef } from "@/components/performance/ads-days";
import { targetingLines, type TargetingView } from "@/components/performance/ads-targeting-lines";
import { ApiError, request } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import type { AdsTargetingDto } from "@/shared";

const REASONS: Record<NonNullable<TargetingView["reason"]>, (platform: CampaignRef["platform"]) => string> = {
  removed: () => "This campaign was removed, so its targeting isn't read.",
  not_connected: () => "Its ad account isn't connected any more.",
  no_ad_sets: () => "Meta has no ad sets for this campaign.",
  too_large: (p) => `This ad account is too large to read here. See ${p === "META" ? "Ads Manager" : "Google Ads"}.`,
  not_read: () => "Targeting isn't available for this campaign yet.",
};

/**
 * Who the campaign is shown to, read live when the panel opens (ads/targeting). One read per campaign: the URL has no
 * range, so a range change or a re-render asks nothing; no reload on focus. A 404 (a campaign the server hasn't read
 * yet) is "not available yet"; a 403 hides the section. The skeleton keeps three lines' height, so the chart below
 * doesn't jump on a phone when the lines arrive.
 */
export function CampaignTargeting({ base, campaign }: { base: string; campaign: CampaignRef }) {
  const url = `${base}/ads/targeting?${campaignQuery(campaign)}`;
  const fetcher = useCallback(async (): Promise<TargetingView> => {
    try {
      return await request<AdsTargetingDto>(url);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return { targeting: null, reason: "not_read" };
      throw e;
    }
  }, [url]);
  const { state, reload } = useLoad(fetcher);
  if (state.kind === "forbidden") return null;
  let body: React.ReactNode;
  if (state.kind === "loading") body = <ListSkeleton label="Loading who the campaign is shown to" rows={3} rowClass="h-4" />;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else if (!state.data.targeting) body = <p className="text-sm text-muted-foreground">{REASONS[state.data.reason ?? "not_read"](campaign.platform)}</p>;
  else {
    const t = targetingLines(campaign.platform, state.data.targeting);
    body = (
      <div className="flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {t.groups.map((g, i) => (
            <li key={i} className="text-sm">
              {g.title ? <p className="font-medium text-foreground">{g.title}</p> : null}
              {g.lines.map((line, j) => (
                <p key={j} className="text-muted-foreground text-pretty">{line}</p>
              ))}
            </li>
          ))}
        </ul>
        <div className="text-xs text-muted-foreground">
          {t.footer.map((f, i) => (
            <p key={i}>{f}</p>
          ))}
        </div>
      </div>
    );
  }
  return (
    <section aria-labelledby="campaign-targeting" className="flex flex-col gap-2">
      <h3 id="campaign-targeting" className="text-sm font-semibold text-foreground">Targeting</h3>
      {body}
    </section>
  );
}
