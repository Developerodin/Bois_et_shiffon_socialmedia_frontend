// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkflowView } from "@/shared";

/** What a person can't do is not offered to them: the agents' reviews, connecting an account, and the Today list. */
const m = vi.hoisted(() => ({ w: null as unknown, post: null as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/calendar", useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/components/workflow/api", async (orig) => ({ ...(await orig<object>()), useWorkflow: () => ({ data: m.w, failed: false, reload: vi.fn() }), useCurrentWorkflowId: () => "w1", useWorkflowList: () => [m.w] }));
vi.mock("@/components/workflow/workflow-activity-feed", () => ({ WorkflowActivityFeed: () => null }));
vi.mock("@/components/workspace/use-job", async (orig) => ({
  ...(await orig<object>()),
  useBrandData: (_: string, path: string) => ({ data: path === "agents" ? AGENTS : [], failed: false }),
  useJob: (url: string) => ({ data: url.endsWith("/brands/b/agents") ? AGENTS : url.endsWith("/brands/b/content") ? [] : url.includes("/brands/b/") ? null : m.post, failed: false, slow: false, reload: async () => {} }),
}));
vi.mock("@/components/shell/use-plan-credits", async (orig) => ({ ...(await orig<object>()), useRunPrice: () => null }));
vi.mock("@/components/shell/brand-zone", async (orig) => ({ ...(await orig<object>()), useBrandZone: () => ({ known: true, set: false }), useBrandTimes: () => ({ zone: "UTC", zones: { brand: "UTC", viewer: "UTC" }, viewer: "UTC", fmt: () => "" }) }));
const AGENTS = vi.hoisted(() => ["scout", "planner", "brief", "creator", "quality", "analyst"].map((key) => ({ key, name: key, lastRun: null })));

import { AgentWorkflowStrip } from "@/components/agents/agent-workflow-strip";
import { BrandZoneNotice, canSetZone } from "@/components/shell/brand-zone-notice";
import { FeaturesProvider } from "@/components/shell/features";
import { WorkflowDialog } from "@/components/workflow/workflow-panel";
import { ReleasePanel } from "@/components/workspace/release-panel";
import { Home } from "@/components/workspace/workspace";
import { pastWorkflowRow } from "@/lib/workflow";
import { activityState, indicatorLabel } from "@/lib/workflow-activity";
import { closeCopy, statusMessage } from "@/lib/workflow-progress";
import { X_PREMIUM_RECONNECT } from "@/shared";

const WAITS = "Waiting for someone who can run the agents";
const ASK = "Someone who manages connections needs to connect it.";
const wf = (status: WorkflowView["status"], over: Partial<WorkflowView> = {}): WorkflowView => ({
  id: "w1", status, source: "web-wizard", createdAt: "2026-12-17T00:00:00Z", stages: [], posts: { PLANNED: 5, BRIEF_READY: 3 },
  input: { requestId: "r", source: "web-wizard", targets: [], productMode: "none" }, ...over,
});
const page = () => document.body.textContent ?? "";

beforeEach(() => void vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the agents' reviews, for somebody who can't run the agents", () => {
  it("the header counts only what runs", () => {
    expect(indicatorLabel([wf("REVIEW_IDEAS"), wf("REVIEW_PLAN")], false)).toBeNull();
    expect(indicatorLabel([wf("SCOUTING"), wf("REVIEW_BRIEFS")], false)).toMatchObject({ text: "1 workflow running", short: "1" });
    expect(activityState("REVIEW_PLAN", false)).toBe(WAITS);
    expect(activityState("REVIEW_PLAN")).toBe("Waiting for your approval");
    expect(activityState("RUNNING", false)).toBe("Running");
  });
  it("no text asks this person to review", () => {
    for (const status of ["REVIEW_IDEAS", "REVIEW_PLAN", "REVIEW_BRIEFS"] as const) {
      const { title, detail } = statusMessage(wf(status), false);
      expect(title).toBe(WAITS);
      expect(detail).not.toMatch(/review|approv/i);
      expect(closeCopy(status, false)).toEqual({ button: "Close", note: null });
      expect(pastWorkflowRow(wf(status), false).status).not.toMatch(/your/);
    }
    expect(statusMessage(wf("REVIEW_PLAN"), false).detail).toBe("5 posts planned.");
    expect(statusMessage(wf("REVIEW_PLAN", { posts: {} }), false).detail).toBe("Every post was removed.");
    expect(pastWorkflowRow(wf("REVIEW_PLAN"), false).status).toBe("Plan ready for review");
  });

  const strip = (perms: string[]) => render(<AgentWorkflowStrip base="/api/v1/workspaces/w/brands/b" perms={perms} />);
  it("the calendar has no Review button, and can still open the workflow", () => {
    m.w = wf("REVIEW_BRIEFS");
    strip(["agents.read"]);
    expect(page()).toContain(WAITS);
    expect(page()).not.toMatch(/your (review|approval)/);
    expect(screen.queryByRole("button", { name: "Review briefs" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open", hidden: true }));
    expect(screen.getByRole("dialog").textContent).toContain(WAITS);
    cleanup();
    strip(["agents.read", "agents.run"]);
    expect(screen.getByRole("button", { name: "Review briefs", hidden: true })).toBeTruthy();
    expect(page()).not.toContain(WAITS);
  });
  it("the workflow window says who it waits for", () => {
    m.w = wf("REVIEW_PLAN", { stages: [{ stage: "planner", state: "completed", runId: null }], review: { gate: "plan", ideas: [], posts: [], products: [] } });
    render(<WorkflowDialog base="/api/v1/workspaces/w/brands/b" workflowId="w1" canRun={false} accounts={new Map()} open onOpenChange={() => {}} />);
    expect(page()).toContain(WAITS);
    expect(page()).not.toMatch(/your (review|approval)|Waiting for you/);
    expect(screen.queryByRole("button", { name: /Approve|Review later/ })).toBeNull();
  });
});

describe("Open Connections on a post", () => {
  const show = (perms: string[], over: object) => {
    m.post = {
      latestVersion: 1, approvalValid: true, approveRefusal: null, approvalBlockers: null, date: { timeZone: "UTC" },
      requirements: { provider: "X", needsImage: false, minImages: 0, maxImages: 4, needsVideo: false, needsBoard: false },
      accounts: [{ id: "a", displayName: "@oak" }], decisions: [], attempts: [], productIssues: [], campaign: null, ...over,
    };
    render(<ReleasePanel base="/b" id="p1" channel="X_POST" status="APPROVED" version={1} packageHash="h" qualityBlocked={false} perms={perms} draftBody={{ hook: "", caption: "Oak", hashtags: [], slides: [], script: [], pinTitle: "", altText: "" }} onChanged={() => {}} />);
  };
  const lost = { attempts: [{ id: "t", status: "FAILED", provider: "X", account: "@oak", runAt: "2026-12-20T10:00:00Z", publishedAt: null, externalUrl: null, by: "Ana", error: "X's access expired.", code: "connection.reconnect" }] };
  const long = { x: { premium: false, needsPremium: true, madeWithAi: null, spend: null, paused: false } };
  it.each([["no account", { accounts: [] }], ["a lost login", lost], ["a text that needs Premium", long]])("%s: a link only for people who can connect", (_, over) => {
    show(["publish.execute"], over);
    expect(screen.queryByRole("link", { name: /Open Connections|Reconnect/ })).toBeNull();
    expect(page()).toContain(ASK);
    cleanup();
    show(["publish.execute", "integrations.manage"], over);
    expect(screen.getByRole("link", { name: "Open Connections" })).toBeTruthy();
    expect(page()).not.toContain(ASK);
  });
  it("keeps the reason beside it", () => {
    show(["publish.execute"], long);
    expect(page()).toContain(`${X_PREMIUM_RECONNECT} ${ASK}`);
  });
});

it.each([[["brand.read"], false], [["context.edit"], true], [["commercial.manage"], true]])("times in UTC, with %j: the link to set the zone %s", (perms, link) => {
  render(<BrandZoneNotice base="/b" canSet={canSetZone(perms)} />);
  expect(page()).toContain("Times are in UTC: this business has no time zone yet.");
  expect(!!screen.queryByRole("link", { name: "Set its time zone" })).toBe(link);
});

describe("the Today list", () => {
  const LABELS = {
    plan: "Plan your shortlisted ideas into posts",
    ideas: "Decide on new post ideas",
    write: "Write your planned posts",
    approve: "Review drafts ready for approval",
    connect: "Connect your Instagram or Facebook",
  };
  let said = "";
  const home = (can: Partial<Record<"canRun" | "canCreate" | "canApprove" | "canConnect", boolean>>, features: string[] = [], reports: object | null = null) => {
    const props = {
      canRun: false, canCreate: false, canApprove: false, canConnect: false, ...can,
      workspaceId: "w", base: "/api/v1/workspaces/w/brands/b", docs: null, user: { id: "u", name: "Ana", email: "a@example.com" }, agents: [], agentsFailed: false,
      today: { loading: false, failed: false, settled: true }, reports, connections: [], pipeline: { ideasToDecide: 1, awaiting: 1, toWrite: 1, shortlisted: 1 },
      needs: { overdue: 0, blocked: 0 }, reelsOn: false, onOpen: () => {}, onShowPanel: () => {}, onRetry: () => {}, due: null, taskGroups: null, week: null, performance: null,
      showAgents: false, digestOn: false, planned: [], todayMarks: { marks: {}, mark: () => {} },
    } as unknown as ComponentProps<typeof Home>;
    render(<FeaturesProvider features={features}><Home {...props} /></FeaturesProvider>);
    said = page();
    const seen = Object.entries(LABELS).filter(([, label]) => page().includes(label)).map(([k]) => k);
    cleanup();
    return seen;
  };
  it("holds only what this person can do", () => {
    expect(home({ canRun: true })).toEqual(["plan", "write"]);
    expect(home({ canCreate: true })).toEqual(["ideas", "write"]);
    // "Plan post" on a shortlisted idea needs content.create alone, where it is switched on.
    expect(home({ canCreate: true }, ["scout-ideas"])).toEqual(["plan", "ideas", "write"]);
    expect(home({ canApprove: true }, ["scout-ideas"])).toEqual(["approve"]);
    expect(home({ canApprove: true })).toEqual(["approve"]);
    expect(home({ canConnect: true })).toEqual(["connect"]);
    expect(home({ canRun: true, canCreate: true, canApprove: true, canConnect: true })).toEqual(["plan", "ideas", "write", "approve", "connect"]);
  });
  it("offers the SEO and GEO checks only to people who can run them, and keeps a done one", () => {
    const SEO = "Check your website's SEO health";
    const GEO = "See if AI assistants recommend you";
    home({ canRun: true }, [], { seo: null, geo: null });
    expect(said).toContain(SEO);
    expect(said).toContain(GEO);
    home({ canCreate: true }, [], { seo: null, geo: null });
    expect(said).not.toContain(SEO);
    expect(said).not.toContain(GEO);
    expect(said).toContain("0 of 2 done");
    home({ canCreate: true }, [], { seo: { version: 1 }, geo: null });
    expect(said).toContain("1 of 3 done");
  });
  it("says so when nothing is left", () => {
    expect(home({})).toEqual([]);
    expect(said).toContain("Nothing to do today.");
  });
});
