import { describe, expect, it } from "vitest";
import { closeCopy, destinationChips, doneSummary, linkedWorkflow, stageTimeline, statusMessage, withoutLinkedWorkflow, workflowProgress } from "@/lib/workflow-progress";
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
const planner = (status: WorkflowView["status"], states: State[], over: Partial<WorkflowView> = {}) =>
  wf(status, states, { ...over, input: { ...wf(status, states).input, start: "planner" } });
const states = (w: WorkflowView) => stageTimeline(w).map((s) => s.display);

describe("the workflow's stage timeline", () => {
  it("Scout running: Scout runs, the rest wait", () => {
    expect(states(wf("SCOUTING", ["running"]))).toEqual(["running", "pending", "pending", "pending", "pending"]);
    // Queued is about to run: shown as running, never as idle.
    expect(states(wf("SCOUTING", ["queued"]))[0]).toBe("running");
  });

  it("a workflow that didn't start with Scout shows it skipped; one carrying on posts skips the Planner too", () => {
    expect(states(planner("PLANNING", ["idle", "running"]))).toEqual(["skipped", "running", "pending", "pending", "pending"]);
    const carry = wf("RUNNING", ["idle", "idle", "running"], { input: { ...wf("RUNNING", []).input, start: "brief" } });
    expect(states(carry)).toEqual(["skipped", "skipped", "running", "pending", "pending"]);
  });

  it("at a gate the stage just run is done and the next one waits for you: never running, never failed", () => {
    expect(states(wf("REVIEW_IDEAS", ["completed"]))).toEqual(["done", "waiting", "pending", "pending", "pending"]);
    expect(states(wf("REVIEW_PLAN", ["completed", "completed"]))).toEqual(["done", "done", "waiting", "pending", "pending"]);
    expect(states(wf("REVIEW_BRIEFS", ["completed", "completed", "completed"]))).toEqual(["done", "done", "done", "waiting", "pending"]);
    // A carried-on workflow whose posts were all briefed already waits for the briefs at once: the Brief writer never ran.
    const carry = wf("REVIEW_BRIEFS", [], { input: { ...wf("RUNNING", []).input, start: "brief" }, posts: { BRIEF_READY: 4 } });
    expect(states(carry)).toEqual(["skipped", "skipped", "done", "waiting", "pending"]);
  });

  it("a stage in rounds with posts still waiting for it stays in progress, so the bar never runs ahead and falls back", () => {
    // The Brief writer's first round finished, the Creator started on those; 3 posts still wait for a brief.
    const w = wf("RUNNING", ["completed", "completed", "completed", "running"], { posts: { PLANNED: 3, BRIEF_READY: 2, DRAFT_REVIEW: 1 } });
    expect(states(w)).toEqual(["done", "done", "running", "running", "pending"]);
  });

  it("everything done only when the workflow is DONE", () => {
    const all: State[] = ["completed", "completed", "completed", "completed", "completed"];
    expect(states(wf("DONE", all, { posts: { AWAITING_APPROVAL: 4 } }))).toEqual(["done", "done", "done", "done", "done"]);
  });

  it("a failed step shows failed; a failed run a later step has since moved past is done", () => {
    expect(states(wf("FAILED", ["failed"]))).toEqual(["failed", "pending", "pending", "pending", "pending"]);
    expect(states(planner("FAILED", ["idle", "failed"]))).toEqual(["skipped", "failed", "pending", "pending", "pending"]);
    // An earlier Brief writer round failed, the later steps went on and Quality failed: the failed step is the one Try
    // again restarts (retryTarget), the stale one is done.
    const w = wf("NEEDS_ATTENTION", ["completed", "completed", "failed", "completed", "failed"], { posts: { DRAFT_REVIEW: 2, AWAITING_APPROVAL: 3 } });
    expect(states(w)).toEqual(["done", "done", "done", "done", "failed"]);
    expect(statusMessage(w).title).toBe("Quality needs your attention");
  });

  it("needs attention without a failure: the step the server stopped at, never shown as failed", () => {
    // Scout found nothing.
    expect(states(wf("NEEDS_ATTENTION", ["nothing-to-do"]))).toEqual(["attention", "pending", "pending", "pending", "pending"]);
    // The Planner had nothing to plan.
    expect(states(wf("NEEDS_ATTENTION", ["completed", "nothing-to-do"]))).toEqual(["done", "attention", "pending", "pending", "pending"]);
    // The allowance ran out with posts still waiting for a draft: the Creator's step.
    const w = wf("NEEDS_ATTENTION", ["completed", "completed", "completed", "completed", "completed"], { posts: { BRIEF_READY: 2, AWAITING_APPROVAL: 3 } });
    expect(states(w)).toEqual(["done", "done", "done", "attention", "done"]);
  });

  it("drafts left for Quality after a failed Creator: the Creator is done, Quality needs attention", () => {
    const w = wf("NEEDS_ATTENTION", ["completed", "completed", "completed", "failed"], { posts: { DRAFT_REVIEW: 2 }, unchecked: 2 });
    expect(states(w)).toEqual(["done", "done", "done", "done", "attention"]);
    // Quality failed, and nothing is left for it to check: not a failure Try again can fix.
    expect(states(wf("NEEDS_ATTENTION", ["completed", "completed", "completed", "completed", "failed"], { posts: { DRAFT_REVIEW: 1 }, unchecked: 0 }))[4]).toBe("attention");
  });

  it("a cancelled workflow keeps what ran; the rest is not started", () => {
    expect(states(wf("CANCELLED", ["completed", "completed"]))).toEqual(["done", "done", "pending", "pending", "pending"]);
  });
});

describe("the workflow's progress", () => {
  it("the current stage counts among the stages the workflow runs", () => {
    expect(workflowProgress(wf("SCOUTING", ["running"]))).toMatchObject({ current: "scout", step: 1, steps: 5, done: 0 });
    expect(workflowProgress(planner("PLANNING", ["idle", "running"]))).toMatchObject({ current: "planner", step: 1, steps: 4, done: 0 });
    expect(workflowProgress(wf("REVIEW_PLAN", ["completed", "completed"]))).toMatchObject({ current: "brief", step: 3, steps: 5, done: 2 });
    expect(workflowProgress(wf("NEEDS_ATTENTION", ["completed", "nothing-to-do"]))).toMatchObject({ current: "planner", step: 2, done: 1 });
  });

  it("the posts counted for the stage at work, cancelled ones left out; none for Scout and the Planner", () => {
    const posts = { PLANNED: 3, BRIEF_READY: 2, DRAFT_REVIEW: 1, AWAITING_APPROVAL: 1, BLOCKED: 1, CANCELLED: 4 };
    expect(workflowProgress(wf("RUNNING", ["completed", "completed", "running"], { posts })).tasks).toEqual({ done: 5, total: 8, label: "posts briefed" });
    expect(workflowProgress(wf("RUNNING", ["completed", "completed", "completed", "running"], { posts: { BRIEF_READY: 2, DRAFT_REVIEW: 1, AWAITING_APPROVAL: 1 } })).tasks).toEqual({ done: 2, total: 4, label: "drafts written" });
    expect(workflowProgress(wf("RUNNING", ["completed", "completed", "completed", "completed", "running"], { posts: { DRAFT_REVIEW: 1, AWAITING_APPROVAL: 2, BLOCKED: 1 } })).tasks).toEqual({ done: 3, total: 4, label: "drafts checked" });
    expect(workflowProgress(wf("SCOUTING", ["running"])).tasks).toBeNull();
    expect(workflowProgress(wf("PLANNING", ["completed", "running"], { posts: { PLANNED: 2 } })).tasks).toBeNull();
    // No posts yet: no count rather than "0 of 0".
    expect(workflowProgress(wf("RUNNING", ["completed", "completed", "running"])).tasks).toBeNull();
  });

  it("the bar is full only when the workflow is DONE", () => {
    const all: State[] = ["completed", "completed", "completed", "completed", "completed"];
    expect(workflowProgress(wf("DONE", all)).fraction).toBe(1);
    expect(workflowProgress(wf("DONE", all)).current).toBeNull();
    expect(workflowProgress(wf("CANCELLED", all)).fraction).toBeLessThan(1);
    expect(workflowProgress(wf("REVIEW_IDEAS", ["completed"])).fraction).toBeCloseTo(1 / 5);
    expect(workflowProgress(planner("REVIEW_PLAN", ["idle", "completed"])).fraction).toBeCloseTo(1 / 4);
  });
});

describe("what the workflow says it is doing", () => {
  it("each agent at work, in its own words", () => {
    expect(statusMessage(wf("SCOUTING", ["running"]))).toEqual({ title: "Scout is discovering content ideas", detail: "Exploring your products, brand context and selected channels." });
    expect(statusMessage(wf("PLANNING", ["completed", "running"])).title).toBe("Planner is building your content plan");
    expect(statusMessage(wf("RUNNING", ["completed", "completed", "running"])).title).toBe("Brief writer is writing the post briefs");
    expect(statusMessage(wf("RUNNING", ["completed", "completed", "completed", "running"])).title).toBe("Creator is writing the drafts");
    expect(statusMessage(wf("RUNNING", ["completed", "completed", "completed", "completed", "running"])).title).toBe("Quality is checking the drafts");
  });

  it("a gate waits for your approval, with its result in numbers when they are known", () => {
    const ideas = Array.from({ length: 57 }, (_, i) => ({ id: `i${i}` })) as unknown as NonNullable<WorkflowView["review"]>["ideas"];
    const review = { gate: "ideas" as const, ideas, posts: [], products: [] };
    expect(statusMessage(wf("REVIEW_IDEAS", ["completed"], { review }))).toEqual({ title: "Waiting for your approval", detail: "57 ideas discovered. Review and shortlist ideas before Planner starts." });
    expect(statusMessage(wf("REVIEW_IDEAS", ["completed"])).detail).toBe("Scout's ideas are ready. Review and shortlist ideas before Planner starts.");
    expect(statusMessage(wf("REVIEW_PLAN", ["completed", "completed"], { posts: { PLANNED: 1 } })).detail).toBe("1 post planned. Review the plan before Brief writer starts.");
    expect(statusMessage(wf("REVIEW_PLAN", ["completed", "completed"], { posts: { CANCELLED: 2 } })).detail).toBe("Every post was removed. Cancel the workflow, or start a new one.");
    expect(statusMessage(wf("REVIEW_BRIEFS", ["completed", "completed", "completed"], { posts: { BRIEF_READY: 6 } })).detail).toBe("6 briefs written. Review them before Creator starts.");
  });

  it("a stopped workflow names where it stopped; its explanation stays the panel's", () => {
    expect(statusMessage(planner("FAILED", ["idle", "failed"]))).toEqual({ title: "Planner failed", detail: null });
    expect(statusMessage(wf("NEEDS_ATTENTION", ["nothing-to-do"]))).toEqual({ title: "Scout needs your attention", detail: null });
    expect(statusMessage(wf("DONE", ["completed", "completed", "completed", "completed", "completed"])).title).toBe("No drafts were made");
    expect(statusMessage(wf("CANCELLED", ["completed"])).title).toBe("Workflow cancelled");
  });
});

describe("a finished workflow's summary", () => {
  const done = (posts: Record<string, number>) => doneSummary(wf("DONE", [], { posts }));
  it("counts the drafts from the view's posts, never invented", () => {
    expect(done({ AWAITING_APPROVAL: 5 })).toEqual({ title: "5 drafts ready for approval", ready: 5 });
    expect(done({ AWAITING_APPROVAL: 1 })).toEqual({ title: "1 draft ready for approval", ready: 1 });
    expect(done({ AWAITING_APPROVAL: 3, BLOCKED: 1 })).toEqual({ title: "3 drafts ready · 1 needs attention", ready: 3 });
    expect(done({ BLOCKED: 2, CANCELLED: 4 })).toEqual({ title: "2 need attention", ready: 0 });
    expect(done({ APPROVED: 2, SCHEDULED: 1 })).toEqual({ title: "3 approved", ready: 0 });
    expect(done({ CANCELLED: 2 })).toEqual({ title: "No drafts were made", ready: 0 });
    expect(done({})).toEqual({ title: "No drafts were made", ready: 0 });
  });
});

describe("closing the workflow", () => {
  it("only hides it: the words say what goes on meanwhile", () => {
    expect(closeCopy("SCOUTING")).toEqual({ button: "Continue in background", note: "You can safely close this window. Your workflow keeps running." });
    expect(closeCopy("REVIEW_PLAN")).toEqual({ button: "Review later", note: "You can safely close this window. Your workflow waits here for your approval." });
    expect(closeCopy("DONE")).toEqual({ button: "Close", note: null });
    expect(closeCopy("FAILED")).toEqual({ button: "Close", note: null });
  });
});

describe("the workflow's destinations", () => {
  it("one chip per account (a network's formats on one account are one), named by the network and the account", () => {
    const targets = [
      { channel: "INSTAGRAM_POST", connectionId: "ig" },
      { channel: "INSTAGRAM_STORY", connectionId: "ig" },
      { channel: "FACEBOOK_POST", connectionId: "fb" },
      { channel: "PINTEREST_PIN", connectionId: null },
      { channel: "THREADS_POST", connectionId: "gone" },
    ];
    expect(destinationChips(targets, new Map([["ig", "@oak"], ["fb", "Oak Page"]]))).toEqual([
      { key: "ig", network: "Instagram", account: "@oak" },
      { key: "fb", network: "Facebook", account: "Oak Page" },
      { key: "Pinterest", network: "Pinterest", account: null },
      // An account the viewer can't see (or since removed): the network alone.
      { key: "gone", network: "Threads", account: null },
    ]);
  });
});

describe("a link to a workflow (?workflow=<id>)", () => {
  it("names one workflow id; anything else opens nothing", () => {
    expect(linkedWorkflow("?workflow=cmabc123_X-9")).toBe("cmabc123_X-9");
    expect(linkedWorkflow("?cf_channel=instagram&workflow=w1")).toBe("w1");
    expect(linkedWorkflow("")).toBeNull();
    expect(linkedWorkflow("?workflow=")).toBeNull();
    expect(linkedWorkflow("?workflow=../../x")).toBeNull();
    expect(linkedWorkflow(`?workflow=${"a".repeat(65)}`)).toBeNull();
  });

  it("closing takes the link out and keeps the page's other filters", () => {
    expect(withoutLinkedWorkflow("?cf_channel=instagram&workflow=w1&post=p1", "/calendar")).toBe("/calendar?cf_channel=instagram&post=p1");
    expect(withoutLinkedWorkflow("?workflow=w1", "/social")).toBe("/social");
  });
});
