import type { Tone } from "@/lib/status";
import { draftPictureCount } from "@/components/workspace/release";
import { CHANNEL_IMAGES } from "@/shared";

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
  // LinkedIn and X have no publishing API: posted by hand, which isn't a fault.
  if (r.blockers.some((b) => b.code === "manual")) return { text: "Post by hand", tone: "muted" };
  return r.blockers.some((b) => b.code !== "approval") ? { text: "Publishing blocked", tone: "bad" } : null;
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
