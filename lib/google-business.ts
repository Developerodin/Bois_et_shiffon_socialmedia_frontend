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
  reply: (w: string, b: string, reviewId: string, comment: string) =>
    request<{ reply: GoogleReply }>(`${brandApi(w, b)}/google/reviews/${encodeURIComponent(reviewId)}/reply`, json("PUT", { comment })),
  /** The AI suggestion only (content.create); nothing is sent to Google. */
  draft: (w: string, b: string, review: Pick<GoogleReview, "comment" | "rating" | "author">) => {
    // Cut to the draft route's limits (6,000 and 200 characters) so a long review still gets a draft. The AI gets the
    // reviewer's first name only (plan §10).
    const first = review.author?.trim().split(/\s+/)[0].slice(0, 200);
    return request<{ draft: string }>(`${brandApi(w, b)}/customers/draft`, json("POST", { kind: "review", text: review.comment.slice(0, 6000), ...(review.rating ? { rating: review.rating } : {}), ...(first ? { author: first } : {}) }));
  },
};
