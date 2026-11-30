import { gateOf, isWorking } from "@/lib/workflow";
import { stageTimeline, workflowProgress } from "@/lib/workflow-progress";
import type { WorkflowStage, WorkflowView } from "@/shared";

/**
 * The running workflow dialog's AI core (components/workflow/agent-core.tsx): which agent it shows and in what state,
 * from the live view only. Only "running" moves; every other state is still.
 */
export type CoreState = "running" | "waiting" | "done" | "attention" | "failed" | "cancelled" | "idle";

/** The small SVG motif each agent adds to the shared core (one component, five variants). */
export const CORE_MOTIF: Record<WorkflowStage, "sparkles" | "nodes" | "lines" | "blocks" | "scan"> = {
  scout: "sparkles",
  planner: "nodes",
  brief: "lines",
  creator: "blocks",
  quality: "scan",
};

/**
 * The agent the core shows: the current stage (at work, waiting, stopped); else, done or cancelled, the last stage the
 * workflow ran; else its first stage. At a gate the current stage is the one waiting for approval: its icon, still.
 */
export function agentCore(w: WorkflowView): { agent: WorkflowStage; state: CoreState } {
  const line = stageTimeline(w).filter((s) => s.display !== "skipped");
  const { current } = workflowProgress(w);
  const ran = line.filter((s) => s.display === "done" || w.stages.find((x) => x.stage === s.stage && x.state !== "idle"));
  const agent = current ?? ran[ran.length - 1]?.stage ?? line[0]?.stage ?? "scout";
  const display = line.find((s) => s.stage === current)?.display;
  let state: CoreState;
  if (w.status === "CANCELLED") state = "cancelled";
  else if (w.status === "DONE") state = "done";
  else if (gateOf(w.status)) state = "waiting";
  else if (display === "failed" || w.status === "FAILED") state = "failed";
  else if (display === "attention" || w.status === "NEEDS_ATTENTION") state = "attention";
  // At work with a stage running. Working with none running yet (between two runs) stays still rather than guess.
  else if (isWorking(w.status) && display === "running") state = "running";
  else state = "idle";
  return { agent, state };
}
