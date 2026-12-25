import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PageViewTracker } from "@/components/page-view-tracker";
import { AgentWatcher } from "@/components/shell/agent-watcher";
import { AssistantFab, AssistantPanel } from "@/components/shell/assistant-panel";
import { AssistantProvider } from "@/components/shell/assistant-state";
import { LanguageDialog } from "@/components/languages/languages";
import { PaywallDialog } from "@/components/shell/paywall-dialog";
import { PushKeeper } from "@/components/shell/push-keeper";
import { MobileNav, Sidebar } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/top-bar";
import { Toaster } from "@/components/ui/toast";
import { UnsavedHost } from "@/components/shell/unsaved-bar";
import { MainArea } from "@/components/workspace/main-area";
import { HIDDEN_COOKIE } from "@/lib/assistant-cookie";
import { featuresOn } from "@/lib/features";
import { FeaturesProvider } from "@/components/shell/features";
import { getShell } from "@/lib/server-fetch";

/** The Refined workspace frame: sidebar | top bar over (the page | the Bois & Chiffons panel). */
export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const shell = await getShell();
  // A platform admin account is for the console only. Here, above loading.tsx, so it is a real redirect and no workspace screen paints first.
  if (shell.isPlatformAdmin) redirect("/admin");
  const workspaceId = shell.activeWorkspaceId;
  const canCreateBrand = shell.workspacePermissions.includes("brand.create");
  const brandName = shell.brands.find((b) => b.id === shell.activeBrandId)?.displayName ?? null;
  // The assistant and Translate need agents.read on the business (a client reviewer has neither); with no business picked, as before.
  const agents = !shell.activeBrandId || shell.brandPermissions.includes("agents.read");
  // Read here, so a hidden chat column is hidden in the first paint rather than sliding out after load.
  const assistantHidden = (await cookies()).get(HIDDEN_COOKIE)?.value === "1";

  const sidebarProps = {
    brands: shell.brands,
    workspaces: shell.workspaces,
    activeWorkspaceId: workspaceId,
    activeBrandId: shell.activeBrandId,
    canCreateBrand,
    features: featuresOn(workspaceId),
    perms: shell.brandPermissions,
    workspacePerms: shell.workspacePermissions,
    user: { ...shell.user, roleLabel: shell.roleLabel },
  };

  // The bottom padding is the unsaved-changes bar's height while it shows, so nothing on the page sits under it.
  return (
    <div className="flex h-dvh bg-background pb-[var(--unsaved-bar-h,0px)] text-foreground">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-2xl focus:bg-card focus:px-4 focus:py-3 focus:shadow-lg focus:ring-2 focus:ring-ring">Skip to content</a>
      {/* Suspense: the sidebar reads ?panel= (useSearchParams), which would otherwise stop pages prerendering. */}
      <Suspense fallback={<div data-rail className="hidden h-full w-[232px] shrink-0 bg-card collapsed:w-[72px] lg:block" />}>
        <Sidebar {...sidebarProps} />
      </Suspense>
      {/* Fragments: when a client component's code arrives after hydration starts, React re-runs it and (React 19.2)
          loses its position among siblings, which shifted every useId under it (the top bar's Radix menu ids didn't
          match the server's). As a fragment's only child its position is held by the fragment, so ids stay stable. */}
      <>
      <AssistantProvider initialHidden={assistantHidden}>
        <div className="flex min-w-0 flex-1 flex-col">
          <>
          <TopBar
            brandName={brandName}
            workspaceId={workspaceId}
            brandId={shell.activeBrandId}
            userId={shell.user.id}
            agents={agents}
            features={sidebarProps.features}
            perms={sidebarProps.perms}
            nav={
              <Suspense fallback={null}>
                <MobileNav {...sidebarProps} />
              </Suspense>
            }
          />
          </>
          {/* Early in the DOM (it is fixed, so it looks the same), so Tab reaches it right after the top bar. */}
          <>{workspaceId && agents ? <AssistantFab /> : null}</>
          {/* The top bar spans the page and the Bois & Chiffons column, so its controls sit at the window's right edge. */}
          <div className="flex min-h-0 flex-1">
            <div className="flex min-w-0 flex-1 flex-col">
              <MainArea>
                <FeaturesProvider features={sidebarProps.features}>{children}</FeaturesProvider>
              </MainArea>
            </div>
            {/* Someone in no workspace has no conversation to hold. */}
            {/* Suspense: the panel reads the calendar's ?cf_channel= (useSearchParams), as the sidebar reads ?panel=. */}
            {workspaceId && agents ? (
              <Suspense fallback={null}>
                <AssistantPanel workspaceId={workspaceId} brandId={shell.activeBrandId} brandName={brandName} canCreateBrand={canCreateBrand} noProject={shell.noProject} />
              </Suspense>
            ) : null}
          </div>
        </div>
      </AssistantProvider>
      </>
      {workspaceId && shell.activeBrandId && shell.brandPermissions.includes("agents.read") ? (
        <AgentWatcher key={shell.activeBrandId} workspaceId={workspaceId} brandId={shell.activeBrandId} />
      ) : null}
      <Toaster />
      <PushKeeper userId={shell.user.id} />
      <UnsavedHost />
      <PageViewTracker workspaceId={workspaceId} brandId={shell.activeBrandId} />
      <PaywallDialog workspaceId={workspaceId} />
      <LanguageDialog />
    </div>
  );
}
