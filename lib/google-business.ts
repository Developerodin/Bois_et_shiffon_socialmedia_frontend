// Google Business Profile: the web's copy of the server's answers (Business Profile tab, /reviews) and the calls that
// read them. ponytail: these types mirror the server's R1b contract (plan 2026-12-22 §7, §9; 12-14 "Shared types")
// until `sync:shared` brings BusinessSummaryDto and the reviews DTO into @/shared; then import them from there and
// delete the copies here. Nothing else in the web declares these shapes.

import { request } from "@/components/settings/api";
import { brandApi, rangeQuery, type DateRange } from "@/lib/data-api";

/** A location's 5 numbers (Views add Google's desktop and mobile series). */
export type BusinessMetrics = { calls: number; directions: number; websiteClicks: number; searchViews: number; mapsViews: number };

/**
 * GET google/business/summary?from&to (analytics.read; 404 while the server's sync switch is off). The range comes back
 * clamped to `earliest`..yesterday in the brand's zone; a day Google didn't return is a gap. Review counts only.
 */
export type BusinessSummaryDto =
  | { hasLocation: false }
  | {
      hasLocation: true;
      /** The connection's location name: integrations.manage only. */
      locationName?: string | null;
      range: DateRange;
      previousRange: DateRange;
      totals: BusinessMetrics;
      previous: BusinessMetrics;
      days: (BusinessMetrics & { day: string })[];
      /** The first day Google returned in `range`. */
      dataFrom: string | null;
      /** The previous period is fully inside what Google keeps, and Google returned its first day. */
      previousCovered: boolean;
      /** The oldest day Google is asked for. */
      earliest: string;
      /** New reviews per brand-local day, last 28 days. copySyncedAt null: still counting. */
      newReviews: { days: { day: string; count: number }[]; total: number; zone: string; copySyncedAt: string | null };
    };

/** Google's moderation of a reply (v4 `reviewReplyState`). */
export type ReplyState = "PENDING" | "APPROVED" | "REJECTED";

export type GoogleReply = {
  comment: string;
  updatedAt: string;
  /** Google's reviewReplyState; null when Google sends none. */
  state?: ReplyState | null;
  /** Google's policyViolation, only when REJECTED (e.g. "REPETITIVE"); Google adds new values. */
  policyViolation?: string | null;
};

export type GoogleReview = {
  id: string;
  /** Null for an anonymous reviewer. */
  author: string | null;
  rating: number | null;
  /** The reviewer's own words (Google's translation dropped by the server). Plain text. */
  comment: string;
  createdAt: string;
  reply: GoogleReply | null;
};

/**
 * GET google/reviews (inbox.read; live, never stored): page 1, with Google's totals and the profile card's name and
 * address. `nextCursor` is sent only while the server's sync switch is on (null: no more).
 */
export type GoogleReviewsDto =
  | { connected: false; reviews: [] }
  | {
      connected: true;
      average: number | null;
      total: number;
      reviewUrl: string | null;
      name: string;
      address: string | null;
      verified: boolean;
      reviews: GoogleReview[];
      nextCursor?: string | null;
    };

/**
 * GET google/reviews?cursor=: a later page. It has no totals or profile details (page 1's stay). A page whose token
 * Google no longer takes is a 409 ("Reload to see the newest reviews").
 */
export type GoogleReviewsPageDto = { connected: false; reviews: [] } | { connected: true; reviews: GoogleReview[]; nextCursor?: string | null };

/** Google's reply limit: 4,096 bytes of UTF-8 (the server checks it again, and 4,000 characters). */
export const REPLY_MAX_BYTES = 4096;
export const REPLY_MAX_CHARS = 4000;
export const replyBytes = (text: string) => new TextEncoder().encode(text.trim()).length;

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const businessApi = {
  summary: (w: string, b: string, r: DateRange) => request<BusinessSummaryDto>(`${brandApi(w, b)}/google/business/summary?${rangeQuery(r.from, r.to)}`),
  reviews: (w: string, b: string) => request<GoogleReviewsDto>(`${brandApi(w, b)}/google/reviews`),
  moreReviews: (w: string, b: string, cursor: string) => request<GoogleReviewsPageDto>(`${brandApi(w, b)}/google/reviews?cursor=${encodeURIComponent(cursor)}`),
  /** 200 `{ reply }`; 202 `{ reply: null, pending }`: sent, Google didn't confirm yet (the server checks it later). */
  reply: (w: string, b: string, reviewId: string, comment: string) =>
    request<{ reply: GoogleReply } | { reply: null; pending: true; detail?: string }>(`${brandApi(w, b)}/google/reviews/${encodeURIComponent(reviewId)}/reply`, json("PUT", { comment })),
  /** The AI suggestion only (content.create); nothing is sent to Google. */
  draft: (w: string, b: string, review: Pick<GoogleReview, "comment" | "rating" | "author">) => {
    // Cut to the draft route's limits (6,000 and 200 characters) so a long review still gets a draft. The AI gets the
    // reviewer's first name only (plan §10).
    const first = review.author?.trim().split(/\s+/)[0].slice(0, 200);
    return request<{ draft: string }>(`${brandApi(w, b)}/customers/draft`, json("POST", { kind: "review", text: review.comment.slice(0, 6000), ...(review.rating ? { rating: review.rating } : {}), ...(first ? { author: first } : {}) }));
  },
};

// Review replies (R5): the web's copy of the server's queue and settings answers (server/google/review-reply-queue.ts,
// review-reply-settings.ts on gbp-r4b / main 0dc2a997). ponytail: the server keeps these DTOs outside shared/; move
// them to @/shared with the others above when it does.

export type ReplyRowStatus = "DRAFTING" | "DRAFTED" | "APPROVED" | "POSTING" | "UNKNOWN" | "POSTED" | "FAILED" | "SKIPPED";
export type ReplyGroup = "queue" | "sent" | "problems";

/** One reply row. `attempt` goes back with every action: a row that moved on since answers 409. */
export type ReplyRow = {
  id: string;
  reviewId: string;
  rating: number | null;
  language: string | null;
  /** Our reply text (the AI's draft or a person's edit). Plain text. Null: no draft (AI failed, skipped). */
  draft: string | null;
  status: ReplyRowStatus;
  /** Fixed words: ai, gone, answered, edited, refused, reconnect, busy, unknown, not_started, rejected[:WORD], person, final_check:CODE. */
  reason: string | null;
  /** AUTO (the app posts after the hold), APPROVAL (a person approves), MANUAL (the reply box). */
  mode: string;
  attempt: number;
  dueAt: string | null;
  postedAt: string | null;
  /** Google's moderation after posting. */
  googleState: ReplyState | null;
  /** POSTING or UNKNOWN for over 15 minutes: a person may approve again or skip. */
  stuck: boolean;
  createdAt: string;
  /** The review live from Google (its newest 50); null when it isn't there or Google didn't answer. */
  review: Pick<GoogleReview, "author" | "rating" | "comment" | "createdAt" | "reply"> | null;
};

/** GET review-replies?status= (inbox.read). `liveRead` false: Google didn't answer, so no review texts this time. */
export type ReplyListDto = { replies: ReplyRow[]; liveRead: boolean };

export type ReplyMode = "OFF" | "APPROVAL" | "AUTO";

export type ReplySettings = {
  mode: ReplyMode;
  /** What the app does now: AUTO without valid consent runs as APPROVAL ("consent needed again"). */
  effectiveMode: ReplyMode;
  /** Only 4 and 5 may post automatically. */
  autoStars: number[];
  ratingOnly: boolean;
  signature: string | null;
  holdMinutes: number;
  dailyCap: number;
  since: string | null;
  /** Sent back with every change; 0 before the first save. */
  version: number;
  consent: { valid: boolean; at: string | null; version: number | null; by: { id: string; name: string | null } | null };
  /** The text consent is given to, from the server in the brand's language (French or English). */
  consentText: { version: number; text: string; language: "en" | "fr"; approved: boolean };
};

/** PUT review-replies/settings (workspace.manage): only the fields that changed, plus `version`. */
export type ReplySettingsChange = Partial<Pick<ReplySettings, "mode" | "autoStars" | "ratingOnly" | "signature" | "holdMinutes" | "dailyCap">> & {
  version: number;
  consent?: boolean;
  consentVersion?: number;
};

/** The server's limits for the settings (its Zod schema). */
export const SETTINGS_LIMITS = { signature: 80, hold: [0, 1440], cap: [1, 50] } as const;

const replies = (w: string, b: string) => `${brandApi(w, b)}/google/review-replies`;

export const replyApi = {
  list: (w: string, b: string, group: ReplyGroup) => request<ReplyListDto>(`${replies(w, b)}?status=${group}`),
  edit: (w: string, b: string, id: string, draft: string, attempt: number) => request<void>(`${replies(w, b)}/${encodeURIComponent(id)}`, json("PATCH", { draft, attempt })),
  approve: (w: string, b: string, id: string, attempt: number) => request<void>(`${replies(w, b)}/${encodeURIComponent(id)}/approve`, json("POST", { attempt })),
  skip: (w: string, b: string, id: string, attempt: number) => request<void>(`${replies(w, b)}/${encodeURIComponent(id)}/skip`, json("POST", { attempt })),
  settings: (w: string, b: string) => request<{ settings: ReplySettings }>(`${replies(w, b)}/settings`),
  saveSettings: (w: string, b: string, change: ReplySettingsChange) => request<{ settings: ReplySettings }>(`${replies(w, b)}/settings`, json("PUT", change)),
};
