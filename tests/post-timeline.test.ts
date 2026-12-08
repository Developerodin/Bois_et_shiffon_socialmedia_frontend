import { describe, expect, it } from "vitest";
import { agentRunLine, timelineSteps } from "@/lib/post-timeline";

const stages = (reached: string[], keys = ["idea", "planned", "brief", "draft", "checked", "awaiting", "approved", "scheduled", "published"]) =>
  keys.map((key) => ({ key, reached: reached.includes(key), at: reached.includes(key) && key !== "awaiting" ? `2026-12-01T09:0${keys.indexOf(key)}:00Z` : null }));

describe("a post's timeline steps", () => {
  it("lists the steps reached, then the next one", () => {
    const steps = timelineSteps({ status: "DRAFT_REVIEW", stages: stages(["idea", "planned", "brief", "draft"]) });
    expect(steps.map((s) => [s.label, s.next])).toEqual([["Idea", false], ["Planned", false], ["Brief ready", false], ["Draft written", false], ["Quality checked", true]]);
    expect(steps.at(-1)!.at).toBeNull();
  });

  it("an idea-less post skips Idea; a by-hand channel's step reads Ready to post by hand", () => {
    const keys = ["idea", "planned", "brief", "draft", "checked", "awaiting", "approved", "manual", "published"];
    const steps = timelineSteps({ status: "APPROVED", stages: stages(["planned", "brief", "draft", "checked", "awaiting", "approved"], keys) });
    expect(steps.map((s) => s.label)).toEqual(["Planned", "Brief ready", "Draft written", "Quality checked", "Awaiting approval", "Approved", "Ready to post by hand"]);
    expect(steps.find((s) => s.key === "awaiting")!.at).toBeNull();
  });

  it("a draft left to a person (blocked, or out of automatic rewrites) reads Next: Needs a person", () => {
    const steps = timelineSteps({ status: "DRAFT_REVIEW", stages: stages(["planned", "brief", "draft", "checked"]) }, true);
    expect(steps.at(-1)).toMatchObject({ key: "awaiting", label: "Needs a person", next: true });
    expect(timelineSteps({ status: "DRAFT_REVIEW", stages: stages(["planned", "brief", "draft", "checked"]) }).at(-1)!.label).toBe("Awaiting approval");
    // Nothing left to do: no next step to reword.
    expect(timelineSteps({ status: "CANCELLED", stages: stages(["planned"]) }, true).some((s) => s.next)).toBe(false);
  });

  it("shows no next step once cancelled or rejected, nor after Published", () => {
    expect(timelineSteps({ status: "CANCELLED", stages: stages(["planned"]) }).map((s) => s.key)).toEqual(["planned"]);
    expect(timelineSteps({ status: "PUBLISHED", stages: stages(["idea", "planned", "brief", "draft", "checked", "awaiting", "approved", "scheduled", "published"]) }).some((s) => s.next)).toBe(false);
  });

  it("a post posted by hand: Published with its date, Scheduled left out and never shown as next", () => {
    const steps = timelineSteps({ status: "PUBLISHED", stages: stages(["planned", "brief", "draft", "checked", "awaiting", "approved", "published"]) });
    expect(steps.map((s) => s.key)).toEqual(["planned", "brief", "draft", "checked", "awaiting", "approved", "published"]);
    expect(steps.some((s) => s.next)).toBe(false);
    expect(steps.at(-1)!.at).toBe("2026-12-01T09:08:00Z");
  });

  it("names agent runs", () => {
    expect(agentRunLine({ agentKey: "brief", status: "SUCCEEDED" })).toEqual({ name: "Brief writer", state: "Done" });
    expect(agentRunLine({ agentKey: "analyst", status: "FAILED" })).toEqual({ name: "Analyst", state: "Failed" });
  });
});
