// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Resting on the Overview, Calendar or Channels link reads that page's first answers ahead, and the page then uses them. */
const m = vi.hoisted(() => ({ request: vi.fn(), pathname: "/products" }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => m.pathname, useSearchParams: () => new URLSearchParams() }));

import { FeaturesProvider } from "@/components/shell/features";
import { Sidebar } from "@/components/shell/sidebar";
import { SocialLanding } from "@/components/social/social-landing";
import { ContentPanel } from "@/components/workspace/content-panels";
import { PAGE_READS } from "@/components/workspace/page-reads";
import { fetchAhead, fetchShared, sharedResponse, subscribeShared } from "@/components/workspace/use-job";
import { Workspace } from "@/components/workspace/workspace";
import type { WebFeature } from "@/lib/features";

const ALL = ["brand.read", "agents.read", "tasks.read"];
const facets = { platforms: [], unassigned: 0, shortlisted: 0, shortlistedFree: 0, ideas: 7, tabs: {}, stale: 0 };
const workflow = { id: "wf", status: "DONE", source: "web", createdAt: new Date(Date.now() - 86_400_000).toISOString(), input: { targets: [] }, stages: [], posts: {}, unchecked: 0 };
const answer = async (u: string) => {
  if (u.endsWith("/content-workflows/wf")) return { workflow };
  if (u.includes("time-zone")) return { timeZone: "UTC", timeZoneSet: true };
  if (u.endsWith("/audit-reports")) return { seo: null, geo: null };
  if (u.endsWith("/upcoming")) return { website: { tasks: [], total: 0 }, milestones: { items: [], total: 0 } };
  const none = { tasks: [], total: 0 };
  if (u.includes("tasks?view=today")) return { mine: none, approvals: none, blockers: none };
  return { items: [], docs: [], events: [], agents: [], opportunities: [], total: 0, facets, workflows: [workflow], connections: [], providers: [], campaigns: [], channels: [], competitors: [], sources: [] };
};
const urls = () => m.request.mock.calls.map(([u]) => String(u));

let n = 0;
let brand = "";
const baseOf = (b: string) => `/api/v1/workspaces/w/brands/${b}`;
const paths = () => urls().map((u) => u.replace(`${baseOf(brand)}/`, "")).sort();

const OVERVIEW = ["content", "opportunities", "opportunities?status=shortlisted&limit=5&facets=0", "tasks?view=today"];
const CARD = ["content-workflows", "content-workflows/wf", "opportunities?status=review&limit=1"];

function side({ perms = ALL, features = ["tasks"], b = brand }: { perms?: string[]; features?: string[]; b?: string } = {}) {
  return <Sidebar brands={[{ id: b, displayName: "Oak" } as never]} workspaces={[]} activeWorkspaceId="w" activeBrandId={b} canCreateBrand={false} features={features as WebFeature[]} perms={perms} workspacePerms={[]} user={{ name: "Ana" }} />;
}
const link = (href: string) => document.querySelector(`nav a[href="${href}"]`)!;
const enter = (el: Element, pointerType = "mouse") => fireEvent.pointerEnter(el, { pointerType });
const leave = (el: Element) => fireEvent.pointerLeave(el, { pointerType: "mouse" });
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  brand = `ahead${++n}`;
  m.pathname = "/products";
  localStorage.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  m.request.mockReset();
  m.request.mockImplementation(answer);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the links", () => {
  beforeEach(() => void vi.useFakeTimers());

  it("reads the Overview after 100 ms on its link, not before, and once per page view", async () => {
    const view = render(side());
    enter(link("/"));
    await wait(99);
    expect(urls()).toEqual([]);
    await wait(1);
    expect(paths()).toEqual(OVERVIEW);
    leave(link("/"));
    await wait(60_000);
    enter(link("/"));
    await wait(500);
    expect(urls()).toHaveLength(OVERVIEW.length);
    // Another page: its own page view, and the answers no page used are gone.
    m.pathname = "/reels";
    view.rerender(side());
    enter(link("/"));
    await wait(500);
    expect(urls()).toHaveLength(2 * OVERVIEW.length);
  });

  it("reads the calendar from Wave's link", async () => {
    render(side());
    enter(link("/calendar"));
    await wait(100);
    expect(paths()).toEqual(["content", ...CARD, "time-zone"].sort());
  });

  it("nothing when the pointer leaves first, for a finger or a pen, or for the page already open", async () => {
    m.pathname = "/calendar";
    render(side());
    enter(link("/"));
    await wait(60);
    leave(link("/"));
    await wait(500);
    enter(link("/"), "touch");
    await wait(500);
    enter(link("/"), "pen");
    await wait(500);
    enter(link("/calendar"));
    await wait(500);
    expect(urls()).toEqual([]);
  });

  it("nothing after the sidebar is gone, or for a link to another page", async () => {
    const view = render(side());
    enter(link("/competitors"));
    await wait(500);
    enter(link("/"));
    view.unmount();
    await wait(500);
    expect(urls()).toEqual([]);
  });

  it("the same for keyboard focus, but not for a click's focus", async () => {
    let keyboard = false;
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, s: string) {
      return s === ":focus-visible" ? keyboard : matches.call(this, s);
    });
    render(side());
    fireEvent.focus(link("/"));
    await wait(500);
    expect(urls()).toEqual([]);
    keyboard = true;
    fireEvent.focus(link("/"));
    await wait(60);
    fireEvent.blur(link("/"));
    await wait(500);
    expect(urls()).toEqual([]);
    fireEvent.focus(link("/"));
    await wait(100);
    expect(paths()).toEqual(OVERVIEW);
  });

  it("nothing while offline or when the browser saves data", async () => {
    render(side());
    vi.stubGlobal("navigator", { onLine: false });
    enter(link("/"));
    await wait(500);
    leave(link("/"));
    vi.stubGlobal("navigator", { onLine: true, connection: { saveData: true } });
    enter(link("/"));
    await wait(500);
    expect(urls()).toEqual([]);
  });

  it("only what the role and the workspace's flags allow", async () => {
    const hover = async (href: string, over: Parameters<typeof side>[0]) => {
      m.request.mockClear();
      brand = `ahead${++n}`;
      render(side(over));
      enter(link(href));
      await wait(500);
      cleanup();
      return paths();
    };
    const noTasks = OVERVIEW.filter((p) => !p.startsWith("tasks"));
    expect(await hover("/", { perms: ["brand.read"] })).toEqual(noTasks);
    expect(await hover("/", { features: [] })).toEqual(noTasks);
    expect(await hover("/calendar", { perms: ["brand.read"] })).toEqual(["content", "time-zone"]);
    expect(await hover("/", { perms: ["agents.read", "tasks.read"] })).toEqual([]);
    expect(await hover("/calendar", { perms: ["agents.read"] })).toEqual([]);
  });

  it("a brand switch: the waiting read is dropped, and the next one is for the new brand", async () => {
    const view = render(side());
    enter(link("/"));
    await wait(60);
    view.rerender(side({ b: `${brand}x` }));
    await wait(500);
    expect(urls()).toEqual([]);
    leave(link("/"));
    enter(link("/"));
    await wait(500);
    expect(urls()).toHaveLength(OVERVIEW.length);
    expect(urls().every((u) => u.startsWith(`${baseOf(`${brand}x`)}/`))).toBe(true);
    expect(sharedResponse(`${baseOf(brand)}/content`)).toBeUndefined();
  });

  it("the calendar's Channels link reads what the Social page still needs", async () => {
    m.pathname = "/calendar";
    render(<ContentPanel base={baseOf(brand)} perms={ALL} me={null} filter={{}} onFilter={() => {}} onOpen={() => {}} />);
    await wait(500);
    expect(paths()).not.toContain("content/summary");
    const before = urls().length;
    enter(screen.getByRole("link", { name: "Channels" }));
    await wait(100);
    expect(paths()).toContain("content/summary");
    expect(urls()).toHaveLength(before + 1);
  });
});

describe("fetchAhead", () => {
  beforeEach(() => void vi.useFakeTimers());
  const url = () => `${baseOf(brand)}/one`;

  it("drops an answer no page showed within 10 s, and keeps one that is shown", async () => {
    await fetchAhead(url());
    await wait(9_999);
    expect(sharedResponse(url())).toBeDefined();
    await wait(1);
    expect(sharedResponse(url())).toBeUndefined();
    await fetchAhead(url());
    const off = subscribeShared(url(), () => {});
    await wait(20_000);
    expect(sharedResponse(url())).toBeDefined();
    off();
  });

  it("joins a read on its way, and leaves an answer a page already has alone", async () => {
    await Promise.all([fetchShared(url()), fetchAhead(url())]);
    await fetchAhead(url());
    expect(urls()).toEqual([url()]);
    await wait(20_000);
    expect(sharedResponse(url())).toBeDefined();
  });

  it("keeps a newer answer that replaced it", async () => {
    await fetchAhead(url());
    await wait(5_000);
    await fetchShared(url(), true);
    await wait(20_000);
    expect(sharedResponse(url())).toBeDefined();
  });
});

describe("the pages", () => {
  const pages = {
    "/": () => <Workspace workspaceId="w" brandId={brand} brandName="Oak" website={null} reelsOn={false} tasksOn soonAgents={[]} user={{ id: "u" }} perms={ALL} />,
    "/calendar": () => <ContentPanel base={baseOf(brand)} perms={ALL} me={null} filter={{}} onFilter={() => {}} onOpen={() => {}} />,
    "/social": () => <SocialLanding workspaceId="w" brandId={brand} canSeeConnections={false} canManageConnections={false} blogOn={false} perms={ALL} />,
  };
  const open = (href: string) => {
    m.pathname = href;
    render(<FeaturesProvider features={["tasks"]}>{pages[href as keyof typeof pages]()}</FeaturesProvider>);
  };
  const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 30)))); };
  const ahead = (href: string) => PAGE_READS[href](baseOf(brand), (p) => ALL.includes(p), ["tasks"]);
  const count = (all: string[], u: string) => all.filter((x) => x === u).length;

  it("every page read ahead is one of these", () => expect(Object.keys(PAGE_READS).sort()).toEqual(Object.keys(pages).sort()));

  it.each(Object.keys(pages))("%s asks for every address read ahead by itself, so the two can't drift apart", async (href) => {
    ahead(href);
    await settle();
    const early = paths();
    expect(early.length).toBeGreaterThan(2);
    m.request.mockClear();
    brand = `ahead${++n}`;
    open(href);
    await settle();
    expect(paths()).toEqual(expect.arrayContaining(early));
  });

  it.each(Object.keys(pages))("%s uses the answers, or joins the requests, without asking again", async (href) => {
    for (const wait of [settle, async () => {}]) {
      m.request.mockClear();
      brand = `ahead${++n}`;
      ahead(href);
      const early = new Set(urls());
      await wait();
      open(href);
      await settle();
      for (const u of early) expect([u, count(urls(), u)]).toEqual([u, 1]);
      cleanup();
    }
  });

  it.each(Object.keys(pages))("%s asks again for what failed early, and nothing is thrown", async (href) => {
    m.request.mockImplementation(async () => { throw new Error("offline"); });
    ahead(href);
    await settle();
    const early = new Set(urls());
    m.request.mockClear();
    m.request.mockImplementation(answer);
    open(href);
    await settle();
    for (const u of early) expect([u, count(urls(), u)]).toEqual([u, 1]);
  });
});
