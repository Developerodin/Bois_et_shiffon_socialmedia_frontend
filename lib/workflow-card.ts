import { CHAIN_STAGES, FLAG_LABEL, stageState, type NextAction, type StageFlag, type StageState } from "@/lib/agent-workflow";
import { gateOf, isWorking } from "@/lib/workflow";
import { stageTimeline, type StageDisplay } from "@/lib/workflow-progress";
import type { WorkflowStage, WorkflowStatus, WorkflowView } from "@/shared";

/**
 * The content workflow card's derivations (agent-workflow-strip.tsx) and the agent drawer's failure tone. Kept apart
 * from lib/agent-workflow: lib/workflow imports that file, and these need lib/workflow.
 */

type LastRun = { status: string; nothingToDo?: boolean } | null | undefined;
type Workflow = WorkflowView;

/**
 * Each stage's display in the current workflow, from stageTimeline (the same rule as the workflow's own timeline: a
 * failed step a later step has moved past is done), or null without a current workflow.
 */
export function workflowDisplays(w: Workflow | null): Partial<Record<WorkflowStage, StageDisplay>> | null {
  return w ? Object.fromEntries(stageTimeline(w).map((s) => [s.stage, s.display])) : null;
}

/** A workflow stage's display as a card's state and flag; null: the workflow hasn't run it (not started, skipped). */
const FROM_DISPLAY: Record<StageDisplay, { state: StageState; flag: StageFlag } | null> = {
  pending: null,
  skipped: null,
  running: { state: "running", flag: null },
  done: { state: "completed", flag: null },
  failed: { state: "failed", flag: null },
  waiting: { state: "idle", flag: "approval" },
  attention: { state: "idle", flag: "attention" },
};

/**
 * A stage card's state now: a run of the agent queued or running (a plain run, or one the agents list carries), else
 * the stage in the current workflow, else Idle. The agent's finished last run beside a stage the workflow hasn't run is
 * history: `past`, for a secondary "Last" line, never the card's state.
 */
export function stageNow(lastRun: LastRun, display: StageDisplay | undefined): { state: StageState; flag: StageFlag; past: StageState | null } {
  const run = stageState(lastRun);
  if (run === "queued" || run === "running") return { state: run, flag: null, past: null };
  const wf = display ? FROM_DISPLAY[display] : null;
  if (wf) return { ...wf, past: null };
  return { state: "idle", flag: null, past: run === "idle" ? null : run };
}

/** The workflow card's overall state: its dot's tone and its words. */
export type OverallTone = "running" | "waiting" | "attention" | "failed" | "done" | "idle";
export type Overall = { tone: OverallTone; label: string };
const stopped = (s: WorkflowStatus) => s === "FAILED" || s === "NEEDS_ATTENTION";

/**
 * The card's overall state, from the current data only, in this order: the current workflow at work ("Workflow
 * running"; which stage is the summary's workflowStatusLabel, the one wording of it), the workflow waiting at a gate,
 * a chain agent's plain run going ("Creator is working", no "workflow"; the Analyst is outside the chain), a stage the workflow's
 * timeline shows failed (never an agent's own last run: an old failure, or one a later step moved past, never turns the
 * card red), a stopped workflow, then the person's next step: blocked drafts need attention, posts awaiting approval
 * wait. null while the lists aren't read.
 */
export function overallState(i: { workflow: Workflow | null; lastRun: (key: string) => LastRun; next: NextAction | null }): Overall | null {
  const w = i.workflow;
  if (w && isWorking(w.status)) return { tone: "running", label: "Workflow running" };
  if (w && gateOf(w.status)) return { tone: "waiting", label: FLAG_LABEL.approval };
  const going = CHAIN_STAGES.find((s) => ["QUEUED", "RUNNING"].includes(i.lastRun(s.key)?.status ?? ""));
  if (going) return { tone: "running", label: `${going.label} is working` };
  const failed = failedStage(w);
  if (failed) return { tone: "failed", label: `${failed} failed` };
  if (w && stopped(w.status)) return { tone: "attention", label: FLAG_LABEL.attention };
  if (!i.next) return null;
  switch (i.next.kind) {
    case "blocked":
      return { tone: "attention", label: FLAG_LABEL.attention };
    case "approvals":
      return { tone: "waiting", label: FLAG_LABEL.approval };
    case "create":
      return w?.status === "DONE" ? { tone: "done", label: "All stages completed" } : { tone: "idle", label: "Nothing waiting" };
    default:
      return { tone: "waiting", label: "Waiting for you" };
  }
}

/** The stage the current workflow stopped at with a failure (its timeline's failed step, what Try again restarts), by name. */
export function failedStage(w: Workflow | null): string | null {
  const shown = workflowDisplays(w);
  return CHAIN_STAGES.find((s) => shown?.[s.key] === "failed")?.label ?? null;
}

/**
 * Whether an agent's failed last run is the current state: only when the current workflow's timeline shows its stage
 * failed. Otherwise it is history (an old run, a plain run, one a later step moved past), shown muted.
 */
export const failureIsCurrent = (agentKey: string, w: Workflow | null) => workflowDisplays(w)?.[agentKey as WorkflowStage] === "failed";
