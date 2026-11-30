import type { StageDisplay } from "@/lib/workflow-progress";
import type { WorkflowStage } from "@/shared";

/**
 * The pipeline's motion in the running workflow dialog (components/workflow/workflow-progress.tsx), from the timeline
 * only (stageTimeline): which stages just changed between two polls, what each connector shows, and whether anything
 * should move at all. Nothing is guessed ahead of the data: a connector flows only into a stage the timeline shows
 * running.
 */

export type Line = readonly { stage: WorkflowStage; display: StageDisplay }[];

export type Transitions = {
  /** Just turned done: its check draws in, it lifts once. */
  finished: WorkflowStage[];
  /** Just turned running (also a retry): its emphasis fades in. */
  started: WorkflowStage[];
  /** Just reached a gate, waiting for you. */
  waiting: WorkflowStage[];
  /** Just failed or stopped for your attention. */
  stopped: WorkflowStage[];
};

const STOPPED: readonly StageDisplay[] = ["failed", "attention"];

/** What changed from the previous timeline to this one. No previous timeline (first render): nothing, so opening the
 * dialog on a half-run workflow doesn't replay its history. */
export function transitions(prev: Line | null, next: Line): Transitions {
  const out: Transitions = { finished: [], started: [], waiting: [], stopped: [] };
  if (!prev) return out;
  const before = new Map(prev.map((s) => [s.stage, s.display]));
  for (const { stage, display } of next) {
    const was = before.get(stage);
    if (was === undefined || was === display) continue;
    if (display === "done") out.finished.push(stage);
    else if (display === "running") out.started.push(stage);
    else if (display === "waiting") out.waiting.push(stage);
    else if (STOPPED.includes(display) && !STOPPED.includes(was)) out.stopped.push(stage);
  }
  return out;
}

/** Done or skipped: the line has moved past it. */
const passed = (d: StageDisplay) => d === "done" || d === "skipped";

/**
 * The connector into each stage after the first. Filled: every stage before it is done (or skipped), so the run has
 * reached this stage. Flowing: the stage it leads into is running; a small light travels along it.
 */
export function connectors(line: Line): { into: WorkflowStage; filled: boolean; flowing: boolean }[] {
  return line.slice(1).map(({ stage, display }, i) => ({
    into: stage,
    filled: line.slice(0, i + 1).every((s) => passed(s.display)) && line.slice(0, i + 1).some((s) => s.display === "done"),
    flowing: display === "running",
  }));
}

/** Anything loops only while a stage runs; at a gate, done, failed or stopped everything is still. */
export const isMoving = (line: Line) => line.some((s) => s.display === "running");
