"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ReviewCard } from "@/components/reviews/review-card";
import { ApiError, errorMessage } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageSection } from "@/components/ui/page-section";
import { brandApi, useReloadOnFocus } from "@/lib/data-api";
import { businessApi, type GoogleReply, type GoogleReview, type GoogleReviewsDto } from "@/lib/google-business";

/** A link from Google we show as a link: https only. */
export const safeUrl = (url: string | null | undefined) => (url && url.startsWith("https://") ? url : null);

/** The list shown: page 1 as read last, then the older pages loaded, without a review twice (one may move up meanwhile). */
export function mergeReviews(first: readonly GoogleReview[], older: readonly GoogleReview[]): GoogleReview[] {
  const seen = new Set(first.map((r) => r.id));
  return [...first, ...older.filter((r) => !seen.has(r.id) && (seen.add(r.id), true))];
}

/**
 * Customers > Reviews: the profile's Google reviews, read live (nothing stored), newest first, with Load more. A focus
 * reload reads page 1 again and keeps the older pages loaded. `highlight` (?review=): that review is ringed and focused,
 * or a note says it isn't in the reviews shown.
 */
export function ReviewsBoard({ w, b, canReply, canDraft, canManage, highlight }: { w: string; b: string; canReply: boolean; canDraft: boolean; canManage: boolean; highlight: string | null }) {
  const fetcher = useCallback(() => businessApi.reviews(w, b), [w, b]);
  const { state, reload, poll } = useLoad(fetcher);
  // A quiet read: a failed focus read keeps the list (and any reply being written) on screen instead of the error.
  useReloadOnFocus(poll, state, { failures: true });
  const { zones } = useBrandTimes(brandApi(w, b));
  const [older, setOlder] = useState<{ reviews: GoogleReview[]; cursor: string | null } | null>(null);
  const [more, setMore] = useState<{ busy: boolean; error: string | null; changed: boolean }>({ busy: false, error: null, changed: false });
  /** Replies posted from here, shown until the next read of page 1 brings them. */
  const [posted, setPosted] = useState<Record<string, GoogleReply>>({});
  const page = state.kind === "ready" ? state.data : null;
  useEffect(() => setPosted({}), [page]);

  const focused = useRef(false);
  const list = page?.connected ? mergeReviews(page.reviews, older?.reviews ?? []).map((r) => (posted[r.id] ? { ...r, reply: posted[r.id] } : r)) : [];
  const found = !!highlight && list.some((r) => r.id === highlight);
  useEffect(() => {
    if (!found || focused.current || !highlight) return;
    focused.current = true;
    const el = document.getElementById(`review-${highlight}`);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }, [found, highlight]);

  if (state.kind === "loading") return <ListSkeleton label="Loading reviews" rows={4} rowClass="h-28" />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t see this business&apos;s reviews.</p>;
  if (state.kind === "error") return <LoadError message={state.message} onRetry={reload} problem={{ cause: state.cause, canManage }} />;
  const data = state.data as GoogleReviewsDto;
  if (!data.connected) {
    return (
      <PageSection id="reviews" title="Google reviews">
        <p className="text-sm text-muted-foreground">
          No Google Business Profile is connected.{" "}
          {canManage ? <Link href="/connections" className="font-medium text-foreground underline underline-offset-2">Connect it in Connections</Link> : "Ask someone who manages connections to connect it."}
        </p>
      </PageSection>
    );
  }
  const cursor = older ? older.cursor : (data.nextCursor ?? null);
  const loadMore = async () => {
    if (!cursor) return;
    setMore({ busy: true, error: null, changed: false });
    try {
      const next = await businessApi.reviews(w, b, cursor);
      const got = next.connected ? next.reviews : [];
      setOlder((o) => ({ reviews: [...(o?.reviews ?? []), ...got], cursor: next.connected ? (next.nextCursor ?? null) : null }));
      setMore({ busy: false, error: null, changed: false });
    } catch (e) {
      // 409: Google no longer takes the page's token (the list changed); only a fresh page 1 helps.
      setMore({ busy: false, error: errorMessage(e), changed: e instanceof ApiError && e.status === 409 });
    }
  };
  const fresh = () => {
    setOlder(null);
    setMore({ busy: false, error: null, changed: false });
    reload();
  };

  return (
    <div className="flex flex-col gap-4">
      <ProfileCard w={w} b={b} average={data.average} total={data.total} reviewUrl={data.reviewUrl} />
      <PageSection id="reviews" title="Google reviews" description="Newest first, read from Google each time you open this page.">
        {highlight && !found ? <div className="mb-3"><Notice>The review you followed a link to isn&apos;t in the reviews shown{cursor ? ". Load more to look further back" : ""}.</Notice></div> : null}
        {list.length ? (
          <div className="flex flex-col gap-3">
            {list.map((r) => (
              <ReviewCard key={r.id} w={w} b={b} review={r} zones={zones} canReply={canReply} canDraft={canDraft} highlighted={r.id === highlight} onReplied={(reply) => {
                setPosted((p) => ({ ...p, [r.id]: reply }));
                // Older pages aren't read again on focus: keep the posted reply on them past the next page-1 read.
                setOlder((o) => o && { ...o, reviews: o.reviews.map((x) => (x.id === r.id ? { ...x, reply } : x)) });
              }} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No reviews on Google yet.</p>
        )}
        {more.error ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <span className="text-destructive">{more.error}</span>
            {more.changed ? <Button size="sm" variant="outline" onClick={fresh}>Reload</Button> : null}
          </div>
        ) : null}
        {cursor && !more.changed ? (
          <div className="mt-3">
            <Button variant="outline" size="sm" disabled={more.busy} onClick={() => void loadMore()}>{more.busy ? "Loading…" : "Load more"}</Button>
          </div>
        ) : null}
      </PageSection>
    </div>
  );
}

/**
 * The profile's name and address (GET google, read live) with the rating Google gives for all its reviews and the
 * link customers use to write one. A failed read leaves the rating line alone: the list under it still works.
 */
export function ProfileCard({ w, b, average, total, reviewUrl }: { w: string; b: string; average: number | null; total: number; reviewUrl: string | null }) {
  const fetcher = useCallback(() => businessApi.profile(w, b), [w, b]);
  const { state } = useLoad(fetcher);
  const profile = state.kind === "ready" && state.data.profile.connected ? state.data.profile : null;
  const link = safeUrl(reviewUrl ?? profile?.reviewUrl);
  return (
    <section aria-label="Business Profile" className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-border p-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="text-base font-medium">{profile?.name ?? "Google Business Profile"}</h2>
        {profile?.address ? <p className="text-sm text-muted-foreground">{profile.address}</p> : null}
        {state.kind === "error" ? <p className="text-xs text-muted-foreground">{state.message}</p> : null}
        <p className="text-sm">
          {average !== null ? <><span className="font-medium tabular-nums">{average.toFixed(1)}</span> out of 5 · </> : null}
          {total.toLocaleString()} {total === 1 ? "review" : "reviews"} on Google
        </p>
      </div>
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer" className="text-sm font-medium underline underline-offset-2">
          Link for customers to write a review<span className="sr-only"> (opens Google in a new tab)</span>
        </a>
      ) : profile && !profile.verified ? (
        <p className="text-xs text-muted-foreground">Google gives a review link once the profile is verified.</p>
      ) : null}
    </section>
  );
}
