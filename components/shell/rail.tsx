"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, Menu } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { navRow, SHELL_STROKE, tool } from "@/components/shell/icon";
import { UntilHydrated } from "@/components/shell/until-hydrated";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useLg } from "@/lib/media-query";
import { COLLAPSED_BY_DEFAULT, isCollapseShortcut, SIDEBAR_COLLAPSE_EVENT, SIDEBAR_COLLAPSED_KEY } from "@/lib/sidebar-collapse";
import { cn } from "@/lib/utils";

/** The frame the workspace sidebar and the platform admin console's sidebar share: nothing here knows what they list. */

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
export const useSidebarCollapsed = () => useSyncExternalStore(subscribe, read, () => false);

export function setSidebarCollapsed(collapsed: boolean) {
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
export function useRailTip(enabled: boolean) {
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
  /** React also hands the wrapper the events of a dialog opened from inside it, which sits elsewhere on the page. */
  const within = (e: { currentTarget: HTMLElement; target: EventTarget }) => e.currentTarget.contains(e.target as Node);
  /** Spread on the element around the link or button. */
  const tipFor = (label: string) =>
    enabled
      ? {
          onPointerEnter: (e: PointerEvent<HTMLElement>) => e.pointerType !== "touch" && within(e) && show(label, e.currentTarget),
          onPointerLeave: later,
          // A click opens a menu or a page: the name has done its job, and must not sit over the menu.
          onPointerDown: hide,
          onFocus: (e: FocusEvent<HTMLElement>) => within(e) && e.target.matches(":focus-visible") && show(label, e.currentTarget),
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

/** Same 72 px band as the top bar (h-18), so the wordmark lines up with the breadcrumb. Collapsed: the B&C mark (the app icon). */
export function RailLogo({ href, label, rail }: { href: string; label: string; rail: boolean }) {
  return (
    <div className="flex h-18 shrink-0 items-center px-5 collapsed:justify-center collapsed:px-0">
      <Link href={href} aria-label={label} className="inline-block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <BrandLogo height={46} priority className="collapsed:hidden" />
        {rail ? <Image src="/icon.png" alt="" width={40} height={40} className="hidden size-10 rounded-xl collapsed:block" /> : null}
      </Link>
    </div>
  );
}

/**
 * Above the account row (owner's mockup): "‹ Collapse", collapsed "›". Its name says what it does; display:none
 * drops the other one, so it is right before hydration too. aria-expanded comes from React, after hydration.
 */
export function RailCollapseButton({ collapsed, tipFor, hideTip }: { collapsed: boolean } & Pick<ReturnType<typeof useRailTip>, "tipFor" | "hideTip">) {
  return (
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
        className={cn(navRow, "h-10 w-full px-3 text-muted-foreground hover:bg-muted hover:text-foreground collapsed:size-10 collapsed:justify-center collapsed:border collapsed:border-control collapsed:px-0")}
      >
        <ChevronLeft className="size-5 shrink-0 collapsed:hidden" strokeWidth={SHELL_STROKE} aria-hidden="true" />
        <ChevronRight className="hidden size-5 shrink-0 collapsed:block" strokeWidth={SHELL_STROKE} aria-hidden="true" />
        <span aria-hidden="true" className="collapsed:hidden">Collapse</span>
        <span className="sr-only collapsed:hidden">Collapse sidebar</span>
        <span className="sr-only hidden collapsed:inline">Expand sidebar</span>
      </button>
    </span>
  );
}

/**
 * From 1024 px up: the fixed sidebar, collapsible to a 72 px icon rail (its button, or Ctrl+B / Cmd+B;
 * lib/sidebar-collapse.ts). Collapsed by default under 1280 px, so the page keeps its width there.
 * Below 1024 px (phones and tablets) the same body lives in NavSheet, always expanded.
 */
export function RailFrame({ children }: { children: ReactNode }) {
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
      {children}
    </aside>
  );
}

/** Below 1024 px: a Menu button in the top bar that opens the sidebar body as a left sheet, closed again on navigation. */
export function NavSheet({ children }: { children: ReactNode }) {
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
        {children}
      </SheetContent>
    </Sheet>
    </UntilHydrated>
  );
}
