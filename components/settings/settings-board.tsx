"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ShieldOff } from "lucide-react";
import { okToDiscard } from "@/components/context/unsaved";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { settingsApi } from "@/components/settings/api";
import { ConnectionsTab } from "@/components/settings/connections-tab";
import { InvitationsTab } from "@/components/settings/invitations-tab";
import { LanguagesTab } from "@/components/settings/languages-tab";
import { MembersTab } from "@/components/settings/members-tab";
import { ProjectAccessTab } from "@/components/settings/project-access-tab";
import { RolesTab } from "@/components/settings/roles-tab";
import { TimeZoneTab } from "@/components/settings/time-zone-tab";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { CONNECTIONS_READ } from "@/shared";
import { cn } from "@/lib/utils";

type TabKey = "project" | "members" | "roles" | "invitations" | "connections" | "languages" | "timezone";

/** `needs`: one key, or any one of several. */
const TABS: { key: TabKey; label: string; needs: string | readonly string[] }[] = [
  { key: "project", label: "Project access", needs: "brand.read" },
  { key: "members", label: "Members", needs: "members.read" },
  { key: "roles", label: "Roles", needs: "roles.read" },
  { key: "invitations", label: "Invitations", needs: "invitations.manage" },
  { key: "connections", label: "Connections", needs: CONNECTIONS_READ },
  { key: "languages", label: "Languages", needs: "brand.read" },
  { key: "timezone", label: "Time & scheduling", needs: "brand.read" },
];

type Props = {
  workspaceId: string;
  brandId: string | null;
  notice: { kind: "ok" | "error"; text: string; names?: string[] } | null;
  /** The `ads` flag, for the Connections tab's Meta Ads card. */
  showAds?: boolean;
};

export function SettingsBoard({ workspaceId, brandId, notice, showAds = false }: Props) {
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
  const visible = can
    ? TABS.filter((t) => (typeof t.needs === "string" ? can.has(t.needs) : t.needs.some((k) => can.has(k))) && (!["connections", "project", "languages", "timezone"].includes(t.key) || brandId))
    : [];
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
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  // An arrow key focuses the tab it names once that tab shows (not while unsaved work holds the current one).
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (!current || focusNext.current !== current.key) return;
    focusNext.current = null;
    tabRefs.current[current.key]?.focus();
  }, [current]);

  function onTabKey(e: React.KeyboardEvent, index: number) {
    const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    let next = index + delta;
    if (e.key === "Home") next = 0;
    else if (e.key === "End") next = visible.length - 1;
    else if (!delta) return;
    e.preventDefault();
    const tab = visible[(next + visible.length) % visible.length];
    focusNext.current = tab.key;
    setActive(tab.key);
  }

  const forbidden = (
    <EmptyState
      icon={ShieldOff}
      title="You don't have access to workspace settings"
      description="Ask a workspace owner or admin to grant you a role with member, role or invitation permissions."
    />
  );

  let body: React.ReactNode;
  if (perms.state.kind === "loading") body = <ListSkeleton label="Loading settings" />;
  else if (perms.state.kind === "forbidden") body = forbidden;
  else if (perms.state.kind === "error")
    body = <LoadError message={perms.state.message} onRetry={perms.reload} />;
  else if (!current) body = forbidden;
  else {
    body = (
      <>
        <div
          role="tablist"
          aria-label="Workspace settings"
          className="flex max-w-full gap-1 self-start overflow-x-auto rounded-full border border-border bg-card p-1"
        >
          {visible.map((t, i) => {
            const selected = t.key === current.key;
            return (
              <button
                key={t.key}
                ref={(el) => {
                  tabRefs.current[t.key] = el;
                }}
                role="tab"
                id={`settings-tab-${t.key}`}
                aria-selected={selected}
                aria-controls={`settings-panel-${t.key}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActive(t.key)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={cn(
                  "shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected
                    ? "bg-accent ring-1 ring-inset ring-control text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        <div
          role="tabpanel"
          id={`settings-panel-${current.key}`}
          aria-labelledby={`settings-tab-${current.key}`}
          tabIndex={0}
          className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          {current.key === "project" ? (
            <ProjectAccessTab workspaceId={workspaceId} brandId={brandId!} canManage={can!.has("project.members.manage")} />
          ) : current.key === "members" ? (
            <MembersTab workspaceId={workspaceId} can={can!} roles={roleList} onRolesChanged={roles.reload} />
          ) : current.key === "roles" ? (
            <RolesTab workspaceId={workspaceId} can={can!} roles={roles} />
          ) : current.key === "invitations" ? (
            <InvitationsTab workspaceId={workspaceId} roles={roleList} />
          ) : current.key === "languages" ? (
            <LanguagesTab key={brandId} workspaceId={workspaceId} brandId={brandId!} canEdit={can!.has("context.edit")} />
          ) : current.key === "timezone" ? (
            <TimeZoneTab key={brandId} workspaceId={workspaceId} brandId={brandId!} canEdit={can!.has("context.edit") || can!.has("commercial.manage")} />
          ) : (
            <ConnectionsTab
              workspaceId={workspaceId}
              brandId={brandId!}
              canManage={can!.has("integrations.manage")}
              notice={notice}
              showAds={showAds}
            />
          )}
        </div>
      </>
    );
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <PageHeader title="Settings">
        Who works on this project and the workspace, what each role can do, who is waiting to join, which accounts this project has connected, which languages its agents write in, and its time zone and posting schedule.
      </PageHeader>
      {body}
    </div>
  );
}
