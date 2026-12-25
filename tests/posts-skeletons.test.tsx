// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ request: vi.fn(), path: "/", query: "" }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({
  usePathname: () => m.path,
  useSearchParams: () => new URLSearchParams(m.query),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));

import { settingsApi } from "@/components/settings/api";
import { FeaturesProvider } from "@/components/shell/features";
import { ContentPanel, ContentView } from "@/components/workspace/content-panels";
import { DecisionsBox } from "@/components/workspace/decisions-box";
import { PostEditorPage } from "@/components/workspace/post-editor/post-editor-page";
import { PostPreviewPage } from "@/components/workspace/post-preview/preview-page";
import { Workspace } from "@/components/workspace/workspace";
import { filterFromSearch } from "@/lib/calendar-filter";
import CalendarRouteLoading from "@/app/(shell)/calendar/loading";
import PostRouteLoading from "@/app/(shell)/calendar/[postId]/loading";
import ShellLoading from "@/app/(shell)/loading";

const FLAGS = ["posteditor", "scout-ideas", "tasks", "ads", "sales"];
const on = (el: React.ReactNode) => <FeaturesProvider features={FLAGS as never}>{el}</FeaturesProvider>;
const html = (el: React.ReactNode) => {
  const view = render(on(el));
  const markup = view.container.innerHTML;
  view.unmount();
  return markup;
};
const areas = (root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>('[role="status"][aria-busy="true"]')];
const bars = (root: ParentNode = document) => root.querySelectorAll(".skeleton-shimmer").length;
const settle = (ms = 50) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const pending = () => new Promise<never>(() => {});

/** Each URL that contains a key gets its answer (an Error rejects); any other never answers. */
const answer = (by: Record<string, unknown>) =>
  m.request.mockImplementation((url: string) => {
    const hit = Object.entries(by).find(([part]) => url.includes(part));
    return !hit ? pending() : hit[1] instanceof Error ? Promise.reject(hit[1]) : Promise.resolve(hit[1]);
  });
const ZONE = { timeZone: "UTC", timeZoneSet: true };
const post = (id: string, over: object = {}) => ({ id, title: `Post ${id}`, channel: "FACEBOOK_POST", status: "AWAITING_APPROVAL", scheduledFor: "2026-12-18T09:00:00.000Z", brief: null, opportunity: null, publishIssue: null, publishError: null, latest: null, ...over });

let n = 0;
let base = "";
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-17T09:00:00Z") });
  // The polled answers are kept per address: a new one for each test.
  base = `/b${++n}`;
  m.path = "/";
  m.query = "";
  m.request.mockImplementation(pending);
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(pending));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  m.request.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const calendar = () => (
  <ContentPanel previewOn base={base} perms={["content.create", "brand.read"]} me={null} filter={filterFromSearch(new URLSearchParams(m.query))} onFilter={() => {}} onOpen={() => {}} onOpenIdeas={() => {}} />
);

describe("the calendar", () => {
  it.each(["list", "month", "preview", "track"])("%s: both loading.tsx files and the panel draw the same", (view) => {
    m.path = "/calendar";
    localStorage.setItem("cal.view.v1", view);
    const shell = html(<ShellLoading />);
    expect(html(<CalendarRouteLoading />)).toBe(shell);
    const { container } = render(on(calendar()));
    expect(container.innerHTML).toBe(new DOMParser().parseFromString(shell, "text/html").querySelector(".bg-card")!.innerHTML);
    expect(areas().map((a) => a.lastElementChild!.textContent)).toEqual(["Loading calendar"]);
    expect(bars()).toBeGreaterThan(10);
  });

  it.each([["view=track", "month", "Ideas and their posts"], ["at=2026-02", "list", "Awaiting approval"], ["cf_status=awaiting", "track", null]])("?%s opens on its own view over a kept %s", (query, kept, words) => {
    m.path = "/calendar";
    m.query = query;
    localStorage.setItem("cal.view.v1", kept);
    const { container } = render(on(<ShellLoading />));
    if (words) expect(container.textContent).toContain(words);
    else expect(container.textContent).not.toContain("Ideas and their posts");
  });

  it("the bell's link to several posts opens on List over a kept Month", () => {
    m.path = "/calendar";
    localStorage.setItem("cal.view.v1", "month");
    const weeks = (query: string) => {
      m.query = query;
      const { container } = render(on(<ShellLoading />));
      const found = container.querySelectorAll("[style*='--weeks']").length;
      cleanup();
      return found;
    };
    expect(weeks("cf_status=awaiting")).toBeGreaterThan(0);
    expect(weeks("cf_status=awaiting&view=list")).toBe(0);
  });

  it("month: the grid keeps its place until the month's posts are in", async () => {
    localStorage.setItem("cal.view.v1", "month");
    answer({ "time-zone": ZONE, "content?from": pending(), "/content": { items: [post("a")] } });
    const { container } = render(on(calendar()));
    const weeks = () => areas()[0].querySelector("[style*='--weeks']")!.outerHTML;
    const before = weeks();
    await settle();
    expect(screen.getByRole("button", { name: "Next month" })).toBeTruthy();
    expect(areas().map((a) => a.lastElementChild!.textContent)).toEqual(["Loading this month"]);
    expect(weeks()).toBe(before);
    expect(container.querySelector("table,[role=table]")).toBeNull();
  });

  it("reveals the posts once; a failed refresh or a second visit shows them as they are", async () => {
    answer({ "time-zone": ZONE, "/content": { items: [post("a")] } });
    const first = render(on(calendar()));
    expect(bars()).toBeGreaterThan(0);
    await settle();
    const list = screen.getByText("Post a").closest("ol")!;
    expect(list.className).toContain("skeleton-reveal");
    expect(bars()).toBe(0);
    answer({ "/content": new Error("down") });
    await settle(30_000);
    expect(screen.getByText("Post a").closest("ol")).toBe(list);
    expect(bars()).toBe(0);
    first.unmount();
    render(on(calendar()));
    expect(screen.getByText("Post a")).toBeTruthy();
    expect(bars()).toBe(0);
    expect(document.querySelector(".skeleton-reveal")).toBeNull();
  });

  it("the post drawer has one loading area while the list and then the post are read", async () => {
    answer({ "time-zone": ZONE, "content?id": pending(), "/content": { items: [] } });
    render(on(<ContentView base={base} perms={[]} id="x" reelsOn={false} brandId="b" />));
    const area = areas();
    expect(area.map((a) => a.lastElementChild!.textContent)).toEqual(["Loading post"]);
    await settle();
    expect(areas()).toEqual(area);
  });
});

describe("a post's own pages", () => {
  it.each([["edit", PostEditorPage], ["preview", PostPreviewPage]] as const)("%s: every loading.tsx draws the page's own loading", (page, Page) => {
    m.path = `/calendar/p1/${page}`;
    const shell = html(<ShellLoading />);
    expect(html(<CalendarRouteLoading />)).toBe(shell);
    expect(html(<PostRouteLoading />)).toBe(shell);
    const route = new DOMParser().parseFromString(shell, "text/html").body;
    const { container } = render(on(<Page workspaceId="w" brandId={base} postId="p1" perms={["content.create"]} />));
    expect(areas()).toHaveLength(1);
    expect(areas()[0].innerHTML).toBe(areas(route)[0].innerHTML);
    expect(container.firstElementChild!.className).toBe(route.firstElementChild!.className);
    // The way back works while it loads.
    expect(screen.getByRole("link").textContent).toBe(route.querySelector("a, span")!.textContent);
  });
});

describe("the Overview", () => {
  const PERMS = ["agents.read", "analytics.read", "integrations.manage", "brand.read", "tasks.read", "ads.read", "crm.read", "content.approve", "content.create"];
  const overview = (perms = PERMS) => <Workspace workspaceId="w" brandId={base.slice(1)} brandName="Bois" website={null} reelsOn={false} tasksOn adsOn salesOn soonAgents={[]} user={{}} perms={perms} />;
  const layouts = {
    Focus: null,
    Operator: { columns: [{ id: "a", size: 1, panels: ["context", "analytics"] }, { id: "b", size: 2, panels: ["home"] }, { id: "c", size: 1, panels: ["ideas"] }], collapsed: ["context"], heights: {} },
  };

  it.each(Object.entries(layouts))("%s: each panel's own loading is what the route drew, on the kept board", (_, layout) => {
    if (layout) localStorage.setItem("ws.layout.v1", JSON.stringify(layout));
    const route = new DOMParser().parseFromString(html(<ShellLoading />), "text/html").body;
    // The phone's form is beside the board, hidden by CSS: the board's areas, and the activity line's.
    const phone = route.querySelector("[class~='lg:hidden']")!;
    const drawn = areas(route.querySelector("[aria-hidden]")!).filter((a) => !phone.contains(a)).map((a) => a.outerHTML);
    render(on(overview()));
    expect(areas().map((a) => a.outerHTML)).toEqual(drawn);
    expect(drawn.length).toBeGreaterThan(4);
  });

  it("Today waits for every source, then shows in one go and stays through a refresh", async () => {
    // The row looked for is only for people who can run the agents.
    const runs = [...PERMS, "agents.run"];
    const none = { count: 0, tasks: [] };
    const most = { "tasks?view=today": { mine: none, approvals: none, blockers: none }, "audit-reports": { seo: null, geo: null }, opportunities: { opportunities: [], total: 0 } };
    vi.spyOn(settingsApi, "connections").mockRejectedValue(new Error("down"));
    answer(most);
    render(on(overview(runs)));
    await settle();
    const loadingToday = () => areas().some((a) => a.textContent!.includes("Loading your tasks"));
    expect(loadingToday()).toBe(true);
    expect(screen.queryByText(/Check your website/)).toBeNull();
    cleanup();
    base = `/b${++n}`;
    answer({ ...most, "/content": { items: [] } });
    render(on(overview(runs)));
    await settle();
    expect(loadingToday()).toBe(false);
    expect(screen.getByText(/Check your website/).closest("ul")!.className).toContain("skeleton-reveal");
    m.request.mockImplementation(pending);
    act(() => screen.getAllByRole("button", { name: "Try again" })[0].click());
    await settle(10_000);
    expect(loadingToday()).toBe(false);
    expect(screen.getByText(/Check your website/)).toBeTruthy();
  });

  it("the decisions keep their place until every list has answered, and a failed refresh leaves them", async () => {
    const box = () => <DecisionsBox base={base} perms={["content.approve"]} tasksOn={false} isAside={() => false} onOpen={() => {}} onShowPanel={() => {}} />;
    answer({ "/content": { items: [post("a")] } });
    render(box());
    await settle();
    expect(areas()).toHaveLength(1);
    answer({ "/content": { items: [post("a")] }, opportunities: new Error("down") });
    cleanup();
    base = `/b${++n}`;
    render(box());
    await settle();
    expect(areas()).toHaveLength(0);
    expect(screen.getByText("Post a")).toBeTruthy();
    answer({ "/content": new Error("down") });
    await settle(30_000);
    expect(screen.getByText("Post a")).toBeTruthy();
  });
});
