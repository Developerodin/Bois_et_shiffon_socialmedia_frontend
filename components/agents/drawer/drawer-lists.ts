import { stageQueue, workflowCounts } from "@/lib/agent-workflow";
import type { IdeaStatus } from "@/shared";

/* Pure list helpers for the Scout and Quality drawers (type-only imports, so they load in node tests). */

/** inWorkflow: waiting in a workflow (its review or a stopped step), which the server won't plan or shortlist again. */
type Idea = { id: string; status: IdeaStatus; decision: "RECOMMEND" | "HOLD" | "REJECT"; inWorkflow?: boolean };

export type IdeaFilter = "review" | "shortlisted" | "dismissed" | "all";

/**
 * Scout's counts over the ideas list the server returns (its 100 best and newest, so "latest ideas", not all-time).
 * `advisedHold` is Scout's own recommendation (decision HOLD); `dismissed` is the person's decision (status).
 */
export function ideaCounts(ideas: readonly Idea[]) {
  const n = (test: (o: Idea) => boolean) => ideas.filter(test).length;
  return {
    all: ideas.length,
    recommended: n((o) => o.decision === "RECOMMEND"),
    toReview: n((o) => o.status === "NEW"),
    shortlisted: n((o) => o.status === "SHORTLISTED"),
    planned: n((o) => o.status === "PLANNED"),
    advisedHold: n((o) => o.decision === "HOLD"),
    dismissed: n((o) => o.status === "DISMISSED"),
  };
}

export function filterIdeas<T extends Idea>(ideas: readonly T[], filter: IdeaFilter): T[] {
  if (filter === "all") return [...ideas];
  const status = filter === "review" ? "NEW" : filter === "shortlisted" ? "SHORTLISTED" : "DISMISSED";
  return ideas.filter((o) => o.status === status);
}

/** Only ideas the Planner can still take: a planned one is locked (404), a dismissed one would be revived silently, and
 * one waiting in a workflow is that workflow's. */
export const selectable = (o: Idea) => !o.inWorkflow && (o.status === "NEW" || o.status === "SHORTLISTED");

/**
 * What "Plan" opens Create with agents with: the selected ideas, else the shortlisted ones not waiting in a workflow. A workflow takes `max` ideas
 * at most, so a bigger count says how many of them: "Plan 5 of 7 selected ideas" (the wizard ticks the first ones and
 * the person can change them).
 */
export function planLabel(ideas: readonly Idea[], selected: ReadonlySet<string>, max: number): string | null {
  const count = selected.size || ideas.filter((o) => o.status === "SHORTLISTED" && !o.inWorkflow).length;
  if (!count) return null;
  return `Plan ${count > max ? `${max} of ${count}` : count} ${selected.size ? "selected" : "shortlisted"} ${ideaNoun(count)}`;
}

export const ideaNoun = (n: number) => (n === 1 ? "idea" : "ideas");

type Post = { id: string; status: string; studio?: boolean; latest?: { check?: { overall?: string } | null } | null };

/**
 * Quality's groups, from the same queue the workflow strip counts (stageQueue("quality")): blocked drafts, then the
 * posts awaiting approval split into clean passes and passes with notes (WARN), so the two never overlap.
 */
export function qualityGroups<P extends Post>(posts: readonly P[]) {
  const q = stageQueue("quality", posts);
  const blocked = q.find((g) => g.posts[0]?.status === "DRAFT_REVIEW")?.posts ?? [];
  const awaiting = q.find((g) => g.posts[0]?.status === "AWAITING_APPROVAL")?.posts ?? [];
  return {
    blocked,
    passed: awaiting.filter((p) => p.latest?.check?.overall !== "WARN"),
    warnings: awaiting.filter((p) => p.latest?.check?.overall === "WARN"),
  };
}

/**
 * Quality's counts across the posts list now (the calendar's open posts plus 30 days). `checked`: posts whose latest
 * version has a check (approved and published ones too); `passed`: of those, PASS or WARN; `warnings`: WARN.
 */
export function qualityCounts(posts: readonly Post[]) {
  const c = workflowCounts(null, posts);
  const overall = (p: Post) => p.latest?.check?.overall;
  return {
    checked: posts.filter((p) => !!overall(p)).length,
    passed: posts.filter((p) => overall(p) === "PASS" || overall(p) === "WARN").length,
    warnings: posts.filter((p) => overall(p) === "WARN").length,
    blocked: c.blocked ?? 0,
    awaitingApproval: c.awaitingApproval ?? 0,
    toCheck: c.toCheck ?? 0,
  };
}

const DAY = 24 * 60 * 60 * 1000;
/** When Scout first found an idea, as an age that needs no time zone: "found today", "found 3 d ago", "found 5 wk ago". */
export function foundAgo(createdAt: string, now: number): string | null {
  const at = Date.parse(createdAt);
  if (!Number.isFinite(at)) return null;
  const days = Math.max(0, Math.floor((now - at) / DAY));
  if (days === 0) return "found today";
  if (days < 14) return `found ${days} d ago`;
  return `found ${Math.floor(days / 7)} wk ago`;
}
