import type { Tone } from "@/lib/status";

/** What the drawer's header reads from the post view (GET content/{id}, the release read). */
export type ReleaseSummary = {
  latestVersion: number | null;
  approvalValid: boolean;
  decisions: { verdict: "APPROVED" | "CHANGES_REQUESTED" | "REJECTED"; version: number | null; by?: string; at?: string; current?: boolean }[];
  goesOut?: { channel: string; account: string | null };
  /** Older servers omit it. */
  readiness?: Readiness;
};

/**
 * The approval pill: "Approved v2" only while that approval still holds (approvalValid). A newer draft than the last
 * approved one says so ("v3 needs approval (v2 was approved)"), because v2 can no longer publish once v3 exists.
 * Null where approval isn't the question yet (no draft, still drafting with nothing approved) or is over (published).
 */
export function approvalPill(status: string, r: ReleaseSummary | undefined): { text: string; tone: Tone } | null {
  if (!r || r.latestVersion === null || status === "PUBLISHED") return null;
  const v = r.latestVersion;
  if (r.approvalValid) return { text: `Approved v${v}`, tone: "good" };
  // Decisions come newest first; the last approval of an earlier draft.
  const earlier = r.decisions.find((d) => d.verdict === "APPROVED" && d.version !== null && d.version < v)?.version;
  if (earlier) return { text: `v${v} needs approval (v${earlier} was approved)`, tone: "warn" };
  if (status === "AWAITING_APPROVAL") return { text: `Awaiting approval v${v}`, tone: "info" };
  if (["SCHEDULED", "REVIEWED", "CANCELLED", "PLANNED", "BRIEF_READY"].includes(status)) return null;
  return { text: "Not approved", tone: "muted" };
}

/** The header's "where": the account approval sends it to, when this person may see it (null otherwise: not shown). */
export const goesOutAccount = (r: ReleaseSummary | undefined) => r?.goesOut?.account ?? null;

/** The server's publishing readiness (releaseState): every reason it can't go out now, as scheduling words them. */
export type ReadinessAction = "addPicture" | "removePicture" | "connect" | "chooseVideo" | "shorten" | "approve" | null;
export type Readiness = { ready: boolean; blockers: { code: string; message: string; action: ReadinessAction }[] };

/**
 * The publishing pill, beside the approval one: "Ready to publish", or "Publishing blocked" when something other than
 * approval stops it (approval has its own pill). None once scheduled or published (the status says so), or from an
 * older server that sends no readiness.
 */
export function readinessPill(status: string, r: Readiness | undefined): { text: string; tone: Tone } | null {
  if (!r || status === "SCHEDULED" || status === "PUBLISHED") return null;
  if (r.ready) return { text: "Ready to publish", tone: "good" };
  return r.blockers.some((b) => b.code !== "approval") ? { text: "Publishing blocked", tone: "bad" } : null;
}
