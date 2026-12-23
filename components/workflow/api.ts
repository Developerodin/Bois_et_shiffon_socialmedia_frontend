"use client";

import { ApiError, request } from "@/components/settings/api";
import { fetchShared, JOB_INTERVALS, putShared, sharedResponse, useJob } from "@/components/workspace/use-job";
import { isWorking } from "@/lib/workflow";
import type { ApprovedIdea, PatchWorkflowRequest, PlanPostEdit, StartWorkflowRequest, WorkflowStage, WorkflowView } from "@/shared";

/**
 * The content-workflows API (server: app/api/v1/.../content-workflows). `base`: the brand's API path. Reads go through
 * the shared per-URL cache, so the card, the wizard and the review dialog share one request per workflow and see an
 * approval's answer at once.
 */
/** A list row: its live status and its posts counted by status (absent from a server before they were listed). */
export type WorkflowListRow = Pick<WorkflowView, "id" | "status" | "source" | "createdAt" | "input" | "unchecked"> & { posts?: WorkflowView["posts"]; /** Absent from servers before the list sent them. */ stages?: WorkflowView["stages"] };

const listUrl = (base: string) => `${base}/content-workflows`;
export const workflowUrl = (base: string, id: string) => `${base}/content-workflows/${encodeURIComponent(id)}`;

// The workflow last started in this page, for the one-time notification offer (push-offer.tsx).
let justStarted: string | null = null;
export const wasJustStarted = (id: string) => id === justStarted;

export async function startWorkflow(base: string, body: StartWorkflowRequest): Promise<WorkflowView> {
  const { workflow } = await request<{ workflow: WorkflowView }>(listUrl(base), { method: "POST", body: JSON.stringify(body) });
  justStarted = workflow.id;
  putShared(workflowUrl(base, workflow.id), { workflow });
  void fetchShared(listUrl(base), true).catch(() => undefined);
  return workflow;
}

async function patch(base: string, id: string, body: PatchWorkflowRequest): Promise<WorkflowView> {
  const { workflow } = await request<{ workflow: WorkflowView }>(workflowUrl(base, id), { method: "PATCH", body: JSON.stringify(body) });
  // The answer has no review (it moved past the gate, or was cancelled): read it again for the card and the dialog.
  await fetchShared(workflowUrl(base, id), true).catch(() => putShared(workflowUrl(base, id), { workflow }));
  void fetchShared(listUrl(base), true).catch(() => undefined);
  return workflow;
}
export const approveIdeas = (base: string, id: string, ideas: ApprovedIdea[]) => patch(base, id, { action: "approve", stage: "ideas", ideas });
export const approveGate = (base: string, id: string, stage: "plan" | "briefs") => patch(base, id, { action: "approve", stage });
export const cancelWorkflow = (base: string, id: string) => patch(base, id, { action: "cancel" });
/** Removes one planned post, or changes its products and/or account, while the plan waits for review (server: editPlannedPost). */
export async function editPlannedPost(base: string, id: string, edit: PlanPostEdit): Promise<WorkflowView> {
  try {
    return await patch(base, id, edit);
  } catch (e) {
    // 409: someone approved or cancelled it meanwhile (or removed the post): read it again so the panel moves on.
    if (e instanceof ApiError && e.status === 409) await fetchShared(workflowUrl(base, id), true).catch(() => undefined);
    throw e;
  }
}
/** Restarts a failed stage, chain on (server: retryStage); Scout, the Planner and a carried-on Brief writer are charged again. */
export const retryWorkflow = (base: string, id: string, stage: WorkflowStage) => patch(base, id, { action: "retry", stage });

// Module-level: useJob restarts its polling when these change.
const pickWorkflow = (d: { workflow: WorkflowView }) => d.workflow;
const settled = (w: WorkflowView) => !isWorking(w.status);
const pickList = (d: { workflows: WorkflowListRow[] }) => d.workflows;
const once = () => true;
const GONE = [403, 404] as const;

/** One workflow, polled while an agent works on it (Scout, the Planner, the chain); read once at a gate or when done. */
export function useWorkflow(base: string, id: string | null, off = false) {
  return useJob(id ? workflowUrl(base, id) : `${listUrl(base)}/none`, { pick: pickWorkflow as (d: never) => WorkflowView, done: settled, intervals: JOB_INTERVALS.always, stopOn: GONE, off: off || !id });
}

/**
 * The brand's latest workflows, newest first (the server sends 20 at most: listWorkflows), read once on the shared
 * cache: the card's current workflow and the past workflows list share one request. undefined while loading.
 */
export function useWorkflowList(base: string, off = false): WorkflowListRow[] | undefined {
  return useJob(listUrl(base), { pick: pickList as (d: never) => WorkflowListRow[], done: once, intervals: JOB_INTERVALS.always, stopOn: GONE, off }).data ?? undefined;
}
/** Reads the list again (the past workflows list, on opening: statuses move as the agents work). */
export const reloadWorkflowList = (base: string) => fetchShared(listUrl(base), true);

/** How far back the card looks for "the current workflow". */
const RECENT_MS = 30 * 86_400_000;

/**
 * The brand's current workflow for the card: of those started in the last 30 days and not cancelled, the latest one
 * waiting at a review, else the latest (the list's status, as of the list's read; its own read stays current). null when there
 * is none; undefined while loading. ponytail: one workflow on the card; a second one waiting at a review shows once
 * the first is approved or cancelled. A list of open workflows is the upgrade (Phase 7).
 */
export function useCurrentWorkflowId(base: string, off = false): string | null | undefined {
  const list = useWorkflowList(base, off);
  return list && currentId(list);
}
function currentId(list: WorkflowListRow[]): string | null {
  const now = Date.now();
  const recent = list.filter((w) => w.status !== "CANCELLED" && now - new Date(w.createdAt).getTime() < RECENT_MS);
  // One waiting for a person first, so a second workflow started meanwhile never hides its review.
  return (recent.find((w) => w.status.startsWith("REVIEW_")) ?? recent[0])?.id ?? null;
}

/**
 * Reads the current workflow as soon as the list names it, for a page whose card mounts later: the card joins the
 * request or finds its answer. What is already held isn't asked for again; a failure is left to the card's own read.
 * `read`: fetchAhead when the page itself isn't open yet.
 */
export async function preloadCurrentWorkflow(base: string, read: (url: string) => Promise<unknown> = fetchShared): Promise<void> {
  try {
    const id = currentId(pickList((sharedResponse(listUrl(base)) ?? (await read(listUrl(base)))) as { workflows: WorkflowListRow[] }));
    if (id && sharedResponse(workflowUrl(base, id)) === undefined) await read(workflowUrl(base, id));
  } catch {
    // the card asks again
  }
}
