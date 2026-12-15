import { describe, expect, it } from "vitest";
import { nextAction, workflowCounts } from "@/lib/agent-workflow";
import { failedStage, failureIsCurrent, overallState, stageNow } from "@/lib/workflow-card";
import { WORKFLOW_STAGES, type WorkflowStageView, type WorkflowStatus, type WorkflowView } from "@/shared";

type S = WorkflowStageView["state"];
/** A workflow started at the Planner (Scout skipped), its stages' latest run states, its posts by status. */
const wf = (status: WorkflowStatus, states: Partial<Record<(typeof WORKFLOW_STAGES)[number], S>> = {}, posts: Record<string, number> = {}): WorkflowView => ({
  id: "w1",
  status,
  source: "web-wizard",
  createdAt: "2026-12-04T10:00:00Z",
  input: { requestId: "r", source: "web-wizard", targets: [], productMode: "catalogue" },
  stages: WORKFLOW_STAGES.map((stage) => ({ stage, state: states[stage] ?? "idle", runId: null })),
  posts,
});
const none = () => undefined;
const base = { workflow: null, lastRun: none, next: { kind: "create" } as const };

describe("the workflow card's overall state", () => {
  it("is nothing waiting with no workflow and no work, and unknown while the lists aren't read", () => {
    expect(overallState(base)).toEqual({ tone: "idle", label: "Nothing waiting" });
    expect(overallState({ ...base, next: null })).toBeNull();
  });
  it("says the workflow is running while it works; which stage is the summary's wording", () => {
    expect(overallState({ ...base, workflow: wf("RUNNING", { planner: "completed", brief: "completed", creator: "running" }) })).toEqual({ tone: "running", label: "Workflow running" });
  });
  it("names a plain run outside a workflow without 'workflow', and never the Analyst", () => {
    const lastRun = (k: string) => (k === "planner" ? { status: "RUNNING" } : undefined);
    expect(overallState({ ...base, lastRun })).toEqual({ tone: "running", label: "Planner is working" });
    expect(overallState({ ...base, lastRun: (k: string) => (k === "analyst" ? { status: "RUNNING" } : undefined) })?.tone).toBe("idle");
  });
  it("lets a gate win over a plain run", () => {
    const lastRun = (k: string) => (k === "planner" ? { status: "RUNNING" } : undefined);
    expect(overallState({ ...base, lastRun, workflow: wf("REVIEW_PLAN", { planner: "completed" }) })).toEqual({ tone: "waiting", label: "Waiting for approval" });
  });
  it("names the step a stopped workflow failed at", () => {
    const w = wf("NEEDS_ATTENTION", { planner: "completed", brief: "completed", creator: "failed" }, { BRIEF_READY: 4 });
    expect(overallState({ ...base, workflow: w })).toEqual({ tone: "failed", label: "Creator failed" });
    expect(failedStage(w)).toBe("Creator");
  });
  it("never shows a stale failure: a DONE workflow, or a step a later one moved past, is not failed", () => {
    const done = wf("DONE", { planner: "completed", brief: "failed", creator: "completed", quality: "completed" });
    expect(failedStage(done)).toBeNull();
    expect(overallState({ ...base, workflow: done })).toEqual({ tone: "done", label: "All stages completed" });
    const stopped = wf("NEEDS_ATTENTION", { planner: "completed", brief: "failed", creator: "completed", quality: "completed" }, { DRAFT_REVIEW: 1 });
    expect(failedStage(stopped)).toBeNull();
    expect(overallState({ ...base, workflow: stopped })).toEqual({ tone: "attention", label: "Needs attention" });
  });
  it("never shows an agent's old failed run with no current workflow", () => {
    const lastRun = (k: string) => (k === "quality" ? { status: "FAILED" } : undefined);
    expect(overallState({ ...base, lastRun })).toEqual({ tone: "idle", label: "Nothing waiting" });
  });
  it("needs attention for blocked drafts, and waits for posts awaiting approval", () => {
    expect(overallState({ ...base, next: { kind: "blocked", count: 5 } })).toEqual({ tone: "attention", label: "Needs attention" });
    expect(overallState({ ...base, next: { kind: "approvals", count: 2 } })).toEqual({ tone: "waiting", label: "Waiting for approval" });
    expect(overallState({ ...base, next: { kind: "review-ideas", count: 4 } })).toEqual({ tone: "waiting", label: "Waiting for you" });
  });
  it("follows the derived next step across several workflows' posts: a workflow's posts don't count as waiting for the chain", () => {
    const posts = [
      { status: "PLANNED", workflowId: "a" },
      { status: "BRIEF_READY", workflowId: "b" },
      { status: "AWAITING_APPROVAL", workflowId: "a" },
    ];
    const next = nextAction(workflowCounts({ tabs: { review: 0 }, shortlisted: 0, shortlistedFree: 0 }, posts), false);
    expect(next).toEqual({ kind: "approvals", count: 1 });
    expect(overallState({ ...base, workflow: wf("DONE", { planner: "completed" }), next })?.label).toBe("Waiting for approval");
  });
});

describe("a stage card's state now", () => {
  it("shows a queued or running run whatever started it", () => {
    expect(stageNow({ status: "RUNNING" }, undefined)).toEqual({ state: "running", flag: null, past: null });
    expect(stageNow({ status: "QUEUED" }, "done")).toEqual({ state: "queued", flag: null, past: null });
  });
  it("takes the stage from the workflow's timeline, with no history line", () => {
    expect(stageNow({ status: "SUCCEEDED" }, "failed")).toEqual({ state: "failed", flag: null, past: null });
    expect(stageNow({ status: "FAILED" }, "done")).toEqual({ state: "completed", flag: null, past: null });
    expect(stageNow({ status: "SUCCEEDED" }, "running")).toEqual({ state: "running", flag: null, past: null });
    expect(stageNow(null, "waiting")).toEqual({ state: "idle", flag: "approval", past: null });
    expect(stageNow(null, "attention")).toEqual({ state: "idle", flag: "attention", past: null });
  });
  it("keeps an old run beside a stage the workflow hasn't run as history, never the card's state", () => {
    expect(stageNow({ status: "FAILED" }, undefined)).toEqual({ state: "idle", flag: null, past: "failed" });
    expect(stageNow({ status: "SUCCEEDED" }, "pending")).toEqual({ state: "idle", flag: null, past: "completed" });
    expect(stageNow({ status: "FAILED" }, "skipped")).toEqual({ state: "idle", flag: null, past: "failed" });
    expect(stageNow(null, undefined)).toEqual({ state: "idle", flag: null, past: null });
  });
});

describe("an agent's failed last run in the drawer", () => {
  it("is current only when the current workflow's timeline shows its stage failed", () => {
    const w = wf("NEEDS_ATTENTION", { planner: "completed", brief: "completed", creator: "failed" }, { BRIEF_READY: 2 });
    expect(failureIsCurrent("creator", w)).toBe(true);
    expect(failureIsCurrent("brief", w)).toBe(false);
    expect(failureIsCurrent("creator", null)).toBe(false);
    expect(failureIsCurrent("analyst", w)).toBe(false);
    expect(failureIsCurrent("brief", wf("DONE", { planner: "completed", brief: "failed", creator: "completed" }))).toBe(false);
  });
});
