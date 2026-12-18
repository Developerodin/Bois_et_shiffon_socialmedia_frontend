import { renderToReadableStream } from "react-dom/server.edge";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminLogRow, AdminLogsResponse, AdminPeople, AdminPerson, AdminSubscription, AdminWorkspaces } from "@/shared";

const sf = vi.hoisted(() => ({ serverFetch: vi.fn() }));
vi.mock("@/lib/server-fetch", () => ({
  serverFetch: sf.serverFetch,
  api: (s: TemplateStringsArray, ...v: string[]) => s.reduce((a, p, i) => a + p + (i < v.length ? encodeURIComponent(v[i]) : ""), ""),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/admin" }));

import AdminLogs from "@/app/(console)/admin/logs/page";
import AdminPeoplePage from "@/app/(console)/admin/people/page";
import AdminPersonPage from "@/app/(console)/admin/people/[userId]/page";
import AdminWorkspacesPage from "@/app/(console)/admin/workspaces/page";
import AdminWorkspacePage from "@/app/(console)/admin/workspaces/[workspaceId]/page";
import { PlanCard } from "@/components/admin/plan-card";

const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
async function html(node: React.ReactNode) {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}
const asked = () => sf.serverFetch.mock.calls.map(([p]) => p as string);
const paged = { total: 1, pages: 3, next: null, page: 1 };

beforeEach(() => vi.clearAllMocks());

describe("Workspaces", () => {
  const row = (id: string, plan: string | null) => ({ id, name: `Shop ${id}`, slug: id, createdAt: "2026-12-01T00:00:00Z", owner: null, _count: { members: 1, brands: 1 }, spend: { aiUsd30: 0, apiUsd30: 0, calls30: 0 }, lastActive: null, credits: 12, plan });
  const list = { ...paged, usdInr: null, customers30: 0, rows: [row("a", "professional"), row("b", null)] } as unknown as AdminWorkspaces;

  it("shows each plan by name, or that there is none", async () => {
    sf.serverFetch.mockResolvedValue(list);
    const text = words(await html(await AdminWorkspacesPage({ searchParams: Promise.resolve({}) })));
    expect(text).toMatch(/Shop a .*?Professional/);
    expect(text).toMatch(/Shop b .*?No plan/);
  });

  it("shows Unlimited instead of No plan for a workspace that needs none, and its plan if it has one", async () => {
    sf.serverFetch.mockResolvedValue({ ...list, rows: [{ ...row("a", null), unlimited: true }, { ...row("b", "starter"), unlimited: true }, row("c", null)] });
    const text = words(await html(await AdminWorkspacesPage({ searchParams: Promise.resolve({}) })));
    expect(text).toMatch(/Shop a .*?Unlimited.*?Shop b .*?Starter.*?Shop c .*?No plan/);
    expect(text.slice(text.indexOf("Shop b"), text.indexOf("Shop c"))).not.toContain("Unlimited");
  });

  it("sorts by plan, keeping the search", async () => {
    sf.serverFetch.mockResolvedValue(list);
    const out = await html(await AdminWorkspacesPage({ searchParams: Promise.resolve({ q: "shop", sort: "plan" }) }));
    expect(asked()).toEqual(["/api/v1/admin/workspaces?q=shop&sort=plan"]);
    expect(out).toMatch(/<a href="\/admin\/workspaces\?q=shop&amp;sort=plan"[^>]*aria-current="true"[^>]*>Plan<\/a>/);
  });
});

describe("the plan card", () => {
  const sub: AdminSubscription = { plan: "starter", status: "ACTIVE", periodStart: "2020-12-01T10:00:00Z", periodEnd: "2020-12-31T10:00:00Z", granted: 60, spent: 1 };
  it("says whether it may post to X, and this month's cost when it may or when there was one", async () => {
    const x = async (p: object) => words(await html(<PlanCard subscription={null} credits={5} {...p} />));
    expect(await x({ x: { allowed: true, spend: { used: 1.215, limit: 10 } } })).toContain("X posting Allowed X cost this month $1.22 of $10");
    expect(await x({ x: { allowed: false, spend: { used: 1.215, limit: 10 } } })).toContain("X posting Not allowed X cost this month $1.22 of $10");
    const off = await x({ x: { allowed: false, spend: { used: 0, limit: 10 } } });
    expect(off).toContain("X posting Not allowed");
    expect(off).not.toContain("X cost");
    expect(await x({})).not.toContain("X posting");
  });
  const card = async (s: AdminSubscription | null, credits = 1234) => words(await html(<PlanCard subscription={s} credits={credits} />));
  it("shows an active plan, its renewal and what its credits did", async () => {
    const text = await card(sub);
    for (const t of ["Starter", "Active", "Renews 31 Dec 2020", "60 added, 1 used", "1,234"]) expect(text).toContain(t);
  });
  it("doesn't promise a renewal for a canceled plan", async () => {
    const text = await card({ ...sub, status: "CANCELED" });
    expect(text).toContain("Canceled");
    expect(text).toContain("Started 1 Dec 2020");
    expect(text).not.toContain("31 Dec 2020"); // it ended when it was canceled, not then
    expect(text).not.toContain("Renews");
  });
  it("says Unlimited for a workspace that needs no plan, canceled or never had one", async () => {
    for (const s of [null, { ...sub, status: "CANCELED" as const }]) {
      const text = words(await html(<PlanCard subscription={s} credits={5} unlimited />));
      expect(text).toContain("Unlimited");
      expect(text).not.toMatch(/No plan|Canceled|Starter/);
    }
    expect(words(await html(<PlanCard subscription={sub} credits={5} unlimited />))).toContain("Starter Active");
  });
  it("says so when there was never a plan, and still shows the credits", async () => {
    const text = await card(null, 15);
    expect(text).toContain("No plan");
    expect(text).toContain("15");
    expect(text).not.toContain("Active");
  });
});

describe("People", () => {
  const people = { ...paged, workspaces: [{ id: "w1", name: "Shop a" }, { id: "w2", name: "Shop b" }], rows: [{ id: "u1", email: "ana@example.com", name: "Ana", status: "DISABLED", isPlatformAdmin: false, createdAt: "2026-12-01T00:00:00Z", workspaces: [], projectRoles: 0, lastSignIn: null }] } as unknown as AdminPeople;

  it("filters by workspace: the search, the picker and the pages all keep each other", async () => {
    sf.serverFetch.mockResolvedValue(people);
    const out = await html(await AdminPeoplePage({ searchParams: Promise.resolve({ q: "an", ws: "w2" }) }));
    expect(asked()).toEqual(["/api/v1/admin/people?q=an&ws=w2"]);
    expect(out).toContain('<input type="hidden" name="ws" value="w2"/>');
    expect(out).toContain('<input type="hidden" name="q" value="an"/>');
    expect(out).toMatch(/<option value="w2" selected="">Shop b<\/option>/);
    expect(out).toContain("/admin/people?q=an&amp;ws=w2&amp;page=2");
  });

  it("says suspended, the word the action uses", async () => {
    sf.serverFetch.mockResolvedValue(people);
    const text = words(await html(await AdminPeoplePage({ searchParams: Promise.resolve({}) })));
    expect(text).toContain("suspended");
    expect(text).not.toContain("disabled");
  });
});

describe("a person's account actions", () => {
  const person = (over: Partial<AdminPerson["user"]>, actions: AdminPerson["actions"]): AdminPerson => ({
    actions, soleOwnerOf: 0, lastSignIn: null, runsStarted: 0, workspaces: [], audit: [],
    user: { id: "u1", email: "ana@example.com", name: "Ana", status: "ACTIVE", isPlatformAdmin: false, createdAt: "2026-12-01T00:00:00Z", signIn: ["password"], ...over },
  });
  const page = async (p: AdminPerson) => {
    sf.serverFetch.mockResolvedValue(p);
    return html(await AdminPersonPage({ params: Promise.resolve({ userId: "u1" }) }));
  };

  it("offers only what the server allows", async () => {
    const active = await page(person({}, ["suspend", "password-reset"]));
    expect(active).toMatch(/<button[^>]*>Suspend<\/button>/);
    expect(active).toMatch(/<button[^>]*>Send password link<\/button>/);
    expect(active).not.toContain(">Reactivate<");
    const suspended = await page(person({ status: "DISABLED" }, ["reactivate"]));
    expect(suspended).toMatch(/<button[^>]*>Reactivate<\/button>/);
    expect(words(suspended)).toContain("Reactivate it before sending a password link.");
  });

  it("shows the e-mail beside the name, once for someone without a name", async () => {
    expect(words(await page(person({}, [])))).toContain("People / Ana · ana@example.com");
    expect(words(await page(person({ name: null }, [])))).toContain("People / ana@example.com ");
  });

  it("says why there is nothing to do for an admin, an invited account and any other", async () => {
    const admin = await page(person({ isPlatformAdmin: true }, []));
    expect(words(admin)).toContain("Platform admin accounts, yours included, can’t be changed here.");
    expect(admin).not.toContain(">Suspend<");
    expect(words(await page(person({ status: "INVITED" }, [])))).toContain("hasn’t accepted the invitation yet");
    expect(words(await page(person({}, [])))).toContain("This account can’t be changed.");
  });

  it("says while the e-mail after reactivating hasn't gone", async () => {
    const line = "The e-mail saying their account works again hasn’t been sent.";
    expect(words(await page({ ...person({}, ["suspend"]), reactivationEmailUnsent: true }))).toContain(line);
    expect(words(await page({ ...person({}, ["suspend"]), reactivationEmailUnsent: false }))).not.toContain(line);
  });
});

describe("a server older than these pages", () => {
  it("still shows the people, without the workspace choices", async () => {
    sf.serverFetch.mockResolvedValue({ ...paged, rows: [] });
    expect(await html(await AdminPeoplePage({ searchParams: Promise.resolve({}) }))).toContain("All workspaces");
  });
  it("still shows a person, without the actions", async () => {
    sf.serverFetch.mockResolvedValue({ lastSignIn: null, runsStarted: 0, workspaces: [], audit: [], user: { id: "u1", email: "ana@example.com", name: "Ana", status: "ACTIVE", isPlatformAdmin: false, createdAt: "2026-12-01T00:00:00Z", signIn: ["password"] } });
    const out = await html(await AdminPersonPage({ params: Promise.resolve({ userId: "u1" }) }));
    expect(out).toContain("This account can’t be changed.");
    expect(out).not.toContain(">Suspend<");
  });
});

describe("a workspace's own page", () => {
  const detail = { workspace: { id: "w1", name: "Shop a" }, credits: 12, members: [], brands: [], invitations: [] };
  const page = async (over: object) => {
    sf.serverFetch.mockImplementation(async (path: string) =>
      path.startsWith("/api/v1/admin/spend") ? { usdInr: null, aiUsd: 0, apiUsd: 0, calls: 0, apiCalls: 0, days: [] } : path.startsWith("/api/v1/admin/logs") ? { rows: [] } : { ...detail, ...over });
    return html(await AdminWorkspacePage({ params: Promise.resolve({ workspaceId: "w1" }) }));
  };
  it("offers a change of plan", async () => {
    expect(await page({ subscription: null, plans: [{ id: "starter", credits: 60 }] })).toContain('aria-label="Change plan of Shop a"');
  });
  it("leaves it out, and still opens, on a server that sends no plans", async () => {
    const out = await page({});
    expect(out).toContain("Credits left");
    expect(out).not.toContain("Change plan");
  });
});

describe("text held back in the platform-wide Logs", () => {
  const row = (over: Partial<AdminLogRow>): AdminLogRow => ({ id: "r1", at: "2026-12-15T10:00:00Z", workspaceId: "w1", brandId: null, userId: null, who: null, workspace: "Shop a", brand: null, ...over });
  const logs = async (kind: AdminLogsResponse["kind"], rows: AdminLogRow[], query: Record<string, string>) => {
    sf.serverFetch.mockResolvedValue({ ...paged, capped: false, usdInr: null, kind, status: query.status ?? null, filters: [], rows, workspaces: [{ id: "w1", name: "Shop a" }] } satisfies AdminLogsResponse & { page: number });
    return html(await AdminLogs({ searchParams: Promise.resolve({ log: kind, ...query }) }));
  };
  const LINK = "Pick the workspace to see it";

  it("links to the same view of that workspace, at the same place in the log", async () => {
    const out = await logs("runs", [row({ agent: "scout", status: "FAILED", error: null, seconds: 3, textHidden: true })], { status: "FAILED", days: "90", who: "ana", before: "c1" });
    expect(out).toContain(`href="/admin/logs?log=runs&amp;ws=w1&amp;who=ana&amp;days=90&amp;status=FAILED&amp;before=c1"`);
    expect(out).toContain(LINK);
  });

  it("covers the agent log and AI calls too", async () => {
    expect(await logs("events", [row({ agent: "scout", level: "ERROR", message: null, textHidden: true })], {})).toContain(LINK);
    expect(await logs("calls", [row({ task: "t", model: "m", status: "FAILED", error: null, textHidden: true })], {})).toContain(LINK);
  });

  it("shows the text once it is sent, and nothing for a row without any", async () => {
    const shown = await logs("calls", [row({ task: "t", model: "m", status: "FAILED", error: "Model timed out" })], { ws: "w1" });
    expect(shown).toContain("Model timed out");
    expect(shown).not.toContain(LINK);
    expect(await logs("runs", [row({ agent: "scout", status: "SUCCEEDED", error: null, seconds: 3 })], {})).not.toContain(LINK);
  });

  it("gives no link for a row that belongs to no workspace", async () => {
    const out = await logs("calls", [row({ workspaceId: null, task: "t", model: "m", status: "FAILED", error: null, textHidden: true })], {});
    expect(out).not.toContain(LINK);
    expect(out).toContain("Text not shown");
  });
});
