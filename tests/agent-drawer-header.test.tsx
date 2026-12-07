// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WORKFLOW_STAGES, type WorkflowStageView, type WorkflowStatus, type WorkflowView } from "@/shared";

const m = vi.hoisted(() => ({
  workflow: null as unknown,
  useWorkflow: vi.fn(),
  useCurrentWorkflowId: vi.fn(),
  onStarted: undefined as undefined | (() => void),
}));
vi.mock("@/components/workflow/api", () => ({ useWorkflow: m.useWorkflow, useCurrentWorkflowId: m.useCurrentWorkflowId }));
vi.mock("@/components/agents/use-run-agent", () => ({
  useRunAgent: ({ onStarted }: { onStarted?: () => void }) => {
    m.onStarted = onStarted;
    return { pending: false, error: null, running: false, price: null, run: async () => {} };
  },
}));
vi.mock("@/components/agents/run-events", () => ({ useRunEvents: () => ({ events: [], failed: false, retry: () => {} }) }));
vi.mock("@/components/workspace/content-panels", async (original) => ({ ...(await original<object>()), useBrandData: () => ({ data: [], failed: false, reload: () => {} }) }));

import type { AgentSummary } from "@/components/agents/api";
import { AgentDrawer } from "@/components/agents/drawer/agent-drawer";
import { SlotsContext } from "@/components/workspace/peek";

type S = WorkflowStageView["state"];
const wf = (status: WorkflowStatus, states: Partial<Record<(typeof WORKFLOW_STAGES)[number], S>>): WorkflowView => ({
  id: "w1",
  status,
  source: "web-wizard",
  createdAt: "2026-12-04T10:00:00Z",
  input: { requestId: "r", source: "web-wizard", targets: [], productMode: "catalogue" },
  stages: WORKFLOW_STAGES.map((stage) => ({ stage, state: states[stage] ?? "idle", runId: null })),
  posts: {},
});
const agent = (key: string, runId: string, status: "FAILED" | "SUCCEEDED") =>
  ({ key, name: key, description: "", lastRun: { id: runId, status, startedAt: "2026-12-01T10:00:00Z", finishedAt: "2026-12-01T10:01:00Z", error: status === "FAILED" ? "boom" : null } }) as unknown as AgentSummary;

let headerEl: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  headerEl = document.createElement("div");
  document.body.appendChild(headerEl);
  m.workflow = null;
  m.useWorkflow.mockReset().mockImplementation(() => ({ data: m.workflow }));
  m.useCurrentWorkflowId.mockReset().mockImplementation((_base: string, off?: boolean) => (off ? undefined : "w1"));
});
afterEach(() => {
  cleanup();
  headerEl.remove();
  vi.unstubAllGlobals();
});

const drawer = (a: AgentSummary) => (
  <SlotsContext.Provider value={{ header: headerEl, footer: null, status: null, setTitle: () => {} }}>
    <AgentDrawer agentKey={a.key} agent={a} workspaceId="w" brandId="b" perms={[]} canRun onRan={() => {}} onOpenPost={() => {}} onOpenPosts={() => {}} />
  </SlotsContext.Provider>
);
/** The header's state pill: the StatusBadge before "Last run …" / "Not run yet". */
const badge = () => screen.queryByText(/^(Failed|Last run failed|Completed|Nothing to do)$/);
const lastOff = () => m.useWorkflow.mock.calls.at(-1)?.[2];

describe("the agent drawer header", () => {
  it("is red when the Planner's failure is the current workflow's failed step", () => {
    m.workflow = wf("NEEDS_ATTENTION", { planner: "failed" });
    render(drawer(agent("planner", "r1", "FAILED")));
    expect(badge()?.textContent).toBe("Failed");
    expect(lastOff()).toBe(false);
  });

  it("is a muted 'Last run failed' when the current workflow moved past the Planner", () => {
    m.workflow = wf("REVIEW_PLAN", { planner: "completed" });
    render(drawer(agent("planner", "r1", "FAILED")));
    expect(badge()?.textContent).toBe("Last run failed");
  });

  it("is red when a run started from this drawer failed, even with the workflow past it", () => {
    m.workflow = wf("REVIEW_PLAN", { planner: "completed" });
    const { rerender } = render(drawer(agent("planner", "r1", "FAILED")));
    expect(badge()?.textContent).toBe("Last run failed");
    act(() => m.onStarted?.());
    // The same run still listed: nothing new yet.
    expect(badge()?.textContent).toBe("Last run failed");
    act(() => rerender(drawer(agent("planner", "r2", "FAILED"))));
    expect(badge()?.textContent).toBe("Failed");
  });

  it("keeps the Analyst's failure red and reads no workflow for it", () => {
    render(drawer(agent("analyst", "r1", "FAILED")));
    expect(badge()?.textContent).toBe("Failed");
    expect(lastOff()).toBe(true);
    expect(m.useCurrentWorkflowId.mock.calls.at(-1)?.[1]).toBe(true);
  });

  it("reads no workflow when the Planner succeeded", () => {
    render(drawer(agent("planner", "r1", "SUCCEEDED")));
    expect(lastOff()).toBe(true);
  });
});
