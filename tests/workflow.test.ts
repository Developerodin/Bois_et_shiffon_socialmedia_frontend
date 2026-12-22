import { describe, expect, it } from "vitest";
import type { Connection } from "@/components/settings/api";
import { SOCIAL_ROWS } from "@/lib/social-channels";
import { agentsPlan, brandDayFromNow, defaultKept, destinationsFor, plannableIdeas, productsChanged, postLimit, preselectDestinations, presetStartDay, agentsOfferedOn, pastWorkflowRow, retryTarget, scopeLine, separateCopies, targetsFor, toggleDestination, upperBound, workflowStatusLabel } from "@/lib/workflow";
import type { WorkflowStageView, WorkflowView } from "@/shared";
// Apart from the list above, so branches adding to that list merge cleanly.
import { presetIdeaIds } from "@/lib/workflow";
import { accountChoices, draftOnlyBlocked, firstAccountPost, noProductNote, planPostChange } from "@/lib/workflow";
import type { WorkflowPostView } from "@/shared";

const conn = (id: string, provider: Connection["provider"], status: Connection["status"] = "ACTIVE", displayName = id): Connection =>
  ({ id, provider, status, displayName, lastError: null, tokenExpiresAt: null, connectedAt: "2026-11-01T00:00:00Z" }) as Connection;

describe("Create with agents destinations", () => {
  const conns = [conn("ig1", "INSTAGRAM", "ACTIVE", "@oak"), conn("p1", "META", "ACTIVE", "Oak Page"), conn("p2", "META", "ACTIVE", "Oak Outlet"), conn("pin", "PINTEREST", "ERROR"), conn("old", "THREADS", "REVOKED")];

  it("one row per working account, a reconnect row for a broken one, and draft only where nothing works", () => {
    const rows = destinationsFor(conns, false);
    const view = rows.map((d) => [d.key, d.state, d.connectionId, d.draftOnly]);
    expect(view).toEqual([
      ["instagram:ig1", "connected", "ig1", false],
      ["facebook:p1", "connected", "p1", false],
      ["facebook:p2", "connected", "p2", false],
      ["pinterest:pin", "reconnect", null, true],
      // A revoked account is gone: Threads is not connected.
      ["threads", "none", null, true],
      ["linkedin", "off", null, false],
      ["x", "off", null, false],
    ]);
    expect(destinationsFor(conns, true).find((d) => d.group === "x")!.state).toBe("manual");
  });

  it("LinkedIn stays off while the agents don't plan it, Page or not; allowed, a connected Page is its own row", () => {
    const li = (hand: boolean, ...page: Connection[]) => destinationsFor([...conns, ...page], hand).filter((d) => d.group === "linkedin").map((d) => [d.state, d.connectionId]);
    expect(li(false, conn("li", "LINKEDIN"))).toEqual([["off", null]]);
    expect(li(true)).toEqual([["manual", null]]);
    expect(li(true, conn("li", "LINKEDIN"))).toEqual([["connected", "li"]]);
    expect(li(true, conn("li", "LINKEDIN", "ERROR"))).toEqual([["reconnect", null]]);
  });

  it("without the connections (the role can't read them) every network's state is unknown and bound to no account", () => {
    const rows = destinationsFor(null, false).filter((d) => !["linkedin", "x"].includes(d.group));
    expect(rows.every((d) => d.state === "unknown" && d.connectionId === null && !d.draftOnly)).toBe(true);
  });

  it("one account per network: ticking a second Page replaces the first", () => {
    const rows = destinationsFor(conns, false);
    const page = (k: string) => rows.find((d) => d.key === k)!;
    let picked = toggleDestination([], page("instagram:ig1"), rows);
    picked = toggleDestination(picked, page("facebook:p1"), rows);
    picked = toggleDestination(picked, page("facebook:p2"), rows);
    expect(picked).toEqual(["instagram:ig1", "facebook:p2"]);
    expect(toggleDestination(picked, page("facebook:p2"), rows)).toEqual(["instagram:ig1"]);
  });

  it("preselects the filter's networks with their first working account, never a draft-only one", () => {
    const rows = destinationsFor(conns, false);
    expect(preselectDestinations(rows, undefined, false)).toEqual(["instagram:ig1", "facebook:p1"]);
    expect(preselectDestinations(rows, "meta", false)).toEqual(["instagram:ig1", "facebook:p1"]);
    expect(preselectDestinations(rows, "PINTEREST_PIN", false)).toEqual([]);
  });

  it("targets: each of a network's channels, posted from its account; draft only posts from none", () => {
    const rows = destinationsFor(conns, false);
    expect(targetsFor(["instagram:ig1", "pinterest:pin", "x"], rows)).toEqual([
      { channel: "INSTAGRAM_POST", connectionId: "ig1" },
      { channel: "INSTAGRAM_CAROUSEL", connectionId: "ig1" },
      { channel: "INSTAGRAM_STORY", connectionId: "ig1" },
      { channel: "PINTEREST_PIN", connectionId: null, draftOnly: true },
    ]);
    expect(upperBound(2, 3)).toBe(6);
  });

  it("targets with no account say whether they are draft only: unknown connections are not, so auto-publish still runs", () => {
    const unknown = destinationsFor(null, false);
    expect(targetsFor(["pinterest"], unknown)).toEqual([{ channel: "PINTEREST_PIN", connectionId: null, draftOnly: false }]);
    expect(targetsFor(["threads"], destinationsFor(conns, false))).toEqual([{ channel: "THREADS_POST", connectionId: null, draftOnly: true }]);
  });
});

describe("the workflow card's scope line", () => {
  it("names the products, the networks once and the posts not cancelled", () => {
    const input = { requestId: "r", source: "web-wizard" as const, productMode: "manual" as const, productIds: ["a", "b", "c"], targets: [{ channel: "INSTAGRAM_POST", connectionId: "ig" }, { channel: "INSTAGRAM_CAROUSEL", connectionId: "ig" }, { channel: "FACEBOOK_POST", connectionId: null }] };
    expect(scopeLine({ input, posts: { PLANNED: 5, BRIEF_READY: 3, CANCELLED: 2 } })).toBe("3 products · Instagram + Facebook · 8 planned posts");
    expect(scopeLine({ input: { ...input, productMode: "scout", productIds: [] }, posts: {} })).toBe("Products by Scout · Instagram + Facebook · No posts yet");
    expect(scopeLine({ input: { ...input, productMode: "none", productIds: [], targets: [{ channel: "PINTEREST_PIN", connectionId: null }] }, posts: { PLANNED: 1 } })).toBe("Brand posts · Pinterest · 1 planned post");
  });
});

describe("a workflow's post limit", () => {
  it("counts one account's formats as one destination, and none without a schedule", () => {
    const targets = [{ channel: "INSTAGRAM_POST", connectionId: "ig" }, { channel: "INSTAGRAM_CAROUSEL", connectionId: "ig" }, { channel: "PINTEREST_PIN", connectionId: null }];
    expect(postLimit({ targets, schedule: { from: "2026-12-01", postsPerDestination: 2 } })).toEqual({ perDestination: 2, destinations: 2, total: 4 });
    expect(postLimit({ targets })).toBeNull();
  });
});

describe("ideas kept at first", () => {
  it("Scout's recommendations, best first, up to the cap; never a rejected one", () => {
    const ideas = [
      { id: "a", decision: "RECOMMEND", score: 50 }, { id: "b", decision: "REJECT", score: 99 }, { id: "c", decision: "RECOMMEND", score: 80 },
      { id: "d", decision: "HOLD", score: 70 }, { id: "e", decision: "RECOMMEND", score: 10 },
    ];
    expect(defaultKept(ideas, 2)).toEqual(["c", "a"]);
  });
});

describe("Create with agents presets", () => {
  const now = new Date("2026-11-30T15:00:00Z");

  it("a calendar day becomes the first day of the plan while the wizard can start on it, else tomorrow", () => {
    expect(presetStartDay("2026-12-05", "UTC", now)).toBe("2026-12-05");
    expect(presetStartDay("2026-12-01", "UTC", now)).toBe("2026-12-01");
    // Today and earlier can't be picked (posts are never dated before tomorrow), nor past the 60 days.
    expect(presetStartDay("2026-11-30", "UTC", now)).toBe("2026-12-01");
    expect(presetStartDay("2026-10-02", "UTC", now)).toBe("2026-12-01");
    expect(presetStartDay("2027-01-29", "UTC", now)).toBe("2027-01-29");
    expect(presetStartDay("2027-01-30", "UTC", now)).toBe("2026-12-01");
    expect(presetStartDay("not a day", "UTC", now)).toBe("2026-12-01");
    expect(presetStartDay(undefined, "UTC", now)).toBe("2026-12-01");
  });

  it("the days are the brand's, as the server reads the schedule: Kolkata already on tomorrow, Los Angeles still on today", () => {
    // 23:30 UTC on Nov 30 is 05:00 on Dec 1 in Kolkata: the brand's tomorrow is Dec 2, its last day Jan 30.
    const kolkata = new Date("2026-11-30T23:30:00Z");
    expect(brandDayFromNow(1, "Asia/Kolkata", kolkata)).toBe("2026-12-02");
    expect(presetStartDay("2026-12-01", "Asia/Kolkata", kolkata)).toBe("2026-12-02");
    expect(presetStartDay("2026-12-02", "Asia/Kolkata", kolkata)).toBe("2026-12-02");
    expect(presetStartDay("2027-01-30", "Asia/Kolkata", kolkata)).toBe("2027-01-30");
    expect(presetStartDay("2027-01-31", "Asia/Kolkata", kolkata)).toBe("2026-12-02");
    // 18:00 on Nov 30 in Los Angeles is 02:00 UTC on Dec 1: the brand's tomorrow is still Dec 1, its last day Jan 29.
    const la = new Date("2026-12-01T02:00:00Z");
    expect(brandDayFromNow(1, "America/Los_Angeles", la)).toBe("2026-12-01");
    expect(presetStartDay("2026-12-01", "America/Los_Angeles", la)).toBe("2026-12-01");
    expect(presetStartDay("2027-01-29", "America/Los_Angeles", la)).toBe("2027-01-29");
    expect(presetStartDay("2027-01-30", "America/Los_Angeles", la)).toBe("2026-12-01");
  });

  it("a day offers Create with agents only after the calendar's today and from the brand's tomorrow", () => {
    const kolkata = new Date("2026-11-30T23:30:00Z");
    expect(agentsOfferedOn("2026-12-01", "2026-12-01", "Asia/Kolkata", kolkata)).toBe(false);
    expect(agentsOfferedOn("2026-12-02", "2026-12-01", "Asia/Kolkata", kolkata)).toBe(true);
    expect(agentsOfferedOn("2027-01-31", "2026-12-01", "Asia/Kolkata", kolkata)).toBe(false);
    const la = new Date("2026-12-01T02:00:00Z");
    expect(agentsOfferedOn("2026-12-01", "2026-11-30", "America/Los_Angeles", la)).toBe(true);
    expect(agentsOfferedOn("2026-11-30", "2026-11-30", "America/Los_Angeles", la)).toBe(false);
  });

  it("the channel rows agents plan: never LinkedIn, X or YouTube, whatever the hand-channel setting", () => {
    expect(SOCIAL_ROWS.filter((r) => agentsPlan(r.filter)).map((r) => r.key)).toEqual(["meta", "instagram", "pinterest", "threads"]);
  });
});

describe("the wizard's own ideas", () => {
  const o = (id: string, status: string, over: object = {}) => ({ id, status, decision: "RECOMMEND", score: 50, ...over });
  it("lists shortlisted then new ideas, never one waiting in a workflow, Scout's skips only when preset", () => {
    const ideas = [
      o("new", "NEW", { score: 90 }),
      o("short", "SHORTLISTED", { score: 10 }),
      o("theirs", "NEW", { inWorkflow: true, score: 99 }),
      o("theirsShort", "SHORTLISTED", { inWorkflow: true }),
      o("planned", "PLANNED"),
      o("skip", "NEW", { decision: "REJECT" }),
      o("skipPreset", "NEW", { decision: "REJECT" }),
      o("gone", "DISMISSED"),
    ];
    expect(plannableIdeas(ideas, ["skipPreset"]).map((i) => i.id)).toEqual(["short", "new", "skipPreset"]);
  });
});

describe("the ideas a wizard opens with", () => {
  it("drops those waiting in a workflow, then keeps the first the workflow takes", () => {
    const ideas = [{ id: "a", inWorkflow: true }, { id: "b" }, { id: "c" }];
    expect(presetIdeaIds(["a", "b", "c"], ideas, 1)).toEqual(["b"]);
    // Not read yet: kept as given, to the cap.
    expect(presetIdeaIds(["a", "b", "c"], undefined, 2)).toEqual(["a", "b"]);
  });
});

describe("an idea's products at approval", () => {
  it("are sent when the set changed, a swap of one for another included, never for a reorder", () => {
    expect(productsChanged(["a", "b"], undefined)).toBe(false);
    expect(productsChanged(["a", "b"], ["b", "a"])).toBe(false);
    expect(productsChanged(["a", "b"], ["a", "c"])).toBe(true);
    expect(productsChanged(["a"], [])).toBe(true);
    expect(productsChanged([], ["a"])).toBe(true);
  });
});

describe("a failed workflow's Try again", () => {
  const stages = (failed: Partial<Record<WorkflowStageView["stage"], WorkflowStageView["state"]>>): WorkflowStageView[] =>
    (["scout", "planner", "brief", "creator", "quality"] as const).map((stage) => ({ stage, state: failed[stage] ?? "idle", runId: null }));
  const wf = (status: WorkflowView["status"], s: WorkflowStageView[], start?: "planner" | "scout" | "brief") =>
    ({ status, stages: s, input: { requestId: "r", source: "web-wizard", productMode: "catalogue", targets: [], start } }) as Pick<WorkflowView, "status" | "stages" | "input">;

  it("retries the first failed step, paid for Scout and the Planner", () => {
    expect(retryTarget(wf("FAILED", stages({ planner: "failed" })))).toEqual({ stage: "planner", paid: true });
    expect(retryTarget(wf("FAILED", stages({ scout: "failed" }), "scout"))).toEqual({ stage: "scout", paid: true });
  });

  it("retries a free step that failed while the workflow needs attention", () => {
    expect(retryTarget(wf("NEEDS_ATTENTION", stages({ planner: "completed", brief: "completed", creator: "failed", quality: "failed" })))).toEqual({ stage: "creator", paid: false });
    expect(retryTarget(wf("NEEDS_ATTENTION", stages({ planner: "completed", brief: "failed" })))).toEqual({ stage: "brief", paid: false });
  });

  it("counts a carried-on workflow's Brief writer as paid", () => {
    expect(retryTarget(wf("NEEDS_ATTENTION", stages({ brief: "failed" }), "brief"))).toEqual({ stage: "brief", paid: true });
  });

  it("offers nothing when no step failed, a step only had nothing to do, or the workflow isn't stopped", () => {
    expect(retryTarget(wf("NEEDS_ATTENTION", stages({ planner: "nothing-to-do" })))).toBeNull();
    expect(retryTarget(wf("NEEDS_ATTENTION", stages({ planner: "completed", brief: "completed" })))).toBeNull();
    expect(retryTarget(wf("RUNNING", stages({ planner: "failed", brief: "running" })))).toBeNull();
    expect(retryTarget(wf("CANCELLED", stages({ planner: "failed" })))).toBeNull();
  });

  it("ignores a failed step once a later step has run since: its failure is stale", () => {
    expect(retryTarget(wf("NEEDS_ATTENTION", stages({ planner: "completed", brief: "failed", creator: "completed", quality: "completed" })))).toBeNull();
    expect(retryTarget(wf("NEEDS_ATTENTION", stages({ planner: "completed", brief: "failed", creator: "completed", quality: "failed" })))).toEqual({ stage: "quality", paid: false });
    expect(retryTarget(wf("FAILED", stages({ scout: "failed", planner: "failed" }), "scout"))).toEqual({ stage: "planner", paid: true });
  });

  it("with the posts: a failed step with none waiting for it gives way to a later failed step that has some", () => {
    const s = stages({ planner: "completed", brief: "failed", creator: "failed" });
    expect(retryTarget({ ...wf("NEEDS_ATTENTION", s), posts: { BRIEF_READY: 3 } })).toEqual({ stage: "creator", paid: false });
    // Posts still waiting for the Brief writer: it comes first, as without the posts.
    expect(retryTarget({ ...wf("NEEDS_ATTENTION", s), posts: { PLANNED: 1, BRIEF_READY: 2 } })).toEqual({ stage: "brief", paid: false });
    expect(retryTarget(wf("NEEDS_ATTENTION", s))).toEqual({ stage: "brief", paid: false });
  });

  it("offers the Creator with only drafts in review waiting, as with briefs ready (the server's retry table, shared)", () => {
    const s = stages({ planner: "completed", brief: "failed", creator: "failed" });
    expect(retryTarget({ ...wf("NEEDS_ATTENTION", s), posts: { DRAFT_REVIEW: 2 } })).toEqual({ stage: "creator", paid: false });
    expect(retryTarget({ ...wf("NEEDS_ATTENTION", s), posts: { BRIEF_READY: 1 } })).toEqual({ stage: "creator", paid: false });
    expect(retryTarget({ ...wf("NEEDS_ATTENTION", stages({ planner: "completed", brief: "completed", creator: "failed", quality: "failed" })), posts: { DRAFT_REVIEW: 1 } })).toEqual({ stage: "creator", paid: false });
  });

  it("offers Quality when drafts wait for their check and the failed step has nothing left to write", () => {
    const failed = stages({ planner: "completed", brief: "completed", creator: "failed" });
    const quality = { stage: "quality", paid: false };
    expect(retryTarget({ ...wf("NEEDS_ATTENTION", failed), posts: { DRAFT_REVIEW: 2 }, unchecked: 2 })).toEqual(quality);
    // The Creator was retried and had nothing to write; or no step failed (Quality's round ended before all were checked).
    for (const creator of ["nothing-to-do", "completed"] as const) {
      expect(retryTarget({ ...wf("NEEDS_ATTENTION", stages({ planner: "completed", brief: "completed", creator })), posts: { DRAFT_REVIEW: 2 }, unchecked: 2 })).toEqual(quality);
    }
    // Free on a carried-on workflow too, whose Brief writer is paid.
    expect(retryTarget({ ...wf("NEEDS_ATTENTION", stages({ brief: "completed", creator: "failed" }), "brief"), posts: { DRAFT_REVIEW: 1 }, unchecked: 1 })).toEqual(quality);
    // Briefs still wait: the Creator, and Quality follows it.
    expect(retryTarget({ ...wf("NEEDS_ATTENTION", failed), posts: { BRIEF_READY: 1, DRAFT_REVIEW: 2 }, unchecked: 2 })).toEqual({ stage: "creator", paid: false });
  });

  it("never offers Quality with nothing to check: the drafts left were blocked", () => {
    const done = { planner: "completed", brief: "completed", creator: "completed" } as const;
    for (const quality of ["completed", "failed"] as const) {
      expect(retryTarget({ ...wf("NEEDS_ATTENTION", stages({ ...done, quality })), posts: { DRAFT_REVIEW: 2 }, unchecked: 0 })).toBeNull();
    }
  });

  it("ignores stages this workflow doesn't run", () => {
    // A stale Scout run on a Planner start, a Planner on a carried-on workflow: never retried (the server refuses them).
    expect(retryTarget(wf("FAILED", stages({ scout: "failed" })))).toBeNull();
    expect(retryTarget(wf("NEEDS_ATTENTION", stages({ planner: "failed", brief: "failed" }), "brief"))).toEqual({ stage: "brief", paid: true });
  });
});

describe("the past workflows list", () => {
  const input = { requestId: "r", source: "web-wizard" as const, productMode: "none" as const, targets: [{ channel: "INSTAGRAM_POST", connectionId: "ig" }] };

  it("leaves the post count out of the scope line when the row has none", () => {
    expect(scopeLine({ input })).toBe("Brand posts · Instagram");
  });

  it("names the source, the scope and the status", () => {
    expect(pastWorkflowRow({ source: "web-chain", status: "REVIEW_BRIEFS", input })).toEqual({ source: "Run the chain", status: "Briefs ready for your review", scope: "Brand posts · Instagram" });
    expect(pastWorkflowRow({ source: "automation", status: "CANCELLED", input }).status).toBe("Cancelled");
    expect(pastWorkflowRow({ source: "web-wizard", status: "REVIEW_IDEAS", input }).source).toBe("Create with agents");
  });

  it("shows the live status the server derives, and the post count when the row has one", () => {
    expect(pastWorkflowRow({ source: "mobile", status: "DONE", input, posts: { AWAITING_APPROVAL: 3 } })).toEqual({ source: "Phone app", status: "Done: 3 posts await approval", scope: "Brand posts · Instagram · 3 planned posts" });
    expect(pastWorkflowRow({ source: "mobile", status: "PLANNING", input }).status).toBe("Planning posts");
  });
});

describe("editing a planned post", () => {
  const conns = [conn("ig1", "INSTAGRAM", "ACTIVE", "@oak"), conn("ig2", "INSTAGRAM", "ACTIVE", "@oak.shop"), conn("ig3", "INSTAGRAM", "ERROR", "@old"), conn("ig4", "INSTAGRAM", "REVOKED"), conn("fb1", "META", "ACTIVE", "Oak Page")];

  it("offers the post's network's active accounts, and names a broken current one without offering it", () => {
    expect(accountChoices(conns, "INSTAGRAM_POST", "ig1")).toEqual([{ id: "ig1", label: "@oak", usable: true }, { id: "ig2", label: "@oak.shop", usable: true }]);
    expect(accountChoices(conns, "FACEBOOK_POST", null)).toEqual([{ id: "fb1", label: "Oak Page", usable: true }]);
    expect(accountChoices(conns, "INSTAGRAM_REEL", "ig3")![0]).toEqual({ id: "ig3", label: "@old (needs reconnecting)", usable: false });
    expect(accountChoices(conns, "INSTAGRAM_POST", "gone")![0]).toEqual({ id: "gone", label: "An account no longer connected", usable: false });
  });

  it("offers no choice for a by-hand channel or when the role can't read connections", () => {
    expect(accountChoices(conns, "X_POST", null)).toBeNull();
    expect(accountChoices(conns, "LINKEDIN_POST", null)).toBeNull();
    expect(accountChoices([...conns, conn("li", "LINKEDIN", "ACTIVE", "Oak")], "LINKEDIN_POST", null)).toEqual([{ id: "li", label: "Oak", usable: true }]);
    expect(accountChoices(null, "INSTAGRAM_POST", "ig1")).toBeNull();
  });

  it("sends only what changed, and nothing when nothing did", () => {
    const post = { productIds: ["a", "b"], connectionId: "ig1" };
    expect(planPostChange(post, ["b", "a"], "ig1")).toBeNull();
    expect(planPostChange(post, ["a"], "ig1")).toEqual({ productIds: ["a"] });
    expect(planPostChange(post, ["a", "b"], null)).toEqual({ connectionId: null });
    expect(planPostChange(post, [], "ig2")).toEqual({ productIds: [], connectionId: "ig2" });
    // The account wasn't offered: it is never sent.
    expect(planPostChange(post, ["a", "b"], undefined)).toBeNull();
  });

  it("names a post with no account as the first active account only where its target goes out from it", () => {
    const input = { targets: [{ channel: "INSTAGRAM_POST", connectionId: null, draftOnly: false }, { channel: "FACEBOOK_POST", connectionId: null, draftOnly: true }, { channel: "INSTAGRAM_REEL", connectionId: "ig1" }] };
    expect(firstAccountPost(input, "INSTAGRAM_POST")).toBe(true);
    expect(firstAccountPost(input, "FACEBOOK_POST")).toBe(false);
    expect(firstAccountPost(input, "INSTAGRAM_REEL")).toBe(false);
    expect(firstAccountPost({ targets: [{ channel: "LINKEDIN_POST", connectionId: null, draftOnly: false }] }, "LINKEDIN_POST")).toBe(false);
    expect(firstAccountPost({ targets: [{ channel: "INSTAGRAM_POST", connectionId: null }] }, "INSTAGRAM_POST")).toBe(false);
  });

  it("keeps a post on its account while another account has its idea's post on that network", () => {
    const at = (id: string, connectionId: string | null, over: Partial<WorkflowPostView> = {}): WorkflowPostView =>
      ({ id, title: "Care for oak", channel: "FACEBOOK_POST", status: "PLANNED", scheduledFor: null, connectionId, ideaTitle: "Oak care", productIds: [], brief: null, ...over });
    const a = at("a", "p1");
    expect(draftOnlyBlocked(a, [a, at("b", "p2")])).toBe(true);
    expect(draftOnlyBlocked(a, [a])).toBe(false);
    expect(draftOnlyBlocked(a, [a, at("b", null)])).toBe(false);
    expect(draftOnlyBlocked(a, [a, at("b", "p2", { ideaTitle: "Walnut" })])).toBe(false);
    expect(draftOnlyBlocked(a, [a, at("b", "p2", { channel: "INSTAGRAM_POST" })])).toBe(false);
    // Already draft only: nothing to keep it from.
    expect(draftOnlyBlocked(at("a", null), [at("b", "p2")])).toBe(false);
    // No idea: a campaign post's copies share its title.
    const c = at("c", "p1", { ideaTitle: null, title: "One" });
    expect(draftOnlyBlocked(c, [at("d", "p2", { ideaTitle: null, title: "One" })])).toBe(true);
    expect(draftOnlyBlocked(c, [at("d", "p2", { ideaTitle: null, title: "Two" })])).toBe(false);
  });

  it("says what a post with no product becomes", () => {
    expect(noProductNote("catalogue")).toMatch(/Brief writer picks/);
    expect(noProductNote("scout")).toMatch(/brand post/);
  });
});

describe("workflowStatusLabel", () => {
  const st = (state: Record<string, string>) =>
    (["scout", "planner", "brief", "creator", "quality"] as const).map((stage) => ({ stage, state: (state[stage] ?? "idle") as "idle", runId: null }));
  it("names the stage that runs, from the stages or else the post counts", () => {
    expect(workflowStatusLabel({ status: "RUNNING", stages: st({ planner: "completed", brief: "running" }) })).toBe("Writing briefs");
    expect(workflowStatusLabel({ status: "RUNNING", stages: st({ brief: "completed", creator: "running", quality: "queued" }) })).toBe("Writing drafts");
    expect(workflowStatusLabel({ status: "RUNNING", stages: st({ creator: "completed", quality: "running" }) })).toBe("Checking drafts");
    expect(workflowStatusLabel({ status: "RUNNING", posts: { PLANNED: 2, BRIEF_READY: 1 } })).toBe("Writing briefs");
    expect(workflowStatusLabel({ status: "RUNNING", posts: { BRIEF_READY: 1, DRAFT_REVIEW: 1 } })).toBe("Writing drafts");
    expect(workflowStatusLabel({ status: "RUNNING", posts: { DRAFT_REVIEW: 1, AWAITING_APPROVAL: 2 } })).toBe("Checking drafts");
    expect(workflowStatusLabel({ status: "RUNNING" })).toBe("Agents are working on the posts");
  });
  it("words DONE from what came out", () => {
    expect(workflowStatusLabel({ status: "DONE", posts: { AWAITING_APPROVAL: 3, APPROVED: 1 } })).toBe("Done: 3 posts await approval");
    expect(workflowStatusLabel({ status: "DONE", posts: { AWAITING_APPROVAL: 1 } })).toBe("Done: 1 post awaits approval");
    expect(workflowStatusLabel({ status: "DONE", posts: { AWAITING_APPROVAL: 3, BLOCKED: 2 } })).toBe("Done: 3 posts await approval, 2 blocked");
    expect(workflowStatusLabel({ status: "DONE", posts: { BLOCKED: 2, APPROVED: 1 } })).toBe("Done: 2 blocked");
    expect(workflowStatusLabel({ status: "DONE", posts: { APPROVED: 2, REJECTED: 1 } })).toBe("Done: no posts await approval");
    expect(workflowStatusLabel({ status: "DONE", posts: { CANCELLED: 3 } })).toBe("Done: no drafts were made");
    expect(workflowStatusLabel({ status: "DONE", posts: {} })).toBe("Done: no drafts were made");
    expect(workflowStatusLabel({ status: "DONE" })).toBe("Done");
  });
  it("leaves the other statuses as they were", () => {
    expect(workflowStatusLabel({ status: "REVIEW_PLAN", posts: { PLANNED: 2 } })).toBe("Plan ready for your review");
    expect(pastWorkflowRow({ source: "web-chain", status: "DONE", input: { requestId: "r", source: "web-chain", targets: [], productMode: "catalogue" }, posts: { AWAITING_APPROVAL: 2 } }).status).toBe("Done: 2 posts await approval");
  });
});

import { campaignChoices } from "@/lib/workflow";
describe("campaignChoices", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  const list = [
    { id: "std", name: "Always on", endsAt: null },
    { id: "live", name: "Winter sale", endsAt: "2026-12-20T00:00:00Z" },
    { id: "gone", name: "Black Friday", endsAt: "2026-11-30T00:00:00Z" },
  ];
  it("offers the campaigns not ended yet, in the list's order", () => {
    expect(campaignChoices(list, undefined, now).map((c) => c.id)).toEqual(["std", "live"]);
  });
  it("keeps the calendar's preset campaign even when ended or unread", () => {
    expect(campaignChoices(list, { id: "gone", name: "Black Friday" }, now).map((c) => c.id)).toEqual(["gone", "std", "live"]);
    expect(campaignChoices(null, { id: "x", name: "X" }, now)).toEqual([{ id: "x", name: "X" }]);
    expect(campaignChoices(list, { id: "live", name: "Winter sale" }, now).map((c) => c.id)).toEqual(["std", "live"]);
  });
});

describe("several accounts of one network", () => {
  const conns = [conn("p1", "META", "ACTIVE", "Oak Page"), conn("p2", "META", "ACTIVE", "Oak Outlet"), conn("p3", "META", "ERROR", "Old"), conn("p4", "META", "ERROR", "Older"), ...Array.from({ length: 8 }, (_, i) => conn(`ig${i}`, "INSTAGRAM"))];
  const rows = destinationsFor(conns, false);
  const row = (k: string) => rows.find((d) => d.key === k)!;
  const tick = (keys: string[]) => keys.reduce<string[]>((p, k) => toggleDestination(p, row(k), rows, true), []);

  it("keeps every ticked account; a draft-only row replaces them, and an account replaces it", () => {
    expect(tick(["facebook:p1", "facebook:p2"])).toEqual(["facebook:p1", "facebook:p2"]);
    expect(targetsFor(tick(["facebook:p1", "facebook:p2"]), rows)).toEqual([{ channel: "FACEBOOK_POST", connectionId: "p1" }, { channel: "FACEBOOK_POST", connectionId: "p2" }]);
    // Draft only and an account on one network: the server refuses the pair, so the last ticked wins.
    expect(tick(["instagram:ig1", "facebook:p1", "facebook:p2", "facebook:p3"])).toEqual(["instagram:ig1", "facebook:p3"]);
    expect(tick(["facebook:p3", "facebook:p1"])).toEqual(["facebook:p1"]);
    // Two broken Pages are one draft-only target: the second replaces the first.
    expect(tick(["facebook:p3", "facebook:p4"])).toEqual(["facebook:p4"]);
    expect(toggleDestination(tick(["facebook:p1", "facebook:p2"]), row("facebook:p1"), rows, true)).toEqual(["facebook:p2"]);
  });

  it("stops at 9 accounts and networks, whatever their formats; unticking still works", () => {
    const nine = tick(["facebook:p1", ...Array.from({ length: 8 }, (_, i) => `instagram:ig${i}`)]);
    expect(nine).toHaveLength(9);
    expect(toggleDestination(nine, row("facebook:p2"), rows, true)).toBe(nine);
    expect(toggleDestination(nine, row("facebook:p1"), rows, true)).toHaveLength(8);
  });

  it("says when posts are copied per account", () => {
    expect(separateCopies([row("facebook:p1"), row("instagram:ig1")])).toBe(false);
    expect(separateCopies([row("facebook:p1"), row("facebook:p3")])).toBe(true);
  });

  it("counts the post limit per account, draft only as one", () => {
    expect(postLimit({ targets: targetsFor(tick(["facebook:p1", "facebook:p2", "instagram:ig1"]), rows), schedule: { from: "2026-12-20", postsPerDestination: 2 } })).toEqual({ perDestination: 2, destinations: 3, total: 6 });
    expect(postLimit({ targets: targetsFor(tick(["facebook:p3", "instagram:ig1", "instagram:ig2"]), rows), schedule: { from: "2026-12-20", postsPerDestination: 2 } })).toEqual({ perDestination: 2, destinations: 3, total: 6 });
  });

  it("at the plan's review a post moves only to the workflow's accounts", () => {
    const two = [{ channel: "FACEBOOK_POST", connectionId: "p1" }, { channel: "FACEBOOK_POST", connectionId: null, draftOnly: true }];
    expect(accountChoices(conns, "FACEBOOK_POST", "p1", two)!.map((c) => c.id)).toEqual(["p1"]);
    const one = [{ channel: "FACEBOOK_POST", connectionId: "p1" }];
    expect(accountChoices(conns, "FACEBOOK_POST", "p1", one)!.map((c) => c.id)).toEqual(["p1", "p2"]);
    expect(accountChoices(conns, "FACEBOOK_POST", "p1", one, true)!.map((c) => c.id)).toEqual(["p1"]);
  });

  it("a post with no account beside others is never said to go out on the first one", () => {
    const none = { channel: "FACEBOOK_POST", connectionId: null, draftOnly: false };
    expect(firstAccountPost({ targets: [none] }, "FACEBOOK_POST")).toBe(true);
    expect(firstAccountPost({ targets: [none, { channel: "FACEBOOK_POST", connectionId: "p1" }] }, "FACEBOOK_POST")).toBe(false);
  });
});
