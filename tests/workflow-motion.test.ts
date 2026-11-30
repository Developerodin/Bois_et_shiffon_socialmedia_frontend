import { describe, expect, it } from "vitest";
import { connectors, isMoving, transitions, type Line } from "@/lib/workflow-motion";
import type { StageDisplay } from "@/lib/workflow-progress";
import type { WorkflowStage } from "@/shared";

const ORDER: WorkflowStage[] = ["scout", "planner", "brief", "creator", "quality"];
const line = (...d: StageDisplay[]): Line => ORDER.map((stage, i) => ({ stage, display: d[i]! }));

describe("transitions", () => {
  it("reports nothing on first render", () => {
    expect(transitions(null, line("running", "pending", "pending", "pending", "pending"))).toEqual({ finished: [], started: [], waiting: [], stopped: [] });
  });
  it("reports nothing when nothing changed", () => {
    const l = line("done", "running", "pending", "pending", "pending");
    expect(transitions(l, l)).toEqual({ finished: [], started: [], waiting: [], stopped: [] });
  });
  it("finds a stage that just finished and the next that just started", () => {
    const t = transitions(line("running", "pending", "pending", "pending", "pending"), line("done", "running", "pending", "pending", "pending"));
    expect(t.finished).toEqual(["scout"]);
    expect(t.started).toEqual(["planner"]);
  });
  it("finds a stage that just went waiting at a gate", () => {
    const t = transitions(line("running", "pending", "pending", "pending", "pending"), line("done", "waiting", "pending", "pending", "pending"));
    expect(t).toEqual({ finished: ["scout"], started: [], waiting: ["planner"], stopped: [] });
  });
  it("finds a stage that just failed or needs attention", () => {
    expect(transitions(line("done", "running", "pending", "pending", "pending"), line("done", "failed", "pending", "pending", "pending")).stopped).toEqual(["planner"]);
    expect(transitions(line("done", "running", "pending", "pending", "pending"), line("done", "attention", "pending", "pending", "pending")).stopped).toEqual(["planner"]);
  });
  it("doesn't count a stage going from failed to done as just finished twice, but does count it once", () => {
    const t = transitions(line("done", "failed", "pending", "pending", "pending"), line("done", "done", "running", "pending", "pending"));
    expect(t.finished).toEqual(["planner"]);
    expect(t.started).toEqual(["brief"]);
  });
  it("counts a retried stage going running again as started", () => {
    expect(transitions(line("done", "failed", "pending", "pending", "pending"), line("done", "running", "pending", "pending", "pending")).started).toEqual(["planner"]);
  });
});

describe("connectors", () => {
  it("has one connector into each stage after the first", () => {
    expect(connectors(line("pending", "pending", "pending", "pending", "pending"))).toHaveLength(4);
  });
  it("fills a connector once everything before it is done, and flows into a running stage", () => {
    expect(connectors(line("done", "running", "pending", "pending", "pending"))).toEqual([
      { into: "planner", filled: true, flowing: true },
      { into: "brief", filled: false, flowing: false },
      { into: "creator", filled: false, flowing: false },
      { into: "quality", filled: false, flowing: false },
    ]);
  });
  it("carries the fill past a skipped stage only when the stages before it are done", () => {
    const c = connectors(line("done", "done", "skipped", "running", "pending"));
    expect(c.map((x) => x.filled)).toEqual([true, true, true, false]);
    expect(c[2]!.flowing).toBe(true);
    expect(connectors(line("running", "pending", "skipped", "pending", "pending")).map((x) => x.filled)).toEqual([false, false, false, false]);
  });
  it("never flows into a stage the data doesn't show running", () => {
    expect(connectors(line("done", "waiting", "pending", "pending", "pending")).some((x) => x.flowing)).toBe(false);
    expect(connectors(line("done", "done", "done", "done", "done")).some((x) => x.flowing)).toBe(false);
  });
  it("doesn't flow into the first stage (there is no connector into it)", () => {
    expect(connectors(line("running", "pending", "pending", "pending", "pending")).some((x) => x.flowing)).toBe(false);
  });
});

describe("isMoving", () => {
  it("moves only while a stage runs and the workflow isn't stopped", () => {
    expect(isMoving(line("done", "running", "pending", "pending", "pending"))).toBe(true);
    expect(isMoving(line("done", "waiting", "pending", "pending", "pending"))).toBe(false);
    expect(isMoving(line("done", "done", "done", "done", "done"))).toBe(false);
    expect(isMoving(line("done", "failed", "pending", "pending", "pending"))).toBe(false);
  });
});
