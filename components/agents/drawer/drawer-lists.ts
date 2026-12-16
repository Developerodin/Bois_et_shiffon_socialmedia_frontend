import { stageQueue, workflowCounts } from "@/lib/agent-workflow";
import { CHANNEL_LABEL, channelIcon, type ChannelIcon } from "@/lib/post-labels";
import { formatter, usableZone } from "@/lib/zoned-time";
import type { IdeaStatus, IdeaTab } from "@/shared";

/* Pure list helpers for the Scout and Quality drawers (no React or DOM, so they load in node tests). */

/** inWorkflow: waiting in a workflow (its review or a stopped step), which the server won't plan or shortlist again. */
type Idea = { id: string; status: IdeaStatus; decision: "RECOMMEND" | "HOLD" | "REJECT"; inWorkflow?: boolean };

/** ponytail: delete with the flag: IdeaFilter, ideaCounts and filterIdeas serve only the flag-off Scout drawer. */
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

type Post = { id: string; status: string; studio?: boolean; latest?: { check?: { overall?: string } | null; checkOptional?: boolean } | null };

/**
 * Quality's groups, from the same queue the workflow strip counts (stageQueue("quality")): unchecked drafts, blocked drafts, then the
 * posts awaiting approval split into those a person wrote (their check is optional, so they passed nothing), clean
 * passes and passes with notes (WARN), so no two overlap.
 */
export function qualityGroups<P extends Post>(posts: readonly P[]) {
  const q = stageQueue("quality", posts);
  const of = (key: (typeof q)[number]["key"]) => q.find((g) => g.key === key)?.posts ?? [];
  const waiting = of("awaitingApproval");
  const awaiting = waiting.filter((p) => !p.latest?.checkOptional);
  return {
    toCheck: of("toCheck"),
    blocked: of("blocked"),
    passed: awaiting.filter((p) => p.latest?.check?.overall !== "WARN"),
    warnings: awaiting.filter((p) => p.latest?.check?.overall === "WARN"),
    byPeople: waiting.filter((p) => !!p.latest?.checkOptional),
  };
}

/**
 * Quality's order: the next date first, then the dates already passed, the latest first (so old posts never push the
 * coming ones out of a shortened list), then the posts without a date.
 */
export function nearestFirst<P extends { scheduledFor: string | null }>(posts: readonly P[], now: number): P[] {
  const rows = posts.map((p) => {
    const at = Date.parse(p.scheduledFor ?? "");
    return { p, rank: Number.isNaN(at) ? 2 : at < now ? 1 : 0, key: Number.isNaN(at) ? 0 : Math.abs(at - now) };
  });
  return rows.sort((a, b) => a.rank - b.rank || a.key - b.key).map((r) => r.p);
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

/** Scout's drawer list shown as cards or one line per idea (Cards / Lines). */
export type IdeasView = "cards" | "lines";
/** The saved view (localStorage scout-ideas.view.v1): "lines", else cards (nothing saved, an old or unknown value). */
export const parseIdeasView = (raw: string | null): IdeasView => (raw === "lines" ? "lines" : "cards");

/**
 * A compact line's network marks: one per mark (channelIcon), so Instagram's four formats give one, in the channels'
 * order, at most `max` then `more` ("+n"); `label` names every channel in words for the group's accessible name.
 */
export function compactMarks(channels: readonly string[], max: number): { marks: { channel: string; icon: ChannelIcon }[]; more: number; label: string } {
  const marks: { channel: string; icon: ChannelIcon }[] = [];
  for (const channel of channels) {
    const icon = channelIcon(channel);
    if (!marks.some((m) => m.icon === icon)) marks.push({ channel, icon });
  }
  return { marks: marks.slice(0, max), more: Math.max(0, marks.length - max), label: channels.map((c) => CHANNEL_LABEL[c] ?? c).join(", ") };
}

/** "14 Dec" in the brand's zone (the viewer's when the browser doesn't know it), through zoned-time's formatter cache. */
const dayMonth = (at: number, zone: string, locale?: string) => formatter(locale, { timeZone: usableZone(zone) ?? undefined, day: "numeric", month: "short" }).format(at);

/** An idea's found age, from its evidence's date, else when it was saved: the full card and the compact line both say it. */
export const ideaFoundAgo = (o: { evidenceAt?: string; createdAt?: string }, now: number): string | null =>
  o.evidenceAt ? foundAgo(o.evidenceAt, now) : o.createdAt ? foundAgo(o.createdAt, now) : null;

/**
 * A compact line's dates (owner, Q8): the found age as the card says it; the window's last day when the idea has one
 * ("until 14 Dec"; "ended 30 Nov" once passed; `validUntil` is the start of the day after, so the day before it); on
 * Snoozed, when it comes back ("back 10 Dec").
 */
export function compactDate(o: { evidenceAt?: string; createdAt?: string; validUntil?: string | null; snoozedUntil?: string | null }, tab: IdeaTab, now: number, zone: string, locale?: string): string[] {
  const out: string[] = [];
  const found = ideaFoundAgo(o, now);
  if (found) out.push(found);
  const end = o.validUntil ? Date.parse(o.validUntil) : NaN;
  if (Number.isFinite(end)) out.push(`${end > now ? "until" : "ended"} ${dayMonth(end - 1, zone, locale)}`);
  const back = tab === "snoozed" && o.snoozedUntil ? Date.parse(o.snoozedUntil) : NaN;
  if (Number.isFinite(back)) out.push(`back ${dayMonth(back, zone, locale)}`);
  return out;
}
