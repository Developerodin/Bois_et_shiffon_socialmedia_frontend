import { TYPE_NAME } from "@/lib/post-card";
import { STAGE_NAME } from "@/lib/workflow-progress";

/** One time a person made an older version the main one again (newest first in the server's lists). */
export type MainVersion = { by: string; version: number; from: number; replaced: number; at: string; approvalKept: boolean };
/** "Asha made v1 the main version (as v4)", as the history and the timeline say it. */
export const mainVersionText = (m: MainVersion) => `${m.by} made v${m.from} the main version (as v${m.version})`;

/** One time a person changed a post's type (Instagram: post, carousel, reel; Facebook: post, reel), saved as `version` (newest first). */
export type TypeChange = { by: string; version: number; from: string; to: string; at: string };
/** "Asha changed it from a post to a carousel (v4)", as the history and the timeline say it. */
export const typeChangeText = (t: TypeChange) => `${t.by} changed it from a ${(TYPE_NAME[t.from] ?? t.from).toLowerCase()} to a ${(TYPE_NAME[t.to] ?? t.to).toLowerCase()} (v${t.version})`;

/** A post's timeline as the server sends it (GET .../content/[id]/timeline, server/content/timeline.ts). */
export type PostTimeline = {
  itemId: string;
  status: string;
  workflowId: string | null;
  stages: { key: string; reached: boolean; at: string | null }[];
  /** The agents' runs on the post, oldest first; null without agents.read. */
  agents: { runId: string; agentKey: string; status: string; firstAt: string; lastAt: string; level: string; message: string }[] | null;
  /** The older versions made the main one again, newest first; older servers omit it. */
  mainVersions?: MainVersion[];
  /** The post's type changes, newest first; older servers omit it. */
  typeChanges?: TypeChange[];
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

/** The next step of a draft the agents left to a person: blocked, or out of automatic rewrites (Needs attention). */
export const NEEDS_PERSON = "Needs a person";

/**
 * The steps to list: every step reached (an idea-less post has no Idea), then the next one as "next" unless the post
 * was cancelled or rejected, or has gone out. `at`: null when no row dates the step (shown undated). `needsPerson`: the
 * draft is blocked and waits for a person (a BLOCKED post, or a Needs-attention draft), so the next step says so
 * instead of naming the stage it can't reach on its own.
 */
export function timelineSteps(t: Pick<PostTimeline, "status" | "stages">, needsPerson = false): { key: string; label: string; at: string | null; next: boolean }[] {
  const reached = t.stages.filter((s) => s.reached).map((s) => ({ key: s.key, label: TIMELINE_STEP_LABEL[s.key] ?? s.key, at: s.at, next: false }));
  // A draft a person wrote can wait for approval unchecked: a step it already went past is never its next one.
  const past = t.stages.some((s) => s.reached && s.key === "awaiting");
  const upcoming = ENDED.includes(t.status) ? undefined : t.stages.find((s) => !s.reached && s.key !== "idea" && !(past && s.key === "checked"));
  if (!upcoming) return reached;
  return [...reached, { key: upcoming.key, label: needsPerson ? NEEDS_PERSON : (TIMELINE_STEP_LABEL[upcoming.key] ?? upcoming.key), at: null, next: true }];
}

/** An agent run's row: the agent's name and its run's state in words. */
export function agentRunLine(a: { agentKey: string; status: string }): { name: string; state: string } {
  return { name: STAGE_NAME[a.agentKey as keyof typeof STAGE_NAME] ?? a.agentKey.charAt(0).toUpperCase() + a.agentKey.slice(1), state: RUN_LABEL[a.status] ?? a.status };
}
