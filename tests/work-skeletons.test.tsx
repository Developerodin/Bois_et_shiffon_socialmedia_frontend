// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const at = vi.hoisted(() => ({ path: "/", query: "" }));
const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({
  usePathname: () => at.path,
  useSearchParams: () => new URLSearchParams(at.query),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import AdminRouteLoading from "@/app/(console)/admin/loading";
import { CurrencyRates } from "@/components/admin/currency-rates";
import { AiModelsTab } from "@/components/settings/ai-models-tab";
import { AgentsBoard } from "@/components/agents/agents-board";
import { ContextBoard } from "@/components/context/context-board";
import { LibraryBoard } from "@/components/library/library-board";
import { ShootDetail } from "@/components/photoshoot/shoot-detail";
import { Studio } from "@/components/photoshoot/studio";
import { ReelsHome } from "@/components/reels/home";
import { ReelPage } from "@/components/reels/reel-page";
import { ConnectionsTab } from "@/components/settings/connections-tab";
import { FeaturesProvider } from "@/components/shell/features";
import { ProjectsPage } from "@/components/tasks/project-list";
import { ProjectView } from "@/components/tasks/project-view";
import { NotificationBell } from "@/components/shell/notification-bell";
import { TaskView } from "@/components/tasks/task-view";
import { TasksPage } from "@/components/tasks/tasks-page";
import ShellLoading from "@/app/(shell)/loading";

const pending = () => new Promise<never>(() => {});
const on = (el: ReactElement) => <FeaturesProvider features={["tasks", "crm"] as never}>{el}</FeaturesProvider>;
const areas = () => [...document.querySelectorAll('[role="status"][aria-busy="true"]')];
const drawn = () => areas().map((el) => el.innerHTML);
const said = () => areas().map((el) => el.querySelector(":scope > .sr-only")?.textContent);
const once = (el: ReactElement) => {
  const view = render(on(el));
  const result = { drawn: drawn(), said: said() };
  view.unmount();
  return result;
};
/** Everything on the page, not only its loading areas. */
const page = (el: ReactElement) => {
  const view = render(on(el));
  const html = view.container.innerHTML;
  view.unmount();
  return html;
};
/** Each URL that contains a key gets its answer; any other never answers. */
const answer = (by: Record<string, unknown>) =>
  m.request.mockImplementation((url: string) => {
    const hit = Object.entries(by).find(([part]) => url.includes(part));
    return hit ? Promise.resolve(hit[1]) : pending();
  });
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));

// The polled answers are kept per address: a new business for each test.
let n = 0;
let b = "";
beforeEach(() => {
  b = `b${++n}`;
  at.query = "";
  localStorage.clear();
  m.request.mockImplementation(pending);
  vi.stubGlobal("fetch", vi.fn(pending));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  m.request.mockReset();
  vi.unstubAllGlobals();
});

describe("tasks and projects", () => {
  const perms = ["tasks.read", "tasks.all", "tasks.manage"];
  const tasks = () => <TasksPage workspaceId="w" brandId={b} userId="u" perms={perms} crm />;
  const task = { id: "t1", title: "Fix the menu", areas: ["WEBSITE"], owner: null, ownerRole: null, dueOn: null, priority: "NORMAL", status: "TODO", blockedReason: null, findingKind: null, project: null, checklist: { done: 0, total: 0 }, actions: [] };

  it.each(["list", "board", "calendar"])("/tasks as a %s: the route and the page draw the same", (layout) => {
    at.path = "/tasks";
    localStorage.setItem("tasks.view.v1", JSON.stringify({ view: "open", layout }));
    const shell = once(<ShellLoading />);
    expect(shell.said).toEqual(["Loading tasks"]);
    expect(once(tasks())).toEqual(shell);
  });

  it("a link to one view opens the list over a kept calendar", () => {
    at.path = "/tasks";
    at.query = "view=approvals";
    localStorage.setItem("tasks.view.v1", JSON.stringify({ view: "open", layout: "calendar" }));
    render(on(<ShellLoading />));
    expect(screen.queryByText("Tasks without a due day are in the List.")).toBeNull();
  });

  it("the list is revealed once, and shows at once when it was read before", async () => {
    at.path = "/tasks";
    answer({ "tasks?view": { tasks: [task], posts: [], nextCursor: null } });
    const first = render(on(tasks()));
    expect(said()).toEqual(["Loading tasks"]);
    await settle();
    expect(screen.getByText("Fix the menu").closest(".skeleton-reveal")).toBeTruthy();
    expect(areas()).toEqual([]);
    first.unmount();
    render(on(tasks()));
    expect(screen.getByText("Fix the menu").closest(".skeleton-reveal")).toBeNull();
  });

  it("/projects and one project: the route and the page draw the same", () => {
    at.path = "/projects";
    const list = once(<ShellLoading />);
    expect(list.said).toEqual(["Loading projects"]);
    expect(once(<ProjectsPage workspaceId="w" brandId={b} perms={perms} />)).toEqual(list);
    at.path = "/projects/p1";
    const one = once(<ShellLoading />);
    expect(one.said).toEqual(["Loading project"]);
    expect(once(<ProjectView workspaceId="w" brandId={b} projectId="p1" perms={perms} userId="u" />)).toEqual(one);
  });

  it("an open task says so once, under its agent's name", () => {
    render(on(<TaskView base={`/${b}`} id="t1" perms={perms} userId="u" />));
    expect(said()).toEqual(["Loading task"]);
    expect(screen.getByRole("heading", { name: "Beat" })).toBeTruthy();
  });
});

describe("agents", () => {
  it("/agents: the route and the page draw the same cards, with the log's window under them", () => {
    at.path = "/agents";
    const shell = once(<ShellLoading />);
    expect(shell.said).toEqual(["Loading agents"]);
    expect(once(<AgentsBoard workspaceId="w" brandId={b} />)).toEqual(shell);
    render(on(<ShellLoading />));
    expect(screen.getByText("agents.log")).toBeTruthy();
  });

  it("one agent's page arrives at once: no skeleton of the list in its place", () => {
    at.path = "/agents/scout";
    expect(once(<ShellLoading />).said).not.toContain("Loading agents");
  });
});

describe("library, photoshoot and reels", () => {
  it("/library: the route is the page while it loads, with no tone read out as chosen or not", () => {
    at.path = "/library";
    const shell = page(<ShellLoading />);
    expect(page(<LibraryBoard workspaceId="w" brandId={b} canEdit canUpload />)).toBe(shell);
    expect(once(<ShellLoading />).said).toEqual(["Loading your brand and photos"]);
    render(on(<ShellLoading />));
    expect(screen.getByText("Scandinavian")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("the library is revealed once, and shows at once when it was read before", async () => {
    answer({ "/assets": { name: "B", website: null, location: null, category: null, assets: null, uploads: [], preferences: { tones: [] } } });
    const board = () => <LibraryBoard workspaceId="w" brandId={b} canEdit canUpload />;
    const first = render(on(board()));
    await settle();
    expect(screen.getByRole("heading", { name: "Photos" }).closest(".skeleton-reveal")).toBeTruthy();
    first.unmount();
    render(on(board()));
    expect(screen.getByRole("heading", { name: "Photos" }).closest(".skeleton-reveal")).toBeNull();
  });

  it("/photoshoot: the route draws the setup as it opens, over the same past shoots", () => {
    at.path = "/photoshoot";
    const shell = once(<ShellLoading />);
    expect(shell.said).toEqual(["Loading photoshoots"]);
    expect(once(<Studio workspaceId="w" brandId={b} canCreate canUpload initialShootId={null} />)).toEqual(shell);
    const { container } = render(on(<ShellLoading />));
    expect(container.querySelector("[inert] textarea")).toBeTruthy();
  });

  it("one shoot and one reel: the route and the page draw the same", () => {
    at.path = "/photoshoot/s1";
    expect(page(<ShootDetail workspaceId="w" brandId={b} shootId="s1" canCreate />)).toBe(page(<ShellLoading />));
    at.path = "/reels/r1";
    at.query = "step=script";
    const route = page(<ShellLoading />);
    expect(page(<ReelPage workspaceId="w" brandId={b} reelId="r1" step="script" perms={["content.create"]} />)).toBe(route);
    expect(route.match(/Script &amp; voice/g)).toHaveLength(2);
  });

  it("/reels: the route and the page draw the same parts", () => {
    at.path = "/reels";
    const shell = once(<ShellLoading />);
    expect(shell.said).toEqual(["Loading presenters", "Loading templates", "Loading reels"]);
    expect(once(<ReelsHome workspaceId="w" brandId={b} canCreate canPublish />)).toEqual(shell);
  });
});

describe("context, connections and digest", () => {
  const board = () => <ContextBoard workspaceId="w" brandId={b} brandName="Oak & Co" website={null} perms={["agents.run", "analytics.read", "brand.read"]} />;

  it("/context: the route is the page while it loads", () => {
    at.path = "/context";
    const shell = page(<ShellLoading />);
    expect(page(board())).toBe(shell);
    expect(once(<ShellLoading />).said).toEqual(["Loading business context"]);
  });

  it("the competitors keep the place and shimmer they had while the documents arrive", async () => {
    const entry = { kind: "product-information", title: "Product information", latest: null, confirmed: null };
    answer({ "/context-docs": { docs: [entry], research: null } });
    render(on(board()));
    await settle();
    expect(screen.getByRole("heading", { name: "Product information" }).closest(".skeleton-reveal")).toBeTruthy();
    expect(said()).toEqual(["Loading competitors"]);
    expect(screen.getByRole("heading", { name: "Competitor research" }).closest(".skeleton-reveal")).toBeNull();
  });

  it("/connections draws the same card as the page's own load; /digest has one status", () => {
    at.path = "/connections";
    const shell = once(<ShellLoading />);
    expect(shell.said).toEqual(["Loading connections"]);
    expect(once(<ConnectionsTab workspaceId="w" brandId={b} canManage notice={null} showAds showSearch />)).toEqual(shell);
    at.path = "/digest";
    expect(once(<ShellLoading />).said).toEqual(["Loading your digests"]);
  });
});

describe("the admin console", () => {
  it.each([
    ["/admin", "Loading overview", "Platform health"],
    ["/admin/people", "Loading people", "Last sign-in"],
    ["/admin/people/u1", "Loading person", "Agent runs started"],
    ["/admin/activity", "Loading activity", "Page visits"],
    ["/admin/activity/u1", "Loading activity", "Other paid APIs"],
    ["/admin/workspaces", "Loading workspaces", "Last activity"],
    ["/admin/workspaces/w1", "Loading workspace", "Spend per day, last 30 days"],
    ["/admin/workspaces/w1/people", "Loading workspace", "Workspace role"],
    ["/admin/workspaces/w1/projects", "Loading workspace", "People with a project role"],
    ["/admin/workspaces/w1/roles", "Loading workspace", "Applies to"],
    ["/admin/workspaces/w1/spend", "Loading workspace", "By project"],
    ["/admin/workspaces/w1/logs", "Loading workspace", "Who"],
    ["/admin/plans", "Loading plans & billing", "Credits left"],
    ["/admin/requests", "Loading requests", "Resolved"],
    ["/admin/spend", "Loading usage & spend", "By tier"],
    ["/admin/logs", "Loading logs", "Action"],
    ["/admin/models", "Loading AI Models", "Models and prices"],
    ["/admin/rates", "Loading currency rates", "Currency rates"],
  ])("%s has one status and its own words", (path, label, word) => {
    at.path = path;
    render(<AdminRouteLoading />);
    expect(said()).toEqual([label]);
    expect(screen.getAllByText(word).length).toBeGreaterThan(0);
    // Its fields and links are drawn, not usable.
    for (const el of document.querySelectorAll('[role="status"] :is(a, input, select, button)')) expect(el.closest("[inert]")).toBeTruthy();
  });

  it("the query picks what is drawn, as it does on the page", () => {
    at.path = "/admin/logs";
    at.query = "log=jobs";
    const { unmount } = render(<AdminRouteLoading />);
    expect(screen.getAllByText("Last change").length).toBeGreaterThan(0);
    unmount();
    at.path = "/admin/spend";
    at.query = "view=credits";
    render(<AdminRouteLoading />);
    expect(screen.getByText("Where credits came from")).toBeTruthy();
  });

  it("AI models and currency rates draw the route's cards while they read", () => {
    const body = (html: string) => html.slice(html.indexOf("<section"), html.lastIndexOf("</section>"));
    for (const [path, part] of [["/admin/models", <AiModelsTab key="m" />], ["/admin/rates", <CurrencyRates key="r" />]] as const) {
      at.path = path;
      expect(body(page(part))).toBe(body(page(<AdminRouteLoading />)));
    }
  });
});

describe("the notifications panel", () => {
  it("says once that it loads, then reveals the list", async () => {
    let send: (page: unknown) => void = () => {};
    m.request.mockImplementation((url: string) => (url.includes("/notifications") && !url.includes("count") ? new Promise((r) => (send = r)) : pending()));
    render(on(<NotificationBell workspaceId="w" brandId={b} />));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    expect(said()).toEqual(["Loading notifications"]);
    send({ notifications: [], nextCursor: null, unread: 0 });
    await settle();
    expect(screen.getByText("You're all caught up.").closest(".skeleton-reveal")).toBeTruthy();
  });
});
