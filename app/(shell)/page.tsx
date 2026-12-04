import { redirect } from "next/navigation";
import { Workspace } from "@/components/workspace/workspace";
import { getShell } from "@/lib/server-fetch";
import { featureOn, featuresOn } from "@/lib/features";
import { agentEntries, navFor } from "@/lib/nav";
import { calendarRedirect, competitorsRedirect } from "@/lib/workspace-view";

export const metadata = { title: navFor("/").title };

/** The workspace: one screen with Context, Today and Agents (Okara pattern); the chat is the shell's Bois & Chiffons panel. */
export default async function WorkspacePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const shell = await getShell();

  // A platform-only account belongs to no workspace: its home is the admin console.
  if (!shell.activeWorkspaceId && shell.isPlatformAdmin) redirect("/admin");
  // First run: no brand yet → the website step.
  if (shell.activeWorkspaceId && shell.brands.length === 0) redirect("/welcome");
  // Competitors was a panel here and is now a page: old links and bookmarks to it land on the page, with the competitor
  // they named (?competitor=) open in its peek. After the checks above, so those accounts still go where they belong.
  // The content calendar moved the same way: /?panel=content and /?peek=content land on /calendar, with the post they
  // named (?post=) open and their calendar filters (cf_) kept.
  const params = await searchParams;
  const moved = competitorsRedirect(params.panel, params.competitor) ?? calendarRedirect(params);
  if (moved) redirect(moved);
  if (!shell.activeWorkspaceId || !shell.activeBrandId) {
    return <p className="p-10 text-muted-foreground">Pick a business from the menu.</p>;
  }

  // The shell lists only brands in the active workspace, and the active brand is one of them.
  const brand = shell.brands.find((b) => b.id === shell.activeBrandId)!;

  return (
    <Workspace
      key={shell.activeBrandId}
      workspaceId={shell.activeWorkspaceId}
      brandId={shell.activeBrandId}
      brandName={brand.displayName}
      website={brand.websiteUrl}
      reelsOn={featureOn("reels", shell.activeWorkspaceId)}
      editorOn={featureOn("posteditor", shell.activeWorkspaceId)}
      tasksOn={featureOn("tasks", shell.activeWorkspaceId)}
      digestOn={featureOn("digest", shell.activeWorkspaceId)}
      adsOn={featureOn("ads", shell.activeWorkspaceId)}
      salesOn={featureOn("sales", shell.activeWorkspaceId)}
      crmOn={featureOn("crm", shell.activeWorkspaceId)}
      soonAgents={agentEntries(featuresOn(shell.activeWorkspaceId), shell.brandPermissions, shell.workspacePermissions).filter((e) => e.soon).map((e) => e.id)}
      user={shell.user}
      perms={shell.brandPermissions}
    />
  );
}
