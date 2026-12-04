import { describe, expect, it } from "vitest";
import { nextAction, overallState, workflowCounts } from "@/lib/agent-workflow";

const base = { running: null, gate: false, workflow: null, failed: null, next: { kind: "create" } as const };
const wf = (status: string) => ({ status, createdAt: "2026-12-04T10:00:00Z" });

describe("the workflow card's overall state", () => {
  it("is nothing waiting with no workflow and no work, and unknown while the lists aren't read", () => {
    expect(overallState(base)).toEqual({ tone: "idle", label: "Nothing waiting" });
    expect(overallState({ ...base, next: null })).toBeNull();
  });
  it("says which agent runs while one is queued or running, before anything else", () => {
    expect(overallState({ ...base, running: "Creator", gate: true, failed: { label: "Quality", at: "2026-12-04T11:00:00Z" }, workflow: wf("RUNNING") })).toEqual({ tone: "running", label: "Workflow running · Creator is working" });
  });
  it("waits for approval at a gate", () => {
    expect(overallState({ ...base, gate: true, workflow: wf("REVIEW_PLAN") })).toEqual({ tone: "waiting", label: "Waiting for approval" });
  });
  it("names a failure of the current workflow", () => {
    expect(overallState({ ...base, workflow: wf("RUNNING"), failed: { label: "Creator", at: "2026-12-04T10:05:00Z" } })).toEqual({ tone: "failed", label: "Creator failed" });
    expect(overallState({ ...base, workflow: wf("FAILED"), failed: { label: "Creator", at: "2026-12-01T10:00:00Z" } })).toEqual({ tone: "failed", label: "Creator failed" });
  });
  it("never shows an old failure as the current state", () => {
    expect(overallState({ ...base, failed: { label: "Creator", at: "2026-11-01T10:00:00Z" } })).toEqual({ tone: "idle", label: "Nothing waiting" });
    expect(overallState({ ...base, workflow: wf("DONE"), failed: { label: "Creator", at: "2026-12-03T10:00:00Z" } })).toEqual({ tone: "done", label: "All stages completed" });
    expect(overallState({ ...base, workflow: wf("RUNNING"), failed: { label: "Creator", at: null } })?.tone).not.toBe("failed");
  });
  it("needs attention for a stopped workflow, blocked drafts or approvals", () => {
    expect(overallState({ ...base, workflow: wf("NEEDS_ATTENTION") })).toEqual({ tone: "attention", label: "Needs your attention" });
    expect(overallState({ ...base, next: { kind: "blocked", count: 5 } })?.tone).toBe("attention");
    expect(overallState({ ...base, next: { kind: "approvals", count: 2 } })?.tone).toBe("attention");
  });
  it("reads posts being worked on as running, and ideas to review or plan as waiting for you", () => {
    expect(overallState({ ...base, next: { kind: "working", count: 3 } })).toEqual({ tone: "running", label: "Workflow running" });
    expect(overallState({ ...base, next: { kind: "review-ideas", count: 4 } })).toEqual({ tone: "waiting", label: "Waiting for you" });
  });
  it("follows the derived next step across several workflows' posts: a workflow's posts don't count as waiting for the chain", () => {
    const posts = [
      { status: "PLANNED", workflowId: "a" },
      { status: "BRIEF_READY", workflowId: "b" },
      { status: "AWAITING_APPROVAL", workflowId: "a" },
    ];
    const next = nextAction(workflowCounts([], posts), false);
    expect(next).toEqual({ kind: "approvals", count: 1 });
    expect(overallState({ ...base, workflow: wf("DONE"), next })?.label).toBe("Needs your attention");
  });
});
