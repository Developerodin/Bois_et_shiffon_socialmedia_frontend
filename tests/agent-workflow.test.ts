import { describe, expect, it } from "vitest";
import { agentDoing, agentsAtWork, nextAction, POST_STAGE_LABEL, POST_STAGE_SHORT, POST_STAGE_TINY, POST_STAGES, postStage, postStepLine, preselectedChannels, singleRunBody, stageFlag, stageHint, stageQueue, stageState, workflowCounts, type WorkflowCounts } from "@/lib/agent-workflow";

const totals = (review: number, shortlisted: number, shortlistedFree: number) => ({ tabs: { review }, shortlisted, shortlistedFree });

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
      totals(181, 3, 2),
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
    // The ideas' real totals (more than the plain list's 100), the shortlisted ones a workflow holds apart.
    expect(c).toEqual({ newIdeas: 181, shortlisted: 2, heldIdeas: 1, heldPosts: 2, toBrief: 1, toDraft: 1, toCheck: 1, blocked: 1, awaitingApproval: 1 });
    expect(workflowCounts(null, null).toBrief).toBeNull();
  });

  it("lists a paid story not yet written under no stage; an unpaid one waits for a draft", () => {
    const paid = { status: "BRIEF_READY", channel: "INSTAGRAM_STORY", brief: { requestId: "r1" }, latest: null };
    const unpaid = { status: "BRIEF_READY", channel: "INSTAGRAM_STORY", brief: {}, latest: null };
    expect(stageQueue("brief", [paid, unpaid])).toEqual([{ key: "toDraft", label: "Briefed, waiting for a draft", waits: false, posts: [unpaid] }]);
  });

  it("leaves a reel planned by hand to its person: no writing agent's count or list, still in the Planner's", () => {
    const posts = [{ id: "r1", status: "PLANNED", channel: "INSTAGRAM_REEL", brief: { handReel: true }, latest: null }, { id: "r2", status: "BRIEF_READY", channel: "INSTAGRAM_REEL", brief: { handReel: true }, latest: null }];
    expect(workflowCounts(null, posts)).toMatchObject({ toBrief: 0, toDraft: 0 });
    expect([...stageQueue("brief", posts), ...stageQueue("creator", posts)]).toEqual([]);
    expect(stageQueue("planner", posts).map((g) => [g.key, g.posts.length])).toEqual([["byHand", 2]]);
  });

  it("starts each agent's list with exactly what its card counts, then what it finished", () => {
    const posts = [
      { id: "p1", status: "PLANNED", latest: null }, { id: "p2", status: "PLANNED", latest: null, workflowId: "w" },
      { id: "b1", status: "BRIEF_READY" }, { id: "b2", status: "BRIEF_READY", studio: true },
      { id: "d1", status: "DRAFT_REVIEW", latest: { check: null } }, { id: "x1", status: "DRAFT_REVIEW", latest: { check: { overall: "BLOCKER" } } },
      { id: "a1", status: "AWAITING_APPROVAL" },
    ];
    const list = (key: string) => stageQueue(key, posts).map((g) => [g.waits, g.label, g.posts.map((p) => p.id)]);
    expect(list("brief")).toEqual([[true, "Waiting for a brief", ["p1"]], [false, "Briefed, waiting for a draft", ["b1"]]]);
    expect(list("creator")).toEqual([[true, "Waiting for a draft", ["b1"]], [false, "Drafted, waiting for the quality check", ["d1"]]]);
    expect(list("quality")).toEqual([[true, "Waiting for the check", ["d1"]], [false, "Blocked by the check: needs fixes", ["x1"]], [false, "Passed, awaiting your approval", ["a1"]]]);
    expect(list("planner")).toEqual([[false, "Planned, waiting for a brief", ["p1"]]]);
    const c = workflowCounts(null, posts);
    expect([c.toBrief, c.toDraft, c.toCheck]).toEqual(["brief", "creator", "quality"].map((k) => stageQueue(k, posts).find((g) => g.waits)!.posts.length));
  });
});

const queues = (q: Partial<WorkflowCounts>): WorkflowCounts => ({ newIdeas: 0, shortlisted: 0, heldIdeas: 0, heldPosts: 0, toBrief: 0, toDraft: 0, toCheck: 0, blocked: 0, awaitingApproval: 0, ...q });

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
    expect(nextAction(workflowCounts(totals(0, 0, 0), null), false)).toBeNull();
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
  it("puts a reel a person planned at no agent's stage until it is written, and says who it waits for", () => {
    for (const st of ["PLANNED", "BRIEF_READY"]) {
      expect(postStage(p(st, { brief: { handReel: true } }))).toBeNull();
      expect(stageHint(p(st, { brief: { handReel: true } }))).toBe("Waiting for you to write and film it");
    }
    expect(postStage(p("DRAFT_REVIEW", { brief: { handReel: true } }))).toBe("check");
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
  it("says what an agent at work does for a post waiting for it, and nothing for the others", () => {
    expect(agentDoing(p("BRIEF_READY"), ["creator"])).toBe("Writing the draft");
    expect(agentDoing(p("BRIEF_READY"), ["brief"])).toBeNull();
    expect(agentDoing(p("BRIEF_READY", { workflowId: "w1" }), ["creator"])).toBeNull();
    expect(agentDoing(p("APPROVED"), ["creator", "quality"])).toBeNull();
    const now = Date.parse("2026-12-15T12:00:00Z");
    const run = (key: string, status: string, startedAt: string | null) => ({ key, lastRun: { status, startedAt } });
    expect(agentsAtWork([run("brief", "QUEUED", null), run("creator", "RUNNING", "2026-12-15T11:55:00Z"), run("quality", "RUNNING", "2026-12-15T11:00:00Z"), run("planner", "SUCCEEDED", null), { key: "scout", lastRun: null }], now)).toEqual(["brief", "creator"]);
  });
});

describe("the opened post's step line", () => {
  const line = (status: string, over: object = {}) => {
    const l = postStepLine({ status, opportunity: { title: "Oak care" }, ...over });
    return [l.steps.map((s) => (s.state === "done" ? `${s.label}+` : s.state === "now" ? `[${s.label}]` : s.label)).join(" "), l.words];
  };
  it("marks the step the post is at, in Track's words", () => {
    expect(line("PLANNED")).toEqual(["Idea+ [Planned] Brief Draft Check Approval", "Planned"]);
    expect(line("BRIEF_READY")).toEqual(["Idea+ Planned+ [Brief] Draft Check Approval", "Brief ready"]);
    expect(line("BRIEF_READY", { writing: true })).toEqual(["Idea+ Planned+ Brief+ [Draft] Check Approval", "Creator is writing"]);
    expect(line("DRAFT_REVIEW", { writing: true })[0]).toBe("Idea+ Planned+ Brief+ [Draft] Check Approval");
    expect(line("DRAFT_REVIEW")).toEqual(["Idea+ Planned+ Brief+ Draft+ [Check] Approval", "Quality"]);
    expect(line("BLOCKED")).toEqual(["Idea+ Planned+ [Brief] Draft Check Approval", "Needs fixes"]); // a story whose writing never started
    expect(line("AWAITING_APPROVAL")).toEqual(["Idea+ Planned+ Brief+ Draft+ Check+ [Approval]", "Waiting for approval"]);
  });
  it("has no Idea step for a post made by hand", () => {
    expect(line("PLANNED", { opportunity: null })[0]).toBe("[Planned] Brief Draft Check Approval");
  });
  it("is past the last step once approved, and says what came after", () => {
    const all = "Idea+ Planned+ Brief+ Draft+ Check+ Approval+";
    expect([line("APPROVED"), line("SCHEDULED"), line("PUBLISHED"), line("REVIEWED")]).toEqual([[all, "Approved"], [all, "Scheduled"], [all, "Posted"], [all, "Posted"]]);
    expect(line("APPROVED", { publishIssue: "FAILED" })).toEqual([all, "Needs fixes"]);
  });
  it("shows where a stopped post stopped, and no steps for a cancelled one", () => {
    expect(line("DRAFT_REVIEW", { latest: { check: { overall: "BLOCKER" } } })).toEqual(["Idea+ Planned+ Brief+ Draft+ [Check] Approval", "Needs fixes"]);
    expect(line("REJECTED")).toEqual(["Idea+ Planned+ Brief+ Draft+ Check+ [Approval]", "Rejected"]);
    expect(line("CANCELLED")).toEqual(["", "Cancelled"]);
  });
});
