import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/admin" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
// Past hydration: the menu is a plain button before it (UntilHydrated).
vi.mock("@/components/shell/until-hydrated", () => ({ UntilHydrated: ({ children }: { children?: ReactNode }) => children }));
// The menu's contents open in a portal: render them in place.
vi.mock("@/components/ui/dropdown-menu", () => {
  const Box = ({ children }: { children?: ReactNode }) => createElement("div", null, children);
  return {
    DropdownMenu: Box,
    DropdownMenuContent: Box,
    DropdownMenuLabel: Box,
    DropdownMenuTrigger: ({ children }: { children?: ReactNode }) => createElement("button", null, children),
    DropdownMenuItem: ({ children }: { children?: ReactNode }) => createElement("div", { role: "menuitem" }, children),
    DropdownMenuSeparator: () => createElement("hr"),
  };
});

import { ConsoleAccountMenu } from "@/components/admin/console-account-menu";
import { ConsoleSidebar } from "@/components/admin/console-sidebar";
import { AccountMenu } from "@/components/workspace/account-menu";
import { finishNavigation, startNavigation } from "@/components/nav/nav-progress";
import { CONSOLE_NAV, consoleNavFor } from "@/lib/console-nav";

const user = { name: "Ada", email: "ada@example.com" };
const links = (path: string, openRequests?: number) => {
  nav.pathname = path;
  const html = renderToStaticMarkup(createElement(ConsoleSidebar, { user, openRequests }));
  const all = html.match(/<a [^>]*>(?:(?!<\/a>).)*<\/a>/g) ?? [];
  return { html, all, link: (label: string) => all.find((a) => a.includes(`>${label}<`)) ?? "" };
};

describe("consoleNavFor", () => {
  it("finds the section of a page and of the pages under it", () => {
    expect(consoleNavFor("/admin")?.label).toBe("Overview");
    expect(consoleNavFor("/admin/workspaces")?.label).toBe("Workspaces");
    expect(consoleNavFor("/admin/workspaces/w1/spend")?.label).toBe("Workspaces");
    expect(consoleNavFor("/admin/people/u1?x=1")?.label).toBe("People");
    expect(consoleNavFor("/admin/rates")?.label).toBe("Currency rates");
  });
  it("matches whole path segments and nothing outside the console", () => {
    expect(consoleNavFor("/admin/peoples")).toBeNull();
    expect(consoleNavFor("/administrators")).toBeNull();
    expect(consoleNavFor("/")).toBeNull();
  });
});

describe("the console sidebar", () => {
  afterEach(() => finishNavigation());

  it("lists the sections in the owner's order, with Currency rates under Usage & Spend", () => {
    const { all } = links("/admin");
    const order = all.slice(1).map((a) => a.match(/href="([^"]*)"/)![1]);
    expect(order).toEqual(["/admin", "/admin/workspaces", "/admin/people", "/admin/requests", "/admin/plans", "/admin/spend", "/admin/rates", "/admin/activity", "/admin/logs", "/admin/models"]);
    expect(CONSOLE_NAV.filter((e) => e.under).map((e) => [e.id, e.under])).toEqual([["rates", "spend"]]);
  });

  it("marks only the open page as current", () => {
    for (const [path, label] of [["/admin", "Overview"], ["/admin/workspaces/w1", "Workspaces"], ["/admin/spend", "Usage &amp; Spend"], ["/admin/rates", "Currency rates"]]) {
      const { html, link } = links(path);
      expect(html.match(/aria-current/g), path).toHaveLength(1);
      expect(link(label), path).toContain('aria-current="page"');
      expect(link(label), path).toContain("ring-card-line");
    }
  });

  it("highlights Usage & Spend, without calling it the current page, while Currency rates is open", () => {
    const parent = links("/admin/rates").link("Usage &amp; Spend");
    expect(parent).toContain("text-foreground");
    expect(parent).not.toContain("text-muted-foreground");
    expect(parent).not.toContain("aria-current");
    expect(links("/admin/logs").link("Usage &amp; Spend")).toContain("text-muted-foreground");
  });

  it("gives every row an icon and a name, Currency rates included, expanded and collapsed", () => {
    for (const a of links("/admin").all.slice(1)) {
      expect(a).toContain("<svg");
      expect(a).toContain("collapsed:sr-only");
    }
    expect(links("/admin").link("Currency rates")).not.toMatch(/<svg[^>]*hidden /);
  });

  it("counts the open requests beside Requests, and shows nothing at 0 or when they weren't counted", () => {
    const row = (n?: number) => links("/admin", n).link("Requests");
    const seen = (n?: number) => row(n).replace(/<[^>]+>/g, "");
    expect([seen(3), seen(99), seen(100)]).toEqual(["Requests3", "Requests99", "Requests99+"]);
    expect(row(3)).toContain('aria-label="Requests, 3 open"');
    expect(row(100)).toContain('aria-label="Requests, 99+ open"');
    for (const none of [0, undefined]) {
      expect(seen(none)).toBe("Requests");
      expect(row(none)).not.toContain("aria-label");
    }
    // Collapsed: a dot instead of the number.
    expect(links("/admin", 3).link("Requests")).toMatch(/collapsed:hidden">3<.*hidden size-2 [^"]*collapsed:block/);
    expect(links("/admin", 3).link("People")).not.toContain("collapsed:block");
  });

  it("marks the clicked section at once while its page loads", () => {
    startNavigation("/admin/people");
    const { link } = links("/admin");
    expect(link("People")).toContain("ring-card-line");
    expect(link("People")).not.toContain("aria-current");
    expect(link("Overview")).toContain('aria-current="page"');
    expect(link("Overview")).not.toContain("ring-card-line");
  });
});

describe("the workspace account menu", () => {
  it("lists only the pages and Sign out: the rest is in Settings, My account (owner, 2026-12-17)", () => {
    const html = renderToStaticMarkup(createElement(AccountMenu, user));
    expect([...html.matchAll(/role="menuitem">(.*?)<\/div>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim())).toEqual(["Agent log", "Settings", "Sign out"]);
  });
});

describe("the console account menu", () => {
  it("shows the name, the e-mail address and Sign out, and nothing else", () => {
    const html = renderToStaticMarkup(createElement(ConsoleAccountMenu, user));
    expect(html).toContain("Ada");
    expect(html).toContain("ada@example.com");
    expect(html.match(/role="menuitem"/g)).toHaveLength(1);
    expect(html).toContain("Sign out");
    expect(html).not.toContain("<a ");
  });
});
