// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ posts: [] as unknown[], ideasFilter: [] as string[], patched: [] as unknown[], push: [] as string[] }));
vi.mock("next/navigation", () => { const router = { push: (h: string) => m.push.push(h) }; return { useRouter: () => router }; });
vi.mock("@/components/shell/brand-zone", async (o) => ({ ...(await o<object>()), useBrandTimes: () => ({ fmt: () => "Thu 17 Dec, 10:00", zones: { brand: "UTC", viewer: "UTC" } }), useBrandZone: () => ({ zone: "UTC", viewer: "UTC", failed: false, retry() {} }) }));
vi.mock("@/components/workspace/use-job", async (o) => {
  const read = (url: string, pick: (d: never) => unknown) => ({ data: url.endsWith("/content") ? pick({ items: m.posts } as never) : null, failed: false, slow: false, status: null, reload: async () => {} });
  return { ...(await o<object>()), useJob: (url: string, { pick }: { pick: (d: never) => unknown }) => read(url, pick), useBrandData: (b: string, p: string, pick: (d: never) => unknown) => read(`${b}/${p}`, pick) };
});
vi.mock("@/components/workspace/use-ideas-pages", async (o) => ({
  ...(await o<object>()),
  useIdeasPages: (_b: string, f: { status: string }) => {
    m.ideasFilter.push(f.status);
    return { items: [{ id: "i1", title: "Oak care", summary: "s", angle: "", reason: "r", channels: [], sources: [], status: "NEW", decision: "RECOMMEND", createdAt: "2026-12-01T00:00:00Z", validUntil: null }], total: 1, facets: null, hiddenCount: 0, hide() {}, unhide() {}, refresh: async () => {}, reload: async () => {} };
  },
}));
vi.mock("@/components/settings/api", async (o) => ({ ...(await o<object>()), request: async (_u: string, i?: RequestInit) => (m.patched.push(JSON.parse(String(i?.body))), { changed: [] }) }));
vi.mock("@/components/agents/plan-with-agents", () => ({ PlanWithAgents: () => null }));

import { QualityOutputs } from "@/components/agents/drawer/quality-outputs";
import { FeaturesProvider } from "@/components/shell/features";
import { clearToasts, currentToasts, runToastAction } from "@/components/ui/toast";
import { IdeasPanel, StageQueue } from "@/components/workspace/content-panels";
import { clearIdeasFilters } from "@/lib/ideas-filter";

const post = (id: string, status: string, extra: object = {}) => ({ id, title: `Post ${id}`, channel: "FACEBOOK_POST", status, scheduledFor: "2026-12-17T10:00:00Z", brief: null, latest: null, opportunityId: "i1", opportunity: { title: "Oak care" }, ...extra });
const on = (el: React.ReactElement, features = ["scout-ideas"]) => render(<FeaturesProvider features={features}>{el}</FeaturesProvider>);
beforeEach(() => { m.posts = []; m.ideasFilter = []; m.patched = []; m.push = []; clearToasts(); clearIdeasFilters(); });
afterEach(cleanup);

describe("the agents' lists", () => {
  it("shows what waits for the agent, the latest run's posts too, each with its idea and a Change date control", () => {
    m.posts = [post("1", "PLANNED"), post("2", "BRIEF_READY")];
    on(<StageQueue base="/b" agentKey="brief" exclude={["1"]} onOpenPost={() => {}} perms={["content.create"]} part="waits" title="Waiting for it now" />);
    expect(screen.getByText("Post 1")).toBeTruthy();
    expect(screen.queryByText("Post 2")).toBeNull();
    expect(screen.getByText("Oak care").parentElement!.textContent).toBe("From idea: Oak care");
    expect(screen.getByRole("button", { name: /Change date: Post 1$/ })).toBeTruthy();
  });
  it("says so when nothing waits, and has no date control for a post that is out or a person who can't change it", () => {
    on(<StageQueue base="/b" agentKey="brief" exclude={[]} onOpenPost={() => {}} part="waits" />);
    expect(screen.getByText("Nothing is waiting for it.")).toBeTruthy();
    cleanup();
    m.posts = [post("1", "PLANNED")];
    on(<StageQueue base="/b" agentKey="brief" exclude={[]} onOpenPost={() => {}} />);
    expect(screen.queryByRole("button", { name: /Change date/ })).toBeNull();
  });
  it("starts Quality's list with the drafts waiting for the check", () => {
    m.posts = [post("3", "DRAFT_REVIEW", { latest: { version: 1, body: {}, check: null } })];
    on(<QualityOutputs base="/b" workspaceId="w" brandId="b" perms={[]} agent={null} onOpenPost={() => {}} onRan={() => {}} />);
    expect(screen.getByRole("heading", { name: /Waiting for the check · 1/ })).toBeTruthy();
    expect(screen.getByText(/From idea:/)).toBeTruthy();
  });
  const quality = (posts: unknown[]) => {
    m.posts = posts;
    return on(<QualityOutputs base="/b" workspaceId="w" brandId="b" perms={[]} agent={null} onOpenPost={() => {}} onRan={() => {}} />);
  };
  const pick = (label: string) => {
    fireEvent.keyDown(screen.getByRole("button", { name: /^Channel: / }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitemradio", { name: label }));
  };
  it("filters Quality's list by channel, and keeps the choice when its last post has moved on", () => {
    const pin = post("pin", "AWAITING_APPROVAL", { channel: "PINTEREST_PIN" });
    const fb = post("fb", "AWAITING_APPROVAL");
    const { rerender } = quality([fb, pin]);
    pick("Pinterest");
    expect(screen.getByRole("heading", { name: "Passed, awaiting approval · 1" })).toBeTruthy();
    expect(screen.queryByText("Post fb")).toBeNull();
    m.posts = [fb];
    rerender(<FeaturesProvider features={["scout-ideas"]}><QualityOutputs base="/b2" workspaceId="w" brandId="b" perms={[]} agent={null} onOpenPost={() => {}} onRan={() => {}} /></FeaturesProvider>);
    expect(screen.getByText("No posts on this channel right now.")).toBeTruthy();
    pick("All channels");
    expect(screen.getByText("Post fb")).toBeTruthy();
  });
  it("offers no channel filter when there is one channel only", () => {
    quality([post("fb", "AWAITING_APPROVAL")]);
    expect(screen.queryByRole("button", { name: /^Channel: / })).toBeNull();
  });
  it("orders Quality's list by date and labels the posts whose date has passed", () => {
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    quality([post("none", "AWAITING_APPROVAL", { scheduledFor: null }), post("past", "AWAITING_APPROVAL", { scheduledFor: day(-2) }), post("soon", "AWAITING_APPROVAL", { scheduledFor: day(2) })]);
    expect(screen.getAllByText(/^Post /).map((e) => e.textContent)).toEqual(["Post soon", "Post past", "Post none"]);
    expect(screen.getAllByText(/Date passed/)).toHaveLength(1);
    expect(screen.getByText("Post past").parentElement!.textContent).toContain("Date passed");
  });
});

describe("Scout's page from its card", () => {
  const panel = (features?: string[]) => on(<IdeasPanel base="/b" perms={["content.create"]} onRunScout={() => {}} />, features);
  it("lists what the card counts, and has a Shortlisted choice", () => {
    panel();
    expect(m.ideasFilter.at(-1)).toBe("review");
    fireEvent.click(screen.getByRole("radio", { name: "Shortlisted" }));
    expect(m.ideasFilter.at(-1)).toBe("shortlisted");
  });
  it("says where a shortlisted idea went, with a button there; Plan post is the main button", async () => {
    panel();
    expect(screen.getByRole("button", { name: "Plan post: Oak care" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Shortlist" }));
    await vi.waitFor(() => expect(currentToasts()).toHaveLength(1));
    expect(currentToasts()[0]!.title).toBe("Shortlisted. It is waiting in the Planner.");
    runToastAction(currentToasts()[0]!.id);
    expect(m.push).toEqual(["/calendar?agent=planner"]);
  });
  it("stays as before with the flag off", () => {
    panel([]);
    expect(m.ideasFilter.at(-1)).toBe("open");
    expect(screen.queryByRole("radio", { name: "Shortlisted" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Plan post/ })).toBeNull();
  });
});
