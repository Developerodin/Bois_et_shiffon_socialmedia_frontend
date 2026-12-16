"use client";

import { campaignFix, campaignQuery, type CampaignRef } from "@/components/performance/ads-days";
import { targetingLines, type TargetingView } from "@/components/performance/ads-targeting-lines";
import { CampaignSection } from "@/components/performance/campaign-section";
import { ListSkeleton } from "@/components/settings/shared";

const REASONS: Record<NonNullable<TargetingView["reason"]>, (platform: CampaignRef["platform"]) => string> = {
  removed: () => "This campaign was removed, so its targeting isn't read.",
  not_connected: () => "Its ad account isn't connected any more.",
  no_ad_sets: () => "Meta has no ad sets for this campaign.",
  too_large: (p) => `This ad account is too large to read here. See ${p === "META" ? "Ads Manager" : "Google Ads"}.`,
  not_read: () => "Targeting isn't available for this campaign yet.",
};
const NOT_READ: TargetingView = { targeting: null, reason: "not_read" };

/**
 * Who the campaign is shown to, read live when the panel opens (ads/targeting), through CampaignSection (one read per
 * campaign; a 404 is "not available yet"; a 403 hides the section). The skeleton keeps three lines' height, so the
 * chart below doesn't jump on a phone when the lines arrive.
 */
export function CampaignTargeting({ base, campaign, canManage }: { base: string; campaign: CampaignRef; canManage: boolean }) {
  return (
    <CampaignSection<TargetingView>
      id="campaign-targeting"
      title="Targeting"
      url={`${base}/ads/targeting?${campaignQuery(campaign)}`}
      notFound={NOT_READ}
      fix={campaignFix(campaign, canManage)}
      skeleton={<ListSkeleton label="Loading who the campaign is shown to" rows={3} rowClass="h-4" />}
      reason={(d) => (d.targeting ? null : REASONS[d.reason ?? "not_read"](campaign.platform))}
    >
      {(d) => {
        const t = targetingLines(campaign.platform, d.targeting!);
        return (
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
      }}
    </CampaignSection>
  );
}
