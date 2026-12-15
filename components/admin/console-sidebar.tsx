"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Building2, ChartColumn, Coins, Cpu, CreditCard, LayoutDashboard, ScrollText, Users, type LucideIcon } from "lucide-react";
import { ConsoleAccountMenu } from "@/components/admin/console-account-menu";
import { usePendingHref } from "@/components/nav/nav-progress";
import type { AccountPerson } from "@/components/shell/account-trigger";
import { navRow, SHELL_STROKE } from "@/components/shell/icon";
import { NavSheet, RailCollapseButton, RailFrame, RailLogo, useRailTip, useSidebarCollapsed } from "@/components/shell/rail";
import { CONSOLE_NAV, consoleNavFor } from "@/lib/console-nav";
import { cn } from "@/lib/utils";

// Every row needs one: the collapsed sidebar shows only the icon.
const ICONS: Record<string, LucideIcon> = {
  overview: LayoutDashboard,
  workspaces: Building2,
  people: Users,
  plans: CreditCard,
  spend: ChartColumn,
  rates: Coins,
  activity: Activity,
  logs: ScrollText,
  models: Cpu,
};

type Props = { user: Omit<AccountPerson, "roleLabel"> };

/** `rail`: the docked sidebar, the one that collapses; the phone sheet always shows it expanded. */
function ConsoleSidebarBody({ user, rail = false }: Props & { rail?: boolean }) {
  const collapsedNow = useSidebarCollapsed();
  const collapsed = rail && collapsedNow;
  const { tipFor, hideTip, tipNode } = useRailTip(collapsed);
  const active = consoleNavFor(usePathname());
  // While a clicked link's page loads, mark where it goes at once; aria-current stays on the page you are on.
  const pending = usePendingHref();
  const shown = pending ? consoleNavFor(pending) : active;

  return (
    <>
      <RailLogo href="/admin" label="Bois & Chiffons, Platform admin" rail={rail} />
      <p className="mt-3 px-8 text-xs font-medium text-muted-foreground collapsed:sr-only">Platform admin</p>
      <nav aria-label="Platform admin" onScroll={hideTip} className="mt-3 min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-6">
        <ul className="mx-5 flex flex-col gap-1 collapsed:mx-3">
          {CONSOLE_NAV.map((e) => {
            const Icon = ICONS[e.id];
            return (
              <li key={e.id} {...tipFor(e.label)}>
                <Link
                  href={e.href}
                  aria-current={active?.id === e.id ? "page" : undefined}
                  className={cn(
                    navRow,
                    "h-10 px-3 pointer-coarse:h-12 collapsed:justify-center collapsed:px-0",
                    // Under its section, its name lines up with the section's; collapsed, it is an icon row like the others.
                    e.under && "pl-11",
                    // The section of an open sub-item reads as active (ink, no box), but only the sub-item is the page.
                    shown?.id === e.id ? "bg-accent text-foreground ring-1 ring-inset ring-control" : shown?.under === e.id ? "font-medium text-foreground hover:bg-muted" : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  <Icon className={cn("size-5 shrink-0", e.under && "hidden collapsed:block")} strokeWidth={SHELL_STROKE} aria-hidden="true" />
                  <span className="truncate collapsed:sr-only">{e.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="mx-5 border-t border-border py-3 collapsed:mx-3">
        {rail ? <RailCollapseButton collapsed={collapsed} tipFor={tipFor} hideTip={hideTip} /> : null}
        <span className="block" {...tipFor(user.name ?? user.email ?? "Account")}>
          <ConsoleAccountMenu {...user} />
        </span>
      </div>
      {tipNode}
    </>
  );
}

/** The platform admin console's sidebar, from 1024 px up: the workspace sidebar's frame and collapse, with the console's own sections. */
export function ConsoleSidebar(props: Props) {
  return (
    <RailFrame>
      <ConsoleSidebarBody {...props} rail />
    </RailFrame>
  );
}

/** Below 1024 px: the same in the Menu sheet. */
export function ConsoleMobileNav(props: Props) {
  return (
    <NavSheet>
      <ConsoleSidebarBody {...props} />
    </NavSheet>
  );
}
