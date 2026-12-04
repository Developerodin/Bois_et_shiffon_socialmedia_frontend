import { STAGE_NAME } from "@/lib/workflow-progress";

/** A post's timeline as the server sends it (GET .../content/[id]/timeline, server/content/timeline.ts). */
export type PostTimeline = {
  itemId: string;
  status: string;
  workflowId: string | null;
  stages: { key: string; reached: boolean; at: string | null }[];
  /** The agents' runs on the post, oldest first; null without agents.read. */
  agents: { runId: string; agentKey: string; status: string; firstAt: string; lastAt: string; level: string; message: string }[] | null;
};

export const TIMELINE_STEP_LABEL: Record<string, string> = {
  idea: "Idea",
  planned: "Planned",
  brief: "Brief ready",
  draft: "Draft written",
  checked: "Quality checked",
  awaiting: "Awaiting approval",
  approved: "Approved",
  scheduled: "Scheduled",
  manual: "Ready to post by hand",
  published: "Published",
};

const RUN_LABEL: Record<string, string> = { QUEUED: "Queued", RUNNING: "Running", SUCCEEDED: "Done", FAILED: "Failed" };
/**
 * Statuses with no next step to show: stopped (cancelled, rejected) or gone out. A post posted by hand ("I posted it") is
 * published with Scheduled never reached, which must not read as "Next: Scheduled".
 */
const ENDED = ["CANCELLED", "REJECTED", "PUBLISHED", "REVIEWED"];

/**
 * The steps to list: every step reached (an idea-less post has no Idea), then the next one as "next" unless the post
 * was cancelled or rejected, or has gone out. `at`: null when no row dates the step (shown undated).
 */
export function timelineSteps(t: Pick<PostTimeline, "status" | "stages">): { key: string; label: string; at: string | null; next: boolean }[] {
  const reached = t.stages.filter((s) => s.reached).map((s) => ({ key: s.key, label: TIMELINE_STEP_LABEL[s.key] ?? s.key, at: s.at, next: false }));
  const upcoming = ENDED.includes(t.status) ? undefined : t.stages.find((s) => !s.reached && s.key !== "idea");
  return upcoming ? [...reached, { key: upcoming.key, label: TIMELINE_STEP_LABEL[upcoming.key] ?? upcoming.key, at: null, next: true }] : reached;
}

/** An agent run's row: the agent's name and its run's state in words. */
export function agentRunLine(a: { agentKey: string; status: string }): { name: string; state: string } {
  return { name: STAGE_NAME[a.agentKey as keyof typeof STAGE_NAME] ?? a.agentKey.charAt(0).toUpperCase() + a.agentKey.slice(1), state: RUN_LABEL[a.status] ?? a.status };
}
