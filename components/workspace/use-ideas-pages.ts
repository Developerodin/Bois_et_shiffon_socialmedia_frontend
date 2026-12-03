"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { request } from "@/components/settings/api";
import { fetchShared, JOB_INTERVALS, sharedResponse, useJob } from "@/components/workspace/use-job";
import { DEFAULT_IDEAS_FILTER, PLAN_IDEAS_PATHS, ideasPageUrl, mergeIdeaPages, readIdeasFilter, subscribeIdeasFilter, writeIdeasFilter, type IdeasFilter } from "@/lib/ideas-filter";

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
type Tail<T> = { url: string; from: string; pages: IdeasPage<T>[] };

/**
 * The Ideas panel's list: page 1 polled on the shared cache (every 6 s, like every panel), the Load more pages fetched
 * on demand and appended. The tail always continues from page 1's current nextCursor: when a refresh moves that
 * cursor (a new idea, or one leaving the status set), the tail is fetched again from it, so a fresh page 1 is never
 * joined to a stale tail. Ideas are de-duplicated as a guard.
 * While a new filter's page 1 loads, the previous answer stays shown (`updating`), so the toolbar and an open filter
 * popover stay mounted and keep focus.
 */
export function useIdeasPages<T extends { id: string }>(base: string, filter: IdeasFilter) {
  const url = ideasPageUrl(base, filter);
  const { data, failed, reload } = useJob(url, { pick: pickPage as (d: never) => IdeasPage<T>, intervals: JOB_INTERVALS.always });
  const [last, setLast] = useState<{ base: string; page: IdeasPage<T> } | null>(null);
  if (data && last?.page !== data) setLast({ base, page: data });
  const first = data ?? (last?.base === base ? last.page : null);

  const [tail, setTail] = useState<Tail<T> | null>(null);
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

  // A new filter drops the tail; a page 1 whose nextCursor moved gets its tail again from the new cursor.
  const loadedPages = tail?.url === url ? tail.pages.length : 0;
  const from = data?.nextCursor ?? null;
  useEffect(() => {
    if (!data || !tail) return;
    if (tail.url !== url) {
      chain.current++;
      setTail(null);
      setMore("idle");
      return;
    }
    if (tail.from === from) return;
    if (!from) return setTail(null);
    void fetchChain(from, tail.pages.length).then((pages) => pages && setTail({ url, from, pages }), () => setMore("failed"));
  }, [data, tail, url, from, fetchChain]);

  const tailPages = tail?.url === url ? tail.pages : [];
  const nextCursor = tailPages.length ? tailPages[tailPages.length - 1].nextCursor : (first?.nextCursor ?? null);

  /**
   * The next page. If a refetch of the tail is still out (page 1's cursor moved), it is cancelled and the whole tail is
   * fetched again from the new cursor, one page more, so a click never appends to a stale tail.
   */
  const loadMore = useCallback(async () => {
    if (!data?.nextCursor || !nextCursor) return;
    setMore("loading");
    const start = data.nextCursor;
    const current = tail?.url === url && tail.from === start ? tail.pages : null;
    try {
      const pages = current ? await fetchChain(nextCursor, 1) : await fetchChain(start, loadedPages + 1);
      if (pages) setTail({ url, from: start, pages: [...(current ?? []), ...pages] });
      setMore("idle");
    } catch {
      setMore("failed");
    }
  }, [data, nextCursor, tail, url, loadedPages, fetchChain]);
  // A new filter starts with no Load more error or spinner of the old one.
  useEffect(() => setMore("idle"), [url]);

  /**
   * After a change (Shortlist, Dismiss): page 1 and the loaded tail again, and the plain ideas list other panels read
   * (Plan posts, the Overview's counts, the workflow strip) when one of them has it.
   */
  const refresh = useCallback(async () => {
    // The other lists of ideas on the page: the plain one (the workflow strip, Scout's outputs, Reels) and Plan posts'
    // two (PLAN_IDEAS_PATHS, also the Overview's shortlisted count), each only when some panel has it.
    for (const path of ["opportunities", PLAN_IDEAS_PATHS.open, PLAN_IDEAS_PATHS.shortlisted]) {
      const other = `${base}/${path}`;
      if (sharedResponse(other) !== undefined) void fetchShared(other, true).catch(() => {});
    }
    await reload();
    const fresh = sharedResponse(url) as IdeasPage<T> | undefined;
    const n = loadedPages;
    if (!fresh || !n) return;
    const pages = await fetchChain(fresh.nextCursor, n).catch(() => null);
    if (pages && fresh.nextCursor) setTail({ url, from: fresh.nextCursor, pages });
    else if (!fresh.nextCursor) setTail(null);
  }, [base, reload, url, loadedPages, fetchChain]);

  const items = first ? mergeIdeaPages(first.opportunities, tailPages.map((p) => p.opportunities)) : null;
  return {
    items,
    total: first?.total ?? null,
    facets: first?.facets ?? null,
    hasMore: !!nextCursor,
    more,
    loadMore,
    failed,
    /** A new filter's first page is on its way; the previous filter's list is shown meanwhile. */
    updating: !data && !!first,
    reload,
    refresh,
  };
}
