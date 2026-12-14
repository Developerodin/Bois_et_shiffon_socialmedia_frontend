"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import { usePathname, useSearchParams } from "next/navigation";
import { Camera, ChevronLeft, ChevronRight, Clapperboard, Images, Inbox, Menu, Newspaper, PenSquare, ShieldCheck, Workflow, type LucideIcon } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { finishNavigation, usePendingHref } from "@/components/nav/nav-progress";
import { SHELL_STROKE, tool } from "@/components/shell/icon";
import { UntilHydrated } from "@/components/shell/until-hydrated";
import { useLg } from "@/lib/media-query";
import { BrandSwitcher, type BrandOption } from "@/components/shell/brand-switcher";
import type { WorkspaceOption } from "@/components/shell/workspace-switcher";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { AccountMenu } from "@/components/workspace/account-menu";
import type { WebFeature } from "@/lib/features";
import { AGENT_ORDER_KEY, applyOrder, move, parseOrder } from "@/lib/agent-order";
import { activeIdFor, agentEntries, sidebarGroups, type NavEntry } from "@/lib/nav";
import { COLLAPSED_BY_DEFAULT, isCollapseShortcut, SIDEBAR_COLLAPSE_EVENT, SIDEBAR_COLLAPSED_KEY } from "@/lib/sidebar-collapse";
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

const row =
  "flex items-center gap-3 rounded-2xl text-sm transition-colors active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
/** The rounded icon container of an agent row (and the Overview's), 36 px; collapsed, the row is just this, centred. */
const iconRow = "h-11 px-2 collapsed:px-1.5 pointer-coarse:h-[52px]";

// The collapsed state (lib/sidebar-collapse.ts): <html data-sidebar> is the saved choice, set before paint and by the
// toggle; with none, the width (collapsed under 1280 px), as globals.css's `collapsed:` reads it.
const read = () => {
  const saved = document.documentElement.dataset.sidebar;
  return saved ? saved === "collapsed" : window.matchMedia(COLLAPSED_BY_DEFAULT).matches;
};
const subscribe = (on: () => void) => {
  const mq = window.matchMedia(COLLAPSED_BY_DEFAULT);
  window.addEventListener(SIDEBAR_COLLAPSE_EVENT, on);
  mq.addEventListener("change", on);
  return () => {
    window.removeEventListener(SIDEBAR_COLLAPSE_EVENT, on);
    mq.removeEventListener("change", on);
  };
};

/** Whether the sidebar is collapsed: false on the server and while hydrating, then the page's own state. */
const useSidebarCollapsed = () => useSyncExternalStore(subscribe, read, () => false);

function setSidebarCollapsed(collapsed: boolean) {
  // A choice, either way, is saved: expanding at 1024-1279 px must outlast the default there.
  document.documentElement.dataset.sidebar = collapsed ? "collapsed" : "expanded";
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // blocked or full storage: collapsed for this visit only
  }
  window.dispatchEvent(new Event(SIDEBAR_COLLAPSE_EVENT));
}

type Tip = { label: string; top: number; left: number };

/**
 * The collapsed sidebar's tooltips: the item's name beside it, on hover and on keyboard focus (not on a mouse click's
 * focus). Escape hides it; the pointer can cross the 8 px gap onto it without it closing (WCAG 1.4.13). It repeats the
 * link's own name (its label stays in the link as sr-only text), so screen readers already have it: no aria-describedby.
 * One at a time, fixed to the window in a portal: the nav scrolls and fades its bottom edge, which would clip it.
 */
function useRailTip(enabled: boolean) {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!enabled) setTip(null);
  }, [enabled]);
  useEffect(() => {
    if (!tip) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setTip(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [tip]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = (label: string, wrapper: Element) => {
    window.clearTimeout(timer.current);
    const r = (wrapper.querySelector("a, button") ?? wrapper).getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2, left: r.right + 8 });
  };
  const later = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setTip(null), 120);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setTip(null);
  };
  /** Spread on the element around the link or button. */
  const tipFor = (label: string) =>
    enabled
      ? {
          onPointerEnter: (e: PointerEvent<HTMLElement>) => e.pointerType !== "touch" && show(label, e.currentTarget),
          onPointerLeave: later,
          // A click opens a menu or a page: the name has done its job, and must not sit over the menu.
          onPointerDown: hide,
          onFocus: (e: FocusEvent<HTMLElement>) => e.target.matches(":focus-visible") && show(label, e.currentTarget),
          onBlur: hide,
        }
      : {};
  const node = tip
    ? createPortal(
        <div
          role="tooltip"
          onPointerEnter={() => window.clearTimeout(timer.current)}
          onPointerLeave={later}
          style={{ top: tip.top, left: tip.left }}
          className="fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground shadow-md"
        >
          {tip.label}
        </div>,
        document.body,
      )
    : null;
  return { tipFor, hideTip: hide, tipNode: node };
}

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
                className={cn(row, "h-10 px-3 pointer-coarse:h-12 collapsed:justify-center collapsed:px-0", isShown(e) ? "bg-accent ring-1 ring-inset ring-control text-foreground" : "text-muted-foreground hover:bg-muted")}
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
      {/* Same 72 px band as the top bar (h-18), so the wordmark lines up with the breadcrumb. Collapsed: the B&C mark (the app icon). */}
      <div className="flex h-18 shrink-0 items-center px-5 collapsed:justify-center collapsed:px-0">
        <Link href="/" aria-label="Bois & Chiffons, Overview" className="inline-block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <BrandLogo height={46} priority className="collapsed:hidden" />
          {rail ? <Image src="/icon.png" alt="" width={40} height={40} className="hidden size-10 rounded-xl collapsed:block" /> : null}
        </Link>
      </div>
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
              className={cn(row, "mt-3 h-12 px-3 collapsed:justify-center collapsed:px-0", pathname.startsWith("/admin") ? "bg-accent ring-1 ring-inset ring-control text-foreground" : "text-muted-foreground hover:bg-muted")}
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
                className={cn(row, iconRow, isShown(overview) ? "bg-accent ring-1 ring-inset ring-control" : "hover:bg-muted")}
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
                  className={cn(row, iconRow, isShown(e) ? "bg-accent ring-1 ring-inset ring-control" : "hover:bg-muted")}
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
        {rail ? (
          // Above the account row (owner's mockup): "‹ Collapse", collapsed "›". Its name says what it does; display:none
          // drops the other one, so it is right before hydration too. aria-expanded comes from React, after hydration.
          <span className="mb-2 block collapsed:flex collapsed:justify-center" {...tipFor("Expand sidebar (Ctrl+B / ⌘B)")}>
            <button
              type="button"
              aria-controls="sidebar"
              aria-expanded={!collapsed}
              aria-keyshortcuts="Control+B Meta+B"
              onClick={() => {
                hideTip();
                setSidebarCollapsed(!collapsed);
              }}
              className={cn(row, "h-10 w-full px-3 text-muted-foreground hover:bg-muted hover:text-foreground collapsed:size-10 collapsed:justify-center collapsed:border collapsed:border-control collapsed:px-0")}
            >
              <ChevronLeft className="size-5 shrink-0 collapsed:hidden" strokeWidth={SHELL_STROKE} aria-hidden="true" />
              <ChevronRight className="hidden size-5 shrink-0 collapsed:block" strokeWidth={SHELL_STROKE} aria-hidden="true" />
              <span aria-hidden="true" className="collapsed:hidden">Collapse</span>
              <span className="sr-only collapsed:hidden">Collapse sidebar</span>
              <span className="sr-only hidden collapsed:inline">Expand sidebar</span>
            </button>
          </span>
        ) : null}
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

/**
 * From 1024 px up: the fixed sidebar, collapsible to a 72 px icon rail (its button, or Ctrl+B / Cmd+B;
 * lib/sidebar-collapse.ts). Collapsed by default under 1280 px, so the page keeps its width there.
 * Below 1024 px (phones and tablets) the same body lives in MobileNav's sheet, always expanded.
 */
export function Sidebar(props: Props) {
  const collapsed = useSidebarCollapsed();
  const wide = useLg();
  useEffect(() => {
    if (!wide) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isCollapseShortcut(e)) return;
      e.preventDefault();
      setSidebarCollapsed(!collapsed);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [wide, collapsed]);
  return (
    <aside
      id="sidebar"
      aria-label="Sidebar"
      data-rail
      className="hidden h-full w-[232px] shrink-0 flex-col overflow-hidden bg-card transition-[width] duration-200 ease-out motion-reduce:transition-none collapsed:w-[72px] lg:flex"
    >
      <SidebarBody {...props} rail />
    </aside>
  );
}

/** Below 1024 px: a Menu button in the top bar that opens the sidebar body as a left sheet, closed again on navigation. */
export function MobileNav(props: Props) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  // Grown to 1024 px the docked sidebar is back: close the sheet, or the nav shows twice.
  const wide = useLg();
  useEffect(() => {
    if (wide) setOpen(false);
  }, [wide]);
  const face = (
    <>
      <Menu className="size-5" strokeWidth={SHELL_STROKE} aria-hidden="true" />
      <span className="sr-only lg:not-sr-only">Menu</span>
    </>
  );
  return (
    // A plain button until hydrated, so the server never renders Radix's useId ids (UntilHydrated).
    <UntilHydrated fallback={<button type="button" aria-haspopup="dialog" className={cn(tool, "lg:hidden")}>{face}</button>}>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className={cn(tool, "lg:hidden")}>{face}</SheetTrigger>
      <SheetContent
        side="left"
        aria-describedby={undefined}
        // Query-only links (/settings?tab=members from Settings) keep the pathname, so the effect above can't see them: close on any link click.
        onClick={(e) => e.target instanceof Element && e.target.closest("a") && setOpen(false)}
        className="flex w-[264px] max-w-[85vw] flex-col bg-card p-0"
      >
        <SheetTitle className="sr-only">Menu</SheetTitle>
        <SidebarBody {...props} />
      </SheetContent>
    </Sheet>
    </UntilHydrated>
  );
}
