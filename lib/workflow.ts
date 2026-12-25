import type { Connection } from "@/components/settings/api";
import { PLAN_CHANNELS, preselectedChannels, type PlanChannelKey } from "@/lib/agent-workflow";
import { CHANNEL_PROVIDER, handNow } from "@/lib/social-channels";
import { addDays, zoneDay } from "@/lib/zoned-time";
import { autoPublishNeedsAccount, CHANNEL_SPEC, MAX_WORKFLOW_START_DAYS, MAX_WORKFLOW_TARGETS, STAGE_WAITING_STATUSES, type SpecChannel, type WorkflowGate, type WorkflowPostView, type WorkflowSource, type WorkflowStage, type WorkflowStageView, type WorkflowStatus, type WorkflowTarget, type WorkflowView } from "@/shared";

/**
 * "Create with agents" (content workflows, server/content/workflow.ts): the pure parts of the wizard and of the
 * workflow card's scope line.
 */

/**
 * One destination the wizard offers: an account to post from, or a network with no working account (draft only: the
 * posts are written and approved but nothing can publish them until it connects), or a by-hand network.
 * connected: an ACTIVE account. reconnect: an account that needs reconnecting (ERROR), draft only. none: no account,
 * draft only. manual: LinkedIn and X without an account, posted by hand. off: LinkedIn and X while the agents don't plan them yet
 * (PLANNER_HAND_CHANNELS). unknown: the role can't read connections (or they failed to load); the posts are bound to
 * no account, as before workflows.
 */
export type DestinationState = "connected" | "reconnect" | "none" | "manual" | "off" | "unknown";
export type Destination = {
  key: string;
  group: PlanChannelKey;
  label: string;
  /** The account's name (a Page, a handle), when there is one. */
  account: string | null;
  connectionId: string | null;
  state: DestinationState;
  /** Nothing will publish its posts: chosen only on purpose, and said so. */
  draftOnly: boolean;
  channels: readonly string[];
};

/**
 * The destinations, one row per working account of each network the agents plan (a Facebook Page, an Instagram
 * account), a "needs reconnect" row per broken one, or one "not connected" row. Revoked accounts are gone. `conns`:
 * the brand's connections, or null when the role can't read them (one row per network, state unknown). `hand`: whether
 * the agents may plan LinkedIn and X.
 */
export function destinationsFor(conns: readonly Connection[] | null, hand: boolean): Destination[] {
  const out: Destination[] = [];
  for (const g of PLAN_CHANNELS) {
    const row = (over: Partial<Destination> & Pick<Destination, "key" | "state">): Destination => ({
      group: g.key, label: g.label, account: null, connectionId: null, draftOnly: false, channels: g.channels, ...over,
    });
    if (g.byHand && (!hand || !conns || handNow(g.filter, conns))) {
      out.push(row({ key: g.key, state: hand ? "manual" : "off" }));
      continue;
    }
    if (!conns) {
      out.push(row({ key: g.key, state: "unknown" }));
      continue;
    }
    const provider = CHANNEL_PROVIDER[g.channels[0]];
    const mine = conns.filter((c) => c.provider === provider && c.status !== "REVOKED");
    for (const c of mine) {
      out.push(
        c.status === "ACTIVE"
          ? row({ key: `${g.key}:${c.id}`, account: c.displayName, connectionId: c.id, state: "connected" })
          : row({ key: `${g.key}:${c.id}`, account: c.displayName, state: "reconnect", draftOnly: true }),
      );
    }
    if (!mine.length) out.push(row({ key: g.key, state: "none", draftOnly: true }));
  }
  return out;
}

export const selectable = (d: Destination) => d.state !== "off";

/**
 * Ticks or unticks a destination. One per network: ticking a second Facebook Page replaces the first. With `several`
 * (flag `multi-account`) every account stays, up to MAX_WORKFLOW_TARGETS destinations: past it nothing changes and
 * `picked` itself comes back. Rows with no account still replace each other: two broken Pages are one draft-only
 * target to the server, which refuses the same one twice. A row with no account and an account row of one network also
 * replace each other: the server refuses draft only beside an account (the draft-only copy could later go out on it).
 */
export function toggleDestination(picked: string[], d: Destination, all: readonly Destination[], several = false): string[] {
  if (picked.includes(d.key)) return picked.filter((k) => k !== d.key);
  const replaced = new Set(all.filter((x) => x.group === d.group && (!several || !x.connectionId || !d.connectionId)).map((x) => x.key));
  const next = [...picked.filter((k) => !replaced.has(k)), d.key];
  return several && next.length > MAX_WORKFLOW_TARGETS ? picked : next;
}

/** Whether some network has several of its accounts ticked (draft only counts as one): each then gets its own copy of a post. */
export const separateCopies = (chosen: readonly Destination[]) => new Set(chosen.map((d) => d.group)).size < chosen.length;

/** Whether a workflow posts to several accounts of one channel, as the server tells (workflow-context severalAccounts). */
const severalAccounts = (targets: readonly WorkflowTarget[]) => new Set(targets.map((t) => t.channel)).size < targets.length;

/**
 * What to tick when the wizard opens: the networks the calendar's channel filter names (none: every network the
 * agents plan), each with its first working account, or the row whose state is unknown. A network that would only be
 * draft only is never ticked for the person: they tick it on purpose.
 */
export function preselectDestinations(all: readonly Destination[], filter: string | undefined, hand: boolean): string[] {
  const groups = preselectedChannels(filter, hand);
  return groups.flatMap((g) => {
    const first = all.find((d) => d.group === g && (d.state === "connected" || d.state === "unknown" || d.state === "manual"));
    return first ? [first.key] : [];
  });
}

/** The server's targets for the ticked destinations: each of a network's channels, posted from its account (or none:
 * then draftOnly says whether it is draft only, or bound to no account when the connections couldn't be read). */
export function targetsFor(picked: readonly string[], all: readonly Destination[]): WorkflowTarget[] {
  return all.filter((d) => picked.includes(d.key) && selectable(d)).flatMap((d) => d.channels.map((channel) => (d.connectionId ? { channel, connectionId: d.connectionId } : { channel, connectionId: null, draftOnly: d.draftOnly })));
}

/** Above this many posts the wizard asks for a second confirmation. */
export const LARGE_BATCH = 12;
/** Each ticked destination is one account (or one network), so the plan has at most this many posts. */
export const upperBound = (destinations: number, perDestination: number) => destinations * perDestination;

/** A fresh requestId for one press of Start: a repeat of the same id gets the same workflow back, never a second charge. */
export const newRequestId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `wf-${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** YYYY-MM-DD of a day `days` after the brand's today (its zone), as the server reads the schedule. */
export const brandDayFromNow = (days: number, zone: string, now = new Date()) => addDays(zoneDay(now, zone), days);

/**
 * The wizard's first day when opened from a calendar day (YYYY-MM-DD): that day while the schedule step can take it
 * (the brand's tomorrow to MAX_WORKFLOW_START_DAYS after its today, as the server reads it), else the brand's tomorrow,
 * the usual start.
 */
export function presetStartDay(day: string | undefined, zone: string, now = new Date()): string {
  const first = brandDayFromNow(1, zone, now);
  return day && /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= first && day <= brandDayFromNow(MAX_WORKFLOW_START_DAYS, zone, now) ? day : first;
}

/**
 * Whether a calendar day offers Create with agents: the wizard can start on it (presetStartDay, in the brand's zone)
 * and it is after `today`, the calendar's own day key (the brand's today where the calendar shows the brand's days).
 */
export const agentsOfferedOn = (day: string, today: string, zone: string, now = new Date()) => day > today && presetStartDay(day, zone, now) === day;

/** Whether the agents plan a channel filter's posts (a /social row): never LinkedIn and X (the hand channels) nor YouTube. */
export const agentsPlan = (filter: string) => preselectedChannels(filter, false).length > 0;

/**
 * The status in a few words. RUNNING and DONE here are the fallbacks when neither the stages nor the post counts are
 * known: workflowStatusLabel words them from what is running and what came out.
 */
export const WORKFLOW_STATUS_LABEL: Record<WorkflowStatus, string> = {
  DRAFT: "Not started",
  SCOUTING: "Scout is finding ideas",
  REVIEW_IDEAS: "Ideas ready for your review",
  PLANNING: "Planning posts",
  REVIEW_PLAN: "Plan ready for your review",
  REVIEW_BRIEFS: "Briefs ready for your review",
  RUNNING: "Agents are working on the posts",
  DONE: "Done",
  NEEDS_ATTENTION: "Needs attention",
  FAILED: "A step failed",
  CANCELLED: "Cancelled",
};

/** What RUNNING is doing, by the stage that runs (Scout and the Planner have their own statuses). */
const RUNNING_STAGE: Partial<Record<WorkflowStage, string>> = { brief: "Writing briefs", creator: "Writing drafts", quality: "Checking drafts" };
/** Post statuses that never had a draft: still to brief or to write, or cancelled. */
const NO_DRAFT = new Set(["PLANNED", "BRIEF_READY", "CANCELLED"]);

/**
 * The status in a few words, for the card, the workflow dialog and the top bar's activity. RUNNING names the stage at
 * work: from `stages` (the workflow's own read), else from the post counts (a list row has no stages): posts waiting
 * for a brief mean the Brief writer, for a draft the Creator, a draft in review Quality. DONE says what came out: how
 * many posts await approval and how many Quality blocked, or that none do, or that no draft was made. Neither known: WORKFLOW_STATUS_LABEL.
 * `canRun`: the viewer holds agents.run; for others a review isn't theirs ("Plan ready for review").
 */
export function workflowStatusLabel(w: Pick<WorkflowView, "status"> & { stages?: WorkflowView["stages"]; posts?: WorkflowView["posts"] }, canRun = true): string {
  const posts = w.posts;
  if (w.status === "RUNNING") {
    const going = w.stages?.find((s) => s.state === "running") ?? w.stages?.find((s) => s.state === "queued");
    const fromPosts: WorkflowStage | undefined = !posts ? undefined : posts.PLANNED ? "brief" : posts.BRIEF_READY ? "creator" : posts.DRAFT_REVIEW ? "quality" : undefined;
    const stage = going?.stage ?? fromPosts;
    return (stage && RUNNING_STAGE[stage]) || WORKFLOW_STATUS_LABEL.RUNNING;
  }
  if (w.status === "DONE" && posts) {
    const waiting = posts.AWAITING_APPROVAL ?? 0;
    const blocked = posts.BLOCKED ?? 0;
    const blockedNote = blocked ? `${blocked} blocked` : "";
    if (waiting) return `Done: ${waiting} ${waiting === 1 ? "post awaits" : "posts await"} approval${blocked ? `, ${blockedNote}` : ""}`;
    if (blocked) return `Done: ${blockedNote}`;
    const drafted = Object.entries(posts).some(([status, n]) => n > 0 && !NO_DRAFT.has(status));
    return drafted ? "Done: no posts await approval" : "Done: no drafts were made";
  }
  const label = WORKFLOW_STATUS_LABEL[w.status];
  return canRun ? label : label.replace("for your review", "for review");
}

/** A workflow at a review, to somebody without agents.run: only people who hold it can approve the batch. */
export const WAITS_FOR_RUNNER = "Waiting for someone who can run the agents";

const GATES: Partial<Record<WorkflowStatus, WorkflowGate>> = { REVIEW_IDEAS: "ideas", REVIEW_PLAN: "plan", REVIEW_BRIEFS: "briefs" };
/** The gate a workflow waits at for a person, or null. */
export const gateOf = (status: WorkflowStatus): WorkflowGate | null => GATES[status] ?? null;
export const GATE_NOUN: Record<WorkflowGate, string> = { ideas: "ideas", plan: "plan", briefs: "briefs" };
/** A workflow an agent is working on now: poll it. */
export const isWorking = (status: WorkflowStatus) => status === "SCOUTING" || status === "PLANNING" || status === "RUNNING";

/** The stages a workflow runs: Scout only when it started with it, the Planner not when it carries on posts already planned. */
export const runsStage = (input: Pick<WorkflowView["input"], "start">, stage: WorkflowStage) =>
  (stage !== "scout" || input.start === "scout") && (stage !== "planner" || input.start !== "brief");

/** The posts each free step works on, as the server's retryStage needs one waiting (shared with it). */
const WAITING_FOR: Partial<Record<WorkflowStage, readonly string[]>> = STAGE_WAITING_STATUSES;

/**
 * What Try again restarts on a stopped workflow (FAILED, or NEEDS_ATTENTION with a failed step): the first of its
 * stages whose last run failed (not one that only had nothing to do) and isn't stale, else null. paid: the retry is
 * charged again (server: retryIsPaid): Scout and the Planner always, and a carried-on ("brief" start) workflow's Brief
 * writer. ponytail: the server's Brief writer retry is free once one of its runs succeeded, which the view can't tell (it shows the
 * latest run only), so a price may show that isn't charged; never the other way round.
 * Quality, free, when drafts wait for their check (w.unchecked) and the failed step, if any, has nothing left to write;
 * never when it has none to check (the drafts left were blocked: a person's to fix).
 */
export function retryTarget(w: Pick<WorkflowView, "status" | "stages" | "input" | "unchecked"> & { posts?: WorkflowView["posts"] }): { stage: WorkflowStage; paid: boolean } | null {
  if (w.status !== "FAILED" && w.status !== "NEEDS_ATTENTION") return null;
  // A failed step is stale once a later step has run since (the stages are in order): one that didn't fail, or one
  // that failed with posts waiting for it while none wait for this one (the view shows latest runs only, no times).
  // Scout, once the Planner ran at all: its ideas were approved, and the server refuses to run it again.
  const runs = w.stages.filter((s) => runsStage(w.input, s.stage));
  const waiting = (s: WorkflowStage) => (w.posts ? WAITING_FOR[s]?.some((status) => (w.posts![status] ?? 0) > 0) : undefined);
  const stale = (s: WorkflowStageView, later: WorkflowStageView) =>
    later.state !== "idle" && (later.state !== "failed" || s.stage === "scout" || (waiting(s.stage) === false && waiting(later.stage) === true));
  const failed = runs.find((s, i) => s.state === "failed" && !runs.slice(i + 1).some((later) => stale(s, later)));
  if (w.unchecked && (!failed || (failed.stage === "creator" && !w.posts?.BRIEF_READY))) return { stage: "quality", paid: false };
  if (!failed || (failed.stage === "quality" && w.unchecked === 0)) return null;
  const paid = failed.stage === "scout" || failed.stage === "planner" || (failed.stage === "brief" && w.input.start === "brief");
  return { stage: failed.stage, paid };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A channel's network as the wizard names it (Instagram for each of its formats), else the channel. */
export const networkOf = (channel: string): string => PLAN_CHANNELS.find((g) => (g.channels as readonly string[]).includes(channel))?.label ?? channel;

/** What a workflow's posts feature, in a few words: "3 products", "Products by Scout", "Brand posts". */
export function productsSummary({ productMode, productIds = [] }: Pick<WorkflowView["input"], "productMode" | "productIds">): string {
  return productMode === "manual" ? plural(productIds.length, "product") : productMode === "scout" ? "Products by Scout" : productMode === "none" ? "Brand posts" : "Products from the catalogue";
}

/**
 * A workflow's scope in one line, from what it stored and its posts: "3 products · Instagram + Facebook · 8 planned
 * posts". Networks are named once (Instagram's formats are one Instagram); cancelled posts don't count.
 */
export function scopeLine(w: Pick<WorkflowView, "input"> & { posts?: WorkflowView["posts"] }): string {
  const products = productsSummary(w.input);
  const networks = [...new Set(w.input.targets.map((t) => networkOf(t.channel)))];
  // A list row has no post counts: the line then leaves them out.
  if (!w.posts) return [products, networks.join(" + ")].join(" · ");
  const posts = Object.entries(w.posts).reduce((n, [status, count]) => (status === "CANCELLED" ? n : n + count), 0);
  return [products, networks.join(" + "), posts ? plural(posts, "planned post") : "No posts yet"].join(" · ");
}

/** Where a workflow was started. */
export const WORKFLOW_SOURCE_LABEL: Record<WorkflowSource, string> = {
  "web-ideas": "From ideas",
  "web-wizard": "Create with agents",
  "web-chain": "Run the chain",
  mobile: "Phone app",
  automation: "Automation",
};

/**
 * One row of the past workflows list (GET .../content-workflows): its live status (the server derives it per row, as
 * for one workflow) and its scope with the post count when the row has one.
 */
export function pastWorkflowRow(w: Pick<WorkflowView, "source" | "status" | "input"> & { posts?: WorkflowView["posts"] }, canRun = true): { source: string; status: string; scope: string } {
  return { source: WORKFLOW_SOURCE_LABEL[w.source] ?? w.source, status: workflowStatusLabel(w, canRun), scope: scopeLine(w) };
}

/**
 * The most posts a workflow plans, from its schedule: posts per destination × destinations (an account, else the
 * channel's network, else the channel, as the server counts them). null without a schedule (no limit).
 */
export function postLimit(input: Pick<WorkflowView["input"], "targets" | "schedule">): { perDestination: number; destinations: number; total: number } | null {
  if (!input.schedule) return null;
  const destinations = new Set(input.targets.map((t) => t.connectionId ?? CHANNEL_PROVIDER[t.channel] ?? t.channel)).size;
  return { perDestination: input.schedule.postsPerDestination, destinations, total: destinations * input.schedule.postsPerDestination };
}

/** The ideas to keep ticked at first: Scout's recommendations, best first, up to the most a workflow plans. Rejected ones never. */
export function defaultKept(ideas: readonly { id: string; decision: string; score: number }[], max: number): string[] {
  return [...ideas].filter((i) => i.decision === "RECOMMEND").sort((a, b) => b.score - a.score).slice(0, max).map((i) => i.id);
}

/**
 * The ideas "Use ideas you have" offers: shortlisted first, then new ones, best first; never ones Scout advises skipping
 * (unless the caller preset them), planned or dismissed, nor one waiting in a workflow (inWorkflow: the server refuses those).
 */
export function plannableIdeas<T extends { id: string; status: string; decision: string; score: number; inWorkflow?: boolean }>(ideas: readonly T[], preset?: readonly string[]): T[] {
  return ideas
    .filter((o) => !o.inWorkflow && (o.status === "SHORTLISTED" || (o.status === "NEW" && (o.decision !== "REJECT" || preset?.includes(o.id)))))
    .sort((a, b) => Number(b.status === "SHORTLISTED") - Number(a.status === "SHORTLISTED") || b.score - a.score);
}

/** The ideas a wizard opened with given ideas ticks: not one waiting in a workflow (the server refuses those; `ideas`
 * undefined while unread), the first `max` of the rest. */
export function presetIdeaIds(preset: readonly string[], ideas: readonly { id: string; inWorkflow?: boolean }[] | null | undefined, max: number): string[] {
  const held = new Set((ideas ?? []).filter((o) => o.inWorkflow).map((o) => o.id));
  return preset.filter((id) => !held.has(id)).slice(0, max);
}

/** Whether a person changed an idea's products at the ideas' review (`now` undefined: untouched); the order doesn't count. */
export function productsChanged(original: readonly string[], now: readonly string[] | undefined): boolean {
  if (!now) return false;
  const was = new Set(original);
  const is = new Set(now);
  return was.size !== is.size || [...is].some((id) => !was.has(id));
}

/**
 * The accounts a planned post can be moved to at the plan's review (server: editPlannedPost): the brand's ACTIVE
 * accounts of the post's network, plus its current account when that one is broken or gone (named, not offered).
 * null: the channel is posted by hand (no account to choose), or the role can't read connections (`conns` null).
 * `targets` (the workflow's), with several accounts on (`several`) or used by this workflow: only the accounts it was
 * started with, as the server then takes no other.
 */
export function accountChoices(conns: readonly Connection[] | null, channel: string, current: string | null, targets: readonly WorkflowTarget[] = [], several = false): { id: string; label: string; usable: boolean }[] | null {
  const provider = CHANNEL_PROVIDER[channel];
  if (!provider || !conns || handNow(channel, conns)) return null;
  const only = several || severalAccounts(targets) ? new Set(targets.map((t) => t.connectionId)) : null;
  const out = conns.filter((c) => c.provider === provider && c.status === "ACTIVE" && (!only || only.has(c.id))).map((c) => ({ id: c.id, label: c.displayName, usable: true }));
  if (current && !out.some((c) => c.id === current)) {
    const c = conns.find((x) => x.id === current);
    out.unshift({ id: current, label: c ? `${c.displayName} (needs reconnecting)` : "An account no longer connected", usable: false });
  }
  return out;
}

/** What a post's Save sends: only what changed (null when nothing did). `connectionId` undefined: the account wasn't offered. */
export function planPostChange(post: { productIds: readonly string[]; connectionId: string | null }, productIds: readonly string[], connectionId: string | null | undefined): { productIds?: string[]; connectionId?: string | null } | null {
  const out: { productIds?: string[]; connectionId?: string | null } = {};
  if (productsChanged(post.productIds, productIds)) out.productIds = [...productIds];
  if (connectionId !== undefined && connectionId !== post.connectionId) out.connectionId = connectionId;
  return Object.keys(out).length ? out : null;
}

/**
 * Whether a planned post on an account is kept from draft only: another post of its idea (with no idea, of its title) on
 * its channel is on an account, and the server refuses draft only beside it (editPlannedPost). ponytail: matched by the
 * names the review shows, so two ideas with one title count as one and the choice is off where the server would allow
 * it; the review has no idea id.
 */
export const draftOnlyBlocked = (post: WorkflowPostView, posts: readonly WorkflowPostView[]) =>
  !!post.connectionId && posts.some((p) => p.id !== post.id && p.channel === post.channel && !!p.connectionId && (post.ideaTitle ? p.ideaTitle === post.ideaTitle : !p.ideaTitle && p.title === post.title));

/**
 * Whether a workflow post with no account goes out from the brand's first active account rather than staying a draft:
 * its channel's target was bound to no account (draftOnly false: the wizard couldn't read the connections), which
 * auto-publish reads that way (server: automations.autoPublish). ponytail: draft only is decided per target, not per
 * post, so on such a channel a single post can't be made draft only; that needs a per-post flag on the server.
 * Never on a channel with several targets, nor on one that needs the account named (LinkedIn, X): auto-publish books no
 * post without an account there.
 */
export const firstAccountPost = (input: Pick<WorkflowView["input"], "targets">, channel: string) => {
  const on = input.targets.filter((t) => t.channel === channel);
  return on.length === 1 && on[0]!.draftOnly === false && !(Object.hasOwn(CHANNEL_SPEC, channel) && autoPublishNeedsAccount(channel as SpecChannel));
};
/** The account line of a post with none (see firstAccountPost). */
export const FIRST_ACCOUNT = "The brand's first active account";

/** What a planned post with no product becomes, by the workflow's product mode (catalogue: the Brief writer picks one). */
export const noProductNote = (mode: WorkflowView["input"]["productMode"]) =>
  mode === "catalogue" ? "No product: the Brief writer picks one from your catalogue." : "No product: a brand post.";

/**
 * The campaigns the wizard's campaign picker offers: those not ended yet (standing priorities, live, upcoming), in the
 * list's order, plus the calendar's preset campaign when the list lacks it (ended, or the list couldn't be read), so a
 * preset is never silently lost. The server checks the id against the brand either way.
 */
export function campaignChoices(campaigns: readonly { id: string; name: string; endsAt: string | null }[] | null | undefined, preset: { id: string; name: string } | undefined, now = new Date()): { id: string; name: string }[] {
  const open = (campaigns ?? []).filter((c) => c.endsAt === null || new Date(c.endsAt) > now).map((c) => ({ id: c.id, name: c.name }));
  return preset && !open.some((c) => c.id === preset.id) ? [preset, ...open] : open;
}
