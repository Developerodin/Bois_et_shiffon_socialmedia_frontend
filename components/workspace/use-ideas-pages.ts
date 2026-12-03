"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { request } from "@/components/settings/api";
import { fetchShared, JOB_INTERVALS, sharedResponse, useJob } from "@/components/workspace/use-job";
import { DEFAULT_IDEAS_FILTER, PLAN_IDEAS_PATHS, ideasFacetsUrl, ideasPageUrl, mergeIdeaPages, readIdeasFilter, subscribeIdeasFilter, tailAction, writeIdeasFilter, type IdeasFilter, type TailKey } from "@/lib/ideas-filter";

/** GET opportunities' paged answer (server/content/opportunity-list.ts). */
export type IdeaFacets = { platforms: { key: string; count: number }[]; unassigned: number; shortlisted: number; shortlistedFree?: number; ideas: number };
export type IdeasPage<T> = { opportunities: T[]; nextCursor: string | null; total?: number; facets?: IdeaFacets };

/** The brand's Ideas filter (lib/ideas-filter.ts) and its setter; the default during a server render. */
export function useIdeasFilter(base: string): [IdeasFilter, (f: IdeasFilter) => void] {
  const filter = useSyncExternalStore(subscribeIdeasFilter, () => readIdeasFilter(base), () => DEFAULT_IDEAS_FILTER);
  const set = useCallback((f: IdeasFilter) => writeIdeasFilter(base, f), [base]);
  return [filter, set];
}

const pickPage = (d: never) => d as IdeasPage<never>;
const pickFacets = (d: never) => (d as IdeasPage<never>).facets ?? null;
const pickScoutRun = (d: never) => (d as { agents?: { key: string; lastRun: { finishedAt: string | null } | null }[] }).agents?.find((a) => a.key === "scout")?.lastRun?.finishedAt ?? null;
const once = () => true;
/** `staleOf`: the page 1 answer showing when a change made the pages stale; they are fetched again on a newer one. */
type Tail<T> = TailKey & { url: string; pages: IdeasPage<T>[]; staleOf?: unknown };

/**
 * The Ideas panel's list.
 * - Page 1 is polled on the shared cache every 6 s, without the facet counts (facets=0).
 * - The counts are read once per status (ideasFacetsUrl), and again when page 1's total moves, after a change made
 *   here (refresh) and after a Scout run.
 * - Load more pages are fetched on demand. They are fetched again (tailAction) when page 1's cursor or total moves or
 *   after a change here, never during a Load more, and a failed background fetch keeps the pages and tries again on
 *   the next poll. Ideas are de-duplicated as a guard.
 * - A Scout run can rewrite scores (the sort key), so when one finishes every loaded page starts over.
 * - While a new filter's page 1 loads, the previous answer and its pages stay shown (`updating`), so the toolbar and an
 *   open popover stay mounted and keep focus.
 * `watchRuns`: the person may read the agents list (the Scout run watch shares the shell's request).
 */
export function useIdeasPages<T extends { id: string }>(base: string, filter: IdeasFilter, watchRuns = false) {
  const url = ideasPageUrl(base, filter);
  const { data, failed, reload } = useJob(url, { pick: pickPage as (d: never) => IdeasPage<T>, intervals: JOB_INTERVALS.always });
  const facetsJob = useJob(ideasFacetsUrl(base, filter.status), { pick: pickFacets as (d: never) => IdeaFacets | null, done: once, intervals: JOB_INTERVALS.always });
  const reloadFacets = facetsJob.reload;
  const [last, setLast] = useState<{ base: string; page: IdeasPage<T> } | null>(null);
  if (data && last?.page !== data) setLast({ base, page: data });
  const first = data ?? (last?.base === base ? last.page : null);

  const [tail, setTail] = useState<Tail<T> | null>(null);
  const dataNow = useRef(data);
  dataNow.current = data;
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const chain = useRef(0);

  /** `n` pages after `from`, one after another; null when a newer chain started meanwhile. */
  const fetchChain = useCallback(async (from: string | null, n: number): Promise<IdeasPage<T>[] | null> => {
    const mine = ++chain.current;
    const pages: IdeasPage<T>[] = [];
    let cursor = from;
    while (cursor && pages.length < n) {
      const p = await request<IdeasPage<T>>(ideasPageUrl(base, filter, cursor));
      if (mine !== chain.current) return null;
      pages.push(p);
      cursor = p.nextCursor;
    }
    return pages;
  }, [base, filter]);

  // Page 1's total moved (ideas came, went or changed status): the counts again.
  const total = data?.total ?? null;
  const seenTotal = useRef<number | null>(null);
  useEffect(() => {
    if (total === null) return;
    if (seenTotal.current !== null && seenTotal.current !== total) void reloadFacets();
    seenTotal.current = total;
  }, [total, reloadFacets]);

  // The Load more pages against page 1's latest answer. A new filter's first answer drops the old filter's pages.
  const refetching = useRef<string | null>(null);
  useEffect(() => {
    if (!data || !tail) return;
    if (tail.url !== url) {
      chain.current++;
      setTail(null);
      return;
    }
    // Marked stale by a change here: wait for page 1's answer from after it, then fetch once.
    if (tail.stale && tail.staleOf === data) return;
    const action = tailAction(tail, data, more === "loading");
    if (action === "drop") return setTail(null);
    if (action === "keep") return;
    const from = data.nextCursor!;
    const key = `${from}|${data.total}|${tail.pages.length}|${tail.stale ? 1 : 0}`;
    if (refetching.current === key) return;
    refetching.current = key;
    void fetchChain(from, tail.pages.length).then(
      (pages) => pages && setTail({ url, from, total: data.total ?? null, pages }),
      () => undefined, // a background fetch: the pages stay, the next poll tries again
    ).finally(() => {
      if (refetching.current === key) refetching.current = null;
    });
  }, [data, tail, url, more, fetchChain]);

  // A new filter starts with no Load more error or spinner of the old one.
  useEffect(() => setMore("idle"), [url]);

  // A Scout run that finishes may rewrite scores: start the pages over and recount.
  const scoutRun = useJob(`${base}/agents`, { pick: pickScoutRun as (d: never) => string | null, intervals: JOB_INTERVALS.agentWatch, off: !watchRuns }).data;
  const seenRun = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!watchRuns || scoutRun === undefined) return;
    if (seenRun.current !== undefined && scoutRun !== seenRun.current) {
      chain.current++;
      setTail(null);
      setMore("idle");
      void reload();
      void reloadFacets();
    }
    seenRun.current = scoutRun;
  }, [scoutRun, watchRuns, reload, reloadFacets]);

  // While a new filter loads, the old filter's pages stay shown under the old page 1.
  const tailPages = tail && (tail.url === url || !data) ? tail.pages : [];
  const nextCursor = tailPages.length ? tailPages[tailPages.length - 1].nextCursor : (first?.nextCursor ?? null);
  const loadedPages = tail?.url === url ? tail.pages.length : 0;

  /**
   * The next page. If the pages are out of date (page 1's cursor moved, or a change made them stale), they are fetched
   * again from page 1's cursor, one page more, so a click never appends to a stale tail.
   */
  const loadMore = useCallback(async () => {
    if (!data?.nextCursor || !nextCursor) return;
    setMore("loading");
    const start = data.nextCursor;
    const current = tail?.url === url && !tail.stale && tail.from === start ? tail.pages : null;
    try {
      const pages = current ? await fetchChain(nextCursor, 1) : await fetchChain(start, loadedPages + 1);
      if (pages) setTail({ url, from: start, total: data.total ?? null, pages: [...(current ?? []), ...pages] });
      setMore("idle");
    } catch {
      setMore("failed");
    }
  }, [data, nextCursor, tail, url, loadedPages, fetchChain]);

  /**
   * After a change here (Shortlist, Dismiss): page 1 again, the Load more pages once (marked stale: the effect above
   * fetches them on page 1's answer), the counts, and the other lists of ideas on the page: the plain one (the
   * workflow strip, Scout's outputs, Reels) and Plan posts' two (also the Overview's shortlisted count), each only when
   * some panel has it.
   */
  const refresh = useCallback(async () => {
    for (const path of ["opportunities", PLAN_IDEAS_PATHS.open, PLAN_IDEAS_PATHS.shortlisted]) {
      const other = `${base}/${path}`;
      if (sharedResponse(other) !== undefined) void fetchShared(other, true).catch(() => {});
    }
    setTail((t) => (t ? { ...t, stale: true, staleOf: dataNow.current } : t));
    void reloadFacets();
    await reload();
  }, [base, reload, reloadFacets]);

  const reloadAll = useCallback(async () => {
    void reloadFacets();
    await reload();
  }, [reload, reloadFacets]);

  const items = first ? mergeIdeaPages(first.opportunities, tailPages.map((p) => p.opportunities)) : null;
  return {
    items,
    total: first?.total ?? null,
    facets: facetsJob.data,
    hasMore: !!nextCursor,
    more,
    loadMore,
    failed,
    /** A new filter's first page is on its way; the previous filter's list is shown meanwhile. */
    updating: !data && !!first,
    reload: reloadAll,
    refresh,
  };
}
