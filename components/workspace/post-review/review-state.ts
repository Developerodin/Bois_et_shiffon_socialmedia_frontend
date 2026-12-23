import type { Tone } from "@/lib/status";
import { draftPictureCount, type CopyFor } from "@/components/workspace/release";
import { CHANNEL_IMAGES } from "@/shared";

/** What the drawer's header reads from the post view (GET content/{id}, the release read). */
export type ReleaseSummary = {
  latestVersion: number | null;
  approvalValid: boolean;
  decisions: { verdict: "APPROVED" | "CHANGES_REQUESTED" | "REJECTED"; version: number | null; by?: string; at?: string; current?: boolean; /** The version this approval was given on, when it was carried to a copy of it. */ carriedFrom?: number | null }[];
  /** An agent's draft that failed its check waits for a decision (null: no such decision). Older servers omit it. */
  approvalBlockers?: readonly unknown[] | null;
  goesOut?: { channel: string; account: string | null };
  copyFor?: CopyFor;
  /** Older servers omit it. */
  readiness?: Readiness;
  /** The posts made together with it on other channels; older servers omit it. */
  alsoOn?: AlsoOnPost[];
};
export type AlsoOnPost = { id: string; channel: string; status: string; scheduledFor: string | null };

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

/**
 * An older version's approval that only a newer version stands in the way of: on hold, or null when the latest is a copy
 * of it that kept that approval (`keptFrom`). The history (approvalMark) and the Post Preview (versionLabel) share it.
 */
export const holdMark = (version: number, latest: number, keptFrom: number | null | undefined): string | null => (version === keptFrom ? null : `On hold: v${latest} is newer`);

type Approvals = Pick<ReleaseSummary, "latestVersion" | "decisions">;
/**
 * What the history says beside an approval that doesn't hold: "On hold: v3 is newer" when only a newer version stands
 * in its way, "no longer valid" for any other reason (that version was sent back or rejected later). Null for one that
 * holds, also through a copy of its version (carriedFrom). Decisions come newest first.
 */
export function approvalMark(d: Approvals["decisions"][number], r: Approvals): string | null {
  if (d.verdict !== "APPROVED" || d.current) return null;
  const v = d.version;
  if (v === null || r.latestVersion === null || v >= r.latestVersion) return "no longer valid";
  const hold = holdMark(v, r.latestVersion, r.decisions.find((x) => x.current)?.carriedFrom);
  if (!hold) return null;
  const later = r.decisions.slice(0, r.decisions.indexOf(d)).some((x) => x.version === v && x.verdict !== "APPROVED");
  return later ? "no longer valid" : hold;
}

/** The approval section has a decision for this person: a draft waiting for approval, or an agent's that failed its check. */
export const decisionWaits = (status: string, r: ReleaseSummary | undefined, canApprove: boolean): boolean =>
  canApprove && (status === "AWAITING_APPROVAL" || (status === "DRAFT_REVIEW" && !!r?.approvalBlockers));

/**
 * The header's "where": the account approval sends it to, when this person may see it (null otherwise: not shown). One
 * of several accounts' copies that nothing publishes on its own says which it is, until someone schedules it anyway.
 */
export const goesOutAccount = (r: ReleaseSummary | undefined, status = ""): string | null => {
  const copy = r?.copyFor;
  if (r?.goesOut?.account || !copy || ["SCHEDULED", "PUBLISHING", "PUBLISHED"].includes(status)) return r?.goesOut?.account ?? null;
  return copy.draftOnly ? "Draft only" : copy.account && `${copy.account} (needs reconnecting)`;
};

/** The server's publishing readiness (releaseState): every reason it can't go out now, as scheduling words them. */
export type ReadinessAction = "addPicture" | "removePicture" | "connect" | "chooseVideo" | "shorten" | "approve" | null;
export type Readiness = { ready: boolean; blockers: { code: string; message: string; action: ReadinessAction }[] };

/**
 * The publishing pill, beside the approval one: "Ready to publish", or "Publishing blocked" when something other than
 * approval stops it (approval has its own pill). None once scheduled or published (the status says so), or from an
 * older server that sends no readiness.
 */
export function readinessPill(status: string, r: Readiness | undefined, copyFor?: CopyFor): { text: string; tone: Tone } | null {
  if (!r || status === "SCHEDULED" || status === "PUBLISHED") return null;
  if (r.ready) return { text: "Ready to publish", tone: "good" };
  // LinkedIn and X without an account: posted by hand, which isn't a fault.
  if (r.blockers.some((b) => b.code === "manual")) return { text: "Post by hand", tone: "muted" };
  const stops = r.blockers.filter((b) => b.code !== "approval");
  // Nothing is wrong with the post: the publish form asks which account. Not for one of several accounts' copies, whose
  // own account needs reconnecting (choosing another would post it there twice) or which is draft only.
  if (stops.length && stops.every((b) => b.code === "account") && (!copyFor || copyFor.ready)) return { text: "Account to choose", tone: "warn" };
  if (copyFor?.draftOnly && stops.every((b) => b.code === "account")) return null;
  return stops.length ? { text: "Publishing blocked", tone: "bad" } : null;
}

/**
 * The draft's pictures for the preview, in the order of its keys: each key with its signed link, or null where it
 * couldn't be shown. The server signs only this brand's keys, so when the lists differ in length the pairs can't be
 * trusted and every picture shows as not shown (never a link beside the wrong picture).
 */
export function previewPictures(keys: readonly string[] | undefined, urls: readonly string[] | undefined): { key: string; url: string | null }[] {
  const k = keys ?? [];
  const u = urls ?? [];
  return k.map((key, n) => ({ key, url: k.length === u.length ? (u[n] ?? null) : null }));
}

/** A carousel's slide notes paired with its pictures by position (nothing in the data links them), and the notes left over. */
export function slideNotes(slides: readonly string[], pictures: number): { paired: (string | null)[]; extra: { n: number; text: string }[] } {
  return {
    paired: Array.from({ length: pictures }, (_, n) => slides[n]?.trim() || null),
    extra: slides.slice(pictures).flatMap((text, i) => (text.trim() ? [{ n: pictures + i + 1, text }] : [])),
  };
}

/** A picture's chips: the cover, a PNG Instagram won't post, one past the channel's limit. */
export function pictureChips(key: string, index: number, total: number, provider: string | null, maxImages: number): string[] {
  return [
    ...(index === 0 && total > 1 ? ["Cover"] : []),
    ...(provider === "INSTAGRAM" && !/\.jpe?g$/i.test(key) ? ["PNG: Instagram won't post it"] : []),
    ...(index >= maxImages ? [`Over the ${maxImages}-picture limit`] : []),
  ];
}

/**
 * A post's usable picture count against its channel's minimum, for list rows that have no post view ("1 / 2
 * pictures"): only when it is short of that minimum; null otherwise (the row's own "3 pictures", postCardLine, says how
 * many it has). Counted from the draft's keys (draftPictureCount), usable ones only (Instagram: JPEG).
 */
export function pictureState(channel: string, provider: string | null, keys: readonly string[] | undefined): string | null {
  const [min] = (CHANNEL_IMAGES as Record<string, readonly [number, number]>)[channel] ?? [0, 0];
  if (!min) return null;
  const { usable } = draftPictureCount(provider, keys ?? []);
  return usable < min ? `${usable} / ${min} picture${min === 1 ? "" : "s"}` : null;
}
