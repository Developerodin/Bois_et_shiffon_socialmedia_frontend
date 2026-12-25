import { gateOf, isWorking, networkOf, retryTarget, runsStage, WAITS_FOR_RUNNER } from "@/lib/workflow";
import { WORKFLOW_STAGES, type WorkflowGate, type WorkflowStage, type WorkflowStatus, type WorkflowTarget, type WorkflowView } from "@/shared";

/**
 * The running workflow dialog's progress, from the live view only (GET .../content-workflows/[id]): the five stages'
 * states, where the workflow is, how far it went and what it says. Nothing is estimated: no percentages beyond stages
 * done, no times. Server: workflowStatus derives the status from the runs and posts read here.
 */

export const STAGE_NAME: Record<WorkflowStage, string> = { scout: "Scout", planner: "Planner", brief: "Brief writer", creator: "Creator", quality: "Quality" };

/** A stage as the timeline shows it. waiting: the workflow waits at a gate for your approval before this stage runs. */
export type StageDisplay = "pending" | "running" | "done" | "waiting" | "attention" | "failed" | "skipped";
export const STAGE_DISPLAY_LABEL: Record<StageDisplay, string> = {
  pending: "Not started",
  running: "Running",
  done: "Done",
  waiting: "Waiting for you",
  attention: "Needs attention",
  failed: "Failed",
  skipped: "Skipped",
};

/** The stage a gate's approval starts: its review is of the stage before. */
const AFTER_GATE: Record<WorkflowGate, WorkflowStage> = { ideas: "planner", plan: "brief", briefs: "creator" };
/**
 * The timeline's unfinished posts per stage (one status each), after the server's UNFINISHED
 * (`server/content/workflow.ts`). Not the retry table: that is STAGE_WAITING_STATUSES.
 */
const UNFINISHED_BY_STAGE: Partial<Record<WorkflowStage, string>> = { brief: "PLANNED", creator: "BRIEF_READY", quality: "DRAFT_REVIEW" };
const waitsFor = (w: Pick<WorkflowView, "posts">, s: WorkflowStage) => (UNFINISHED_BY_STAGE[s] ? (w.posts[UNFINISHED_BY_STAGE[s]!] ?? 0) > 0 : false);

/**
 * Each of the five stages, in order, as the timeline shows it. Skipped: the workflow doesn't run it (runsStage). At a
 * gate the stages before it are done and the next one waits for you. A stage that runs in rounds (Brief writer,
 * Creator) with posts still waiting for it stays running while the workflow works, so the bar never fills and falls
 * back. Failed: the step Try again restarts (retryTarget); a failed run that a later step has since moved past is done,
 * as is one with no work left (Try again goes to Quality instead, or Quality has no draft left to check).
 * Needs attention without a failed step: the step the server stopped at (posts left waiting for it, else the last
 * step that ran: Scout found nothing, the Planner had nothing to plan).
 */
export function stageTimeline(w: WorkflowView): { stage: WorkflowStage; display: StageDisplay }[] {
  const runs = (s: WorkflowStage) => runsStage(w.input, s);
  const stateOf = (s: WorkflowStage) => w.stages.find((x) => x.stage === s)?.state ?? "idle";
  const gate = gateOf(w.status);
  const working = isWorking(w.status);
  const retry = retryTarget(w);
  const later = (i: number) => WORKFLOW_STAGES.slice(i + 1).filter(runs);

  const shown: StageDisplay[] = WORKFLOW_STAGES.map((stage, i) => {
    if (!runs(stage)) return "skipped";
    if (w.status === "DONE") return "done";
    if (gate) {
      const next = WORKFLOW_STAGES.indexOf(AFTER_GATE[gate]);
      return i < next ? "done" : i === next ? "waiting" : "pending";
    }
    const state = stateOf(stage);
    if (state === "running" || state === "queued") return "running";
    if (state === "failed") {
      if (retry?.stage === stage) return "failed";
      return later(i).some((s) => stateOf(s) !== "idle" || s === retry?.stage) || (stage === "quality" && w.unchecked === 0) ? "done" : "failed";
    }
    if (state === "completed" || state === "nothing-to-do") return working && waitsFor(w, stage) ? "running" : "done";
    return "pending";
  });

  if (w.status === "NEEDS_ATTENTION" && !shown.includes("failed")) {
    const ran = WORKFLOW_STAGES.filter((s) => runs(s) && stateOf(s) !== "idle");
    const at = WORKFLOW_STAGES.find((s) => runs(s) && waitsFor(w, s)) ?? ran[ran.length - 1];
    if (at) shown[WORKFLOW_STAGES.indexOf(at)] = "attention";
  }
  return WORKFLOW_STAGES.map((stage, i) => ({ stage, display: shown[i]! }));
}

/** What each stage counts while it works: posts past what it waits for, out of the workflow's posts. */
const TASK_LABEL: Partial<Record<WorkflowStage, string>> = { brief: "posts briefed", creator: "drafts written", quality: "drafts checked" };
const BEFORE: Partial<Record<WorkflowStage, readonly string[]>> = { brief: ["PLANNED"], creator: ["PLANNED", "BRIEF_READY"], quality: ["PLANNED", "BRIEF_READY", "DRAFT_REVIEW"] };

export type WorkflowProgress = {
  /** The stage to show as current (at work, waiting for you, stopped), or null (done, cancelled, not started). */
  current: WorkflowStage | null;
  /** Its place among the stages the workflow runs (1-based), and how many it runs. */
  step: number | null;
  steps: number;
  /** Stages done, and done/steps: below 1 unless the workflow is DONE. */
  done: number;
  fraction: number;
  /** Posts worked through by the current stage (Brief writer, Creator, Quality), or null when there is no count. */
  tasks: { done: number; total: number; label: string } | null;
};

const CURRENT: readonly StageDisplay[] = ["running", "waiting", "attention", "failed"];

export function workflowProgress(w: WorkflowView): WorkflowProgress {
  const line = stageTimeline(w).filter((s) => s.display !== "skipped");
  const steps = line.length;
  const at = line.findIndex((s) => CURRENT.includes(s.display));
  const current = at >= 0 && w.status !== "CANCELLED" ? line[at]!.stage : null;
  let done = line.filter((s) => s.display === "done").length;
  if (w.status !== "DONE") done = Math.min(done, steps - 1);
  const total = Object.entries(w.posts).reduce((n, [status, c]) => (status === "CANCELLED" ? n : n + c), 0);
  const label = current && line[at]!.display === "running" ? TASK_LABEL[current] : undefined;
  const tasks = label && total > 0 ? { done: total - BEFORE[current!]!.reduce((n, s) => n + (w.posts[s] ?? 0), 0), total, label } : null;
  return { current, step: current ? at + 1 : null, steps, done, fraction: steps ? done / steps : 0, tasks };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const AT_WORK: Record<WorkflowStage, { title: string; detail: string }> = {
  scout: { title: "Scout is discovering content ideas", detail: "Exploring your products, brand context and selected channels." },
  planner: { title: "Planner is building your content plan", detail: "Turning the ideas you kept into dated posts for each destination." },
  brief: { title: "Brief writer is writing the post briefs", detail: "Setting each post's goal, key message and call to action." },
  creator: { title: "Creator is writing the drafts", detail: "Writing each post from its approved brief." },
  quality: { title: "Quality is checking the drafts", detail: "Checking each draft before it waits for your approval." },
};

/**
 * The dialog's headline and its line under it. At work: what the current agent does. At a gate: its result, counted
 * from the review when the person's role gets it, else from the posts. Stopped, done or cancelled: the headline only
 * (detail null); the panel's own notes explain those. `canRun`: the viewer holds agents.run; others read who it waits for
 * and the result, not what to review.
 */
export function statusMessage(w: WorkflowView, canRun = true): { title: string; detail: string | null } {
  const gate = gateOf(w.status);
  if (gate) {
    const title = canRun ? "Waiting for your approval" : WAITS_FOR_RUNNER;
    const next = (todo: string) => (canRun ? ` ${todo}` : "");
    if (gate === "ideas") {
      const n = w.review?.ideas.length;
      return { title, detail: `${n === undefined ? "Scout's ideas are ready" : `${plural(n, "idea")} discovered`}.${next("Review and shortlist ideas before Planner starts.")}` };
    }
    const n = w.review?.posts.length ?? w.posts[gate === "plan" ? "PLANNED" : "BRIEF_READY"] ?? 0;
    return gate === "plan"
      ? { title, detail: n ? `${plural(n, "post")} planned.${next("Review the plan before Brief writer starts.")}` : `Every post was removed.${next("Cancel the workflow, or start a new one.")}` }
      : { title, detail: `${plural(n, "brief")} written.${next("Review them before Creator starts.")}` };
  }
  const { current } = workflowProgress(w);
  if (isWorking(w.status)) return current ? AT_WORK[current] : { title: "The agents are working", detail: null };
  switch (w.status) {
    case "DONE":
      return { title: doneSummary(w).title, detail: null };
    case "FAILED":
      return { title: current ? `${STAGE_NAME[current]} failed` : "A step failed", detail: null };
    case "NEEDS_ATTENTION":
      return { title: current ? `${STAGE_NAME[current]} needs your attention` : "Needs your attention", detail: null };
    case "CANCELLED":
      return { title: "Workflow cancelled", detail: null };
    default:
      return { title: "Not started yet", detail: null };
  }
}

const n = (w: Pick<WorkflowView, "posts">, ...s: string[]) => s.reduce((t, k) => t + (w.posts[k] ?? 0), 0);

/**
 * A DONE workflow's outcome, counted from its posts only: drafts awaiting approval (`ready`, what the calendar's
 * "awaiting" filter shows), blocked by their check, and already approved or further on. Rejected and cancelled posts
 * aren't named. No posts in any of these: "No drafts were made".
 */
export function doneSummary(w: Pick<WorkflowView, "posts">): { title: string; ready: number } {
  const ready = n(w, "AWAITING_APPROVAL");
  const blocked = n(w, "BLOCKED");
  const approved = n(w, "APPROVED", "SCHEDULED", "PUBLISHED", "REVIEWED");
  const rest = [blocked ? `${blocked} ${blocked === 1 ? "needs" : "need"} attention` : null, approved ? `${approved} approved` : null].filter(Boolean);
  const head = ready ? `${plural(ready, "draft")} ready${rest.length ? "" : " for approval"}` : null;
  const parts = [head, ...rest].filter(Boolean);
  return { title: parts.length ? parts.join(" · ") : "No drafts were made", ready };
}

/**
 * The dialog's close button and the line beside it. Closing (this button, the X, Escape, a click outside) only hides
 * the dialog: it never cancels, and never approves a gate. Only somebody with agents.run (`canRun`) has a review left.
 */
export function closeCopy(status: WorkflowStatus, canRun = true): { button: string; note: string | null } {
  if (isWorking(status)) return { button: "Continue in background", note: "You can safely close this window. Your workflow keeps running." };
  if (canRun && gateOf(status)) return { button: "Review later", note: "You can safely close this window. Your workflow waits here for your approval." };
  return { button: "Close", note: null };
}

/**
 * The workflow's destinations as chips: one per account posted from (else per network), named by its network and the
 * account's name when the viewer's connections list has it (`accounts`: connection id to name).
 */
export function destinationChips(targets: readonly WorkflowTarget[], accounts: ReadonlyMap<string, string>): { key: string; network: string; account: string | null }[] {
  const out = new Map<string, { key: string; network: string; account: string | null }>();
  for (const t of targets) {
    const network = networkOf(t.channel);
    const key = t.connectionId ?? network;
    if (!out.has(key)) out.set(key, { key, network, account: (t.connectionId && accounts.get(t.connectionId)) || null });
  }
  return [...out.values()];
}

/** A workflow id as the server makes them (cuid): letters, digits, _ and -. */
export const WORKFLOW_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * The workflow a page link opens in its dialog (?workflow=<id>, the notifications' deep link on /calendar and /social),
 * or null. Another brand's or a removed workflow's id opens the dialog on "Couldn't load this workflow".
 */
export function linkedWorkflow(search: string): string | null {
  const id = new URLSearchParams(search).get("workflow");
  return id && WORKFLOW_ID.test(id) ? id : null;
}

/** The page's URL without the workflow link, its other filters kept: closing the dialog takes it out, so a reload
 * doesn't open it again. */
export function withoutLinkedWorkflow(search: string, pathname: string): string {
  const q = new URLSearchParams(search);
  q.delete("workflow");
  const s = q.toString();
  return s ? `${pathname}?${s}` : pathname;
}
