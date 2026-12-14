import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/library", search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { currentNavigation, finishNavigation, linkTarget, startNavigation } from "@/components/nav/nav-progress";
import { MobileNav, Sidebar } from "@/components/shell/sidebar";

const here = new URL("http://app.test/library?x=1");
const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
const link = (href: string, attrs: { target?: string; download?: boolean } = {}) => ({
  href: new URL(href, here).href,
  target: attrs.target ?? "",
  hasAttribute: (n: string) => n === "download" && !!attrs.download,
});

describe("linkTarget", () => {
  it("starts on a plain click on another page of this site", () => {
    expect(linkTarget(click, link("/products"), here)).toBe("/products");
    expect(linkTarget(click, link("/library?x=2"), here)).toBe("/library?x=2");
    expect(linkTarget(click, link("/tasks", { target: "_self" }), here)).toBe("/tasks");
  });
  it("ignores other sites, new tabs, downloads, modifier keys, other buttons, the same page and #hash links", () => {
    expect(linkTarget(click, link("https://example.com/products"), here)).toBeNull();
    expect(linkTarget(click, link("/products", { target: "_blank" }), here)).toBeNull();
    expect(linkTarget(click, link("/file.csv", { download: true }), here)).toBeNull();
    for (const k of ["metaKey", "ctrlKey", "shiftKey", "altKey"]) expect(linkTarget({ ...click, [k]: true }, link("/products"), here)).toBeNull();
    expect(linkTarget({ ...click, button: 1 }, link("/products"), here)).toBeNull();
    expect(linkTarget(click, link("/library?x=1"), here)).toBeNull();
    expect(linkTarget(click, link("#content"), here)).toBeNull();
    expect(linkTarget(click, null, here)).toBeNull();
  });
});

describe("navigation progress", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("loads until the new page arrives, then fills and hides", () => {
    startNavigation("/products");
    expect(currentNavigation()).toEqual({ state: "loading", href: "/products" });
    finishNavigation(); // NavProgress calls this when the pathname or query changes
    expect(currentNavigation().state).toBe("done");
    vi.advanceTimersByTime(400);
    expect(currentNavigation().state).toBe("idle");
  });

  it("finishing with nothing in flight does nothing (first render, a page you were already on)", () => {
    finishNavigation();
    expect(currentNavigation().state).toBe("idle");
  });

  it("gives up after 15 s when the page never arrives", () => {
    startNavigation("/products");
    vi.advanceTimersByTime(14_999);
    expect(currentNavigation().state).toBe("loading");
    vi.advanceTimersByTime(1);
    expect(currentNavigation()).toEqual({ state: "idle", href: null });
  });
});

describe("sidebar while a page loads", () => {
  const props = {
    brands: [],
    workspaces: [],
    activeWorkspaceId: "w1",
    activeBrandId: null,
    canCreateBrand: false,
    platformAdmin: false,
    features: ["automations" as const],
    perms: ["products.read"],
    workspacePerms: [],
    user: { name: "Ana" },
  };
  const navLink = (html: string, label: string) => html.match(/<a [^>]*>(?:(?!<\/a>).)*<\/a>/g)?.find((a) => a.includes(`>${label}<`)) ?? "";
  afterEach(() => finishNavigation());

  it("marks the clicked item at once, keeps aria-current on the page you are on", () => {
    nav.pathname = "/";
    const before = renderToStaticMarkup(createElement(Sidebar, props));
    expect(navLink(before, "Overview")).toContain("bg-accent");

    startNavigation("/automations");
    const html = renderToStaticMarkup(createElement(Sidebar, props));
    const overview = navLink(html, "Overview");
    const automations = navLink(html, "Automations");
    expect(automations).toContain("bg-accent");
    expect(automations).not.toContain("aria-current");
    expect(overview).not.toContain("bg-accent");
    expect(overview).toContain('aria-current="page"');
  });

  it("does the same for an agent", () => {
    nav.pathname = "/";
    startNavigation("/performance");
    const surge = renderToStaticMarkup(createElement(Sidebar, props)).match(/<a [^>]*href="\/performance"[^>]*>/)?.[0] ?? "";
    expect(surge).toContain("bg-accent");
    expect(surge).not.toContain("aria-current");
  });
});

describe("sidebar order", () => {
  const props = {
    brands: [],
    workspaces: [],
    activeWorkspaceId: "w1",
    activeBrandId: null,
    canCreateBrand: false,
    platformAdmin: false,
    features: ["ads", "automations", "blog", "tasks", "library", "inbox"] as const,
    perms: ["ads.read", "agents.read", "tasks.read", "inbox.read", "integrations.manage", "brand.read"],
    workspacePerms: [],
    user: { name: "Ana" },
  };
  const at = (html: string, text: string) => {
    const i = html.indexOf(text);
    expect(i, text).toBeGreaterThan(-1);
    return i;
  };

  it("lists the Overview, then the agents in the owner's order, then Automations, Blog, Create and Customers", () => {
    nav.pathname = "/";
    const html = renderToStaticMarkup(createElement(Sidebar, props));
    const order = [">Overview<", ">Pace<", ">Wave<", ">Beat<", ">Surge<", ">Drift<", ">Spark<", ">Echo<", ">Hum<", ">Automations<", ">Blog<", ">Create<", ">Brand &amp; photos<", ">Customers<", ">Inbox<"];
    const positions = order.map((t) => at(html, t));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("has no Business context, Products, Connections, Website or Performance tasks link", () => {
    const html = renderToStaticMarkup(createElement(Sidebar, props));
    for (const href of ["/context", "/products", "/connections", "/tasks?area=website", "/tasks?area=seo"]) expect(html).not.toContain(`href="${href}`);
    for (const label of ["Business context", ">Products<", ">Connections<", ">Website<", "Performance tasks"]) expect(html).not.toContain(label);
  });

  it("shows Pace with its green icon and Performance report, and roles for Wave and Surge", () => {
    const html = renderToStaticMarkup(createElement(Sidebar, props));
    const pace = html.match(/<a [^>]*href="\/ads"[^>]*>(?:(?!<\/a>).)*<\/a>/)?.[0] ?? "";
    expect(pace).toMatch(/src="[^"]*pace\.svg/);
    expect(pace).toContain("Performance report");
    expect(html).toContain("Content calendar");
    expect(html).toContain("Growth report<");
  });

  it("has no Pulse and no Your agents heading; the Overview wears Pulse's old pink icon in the agents' container", () => {
    nav.pathname = "/";
    const html = renderToStaticMarkup(createElement(Sidebar, props));
    expect(html).not.toContain("Pulse");
    expect(html).not.toContain("Finance");
    expect(html).not.toContain("Your agents");
    const overview = html.match(/<a [^>]*>(?:(?!<\/a>).)*<\/a>/g)?.find((x) => x.includes(">Overview<") && x.includes('href="/"')) ?? "";
    expect(overview).toMatch(/src="[^"]*overview\.svg/);
    expect(overview).toContain("size-9");
  });

  it("has the Collapse button above the account row, named for what it does, with Ctrl+B", () => {
    const html = renderToStaticMarkup(createElement(Sidebar, props));
    const button = html.match(/<button [^>]*aria-keyshortcuts="Control\+B Meta\+B"[^>]*>(?:(?!<\/button>).)*<\/button>/)?.[0] ?? "";
    expect(button).toContain(">Collapse<");
    expect(button).toContain("Collapse sidebar");
    expect(button).toContain("Expand sidebar");
    expect(button).toContain('aria-controls="sidebar"');
    expect(html.indexOf("Control+B")).toBeLessThan(html.indexOf(", account menu"));
    // The docked sidebar is the collapsible one; its look comes from the html's data-sidebar, set before paint.
    expect(html).toMatch(/<aside [^>]*id="sidebar"[^>]*data-rail/);
    // Docked from 1024 px (owner, 2026-12-14); the Menu sheet is for narrower windows only.
    expect(html.match(/<aside [^>]*id="sidebar"[^>]*>/)?.[0]).toMatch(/\blg:flex\b/);
  });

  it("keeps every label in the links' names, so a collapsed sidebar still reads them", () => {
    const html = renderToStaticMarkup(createElement(Sidebar, props));
    for (const label of ["Overview", "Pace", "Automations", "Brand &amp; photos", "Inbox"]) {
      const a = html.match(/<a [^>]*>(?:(?!<\/a>).)*<\/a>/g)?.find((x) => x.includes(`>${label}<`)) ?? "";
      expect(a, label).toContain("collapsed:sr-only");
    }
  });

  it("gives the phone menu no Collapse button, and hides its Menu button from 1024 px", () => {
    const html = renderToStaticMarkup(createElement(MobileNav, props));
    expect(html).not.toContain("Control+B");
    expect(html).toMatch(/<button [^>]*class="[^"]*\blg:hidden\b/);
  });

  it("leaves Pace out without ads.read", () => {
    const html = renderToStaticMarkup(createElement(Sidebar, { ...props, perms: ["brand.read"] }));
    expect(html).not.toContain(">Pace<");
    expect(html).not.toContain('href="/ads"');
  });
});

describe("collapsed sidebar icons", () => {
  it("gives every main, Create and Customers row an icon, since the collapsed sidebar shows only that", async () => {
    const { NAV } = await import("@/lib/nav");
    nav.pathname = "/";
    const all = NAV.filter((e) => ["main", "create", "customers"].includes(e.group) && e.id !== "overview");
    const features = [...new Set(all.flatMap((e) => (e.feature ? [e.feature] : [])))];
    const html = renderToStaticMarkup(createElement(Sidebar, { brands: [], workspaces: [], activeWorkspaceId: "w1", activeBrandId: null, canCreateBrand: false, platformAdmin: false, features, perms: ["inbox.read"], workspacePerms: [], user: { name: "Ana" } }));
    for (const e of all) {
      const a = html.match(/<a [^>]*>(?:(?!<\/a>).)*<\/a>/g)?.find((x) => x.includes(`>${e.label.replace("&", "&amp;")}<`)) ?? "";
      expect(a, e.id).toContain("<svg");
    }
  });
});
