import { Lock, Users } from "lucide-react";
import { CompetitorPage } from "@/components/workspace/competitor-page";
import { EmptyState } from "@/components/ui/empty-state";
import { getShell } from "@/lib/server-fetch";
import { navFor } from "@/lib/nav";

export const metadata = { title: navFor("/competitors").title };

/** One competitor of the business: its audit, and what it sells. */
export default async function CompetitorRoute({ params }: { params: Promise<{ competitorId: string }> }) {
  const [shell, { competitorId }] = await Promise.all([getShell(), params]);
  if (!shell.activeWorkspaceId || !shell.activeBrandId) {
    return <EmptyState size="hero" icon={Users} headingLevel="h1" title="Competitors" description="Competitors belong to a business. Create or pick one from the sidebar, then the ones it tracks show here." />;
  }
  if (!shell.brandPermissions.includes("brand.read")) {
    return <EmptyState size="hero" icon={Lock} headingLevel="h1" title="Competitors" description="Your role cannot see this business's competitors. Ask a workspace admin for access." />;
  }
  // Remount on brand switch: the competitor belongs to the old business.
  return <CompetitorPage key={`${shell.activeBrandId}:${competitorId}`} workspaceId={shell.activeWorkspaceId} brandId={shell.activeBrandId} id={competitorId} perms={shell.brandPermissions} />;
}
