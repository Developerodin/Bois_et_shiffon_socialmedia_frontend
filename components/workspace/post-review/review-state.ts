import type { Tone } from "@/lib/status";

/** What the drawer's header reads from the post view (GET content/{id}, the release read). */
export type ReleaseSummary = {
  latestVersion: number | null;
  approvalValid: boolean;
  decisions: { verdict: "APPROVED" | "CHANGES_REQUESTED" | "REJECTED"; version: number | null }[];
  goesOut?: { channel: string; account: string | null };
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
