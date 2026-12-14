import { Megaphone } from "lucide-react";
import { PerformanceTabs } from "@/components/performance/performance-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { featureOn, requireFeature } from "@/lib/features";
import { getShell } from "@/lib/server-fetch";
import { navFor } from "@/lib/nav";
import { adsViewsFor } from "@/lib/report-views";
import { CONNECTIONS_READ } from "@/shared";

export const metadata = { title: navFor("/ads").title };

/** The Performance report (Pace's page): Google Ads and Meta Ads, as they were on Growth reports. */
export default async function AdsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const shell = await getShell();
  if (!shell.activeWorkspaceId || !shell.activeBrandId) {
    return (
      <div className="mx-auto max-w-5xl">
        <EmptyState
          size="hero"
          headingLevel="h1"
          icon={Megaphone}
          title="Pick a brand to see its ads."
          description="Ad numbers are per brand. Choose one from the switcher above."
        />
      </div>
    );
  }

  const w = shell.activeWorkspaceId;
  const b = shell.activeBrandId;
  // Without the ads flag the page doesn't exist (as for other flagged pages); without ads.read it says so.
  requireFeature("ads", w);
  const can = (key: string) => shell.brandPermissions.includes(key);
  // ads.read (the server checks the permission again on every route).
  const tabs = adsViewsFor({ ads: can("ads.read") });
  if (!tabs.length) {
    return (
      <div className="mx-auto max-w-5xl">
        <EmptyState size="hero" headingLevel="h1" icon={Megaphone} title="You can't see ad numbers." description="Ask a workspace owner for access." />
      </div>
    );
  }

  const q = await searchParams;
  return (
    <PerformanceTabs
      key={b}
      page="ads"
      workspaceId={w}
      brandId={b}
      brandName={shell.brands.find((x) => x.id === b)?.displayName ?? null}
      tabs={tabs}
      initialRange={{ from: q.from, to: q.to }}
      canManage={can("integrations.manage")}
      canSeeConnections={CONNECTIONS_READ.some(can)}
      canSetBudgets={can("commercial.manage")}
      canMakeTasks={featureOn("tasks", w) && can("tasks.manage")}
      canWriteArticles={featureOn("blog", w) && can("content.create")}
    />
  );
}
