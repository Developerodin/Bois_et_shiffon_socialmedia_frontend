import { describe, expect, it } from "vitest";
import { ACTIVITY_INTERVALS, ACTIVITY_STATE, activityIntervals, indicatorLabel, splitActivity, workflowHref } from "@/lib/workflow-activity";
import type { WorkflowStatus } from "@/shared";

const r = (status: WorkflowStatus, id: string = status) => ({ id, status });

describe("splitActivity", () => {
  it("puts running and waiting rows first, keeping list order", () => {
    const { active, recent } = splitActivity([r("DONE", "a"), r("RUNNING", "b"), r("FAILED", "c"), r("REVIEW_PLAN", "d")]);
    expect(active.map((x) => x.id)).toEqual(["b", "d"]);
    expect(recent.map((x) => x.id)).toEqual(["a", "c"]);
  });
});

describe("indicatorLabel", () => {
  it("is null with nothing active", () => {
    expect(indicatorLabel([])).toBeNull();
    expect(indicatorLabel([r("DONE"), r("FAILED"), r("CANCELLED")])).toBeNull();
  });
  it("counts one running workflow and names its stage", () => {
    expect(indicatorLabel([r("SCOUTING"), r("DONE")])).toEqual({ text: "1 workflow running", short: "1", stage: "Scout is finding ideas", animate: true });
  });
  it("pluralises and drops the stage with several running", () => {
    expect(indicatorLabel([r("RUNNING"), r("PLANNING")])).toEqual({ text: "2 workflows running", short: "2", stage: null, animate: true });
  });
  it("never calls a waiting workflow running, and doesn't animate it", () => {
    expect(indicatorLabel([r("REVIEW_IDEAS")])).toEqual({ text: "1 waiting for your approval", short: "1", stage: null, animate: false });
    expect(indicatorLabel([r("RUNNING"), r("REVIEW_BRIEFS")])?.text).toBe("1 workflow running · 1 waiting for your approval");
  });
});

describe("ACTIVITY_STATE", () => {
  it("shows a gate as waiting, not running or failed", () => {
    expect(ACTIVITY_STATE.REVIEW_PLAN).toBe("Waiting for your approval");
    expect(ACTIVITY_STATE.RUNNING).toBe("Running");
    expect(ACTIVITY_STATE.NEEDS_ATTENTION).toBe("Needs attention");
  });
});

describe("activityIntervals", () => {
  it("polls fast only while an agent works", () => {
    expect(activityIntervals([r("RUNNING")])).toBe(ACTIVITY_INTERVALS.working);
    expect(activityIntervals([r("REVIEW_PLAN"), r("DONE")])).toBe(ACTIVITY_INTERVALS.idle);
    expect(activityIntervals(null)).toBe(ACTIVITY_INTERVALS.idle);
  });
});

describe("workflowHref", () => {
  it("stays on /social there, else goes to the calendar", () => {
    expect(workflowHref("/social", "w 1")).toBe("/social?workflow=w%201");
    expect(workflowHref("/overview", "w1")).toBe("/calendar?workflow=w1");
  });
});

describe("indicatorLabel's stage", () => {
  it("names what a lone running workflow does, from its post counts", () => {
    expect(indicatorLabel([{ status: "RUNNING", posts: { PLANNED: 3 } }])?.stage).toBe("Writing briefs");
    expect(indicatorLabel([{ status: "RUNNING", posts: { BRIEF_READY: 3 } }])?.stage).toBe("Writing drafts");
  });
});
