import { describe, expect, it } from "vitest";
import { nextAction, POST_STAGE_LABEL, POST_STAGE_SHORT, POST_STAGE_TINY, POST_STAGES, postStage, preselectedChannels, singleRunBody, stageFlag, stageHint, stageQueue, stageState, workflowCounts, type WorkflowCounts } from "@/lib/agent-workflow";

describe("a plain Run from the web", () => {
  it("runs the Planner alone (the runs route would chain it), and sends nothing for the other agents", () => {
    expect(JSON.parse(singleRunBody("planner")!)).toEqual({ input: { chain: false } });
    for (const key of ["scout", "brief", "creator", "quality", "analyst"]) expect(singleRunBody(key)).toBeUndefined();
  });
});

describe("Plan with agents channels", () => {
  it("preselects a channel filter's channels, a group's members, or all but the hand ones", () => {
    expect(preselectedChannels("PINTEREST_PIN")).toEqual(["pinterest"]);
    expect(preselectedChannels("meta")).toEqual(["instagram", "facebook"]);
    expect(preselectedChannels("instagram")).toEqual(["instagram"]);
    expect(preselectedChannels()).toEqual(["instagram", "facebook", "pinterest", "threads"]);
    expect(preselectedChannels("LINKEDIN_POST")).toEqual([]);
    expect(preselectedChannels("LINKEDIN_POST", true)).toEqual(["linkedin"]);
  });
});

describe("workflow strip", () => {
  it("maps a last run to its state", () => {
    expect(stageState(null)).toBe("idle");
    expect(stageState({ status: "QUEUED" })).toBe("queued");
    expect(stageState({ status: "RUNNING" })).toBe("running");
    expect(stageState({ status: "SUCCEEDED" })).toBe("completed");
    expect(stageState({ status: "FAILED" })).toBe("failed");
    expect(stageState({ status: "FAILED", nothingToDo: true })).toBe("idle");
  });

  it("counts what waits at each stage, and nothing for a list not read", () => {
    const c = workflowCounts(
      [{ status: "NEW" }, { status: "SHORTLISTED" }, { status: "NEW" }],
      [
        { status: "PLANNED", latest: null },
        { status: "PLANNED", studio: true, latest: null },
        { status: "BRIEF_READY" },
        { status: "BRIEF_READY", studio: true },
        // A workflow's posts wait for its own approvals, not for a plain run of the chain.
        { status: "PLANNED", latest: null, workflowId: "wf1" },
        { status: "BRIEF_READY", workflowId: "wf1" },
        // A paid "New story" not yet written is its own paid run's, not the chain's (paidStoryUnwritten).
        { status: "BRIEF_READY", channel: "INSTAGRAM_STORY", brief: { requestId: "r1" }, latest: null },
        { status: "DRAFT_REVIEW", latest: { check: null } },
        { status: "DRAFT_REVIEW", latest: { check: { overall: "BLOCKER" } } },
        { status: "DRAFT_REVIEW", latest: { check: { overall: "WARN" } } },
        { status: "AWAITING_APPROVAL" },
      ],
    );
    expect(c).toEqual({ newIdeas: 2, shortlisted: 1, toBrief: 1, toDraft: 1, toCheck: 1, blocked: 1, awaitingApproval: 1 });
    expect(workflowCounts(null, null).toBrief).toBeNull();
  });

  it("lists a paid story not yet written under no stage; an unpaid one waits for a draft", () => {
    const paid = { status: "BRIEF_READY", channel: "INSTAGRAM_STORY", brief: { requestId: "r1" }, latest: null };
    const unpaid = { status: "BRIEF_READY", channel: "INSTAGRAM_STORY", brief: {}, latest: null };
    expect(stageQueue("brief", [paid, unpaid])).toEqual([{ label: "Briefed, waiting for a draft", posts: [unpaid] }]);
  });
});

const queues = (q: Partial<WorkflowCounts>): WorkflowCounts => ({ newIdeas: 0, shortlisted: 0, toBrief: 0, toDraft: 0, toCheck: 0, blocked: 0, awaitingApproval: 0, ...q });

describe("workflow next action", () => {
  it("is the first open dependency, in order", () => {
    const all = { newIdeas: 57, shortlisted: 3, toBrief: 2, toDraft: 5, blocked: 1, awaitingApproval: 7 };
    expect(nextAction(queues(all), false)).toEqual({ kind: "blocked", count: 1 });
    expect(nextAction(queues({ ...all, blocked: 0 }), false)).toEqual({ kind: "chain", agent: "brief", toBrief: 2, toDraft: 5 });
    expect(nextAction(queues({ ...all, blocked: 0, toBrief: 0, toDraft: 0 }), false)).toEqual({ kind: "plan", count: 3 });
    expect(nextAction(queues({ newIdeas: 57, awaitingApproval: 7 }), false)).toEqual({ kind: "review-ideas", count: 57 });
    expect(nextAction(queues({ awaitingApproval: 7 }), false)).toEqual({ kind: "approvals", count: 7 });
    expect(nextAction(queues({}), false)).toEqual({ kind: "create" });
  });

  it("starts the chain from the Creator when only drafts wait (the Brief writer would have nothing to do)", () => {
    expect(nextAction(queues({ toDraft: 5, awaitingApproval: 7 }), false)).toEqual({ kind: "chain", agent: "creator", toBrief: 0, toDraft: 5 });
  });

  it("never offers a second start while the chain is going", () => {
    expect(nextAction(queues({ toBrief: 2, toDraft: 3, shortlisted: 4 }), true)).toEqual({ kind: "working", count: 5 });
  });

  it("gives none while a list is unread", () => {
    expect(nextAction(workflowCounts(null, []), false)).toBeNull();
    expect(nextAction(workflowCounts([], null), false)).toBeNull();
  });
});

describe("workflow stage flags", () => {
  it("has the Planner wait for you while ideas are new and none shortlisted", () => {
    expect(stageFlag("planner", queues({ newIdeas: 57 }))).toBe("waiting");
    expect(stageFlag("planner", queues({ newIdeas: 57, shortlisted: 1 }))).toBeNull();
    expect(stageFlag("planner", queues({}))).toBeNull();
  });

  it("has Quality need attention for blocked drafts, and wait for approval while posts await it", () => {
    expect(stageFlag("quality", queues({ blocked: 1 }))).toBe("attention");
    expect(stageFlag("quality", queues({ blocked: 1, awaitingApproval: 2 }))).toBe("attention");
    expect(stageFlag("quality", queues({ awaitingApproval: 2 }))).toBe("approval");
    expect(stageFlag("quality", queues({ toCheck: 3 }))).toBeNull();
    expect(stageFlag("scout", queues({ newIdeas: 5 }))).toBeNull();
    expect(stageFlag("quality", workflowCounts(null, null))).toBeNull();
  });
});

describe("postStage (the calendar's agent stage)", () => {
  const p = (status: string, over: Partial<Parameters<typeof postStage>[0]> = {}) => ({ status, publishIssue: null, latest: null, ...over });
  it("follows the status through the chain", () => {
    expect(postStage(p("PLANNED"))).toBe("planned");
    expect(postStage(p("BRIEF_READY"))).toBe("brief");
    expect(postStage(p("DRAFT_REVIEW"))).toBe("check");
    expect(postStage(p("DRAFT_REVIEW", { latest: { check: { overall: "WARN" } } }))).toBe("check");
    expect(postStage(p("AWAITING_APPROVAL"))).toBe("awaiting");
    expect(postStage(p("APPROVED"))).toBe("approved");
    expect(postStage(p("SCHEDULED"))).toBe("scheduled");
    expect(postStage(p("PUBLISHED"))).toBe("published");
    expect(postStage(p("REVIEWED"))).toBe("published");
  });
  it("needs attention as isBlocked says: a blocker draft, BLOCKED, or a publish that went wrong", () => {
    expect(postStage(p("DRAFT_REVIEW", { latest: { check: { overall: "BLOCKER" } } }))).toBe("attention");
    expect(postStage(p("BLOCKED"))).toBe("attention");
    expect(postStage(p("APPROVED", { publishIssue: "FAILED" }))).toBe("attention");
    expect(postStage(p("SCHEDULED", { publishIssue: "CHECK" }))).toBe("attention");
  });
  it("rejected and cancelled posts are at no stage; every stage has a filter label", () => {
    expect(postStage(p("REJECTED"))).toBeNull();
    expect(postStage(p("CANCELLED"))).toBeNull();
    expect(Object.keys(POST_STAGE_LABEL)).toEqual([...POST_STAGES]);
    expect(Object.keys(POST_STAGE_SHORT)).toEqual([...POST_STAGES]);
    for (const short of Object.values(POST_STAGE_SHORT)) expect(short.length).toBeLessThanOrEqual(17);
    // A narrow card's word for the stage: short enough to sit before the title of a 110 px day cell.
    expect(Object.keys(POST_STAGE_TINY)).toEqual([...POST_STAGES]);
    for (const tiny of Object.values(POST_STAGE_TINY)) expect(tiny.length).toBeLessThanOrEqual(10);
  });
  it("names the agent a post waits for, only while one is next (the status badge says the rest)", () => {
    expect(stageHint(p("PLANNED"))).toBe("Waiting for a brief");
    expect(stageHint(p("BRIEF_READY"))).toBe("Waiting for a draft");
    expect(stageHint(p("DRAFT_REVIEW"))).toBe("Waiting for the quality check");
    expect(stageHint(p("DRAFT_REVIEW", { latest: { check: { overall: "WARN" } } }))).toBeNull();
    expect(stageHint(p("PLANNED", { studio: true }))).toBeNull();
    expect(stageHint(p("PLANNED", { workflowId: "w1" }))).toBeNull();
    expect(stageHint(p("BRIEF_READY", { workflowId: "w1" }))).toBeNull();
    for (const s of ["AWAITING_APPROVAL", "APPROVED", "SCHEDULED", "PUBLISHED", "BLOCKED", "REJECTED"]) expect(stageHint(p(s))).toBeNull();
  });
});
