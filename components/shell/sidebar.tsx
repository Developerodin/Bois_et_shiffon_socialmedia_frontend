"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import { usePathname, useSearchParams } from "next/navigation";
import { Camera, Clapperboard, Images, Inbox, Newspaper, PenSquare, ShieldCheck, Workflow, type LucideIcon } from "lucide-react";
import { finishNavigation, usePendingHref } from "@/components/nav/nav-progress";
import { navRow, SHELL_STROKE } from "@/components/shell/icon";
import { NavSheet, RailCollapseButton, RailFrame, RailLogo, useRailTip, useSidebarCollapsed } from "@/components/shell/rail";
import { BrandSwitcher, type BrandOption } from "@/components/shell/brand-switcher";
import type { WorkspaceOption } from "@/components/shell/workspace-switcher";
import { AccountMenu } from "@/components/workspace/account-menu";
import type { WebFeature } from "@/lib/features";
import { AGENT_ORDER_KEY, applyOrder, move, parseOrder } from "@/lib/agent-order";
import { activeIdFor, agentEntries, sidebarGroups, type NavEntry } from "@/lib/nav";
import { cn } from "@/lib/utils";

// Every row needs one: the collapsed sidebar shows only the icon. Blog's is the Blog page's own (Newspaper).
const NAV_ICONS: Record<string, LucideIcon> = {
  automations: Workflow,
  blog: Newspaper,
  library: Images,
  photoshoot: Camera,
  reels: Clapperboard,
  studio: PenSquare,
  inbox: Inbox,
};

type Props = {
  brands: BrandOption[];
  workspaces: WorkspaceOption[];
  activeWorkspaceId: string | null;
  activeBrandId: string | null;
  canCreateBrand: boolean;
  /** Visibility only: /admin is gated by its own layout, so hiding the link is never the access check. */
  platformAdmin: boolean;
  /** Decided on the server (lib/features.ts is server-only) and passed down as data. */
  features: readonly WebFeature[];
  /** The role's permissions on the active business: visibility only, the pages and API check them. */
  perms: readonly string[];
  /** The role's permissions in the workspace (Hum's slot): visibility only. */
  workspacePerms: readonly string[];
  user: { name?: string | null; email?: string | null; image?: string | null; roleLabel?: string | null };
};

/** The rounded icon container of an agent row (and the Overview's), 36 px; collapsed, the row is just this, centred. */
const iconRow = "h-11 px-2 collapsed:px-1.5 pointer-coarse:h-[52px]";

/** `rail`: the docked desktop sidebar, the one that collapses; the phone sheet always shows it expanded. */
function SidebarBody({ brands, workspaces, activeWorkspaceId, activeBrandId, canCreateBrand, platformAdmin, features, perms, workspacePerms, user, rail = false }: Props & { rail?: boolean }) {
  const collapsedNow = useSidebarCollapsed();
  const collapsed = rail && collapsedNow;
  const { tipFor, hideTip, tipNode } = useRailTip(collapsed);
  const pathname = usePathname();
  const search = useSearchParams();
  const agentList = agentEntries(features, perms, workspacePerms);
  const liveAgents = new Set(agentList.filter((e) => !e.soon).map((e) => e.id));
  const activeId = activeIdFor(pathname, search, liveAgents);
  // While a clicked link's page loads, mark where it goes at once; aria-current stays on the page you are on.
  const pending = usePendingHref();
  const pendingUrl = pending ? new URL(pending, "http://x") : null;
  const shownId = pendingUrl ? activeIdFor(pendingUrl.pathname, pendingUrl.searchParams, liveAgents) : activeId;
  const visible = (e: NavEntry) => !(e.soon && !e.href.startsWith("/agents/"));
  const isActive = (e: NavEntry) => activeId === e.id && visible(e);
  const isShown = (e: NavEntry) => shownId === e.id && visible(e);
  // A business or workspace switch (BrandSwitcher, WorkspaceItems) keeps the URL: its new shell data ends the bar.
  useEffect(finishNavigation, [activeWorkspaceId, activeBrandId]);

  // The person can reorder their agents by dragging, or with Alt+Up/Down on a focused row. Read after mount so the
  // server render and the first client render match.
  const { value: order, pick: saveOrder } = useStoredChoice<string[] | null>(AGENT_ORDER_KEY, parseOrder, null, { serialize: (v) => JSON.stringify(v), sync: "agent-order" });
  const [dragId, setDragId] = useState<string | null>(null);
  // The desktop sidebar and the phone sheet are two instances: "agent-order" (same tab) and `storage` (other tabs)
  // make each re-read the saved order (useStoredChoice's `sync`).
  // Moving a row down re-inserts the focused link, which drops focus: put it back after the move.
  const links = useRef(new Map<string, HTMLAnchorElement>());
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (refocus.current) links.current.get(refocus.current)?.focus();
    refocus.current = null;
  }, [order]);
  const agents = applyOrder(agentList, order);
  const reorder = (from: number, to: number) => {
    saveOrder(move(agents, from, to).map((e) => e.id));
  };
  // The Overview first, then the agents, then the rest of the main list (Automations, Blog) and Create and Customers.
  const [main, ...others] = sidebarGroups(features, perms);
  const overview = main.entries[0];
  const below = [{ ...main, entries: main.entries.slice(1) }, ...others].filter((g) => g.entries.length > 0);
  const group = (g: (typeof others)[number], className?: string) => (
    <div key={g.id} className={className}>
      {/* Collapsed, the heading goes (the Create label hides) and the spacing alone sets the group apart; readers keep it. */}
      {g.label ? <p className="mb-2 px-5 text-xs text-muted-foreground collapsed:sr-only">{g.label}</p> : null}
      <ul className="mr-7 ml-5 collapsed:mx-3">
        {g.entries.map((e) => {
          const Icon = NAV_ICONS[e.id];
          return (
            <li key={e.id} {...tipFor(e.label)}>
              <Link
                href={e.href}
                aria-current={isActive(e) ? "page" : undefined}
                className={cn(navRow, "h-10 px-3 pointer-coarse:h-12 collapsed:justify-center collapsed:px-0", isShown(e) ? "bg-accent ring-1 ring-inset ring-control text-foreground" : "text-muted-foreground hover:bg-muted")}
              >
                {Icon ? <Icon className="size-5 shrink-0" strokeWidth={SHELL_STROKE} aria-hidden="true" /> : null}
                <span className="collapsed:sr-only">{e.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <>
      <RailLogo href="/" label="Bois & Chiffons, Overview" rail={rail} />
      <div className="mt-3 px-5 collapsed:flex collapsed:justify-center collapsed:px-0" {...tipFor((brands.find((b) => b.id === activeBrandId) ?? brands[0])?.displayName ?? (canCreateBrand ? "Create a business" : "No business yet"))}>
        <BrandSwitcher
          workspaceId={activeWorkspaceId}
          brands={brands}
          activeBrandId={activeBrandId}
          canCreate={canCreateBrand}
        />
      </div>

      {/* No workspace (a platform-only account): the business pages have nothing to show, so offer the one place that works. */}
      {!activeWorkspaceId ? (
        <nav aria-label="Workspace" className="mt-6 min-h-0 flex-1 overflow-y-auto px-5 pb-4 collapsed:px-3">
          <p className="px-3 text-sm text-muted-foreground collapsed:sr-only">
            You aren&apos;t in a workspace yet. {platformAdmin ? "Platform admin is available below." : "Ask a workspace owner to invite you."}
          </p>
          {platformAdmin ? (
            <span className="block" {...tipFor("Platform admin")}>
            <Link
              href="/admin"
              aria-current={pathname.startsWith("/admin") ? "page" : undefined}
              className={cn(navRow, "mt-3 h-12 px-3 collapsed:justify-center collapsed:px-0", pathname.startsWith("/admin") ? "bg-accent ring-1 ring-inset ring-control text-foreground" : "text-muted-foreground hover:bg-muted")}
            >
              <ShieldCheck className="size-5 shrink-0" strokeWidth={SHELL_STROKE} aria-hidden="true" />
              <span className="collapsed:sr-only">Platform admin</span>
            </Link>
            </span>
          ) : null}
        </nav>
      ) : (
      // pb-6 matches the 24 px fade at the bottom edge: rows fade out under the footer mid-scroll, and the last one clears it at the end.
      <nav aria-label="Workspace" onScroll={hideTip} className="mt-6 min-h-0 flex-1 overflow-x-hidden overflow-y-auto scroll-pb-6 pb-6 [mask-image:linear-gradient(to_bottom,#000_calc(100%-1.5rem),transparent)]">
        {/* The Overview heads the list in Pulse's old pink icon, the agents' container (owner, 2026-12-14); a gap, no heading. */}
        {overview ? (
          <ul className="mx-5 collapsed:mx-3">
            <li {...tipFor(overview.label)}>
              <Link
                href={overview.href}
                aria-current={isActive(overview) ? "page" : undefined}
                className={cn(navRow, iconRow, isShown(overview) ? "bg-accent ring-1 ring-inset ring-control" : "hover:bg-muted")}
              >
                <Image src="/overview.svg" alt="" width={36} height={36} className="size-9 shrink-0" />
                <span className="truncate font-medium text-foreground collapsed:sr-only">{overview.label}</span>
              </Link>
            </li>
          </ul>
        ) : null}

        <ul data-agents className="mx-5 mt-3 collapsed:mx-3">
          {agents.map((e, i) => {
            return (
              <li
                key={e.id}
                {...tipFor(e.soon ? `${e.label} · ${e.role} · Soon` : `${e.label} · ${e.role}`)}
                draggable
                onDragStart={(ev) => {
                  setDragId(e.id);
                  ev.dataTransfer.effectAllowed = "move";
                  ev.dataTransfer.setData("text/plain", e.id);
                }}
                onDragOver={(ev) => {
                  if (dragId) ev.preventDefault();
                }}
                onDrop={(ev) => {
                  ev.preventDefault();
                  if (dragId) reorder(agents.findIndex((a) => a.id === dragId), i);
                  setDragId(null);
                }}
                onDragEnd={() => setDragId(null)}
                className={cn("active:cursor-grabbing", dragId === e.id && "opacity-50")}
              >
                <Link
                  href={e.href}
                  ref={(el) => void (el ? links.current.set(e.id, el) : links.current.delete(e.id))}
                  draggable={false}
                  aria-current={isActive(e) ? "page" : undefined}
                  aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                  onKeyDown={(ev) => {
                    if (!ev.altKey || (ev.key !== "ArrowUp" && ev.key !== "ArrowDown")) return;
                    ev.preventDefault();
                    refocus.current = e.id;
                    reorder(i, ev.key === "ArrowUp" ? i - 1 : i + 1);
                  }}
                  className={cn(navRow, iconRow, isShown(e) ? "bg-accent ring-1 ring-inset ring-control" : "hover:bg-muted")}
                >
                  <Image src={`/agents/${e.id}.svg`} alt="" width={36} height={36} draggable={false} className="size-9 shrink-0" />
                  <span className="min-w-0 flex-1 collapsed:sr-only">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium text-foreground">{e.label}</span>
                      {e.soon ? (
                        <span className="shrink-0 rounded-[8px] bg-muted px-2 text-xs text-muted-foreground">Soon</span>
                      ) : null}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{e.role}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        {below.map((g) => group(g, "mt-6"))}
      </nav>
      )}

      {/* No Help and support row: the repo has no help page and no support address in its environment. */}
      <div className="mx-5 border-t border-border py-3 collapsed:mx-3">
        {rail ? <RailCollapseButton collapsed={collapsed} tipFor={tipFor} hideTip={hideTip} /> : null}
        <span className="block" {...tipFor(user.name ?? user.email ?? "Account")}>
        <AccountMenu
          name={user.name}
          email={user.email}
          image={user.image}
          roleLabel={user.roleLabel}
          platformAdmin={platformAdmin}
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          digest={features.includes("digest")}
        />
        </span>
      </div>
      {tipNode}
    </>
  );
}

/** The docked sidebar from 1024 px up (RailFrame); below that the same body lives in MobileNav's sheet, always expanded. */
export function Sidebar(props: Props) {
  return (
    <RailFrame>
      <SidebarBody {...props} rail />
    </RailFrame>
  );
}

/** Below 1024 px: the sidebar body in the Menu sheet. */
export function MobileNav(props: Props) {
  return (
    <NavSheet>
      <SidebarBody {...props} />
    </NavSheet>
  );
}
