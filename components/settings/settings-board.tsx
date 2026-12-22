"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ShieldOff } from "lucide-react";
import { okToDiscard } from "@/components/context/unsaved";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PillTabs } from "@/components/ui/pill-tabs";
import { AccountTab } from "@/components/settings/account-tab";
import { settingsApi } from "@/components/settings/api";
import { ConnectionsTab } from "@/components/settings/connections-tab";
import { InvitationsTab } from "@/components/settings/invitations-tab";
import { LanguagesTab } from "@/components/settings/languages-tab";
import { MembersTab } from "@/components/settings/members-tab";
import { ProductsBoard } from "@/components/products/products-board";
import { ProductsLoading } from "@/components/products/products-skeletons";
import { ProjectAccessTab } from "@/components/settings/project-access-tab";
import { RolesTab } from "@/components/settings/roles-tab";
import { SettingsSkeleton, type TabKey } from "@/components/settings/settings-skeletons";
import { TimeZoneTab } from "@/components/settings/time-zone-tab";
import { LoadCacheContext, LoadError, useLoad } from "@/components/settings/shared";
import { CONNECTIONS_READ } from "@/shared";

/** `needs`: one key, or any one of several; none: everyone has it (last, so the others open first). */
const TABS: { key: TabKey | "products"; label: string; needs?: string | readonly string[] }[] = [
  { key: "project", label: "Project access", needs: "brand.read" },
  { key: "members", label: "Members", needs: "members.read" },
  { key: "roles", label: "Roles", needs: "roles.read" },
  { key: "invitations", label: "Invitations", needs: "invitations.manage" },
  { key: "connections", label: "Connections", needs: CONNECTIONS_READ },
  // Off the sidebar since 2026-12-14; reached from here (owner, 2026-12-22). /products itself still works.
  { key: "products", label: "Products", needs: "brand.read" },
  { key: "languages", label: "Languages", needs: "brand.read" },
  { key: "timezone", label: "Time & scheduling", needs: "brand.read" },
  { key: "account", label: "My account" },
];

type Props = {
  workspaceId: string;
  brandId: string | null;
  notice: { kind: "ok" | "error"; text: string; names?: string[] } | null;
  /** The `ads` flag, for the Connections tab's Meta Ads card. */
  showAds?: boolean;
  /** The `data` flag: the website and search site are chosen here (after a Google login, or from Change website). */
  showSearch?: boolean;
  /** The `digest` flag: My account offers the weekly e-mail. */
  showDigest?: boolean;
};

export function SettingsBoard({ workspaceId, brandId, notice, showAds = false, showSearch = false, showDigest = false }: Props) {
  const permsFetcher = useCallback(
    // With a project open: workspace role plus that project's role.
    () => settingsApi.myPermissions(workspaceId, brandId).then((d) => new Set(d.permissions ?? [])),
    [workspaceId, brandId],
  );
  const perms = useLoad(permsFetcher);
  const can = perms.state.kind === "ready" ? perms.state.data : null;

  // Roles feed the role selects in Members and Invitations too, so load them once here.
  const rolesFetcher = useCallback(
    () => settingsApi.roles(workspaceId).then((d) => d.roles ?? []),
    [workspaceId],
  );
  const roles = useLoad(can?.has("roles.read") ? rolesFetcher : null);
  // Members and workspace invitations take workspace roles; project roles are picked in Project access.
  const roleList = roles.state.kind === "ready" ? roles.state.data.filter((r) => r.scope === "WORKSPACE") : [];

  // Project access, Connections, Languages and Time zone are per brand, so they only show with a brand selected.
  const offered = TABS.filter((t) => !["connections", "project", "products", "languages", "timezone"].includes(t.key) || brandId);
  const visible = can ? offered.filter((t) => !t.needs || (typeof t.needs === "string" ? can.has(t.needs) : t.needs.some((k) => can.has(k)))) : [];
  // The tab lives in the URL (replace, not push) so a reload or a shared link lands on the same one, and a link to
  // another ?tab= (the sidebar's agents) switches it on this page too. Next syncs useSearchParams from native history.
  const asked = useSearchParams().get("tab");
  function setActive(key: string | null) {
    const url = new URL(window.location.href);
    if (key) url.searchParams.set("tab", key);
    else url.searchParams.delete("tab");
    // null, not window.history.state: Next ignores a call that carries its own state, so useSearchParams wouldn't move.
    window.history.replaceState(null, "", url);
  }
  // The tab shown follows the URL only once unsaved work in the open tab is saved or discarded (as the workspace's
  // views, workspace.tsx): a tab click, an arrow key and a sidebar link to another ?tab= all change the URL, and the
  // link guard skips same-page links. Keep editing puts the URL back; Discard shows the tab the URL named.
  const [shownTab, setShownTab] = useState(asked);
  const shownRef = useRef(shownTab);
  shownRef.current = shownTab;
  // The tab a ?tab= value shows: an unknown or hidden one (or none) shows the first.
  const resolved = (key: string | null) => (visible.find((t) => t.key === key) ?? visible[0])?.key;
  useEffect(() => {
    // Another spelling of the tab already shown (no ?tab=, or ?tab= the first tab): nothing to guard.
    if (resolved(asked) === resolved(shownRef.current)) return setShownTab(asked);
    const show = () => {
      setActive(asked);
      setShownTab(asked);
    };
    if (okToDiscard(show)) setShownTab(asked);
    else setActive(shownRef.current);
    // Only a new ?tab= asks; the tab list settling (permissions loading) doesn't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
  const current = visible.find((t) => t.key === shownTab) ?? visible[0];
  // The tabs' last data, kept while the board is mounted (owner A10): switching back shows it at once, then refreshes.
  const [cache] = useState(() => new Map<string, unknown>());

  const forbidden = (
    <EmptyState
      icon={ShieldOff}
      title="You don't have access to workspace settings"
      description="Ask someone who manages members to give you a role that can see settings."
    />
  );

  let body: React.ReactNode;
  const loadingTab = (offered.find((t) => t.key === shownTab) ?? offered[0]).key;
  if (perms.state.kind === "loading") body = loadingTab === "products" ? <ProductsLoading /> : <SettingsSkeleton tab={loadingTab} />;
  else if (perms.state.kind === "forbidden") body = forbidden;
  else if (perms.state.kind === "error")
    body = <LoadError message={perms.state.message} onRetry={perms.reload} />;
  else if (!current) body = forbidden;
  else {
    body = (
      <>
        <PillTabs
          tabs={visible}
          current={current.key}
          // The URL moves; the tab shown follows once unsaved work allows (the effect above), and an arrow key's focus waits for it.
          onPick={setActive}
          idPrefix="settings"
          label="Workspace settings"
        />
        <div
          role="tabpanel"
          id={`settings-panel-${current.key}`}
          aria-labelledby={`settings-tab-${current.key}`}
          tabIndex={0}
          className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          {/* Per-business tabs are keyed by business: a switch starts them afresh (no status line, share link or banner
              from the last business); the cache still shows the new business's last data at once. */}
          <LoadCacheContext.Provider value={cache}>
            {current.key === "project" ? (
              <ProjectAccessTab key={brandId} workspaceId={workspaceId} brandId={brandId!} canManage={can!.has("project.members.manage")} can={can!} />
            ) : current.key === "members" ? (
              <MembersTab workspaceId={workspaceId} can={can!} roles={roleList} onRolesChanged={roles.reload} />
            ) : current.key === "roles" ? (
              <RolesTab workspaceId={workspaceId} can={can!} roles={roles} />
            ) : current.key === "invitations" ? (
              <InvitationsTab workspaceId={workspaceId} can={can!} roles={roleList} />
            ) : current.key === "products" ? (
              <ProductsBoard
                key={brandId}
                workspaceId={workspaceId}
                brandId={brandId!}
                canEdit={can!.has("context.edit")}
                canVouch={can!.has("rules.approve")}
                canManageCommercial={can!.has("commercial.manage")}
                canManage={can!.has("integrations.manage")}
              />
            ) : current.key === "languages" ? (
              <LanguagesTab key={brandId} workspaceId={workspaceId} brandId={brandId!} canEdit={can!.has("context.edit")} />
            ) : current.key === "timezone" ? (
              <TimeZoneTab key={brandId} workspaceId={workspaceId} brandId={brandId!} canEdit={can!.has("context.edit") || can!.has("commercial.manage")} />
            ) : current.key === "account" ? (
              <AccountTab workspaceId={workspaceId} digest={showDigest} problemNotices={can!.has("integrations.manage")} push={can!.has("agents.read")} />
            ) : (
              <ConnectionsTab
                key={brandId}
                workspaceId={workspaceId}
                brandId={brandId!}
                canManage={can!.has("integrations.manage")}
                notice={notice}
                showAds={showAds}
                showSearch={showSearch}
              />
            )}
          </LoadCacheContext.Provider>
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Settings"
      >
        Who works on this project and the workspace, what each role can do, who is waiting to join, which accounts this project has connected, which languages its agents write in, its time zone and posting schedule, and your own notifications.
      </PageHeader>
      {body}
    </div>
  );
}
