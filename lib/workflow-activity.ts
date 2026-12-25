import type { Intervals } from "@/components/workspace/use-job";
import { gateOf, isWorking, WAITS_FOR_RUNNER, workflowStatusLabel } from "@/lib/workflow";
import { STAGE_NAME, workflowProgress } from "@/lib/workflow-progress";
import type { WorkflowStatus, WorkflowView } from "@/shared";

/**
 * The top bar's workflow activity indicator: the pure parts. Works on the content-workflows list rows (live status per
 * row, derived on the server). Ceiling: the list holds the latest 20, so an older workflow still active drops out.
 */

/** The state a row shows, in the owner's six words (DRAFT never stays stored; it reads as not started). */
export const ACTIVITY_STATE: Record<WorkflowStatus, string> = {
  DRAFT: "Not started",
  SCOUTING: "Running",
  PLANNING: "Running",
  RUNNING: "Running",
  REVIEW_IDEAS: "Waiting for your approval",
  REVIEW_PLAN: "Waiting for your approval",
  REVIEW_BRIEFS: "Waiting for your approval",
  NEEDS_ATTENTION: "Needs attention",
  FAILED: "Failed",
  DONE: "Done",
  CANCELLED: "Cancelled",
};

/** ACTIVITY_STATE for this viewer: without agents.run (`canRun`) a review isn't theirs to approve. */
export const activityState = (s: WorkflowStatus, canRun = true) => (!canRun && gateOf(s) ? WAITS_FOR_RUNNER : ACTIVITY_STATE[s]);

/** Active: an agent works on it, or it waits for a person at a review. */
export const isActive = (s: WorkflowStatus) => isWorking(s) || gateOf(s) !== null;

/** Active rows first (in list order: newest first), then the rest. */
export function splitActivity<T extends { status: WorkflowStatus }>(rows: readonly T[]): { active: T[]; recent: T[] } {
  return { active: rows.filter((r) => isActive(r.status)), recent: rows.filter((r) => !isActive(r.status)) };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * What the indicator says, or null (nothing active: no indicator). Running and waiting are counted apart: a workflow
 * waiting for approval is never called running. `stage`: the running one's status label, only when exactly one runs
 * (several each have their own; the panel lists them). `animate`: only while something runs. `canRun`: the viewer holds
 * agents.run; for others the waiting ones aren't counted (they can't approve them).
 */
export function indicatorLabel(rows: readonly { status: WorkflowStatus; posts?: WorkflowView["posts"] }[], canRun = true): { text: string; short: string; stage: string | null; animate: boolean } | null {
  const running = rows.filter((r) => isWorking(r.status));
  const waiting = canRun ? rows.filter((r) => gateOf(r.status) !== null).length : 0;
  if (!running.length && !waiting) return null;
  const parts = [running.length ? `${plural(running.length, "workflow")} running` : null, waiting ? `${waiting} waiting for your approval` : null].filter(Boolean);
  return {
    text: parts.join(" · "),
    short: String(running.length + waiting),
    stage: running.length === 1 ? workflowStatusLabel(running[0]) : null,
    animate: running.length > 0,
  };
}

/** Poll every 5 s while an agent works on one; a minute otherwise (a gate moves only when a person acts, and starts
 * and approvals here push the list at once; a minute catches ones started on the phone or by an automation). */
export const ACTIVITY_INTERVALS = { working: [[Infinity, 5_000]], idle: [[Infinity, 60_000]] } as const satisfies Record<string, Intervals>;
export const activityIntervals = (rows: readonly { status: WorkflowStatus }[] | null | undefined): Intervals =>
  rows?.some((r) => isWorking(r.status)) ? ACTIVITY_INTERVALS.working : ACTIVITY_INTERVALS.idle;

/** Where "View workflow" goes: Stream B opens the dialog from ?workflow=<id> on /calendar and /social. */
export const workflowHref = (pathname: string, id: string) => `${pathname === "/social" ? "/social" : "/calendar"}?workflow=${encodeURIComponent(id)}`;

/**
 * A list row's agent and its place: "Stage 2 of 4 · Brief writer" (at work, waiting for you or stopped there), as the
 * workflow dialog counts it (workflowProgress). null when nothing is current (done, cancelled) or the row has no stages
 * (a server from before the list sent them).
 */
export function rowStage(w: Pick<WorkflowView, "id" | "status" | "source" | "createdAt" | "input" | "unchecked"> & { posts?: WorkflowView["posts"]; stages?: WorkflowView["stages"] }): string | null {
  if (!w.stages) return null;
  const p = workflowProgress({ ...w, posts: w.posts ?? {}, stages: w.stages });
  return p.current && p.step ? `Stage ${p.step} of ${p.steps} · ${STAGE_NAME[p.current]}` : null;
}
