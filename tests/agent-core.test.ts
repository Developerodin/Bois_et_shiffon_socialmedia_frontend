import { describe, expect, it } from "vitest";
import { agentCore, CORE_MOTIF } from "@/lib/agent-core";
import type { WorkflowStage, WorkflowStageView, WorkflowView } from "@/shared";

type State = WorkflowStageView["state"];
const ORDER: WorkflowStage[] = ["scout", "planner", "brief", "creator", "quality"];
const wf = (status: WorkflowView["status"], states: State[], over: Partial<WorkflowView> = {}): WorkflowView => ({
  id: "w1",
  status,
  source: "web-wizard",
  createdAt: "2026-11-30T00:00:00Z",
  input: { requestId: "r", source: "web-wizard", start: "scout", targets: [{ channel: "INSTAGRAM_POST", connectionId: "ig" }], productMode: "none" },
  stages: ORDER.map((stage, i) => ({ stage, state: states[i] ?? "idle", runId: states[i] && states[i] !== "idle" ? `r${i}` : null })),
  posts: {},
  ...over,
});
const all: State[] = ["completed", "completed", "completed", "completed", "completed"];

describe("the AI core", () => {
  it("each agent has its own motif", () => {
    expect(new Set(Object.values(CORE_MOTIF)).size).toBe(5);
    expect(CORE_MOTIF.scout).toBe("sparkles");
    expect(CORE_MOTIF.quality).toBe("scan");
  });

  it("runs as the agent at work", () => {
    expect(agentCore(wf("SCOUTING", ["running"]))).toEqual({ agent: "scout", state: "running" });
    expect(agentCore(wf("RUNNING", ["completed", "completed", "completed", "queued"]))).toEqual({ agent: "creator", state: "running" });
  });

  it("two stages in rounds: the first one running is shown, never a stage the data hasn't started", () => {
    const w = wf("RUNNING", ["completed", "completed", "completed", "running"], { posts: { PLANNED: 3, BRIEF_READY: 2 } });
    expect(agentCore(w)).toEqual({ agent: "brief", state: "running" });
  });

  it("at a gate it is still, waiting, on the stage that waits", () => {
    expect(agentCore(wf("REVIEW_IDEAS", ["completed"]))).toEqual({ agent: "planner", state: "waiting" });
    expect(agentCore(wf("REVIEW_BRIEFS", ["completed", "completed", "completed"]))).toEqual({ agent: "creator", state: "waiting" });
  });

  it("done shows the last stage, still; cancelled the last one that ran, muted", () => {
    expect(agentCore(wf("DONE", all))).toEqual({ agent: "quality", state: "done" });
    expect(agentCore(wf("CANCELLED", ["completed", "completed", "running"]))).toEqual({ agent: "brief", state: "cancelled" });
    expect(agentCore(wf("CANCELLED", []))).toEqual({ agent: "scout", state: "cancelled" });
  });

  it("failed and needs attention stop on their stage", () => {
    expect(agentCore(wf("FAILED", ["completed", "failed"]))).toEqual({ agent: "planner", state: "failed" });
    expect(agentCore(wf("NEEDS_ATTENTION", ["nothing-to-do"]))).toEqual({ agent: "scout", state: "attention" });
  });

  it("not started, or working between two runs, is still", () => {
    expect(agentCore(wf("DRAFT", []))).toEqual({ agent: "scout", state: "idle" });
    expect(agentCore(wf("RUNNING", ["completed", "completed", "completed", "completed", "completed"])).state).not.toBe("running");
  });
});
