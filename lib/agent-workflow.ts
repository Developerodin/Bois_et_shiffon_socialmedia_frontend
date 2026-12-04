import { channelsOf, isBlocked, paidStoryUnwritten } from "@/shared";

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
 * published by hand.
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

type Idea = { status: string };
/** workflowId: a content workflow's post. Its brief and draft come from that workflow, after a person approves its plan
 * and briefs, never from a plain run of the chain, so it isn't counted as waiting for one. */
type Post = { status: string; channel?: string; brief?: unknown; studio?: boolean; workflowId?: string | null; latest?: { check?: { overall?: string } | null } | null };
/** Briefed and waiting for the Creator: not a studio reel, a workflow's post, or a paid story its own paid run writes. */
const waitsForDraft = (p: Post) => p.status === "BRIEF_READY" && !p.studio && !p.workflowId && !paidStoryUnwritten({ channel: p.channel ?? "", brief: p.brief, written: !!p.latest });

/**
 * What waits at each stage now, across the brand (current queues, not one run's output), counted the way the agents
 * pick their work: new ideas (Scout's output, to review), shortlisted ideas (the Planner's input), planned posts with no
 * version yet (the Brief writer's), briefs without a draft (the Creator's; studio reels are written in Reels; a
 * workflow's posts wait for its own approvals, shown by the workflow; a paid story not yet written is its own run's), drafts not
 * yet checked and drafts whose latest check is a blocker (Quality's), posts awaiting approval. A list not read (null)
 * gives no counts for its stages, never a guessed 0.
 * ponytail: the lists are capped (ideas: 100 newest best; posts: the calendar's 200 open + 30 days), so a bigger brand
 * undercounts. Server-side queue counts (content/summary) are the upgrade.
 */
export function workflowCounts(ideas: readonly Idea[] | null, posts: readonly Post[] | null) {
  const n = <T>(list: readonly T[] | null, test: (x: T) => boolean) => (list ? list.filter(test).length : null);
  return {
    newIdeas: n(ideas, (o) => o.status === "NEW"),
    shortlisted: n(ideas, (o) => o.status === "SHORTLISTED"),
    toBrief: n(posts, (p) => p.status === "PLANNED" && !p.studio && !p.latest && !p.workflowId),
    toDraft: n(posts, waitsForDraft),
    toCheck: n(posts, (p) => p.status === "DRAFT_REVIEW" && !p.latest?.check),
    blocked: n(posts, (p) => p.status === "DRAFT_REVIEW" && p.latest?.check?.overall === "BLOCKER"),
    awaitingApproval: n(posts, (p) => p.status === "AWAITING_APPROVAL"),
  };
}
export type WorkflowCounts = ReturnType<typeof workflowCounts>;

/**
 * The posts waiting at an agent's stage now (the same tests as workflowCounts), in groups with a label: what the agent's
 * peek lists under its latest run, so older posts that never moved on stay in view. Unknown agent → no groups.
 */
export function stageQueue<P extends Post>(key: string, posts: readonly P[]): { label: string; posts: P[] }[] {
  const pick = (label: string, test: (p: P) => boolean) => ({ label, posts: posts.filter(test) });
  const groups =
    key === "planner" ? [pick("Planned, waiting for a brief", (p) => p.status === "PLANNED" && !p.studio && !p.latest && !p.workflowId)]
    : key === "brief" ? [pick("Briefed, waiting for a draft", waitsForDraft)]
    : key === "creator" ? [pick("Drafted, waiting for the quality check", (p) => p.status === "DRAFT_REVIEW" && !p.latest?.check)]
    : key === "quality" ? [pick("Blocked by the check: needs fixes", (p) => p.status === "DRAFT_REVIEW" && p.latest?.check?.overall === "BLOCKER"), pick("Passed, awaiting your approval", (p) => p.status === "AWAITING_APPROVAL")]
    : [];
  return groups.filter((g) => g.posts.length);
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

/**
 * The agent stage a post is at or waiting for, as the calendar filters and labels it: the same tests as stageQueue
 * (the status, and the check on a draft) and isBlocked for "attention" (a blocker draft, BLOCKED, or a publish that went
 * wrong, which wins over the status). Rejected and cancelled posts are at no stage.
 */
export const POST_STAGES = ["planned", "brief", "check", "awaiting", "approved", "scheduled", "published", "attention"] as const;
export type PostStage = (typeof POST_STAGES)[number];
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
type StagedPost = { status: string; publishIssue?: "FAILED" | "CHECK" | null; studio?: boolean; workflowId?: string | null; latest?: { check?: { overall?: string } | null } | null };
const BY_STATUS: Partial<Record<string, PostStage>> = {
  PLANNED: "planned", BRIEF_READY: "brief", DRAFT_REVIEW: "check", AWAITING_APPROVAL: "awaiting", APPROVED: "approved", SCHEDULED: "scheduled", PUBLISHED: "published", REVIEWED: "published",
};

export function postStage(p: StagedPost): PostStage | null {
  if (isBlocked({ status: p.status, publishIssue: p.publishIssue ?? null, latest: p.latest?.check?.overall ? { check: { overall: p.latest.check.overall } } : null })) return "attention";
  return BY_STATUS[p.status] ?? null;
}

/**
 * The agent a post waits for, in words, for its card: only while an agent is next (the status badge says the rest:
 * approval, publishing, a blocker). A studio reel's plan and draft are written in Reels; a content workflow's planned
 * and briefed posts wait for a person's approval of its plan or briefs first (as stageQueue counts them); a checked
 * draft waits for no agent.
 */
export function stageHint(p: StagedPost): string | null {
  const s = postStage(p);
  if (s === "planned" || s === "brief") return p.studio || p.workflowId ? null : s === "planned" ? "Waiting for a brief" : "Waiting for a draft";
  return s === "check" && !p.latest?.check ? "Waiting for the quality check" : null;
}

/** The workflow card's overall state: its dot's tone and its words. */
export type OverallTone = "running" | "waiting" | "attention" | "failed" | "done" | "idle";
export type Overall = { tone: OverallTone; label: string };

/**
 * The card's overall state, from the current data only, in this order: a chain agent queued or running (`running`: its
 * name; the Analyst is outside the chain), the current workflow waiting at a gate, a stage of the current workflow that
 * failed (`failed`: its name, from the workflow's own stages, never an agent's last run: an old unrelated failure never
 * turns the card red), a stopped workflow, then the person's next step. Posts awaiting approval wait; blocked drafts need
 * attention.
 */
export function overallState(i: { running: string | null; gate: boolean; workflow: { status: string } | null; failed: string | null; next: NextAction | null }): Overall | null {
  if (i.running) return { tone: "running", label: `Workflow running · ${i.running} is working` };
  if (i.gate) return { tone: "waiting", label: "Waiting for approval" };
  if (i.failed) return { tone: "failed", label: `${i.failed} failed` };
  if (i.workflow?.status === "FAILED" || i.workflow?.status === "NEEDS_ATTENTION") return { tone: "attention", label: "Needs your attention" };
  if (!i.next) return null;
  if (i.next.kind === "blocked") return { tone: "attention", label: "Needs your attention" };
  if (i.next.kind === "approvals") return { tone: "waiting", label: "Waiting for approval" };
  if (i.next.kind === "working") return { tone: "running", label: "Workflow running" };
  if (i.next.kind === "create") return i.workflow?.status === "DONE" ? { tone: "done", label: "All stages completed" } : { tone: "idle", label: "Nothing waiting" };
  return { tone: "waiting", label: "Waiting for you" };
}

/**
 * A stage card's state now: a run queued or running is current whatever started it; otherwise the stage's state in the
 * current workflow (its own stages), else Idle. A finished last run that isn't part of the current workflow is history:
 * `past` carries it for a secondary "Last" line beside a stage the workflow hasn't run, never as the card's state.
 */
export function stageNow(lastRun: { status: string; nothingToDo?: boolean } | null | undefined, inWorkflow: { state: string } | undefined): { state: StageState; past: StageState | null } {
  const run = stageState(lastRun);
  if (run === "queued" || run === "running") return { state: run, past: null };
  const wf: StageState | null = !inWorkflow ? null : inWorkflow.state === "nothing-to-do" ? "idle" : (inWorkflow.state as StageState);
  const state = wf ?? "idle";
  // History only beside a stage the workflow hasn't run (the agents list may not carry the workflow's own runs).
  return { state, past: (wf === null || wf === "idle") && run !== "idle" && run !== state ? run : null };
}
