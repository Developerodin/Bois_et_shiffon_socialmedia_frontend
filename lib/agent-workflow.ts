import type { Tone } from "@/lib/status";
import { channelsOf, isHandReel as isHandBrief, paidStoryUnwritten, POST_PATH, postPlace, postStage, POST_STAGES, postStep, toWriteByHand, type IdeaFacets, type PostStage, type PostStep, type StagedPost } from "@/shared";

/**
 * The body of a plain Run from the web (the agent drawer, the Overview, the agents board, the chat's Start): that agent
 * only. The runs route starts the Planner with the posts chain on unless told otherwise (the phone's Generate calendar
 * relies on it), so the web says chain: false; its posts then wait for a brief, and the workflow card carries them on
 * with a review after each agent. The other agents never chain on a plain run. undefined: no body.
 */
export const singleRunBody = (agentKey: string): string | undefined => (agentKey === "planner" ? JSON.stringify({ input: { chain: false } }) : undefined);

/**
 * The six channels "Plan with agents" offers, each with the content channels the Planner may plan for it (no Reels: the
 * Planner never plans them). `filter`: the calendar filter value its connection state is read for. LinkedIn and X are
 * the hand channels: planned only where the server lets the agents (plannerHandChannels), LinkedIn also with a Page connected.
 */
export const PLAN_CHANNELS = [
  { key: "instagram", label: "Instagram", filter: "instagram", channels: ["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", "INSTAGRAM_STORY"], byHand: false },
  { key: "facebook", label: "Facebook", filter: "FACEBOOK_POST", channels: ["FACEBOOK_POST"], byHand: false },
  { key: "pinterest", label: "Pinterest", filter: "PINTEREST_PIN", channels: ["PINTEREST_PIN"], byHand: false },
  { key: "threads", label: "Threads", filter: "THREADS_POST", channels: ["THREADS_POST"], byHand: false },
  { key: "linkedin", label: "LinkedIn", filter: "LINKEDIN_POST", channels: ["LINKEDIN_POST"], byHand: true },
  { key: "x", label: "X", filter: "X_POST", channels: ["X_POST"], byHand: true },
] as const;
export type PlanChannelKey = (typeof PLAN_CHANNELS)[number]["key"];

/**
 * The options to tick when opened from a channel filter (a group ticks each of its channels); none: every one but the
 * hand ones. `hand`: whether the Planner may plan LinkedIn and X (the agents list's plannerHandChannels); off, never ticked.
 */
export function preselectedChannels(filter?: string, hand = false): PlanChannelKey[] {
  const offered = PLAN_CHANNELS.filter((c) => hand || !c.byHand);
  if (!filter) return offered.filter((c) => !c.byHand).map((c) => c.key);
  const wanted = new Set(channelsOf(filter));
  return offered.filter((c) => c.channels.some((ch) => wanted.has(ch))).map((c) => c.key);
}


export type StageState = "idle" | "queued" | "running" | "completed" | "failed";
export const STAGE_LABEL: Record<StageState, string> = { idle: "Idle", queued: "Queued", running: "Running", completed: "Completed", failed: "Failed" };

/** An agent's last run as the strip shows it: no run, or a failed one that had nothing to do, is Idle. */
export function stageState(lastRun: { status: string; nothingToDo?: boolean } | null | undefined): StageState {
  if (lastRun?.status === "FAILED" && lastRun.nothingToDo) return "idle";
  switch (lastRun?.status) {
    case "QUEUED":
      return "queued";
    case "RUNNING":
      return "running";
    case "SUCCEEDED":
      return "completed";
    case "FAILED":
      return "failed";
    default:
      return "idle";
  }
}

/** The posts chain's stages in order, then the Analyst apart. Keys are the agents' keys (the Overview opens /?agent=<key>). */
export const CHAIN_STAGES = [
  { key: "scout", label: "Scout" },
  { key: "planner", label: "Planner" },
  { key: "brief", label: "Brief writer" },
  { key: "creator", label: "Creator" },
  { key: "quality", label: "Quality" },
] as const;
export const ANALYST_STAGE = { key: "analyst", label: "Analyst" } as const;

/** workflowId: a content workflow's post. Its brief and draft come from that workflow, after a person approves its plan
 * and briefs, never from a plain run of the chain, so it isn't counted as waiting for one. */
type Post = { status: string; channel?: string; brief?: unknown; studio?: boolean; workflowId?: string | null; latest?: { check?: { overall?: string } | null; /** A person wrote it: its check is only advice, so it waits for none. */ checkOptional?: boolean } | null };
/** Briefed and waiting for the Creator: not a studio reel, a workflow's post, or a paid story its own paid run writes. */
const waitsForDraft = (p: Post) => p.status === "BRIEF_READY" && !p.studio && !p.workflowId && !isHandReel(p) && !paidStoryUnwritten({ channel: p.channel ?? "", brief: p.brief, written: !!p.latest });

/** A Reel a person planned from an idea (server: chain.ts HAND_REEL): theirs to write and film, so no writing agent takes it. */
export const isHandReel = (p: { brief?: unknown }): boolean => isHandBrief(p.brief);
/** Such a reel with nothing written yet is listed in the Planner's panel, so it doesn't vanish from the agents' lists. */
const waitsForPerson = (p: Post) => toWriteByHand(p) && !p.latest;
/** Planned with nothing written yet: the Brief writer's input (a studio reel and a workflow's post are not). */
const waitsForBrief = (p: Post) => p.status === "PLANNED" && !p.studio && !p.latest && !p.workflowId && !isHandReel(p);
/** Drafted and not checked yet: Quality's input. */
const waitsForCheck = (p: Post) => p.status === "DRAFT_REVIEW" && !p.latest?.check && !p.latest?.checkOptional;
/** A failed check that still needs something: not once the draft is approved anyway, sent on or rejected. */
export const isBlockedDraft = (p: Post) => p.status === "DRAFT_REVIEW" && p.latest?.check?.overall === "BLOCKER" && !p.latest.checkOptional;
const awaitsApproval = (p: Post) => p.status === "AWAITING_APPROVAL";
/** A workflow's planned or briefed post: it waits for that workflow's own approvals, so no stage counts it. */
const withWorkflow = (p: Post) => !!p.workflowId && !p.studio && (p.status === "PLANNED" || p.status === "BRIEF_READY");

/** The ideas' real totals, from the paged list's facets (the plain list stops at the best 100). */
type IdeaTotals = Pick<IdeaFacets, "shortlisted" | "shortlistedFree"> & { tabs: Pick<IdeaFacets["tabs"], "review"> };

/**
 * What waits at each stage now, across the brand (current queues, not one run's output), counted the way the agents
 * pick their work: ideas to review (Scout's output), shortlisted ideas no workflow holds (the Planner's input), planned posts with no
 * version yet (the Brief writer's), briefs without a draft (the Creator's; studio reels are written in Reels; a
 * workflow's posts wait for its own approvals, shown by the workflow; a paid story not yet written is its own run's), drafts not
 * yet checked and drafts whose latest check is a blocker (Quality's), posts awaiting approval. `heldIdeas` and `heldPosts`:
 * what a workflow holds, in no stage's count. A list not read (null) gives no counts for its stages, never a guessed 0.
 * ponytail: the posts list is capped (the calendar's 200 open + 30 days), so a bigger brand undercounts. Server-side
 * queue counts (content/summary) are the upgrade.
 */
export function workflowCounts(ideas: IdeaTotals | null, posts: readonly Post[] | null) {
  const n = (test: (p: Post) => boolean) => (posts ? posts.filter(test).length : null);
  return {
    newIdeas: ideas ? ideas.tabs.review : null,
    shortlisted: ideas ? ideas.shortlistedFree : null,
    heldIdeas: ideas ? Math.max(0, ideas.shortlisted - ideas.shortlistedFree) : null,
    toBrief: n(waitsForBrief),
    toDraft: n(waitsForDraft),
    toCheck: n(waitsForCheck),
    blocked: n(isBlockedDraft),
    awaitingApproval: n(awaitsApproval),
    heldPosts: n(withWorkflow),
  };
}
export type WorkflowCounts = ReturnType<typeof workflowCounts>;

/** `waits`: the group is the agent's own input, the number its card shows; else what it finished, for the next step. */
export type QueueGroup<P> = { key: "toBrief" | "byHand" | "toDraft" | "toCheck" | "blocked" | "awaitingApproval"; label: string; waits: boolean; posts: P[] };
const QUEUES: Record<string, readonly Omit<QueueGroup<never>, "posts">[]> = {
  planner: [{ key: "toBrief", label: "Planned, waiting for a brief", waits: false }, { key: "byHand", label: "Reels waiting for you to write and film", waits: false }],
  brief: [{ key: "toBrief", label: "Waiting for a brief", waits: true }, { key: "toDraft", label: "Briefed, waiting for a draft", waits: false }],
  creator: [{ key: "toDraft", label: "Waiting for a draft", waits: true }, { key: "toCheck", label: "Drafted, waiting for the quality check", waits: false }],
  quality: [
    { key: "toCheck", label: "Waiting for the check", waits: true },
    { key: "blocked", label: "Blocked by the check: needs fixes", waits: false },
    { key: "awaitingApproval", label: "Awaiting your approval", waits: false },
  ],
};
const QUEUE_TEST: Record<QueueGroup<never>["key"], (p: Post) => boolean> = { toBrief: waitsForBrief, byHand: waitsForPerson, toDraft: waitsForDraft, toCheck: waitsForCheck, blocked: isBlockedDraft, awaitingApproval: awaitsApproval };

/**
 * The posts at an agent's stage now, in groups with a label, its own input first: the first group is exactly what the
 * agent's card counts (the same tests as workflowCounts), then what it finished and the next step hasn't taken, so
 * older posts that never moved on stay in view. The Planner's input is ideas, listed apart (ReadyToPlan). Unknown
 * agent → no groups; empty groups are left out.
 */
export function stageQueue<P extends Post>(key: string, posts: readonly P[]): QueueGroup<P>[] {
  return (QUEUES[key] ?? []).map((g) => ({ ...g, posts: posts.filter(QUEUE_TEST[g.key]) })).filter((g) => g.posts.length);
}

/** A stage's workload state, apart from its last run: the person must act (Waiting for input, Needs attention) or not. */
export type StageFlag = "waiting" | "approval" | "attention" | null;
export const FLAG_LABEL = { waiting: "Waiting for input", approval: "Waiting for approval", attention: "Needs attention" } as const;

/**
 * Planner waits for you while Scout's ideas are new and none is shortlisted; Quality needs attention while a draft is
 * blocked (a blocking issue wins), else waits for approval while a post awaits it. Unknown counts flag nothing.
 */
export function stageFlag(key: string, c: WorkflowCounts): StageFlag {
  if (key === "planner") return c.newIdeas && c.shortlisted === 0 ? "waiting" : null;
  if (key === "quality") return c.blocked ? "attention" : c.awaitingApproval ? "approval" : null;
  return null;
}

/**
 * The one next step for the person, the first open dependency in this order: blocked drafts, posts waiting for a brief
 * or draft (Run the chain, from the Brief writer while posts wait for a brief, else from the Creator: the Brief writer
 * has nothing to do without planned posts and would stop the chain), shortlisted ideas to plan, new ideas to review,
 * posts awaiting approval, else create. While a chain agent is queued or running, waiting posts read as being worked
 * on ("working"), never a second start. null while the lists are not read.
 */
export type NextAction =
  | { kind: "blocked"; count: number }
  | { kind: "chain"; agent: "brief" | "creator"; toBrief: number; toDraft: number }
  | { kind: "working"; count: number }
  | { kind: "plan"; count: number }
  | { kind: "review-ideas"; count: number }
  | { kind: "approvals"; count: number }
  | { kind: "create" };

export function nextAction(c: WorkflowCounts, chainBusy: boolean): NextAction | null {
  const { newIdeas, shortlisted, toBrief, toDraft, blocked, awaitingApproval } = c;
  if (newIdeas === null || shortlisted === null || toBrief === null || toDraft === null || blocked === null || awaitingApproval === null) return null;
  if (blocked) return { kind: "blocked", count: blocked };
  if (toBrief + toDraft) return chainBusy ? { kind: "working", count: toBrief + toDraft } : { kind: "chain", agent: toBrief ? "brief" : "creator", toBrief, toDraft };
  if (shortlisted) return { kind: "plan", count: shortlisted };
  if (newIdeas) return { kind: "review-ideas", count: newIdeas };
  if (awaitingApproval) return { kind: "approvals", count: awaitingApproval };
  return { kind: "create" };
}

/** The chain's own agents (the Planner and the posts after it): one of them queued or running means the chain is going. */
export const CHAIN_AGENTS: readonly string[] = ["planner", "brief", "creator", "quality"];

/** The stage a post is at (shared/post-stage.ts: the server's Track reads the same rule); its words are here. */
export { postStage, POST_STAGES, type PostStage };
export const POST_STAGE_LABEL: Record<PostStage, string> = {
  planned: "Planned, waiting for a brief",
  brief: "Briefed, waiting for a draft",
  check: "Drafted, in the quality check",
  awaiting: "Awaiting approval",
  approved: "Approved",
  scheduled: "Scheduled",
  published: "Published",
  attention: "Needs attention",
};
/** The stage in a word or two, for a month card's top line (34 px tall: it has to stay short). */
export const POST_STAGE_SHORT: Record<PostStage, string> = {
  planned: "Needs a brief",
  brief: "Needs a draft",
  check: "In quality check",
  awaiting: "Awaiting approval",
  approved: "Approved",
  scheduled: "Scheduled",
  published: "Published",
  attention: "Needs attention",
};
/** The stage in one word or two, for a card too narrow for POST_STAGE_SHORT (a 1440 px window's day cell, a one-line card). */
export const POST_STAGE_TINY: Record<PostStage, string> = {
  planned: "To brief",
  brief: "To draft",
  check: "Checking",
  awaiting: "To approve",
  approved: "Approved",
  scheduled: "Scheduled",
  published: "Published",
  attention: "Attention",
};
/** Where a post is, as Track says it: one plain word or two per step (postStep), also its filter's choices. */
export const POST_STEP_LABEL: Record<PostStep, string> = {
  planned: "Planned",
  brief: "Brief ready",
  writing: "Creator is writing",
  check: "Quality",
  awaiting: "Waiting for approval",
  approved: "Approved",
  scheduled: "Scheduled",
  published: "Posted",
  attention: "Needs fixes",
  rejected: "Rejected",
};
export const STEP_TONE: Record<PostStep, Tone> = { planned: "muted", brief: "muted", writing: "info", check: "info", awaiting: "info", approved: "good", scheduled: "info", published: "good", attention: "bad", rejected: "bad" };

const LINE = { idea: "Idea", planned: "Planned", brief: "Brief", draft: "Draft", check: "Check", approval: "Approval" } as const;
type LineKey = keyof typeof LINE;
/** Where on the line each of Track's stages is; the ones after approval are past its end. */
const LINE_AT: Partial<Record<PostStage, LineKey>> = { planned: "planned", brief: "brief", check: "check", awaiting: "approval" };
type OptionalCheck = StagedPost & { latest?: Post["latest"] };
/**
 * An opened post's step line, read from Track's own rule (postStep, postPlace) and said in its words, so the two agree.
 * No Idea step without an idea. Approved or later: every step is done and the words say the rest. Rejected or with a
 * problem: at the step where it stopped. Cancelled: no steps, since nothing records how far it got.
 * `writing`: a Creator run has the post now (the posts list says so; an older server doesn't: it reads as before its draft).
 */
export function postStepLine(p: OptionalCheck & { opportunity?: object | null; writing?: boolean }): { steps: { key: LineKey; label: string; state: "done" | "now" | "next" }[]; step: PostStep | null; words: string } {
  if (p.status === "CANCELLED") return { steps: [], step: null, words: "Cancelled" };
  const step = postStep(p, p.writing);
  const now = step === "writing" ? "draft" : LINE_AT[POST_PATH[postPlace(p.status)]!];
  // A person's draft nobody checked: no Check step, which would read as done.
  const unchecked = !!p.latest?.checkOptional && !p.latest.check && now !== "check";
  const keys = (Object.keys(LINE) as LineKey[]).filter((k) => (k !== "idea" || p.opportunity) && (k !== "check" || !unchecked));
  const at = now ? keys.indexOf(now) : keys.length;
  return { steps: keys.map((key, i) => ({ key, label: LINE[key], state: i < at ? "done" : i === at ? "now" : "next" })), step, words: POST_STEP_LABEL[step] };
}

/**
 * The agent a post waits for, in words, for its card: only while an agent is next (the status badge says the rest:
 * approval, publishing, a blocker). A studio reel's plan and draft are written in Reels; a content workflow's planned
 * and briefed posts wait for a person's approval of its plan or briefs first (as stageQueue counts them); a checked
 * draft waits for no agent. A reel a person planned waits for that person.
 */
export function stageHint(p: OptionalCheck): string | null {
  if (toWriteByHand(p)) return "Waiting for you to write and film it";
  const s = postStage(p);
  if (s === "planned" || s === "brief") return p.studio || p.workflowId ? null : s === "planned" ? "Waiting for a brief" : "Waiting for a draft";
  return s === "check" && !p.latest?.check && !p.latest?.checkOptional ? "Waiting for the quality check" : null;
}

/** A run older than this no longer counts as working: it is stuck, and the server lets a new one start (startAgentRun). */
const STUCK_MS = 30 * 60_000;
type RunState = { key: string; lastRun: { status: string; startedAt: string | null } | null };
/** The agents with a run queued or going now, by key. */
export const agentsAtWork = (agents: readonly RunState[], now = Date.now()): string[] =>
  agents.filter((a) => a.lastRun && (a.lastRun.status === "QUEUED" || a.lastRun.status === "RUNNING") && !(a.lastRun.startedAt && now - Date.parse(a.lastRun.startedAt) > STUCK_MS)).map((a) => a.key);

const DOING: Partial<Record<PostStage, { key: string; text: string }>> = {
  planned: { key: "brief", text: "Writing the brief" },
  brief: { key: "creator", text: "Writing the draft" },
  check: { key: "quality", text: "Checking the draft" },
};
/**
 * What an agent at work is doing for this post, for its card and row; null when none is. A run takes every post waiting
 * for that agent (stageHint), one after the other, so all of them show it, not only the one it is on this second.
 */
export function agentDoing(p: OptionalCheck, atWork: readonly string[]): string | null {
  const s = postStage(p);
  const d = s && stageHint(p) ? DOING[s] : undefined;
  return d && atWork.includes(d.key) ? d.text : null;
}
