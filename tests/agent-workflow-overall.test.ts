import { describe, expect, it } from "vitest";
import { nextAction, overallState, stageNow, workflowCounts } from "@/lib/agent-workflow";

const base = { running: null, gate: false, workflow: null, failed: null, next: { kind: "create" } as const };
const wf = (status: string) => ({ status });

describe("the workflow card's overall state", () => {
  it("is nothing waiting with no workflow and no work, and unknown while the lists aren't read", () => {
    expect(overallState(base)).toEqual({ tone: "idle", label: "Nothing waiting" });
    expect(overallState({ ...base, next: null })).toBeNull();
  });
  it("says which chain agent runs while one is queued or running, before anything else", () => {
    expect(overallState({ ...base, running: "Creator", gate: true, failed: "Quality", workflow: wf("RUNNING") })).toEqual({ tone: "running", label: "Workflow running · Creator is working" });
  });
  it("waits for approval at a gate, and for posts awaiting approval", () => {
    expect(overallState({ ...base, gate: true, workflow: wf("REVIEW_PLAN") })).toEqual({ tone: "waiting", label: "Waiting for approval" });
    expect(overallState({ ...base, next: { kind: "approvals", count: 2 } })).toEqual({ tone: "waiting", label: "Waiting for approval" });
  });
  it("names a stage that failed in the current workflow", () => {
    expect(overallState({ ...base, workflow: wf("FAILED"), failed: "Creator" })).toEqual({ tone: "failed", label: "Creator failed" });
  });
  it("never shows an old failure as the current state: only the current workflow's stages name one", () => {
    // An agent's old failed run is not passed as `failed`: no current workflow, or one that finished since.
    expect(overallState({ ...base })).toEqual({ tone: "idle", label: "Nothing waiting" });
    expect(overallState({ ...base, workflow: wf("DONE") })).toEqual({ tone: "done", label: "All stages completed" });
  });
  it("needs attention for a stopped workflow with no failed stage, and for blocked drafts", () => {
    expect(overallState({ ...base, workflow: wf("NEEDS_ATTENTION") })).toEqual({ tone: "attention", label: "Needs your attention" });
    expect(overallState({ ...base, next: { kind: "blocked", count: 5 } })).toEqual({ tone: "attention", label: "Needs your attention" });
  });
  it("reads posts being worked on as running, and ideas to review or plan as waiting for you", () => {
    expect(overallState({ ...base, next: { kind: "working", count: 3 } })).toEqual({ tone: "running", label: "Workflow running" });
    expect(overallState({ ...base, next: { kind: "review-ideas", count: 4 } })).toEqual({ tone: "waiting", label: "Waiting for you" });
    expect(overallState({ ...base, next: { kind: "plan", count: 1 } })?.tone).toBe("waiting");
  });
  it("follows the derived next step across several workflows' posts: a workflow's posts don't count as waiting for the chain", () => {
    const posts = [
      { status: "PLANNED", workflowId: "a" },
      { status: "BRIEF_READY", workflowId: "b" },
      { status: "AWAITING_APPROVAL", workflowId: "a" },
    ];
    const next = nextAction(workflowCounts([], posts), false);
    expect(next).toEqual({ kind: "approvals", count: 1 });
    expect(overallState({ ...base, workflow: wf("DONE"), next })?.label).toBe("Waiting for approval");
  });
});

describe("a stage card's state now", () => {
  it("shows a queued or running run whatever started it", () => {
    expect(stageNow({ status: "RUNNING" }, undefined)).toEqual({ state: "running", past: null });
    expect(stageNow({ status: "QUEUED" }, { state: "completed" })).toEqual({ state: "queued", past: null });
  });
  it("takes the current workflow's own stage state", () => {
    expect(stageNow({ status: "FAILED" }, { state: "failed" })).toEqual({ state: "failed", past: null });
    expect(stageNow({ status: "SUCCEEDED" }, { state: "completed" })).toEqual({ state: "completed", past: null });
    expect(stageNow(null, { state: "nothing-to-do" })).toEqual({ state: "idle", past: null });
  });
  it("keeps an old run outside the current workflow as history, never the card's state", () => {
    expect(stageNow({ status: "FAILED" }, undefined)).toEqual({ state: "idle", past: "failed" });
    expect(stageNow({ status: "SUCCEEDED" }, undefined)).toEqual({ state: "idle", past: "completed" });
    expect(stageNow({ status: "FAILED" }, { state: "idle" })).toEqual({ state: "idle", past: "failed" });
    expect(stageNow(null, undefined)).toEqual({ state: "idle", past: null });
  });
});

describe("a stage going in the current workflow", () => {
  it("shows it running with no history line, even when the agent's last run is older", () => {
    expect(stageNow({ status: "SUCCEEDED" }, { state: "running" })).toEqual({ state: "running", past: null });
    expect(stageNow({ status: "SUCCEEDED" }, { state: "failed" })).toEqual({ state: "failed", past: null });
  });
});
