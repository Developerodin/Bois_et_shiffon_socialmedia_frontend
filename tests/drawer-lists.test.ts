import { describe, expect, it } from "vitest";
import { filterIdeas, ideaCounts, ideaNoun, nearestFirst, planLabel, qualityCounts, qualityGroups } from "@/components/agents/drawer/drawer-lists";
import { plannableNow } from "@/components/agents/drawer/idea-actions";

const selectable = (o: Parameters<typeof plannableNow>[0]) => plannableNow(o, Date.now());

type S = "NEW" | "SHORTLISTED" | "DISMISSED" | "PLANNED";
type D = "RECOMMEND" | "HOLD" | "REJECT";
const idea = (id: string, status: S, decision: D = "RECOMMEND") => ({ id, status, decision });
const ideas = [idea("a", "NEW"), idea("b", "NEW", "HOLD"), idea("c", "SHORTLISTED"), idea("d", "DISMISSED", "REJECT"), idea("e", "PLANNED")];

describe("Scout drawer lists", () => {
  it("counts the person's statuses and Scout's advice apart", () => {
    expect(ideaCounts(ideas)).toEqual({ all: 5, recommended: 3, toReview: 2, shortlisted: 1, planned: 1, advisedHold: 1, dismissed: 1 });
    expect(ideaCounts([])).toMatchObject({ all: 0, toReview: 0 });
  });

  it("filters by tab", () => {
    expect(filterIdeas(ideas, "review").map((o) => o.id)).toEqual(["a", "b"]);
    expect(filterIdeas(ideas, "shortlisted").map((o) => o.id)).toEqual(["c"]);
    expect(filterIdeas(ideas, "dismissed").map((o) => o.id)).toEqual(["d"]);
    expect(filterIdeas(ideas, "all")).toHaveLength(5);
  });

  it("selects only new and shortlisted ideas", () => {
    expect(ideas.filter(selectable).map((o) => o.id)).toEqual(["a", "b", "c"]);
  });

  it("plans the selected ideas, else the shortlisted ones, saying when a workflow takes only some", () => {
    expect(planLabel(ideas, new Set(), 5)).toBe("Plan 1 shortlisted idea");
    expect(planLabel(ideas, new Set(["a", "b"]), 5)).toBe("Plan 2 selected ideas");
    expect(planLabel(ideas, new Set(["a", "b", "c"]), 2)).toBe("Plan 2 of 3 selected ideas");
    expect(planLabel([idea("a", "NEW")], new Set(), 5)).toBeNull();
    expect(ideaNoun(1)).toBe("idea");
    expect(ideaNoun(2)).toBe("ideas");
  });

  it("never selects or plans an idea waiting in a workflow", () => {
    const held = [{ ...idea("h", "SHORTLISTED"), inWorkflow: true }, { ...idea("n", "NEW"), inWorkflow: true }, idea("c", "SHORTLISTED")];
    expect(held.filter(selectable).map((o) => o.id)).toEqual(["c"]);
    expect(planLabel(held, new Set(), 5)).toBe("Plan 1 shortlisted idea");
    expect(planLabel([held[0]!], new Set(), 5)).toBeNull();
  });
});

const post = (id: string, status: string, overall?: "PASS" | "WARN" | "BLOCKER") => ({ id, status, latest: overall ? { check: { overall } } : { check: null } });
const posts = [
  post("blocked", "DRAFT_REVIEW", "BLOCKER"),
  post("unchecked", "DRAFT_REVIEW"),
  post("pass", "AWAITING_APPROVAL", "PASS"),
  post("warn", "AWAITING_APPROVAL", "WARN"),
  post("approved", "APPROVED", "PASS"),
  post("planned", "PLANNED"),
];

describe("Quality drawer lists", () => {
  it("puts the nearest date first, then the passed ones from the latest, then those without a date", () => {
    const at = (id: string, scheduledFor: string | null) => ({ id, scheduledFor });
    const list = [at("none", null), at("long ago", "2026-11-01T09:00:00Z"), at("yesterday", "2026-12-15T09:00:00Z"), at("bad", "garbage"), at("next week", "2026-12-23T09:00:00Z"), at("tomorrow", "2026-12-17T09:00:00Z")];
    expect(nearestFirst(list, Date.parse("2026-12-16T09:00:00Z")).map((p) => p.id)).toEqual(["tomorrow", "next week", "yesterday", "long ago", "none", "bad"]);
    expect(list[0]!.id).toBe("none");
  });

  it("groups unchecked, blocked, passed and passed-with-notes without overlap", () => {
    const g = qualityGroups(posts);
    expect(g.toCheck.map((p) => p.id)).toEqual(["unchecked"]);
    expect(g.blocked.map((p) => p.id)).toEqual(["blocked"]);
    expect(g.passed.map((p) => p.id)).toEqual(["pass"]);
    expect(g.warnings.map((p) => p.id)).toEqual(["warn"]);
  });

  it("gives empty groups for no posts", () => {
    expect(qualityGroups([])).toEqual({ toCheck: [], blocked: [], passed: [], warnings: [], byPeople: [] });
  });

  it("counts the check state across the posts", () => {
    expect(qualityCounts(posts)).toEqual({ checked: 4, passed: 3, warnings: 1, blocked: 1, awaitingApproval: 2, toCheck: 1 });
  });
});
