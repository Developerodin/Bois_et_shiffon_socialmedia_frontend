"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { request } from "@/components/settings/api";
import { IDEAS_PAGE_SIZE, type IdeaFacets, type IdeasPage } from "@/shared";
import { fetchShared, JOB_INTERVALS, sharedResponse, useJob, type Intervals } from "@/components/workspace/use-job";
import { DEFAULT_DRAWER_FILTER, DEFAULT_IDEAS_FILTER, PLAN_IDEAS_PATHS, ideasFacetsUrl, ideasPageUrl, mergeIdeaPages, readIdeasFilter, sortRefused, subscribeIdeasFilter, createBurst, settleHidden, tailAction, tailLimits, writeIdeasFilter, type IdeasFilter, type IdeasFilterKind, type TailKey } from "@/lib/ideas-filter";

/** GET opportunities' paged answer (shared/ideas.ts). */
export type { IdeaFacets, IdeasPage };

/** The brand's Ideas filter (lib/ideas-filter.ts) and its setter; the default during a server render. `kind`: the panel's or Scout's drawer's. */
export function useIdeasFilter(base: string, kind: IdeasFilterKind = "panel"): [IdeasFilter, (f: IdeasFilter) => void] {
  const filter = useSyncExternalStore(subscribeIdeasFilter, () => readIdeasFilter(base, kind), () => (kind === "panel" ? DEFAULT_IDEAS_FILTER : DEFAULT_DRAWER_FILTER));
  const set = useCallback((f: IdeasFilter) => writeIdeasFilter(base, f, kind), [base, kind]);
  return [filter, set];
}

/** How long refresh() waits for more actions before it reads the list again: a burst of Shortlist/Dismiss is one read. */
export const REFRESH_DEBOUNCE_MS = 600;
const NO_IDS: ReadonlySet<string> = new Set();

const pickPage = (d: never) => d as IdeasPage<never>;
const pickFacets = (d: never) => (d as IdeasPage<never>).facets ?? null;
/** Scout's last finished run ("" for none), so null means only "the agents list hasn't loaded yet". */
const pickScoutRun = (d: never) => (d as { agents?: { key: string; lastRun: { finishedAt: string | null } | null }[] }).agents?.find((a) => a.key === "scout")?.lastRun?.finishedAt ?? "";
const once = () => true;
/** `staleOf`: the page 1 answer showing when a change made the pages stale; they are fetched again on a newer one. */
type Tail<T> = TailKey & { url: string; pages: IdeasPage<T>[]; staleOf?: unknown };
/** How many ideas the Load more pages hold: what a refetch asks for again. */
const tailCount = <T,>(pages: readonly IdeasPage<T>[]) => pages.reduce((n, p) => n + p.opportunities.length, 0);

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
 * - After an action (refresh), one read per burst (REFRESH_DEBOUNCE_MS): page 1, the counts once, the Load more pages
 *   in one request (tailLimits). The ideas the action moved out of the list stay hidden (`hide`) until the server's
 *   list no longer has them, or `unhide` (the action failed, or Undo brought them back).
 * `watchRuns`: the person may read the agents list (the Scout run watch shares the shell's request).
 * `intervals`: page 1's poll (the Ideas panel every 6 s; Scout's drawer slower, its actions refresh on their own).
 */
export function useIdeasPages<T extends { id: string }>(base: string, filter: IdeasFilter, watchRuns = false, intervals: Intervals = JOB_INTERVALS.always) {
  const url = ideasPageUrl(base, filter);
  const { data, failed, status: failedStatus, detail: failedDetail, reload } = useJob(url, { pick: pickPage as (d: never) => IdeasPage<T>, intervals });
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
  // The list URL now, for a Load more that answers after the filter changed (its outcome belongs to the old filter).
  const urlNow = useRef(url);
  urlNow.current = url;

  /** `count` ideas after `from`, in as few requests as the server allows (tailLimits); null when a newer chain started meanwhile. */
  const fetchChain = useCallback(async (from: string | null, count: number): Promise<IdeasPage<T>[] | null> => {
    const mine = ++chain.current;
    const pages: IdeasPage<T>[] = [];
    let cursor = from;
    for (const limit of tailLimits(count)) {
      if (!cursor) break;
      const p = await request<IdeasPage<T>>(ideasPageUrl(base, filter, cursor, limit));
      if (mine !== chain.current) return null;
      pages.push(p);
      cursor = p.nextCursor;
    }
    return pages;
  }, [base, filter]);

  // Page 1's total moved (ideas came, went or changed status): the counts again, unless a refresh just read them.
  const total = data?.total ?? null;
  const seenTotal = useRef<number | null>(null);
  const facetsByRefresh = useRef(false);
  useEffect(() => {
    if (total === null) return;
    if (seenTotal.current !== null && seenTotal.current !== total && !facetsByRefresh.current) void reloadFacets();
    seenTotal.current = total;
  }, [total, reloadFacets]);

  // The Load more pages against page 1's latest answer. A new filter's first answer drops the old filter's pages.
  const refetching = useRef<string | null>(null);
  // The same, as state: `settling` reads it in render (the ref alone would not re-render when the refetch ends).
  const [refetchBusy, setRefetchBusy] = useState(false);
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
    const count = tailCount(tail.pages);
    const key = `${from}|${data.total}|${count}|${tail.stale ? 1 : 0}`;
    if (refetching.current === key) return;
    refetching.current = key;
    setRefetchBusy(true);
    void fetchChain(from, count).then(
      (pages) => pages && setTail({ url, from, total: data.total ?? null, pages }),
      () => undefined, // a background fetch: the pages stay, the next poll tries again
    ).finally(() => {
      if (refetching.current !== key) return;
      refetching.current = null;
      setRefetchBusy(false);
    });
  }, [data, tail, url, more, fetchChain]);

  // A new filter starts with no Load more error or spinner of the old one.
  useEffect(() => setMore("idle"), [url]);

  // A Scout run that finishes may rewrite scores: start the pages over and recount.
  const scoutRun = useJob(`${base}/agents`, { pick: pickScoutRun as (d: never) => string | null, intervals: JOB_INTERVALS.agentWatch, off: !watchRuns }).data;
  const seenRun = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!watchRuns || scoutRun === null) return;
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
  const loaded = tail?.url === url ? tailCount(tail.pages) : 0;

  /**
   * The next page. If the pages are out of date (page 1's cursor moved, or a change made them stale), they are fetched
   * again from page 1's cursor, one page more, so a click never appends to a stale tail.
   */
  const loadMore = useCallback(async () => {
    if (!data?.nextCursor || !nextCursor) return;
    setMore("loading");
    const start = data.nextCursor;
    const before = tail;
    const current = tail?.url === url && !tail.stale && tail.from === start ? tail.pages : null;
    try {
      const pages = current ? await fetchChain(nextCursor, IDEAS_PAGE_SIZE) : await fetchChain(start, loaded + IDEAS_PAGE_SIZE);
      // A change here marked the pages stale while this page loaded: they stay stale, so they are fetched again.
      if (pages) setTail((t) => ({ url, from: start, total: data.total ?? null, pages: [...(current ?? []), ...pages], ...(t !== before && t?.stale ? { stale: true, staleOf: t.staleOf } : {}) }));
      if (urlNow.current === url) setMore("idle");
    } catch {
      // Not for a newer filter: its list never asked for this page.
      if (urlNow.current === url) setMore("failed");
    }
  }, [data, nextCursor, tail, url, loaded, fetchChain]);

  /**
   * After a change here (Shortlist, Dismiss): page 1 again, the Load more pages once (marked stale: the effect above
   * fetches them on page 1's answer), the counts, and the other lists of ideas on the page: the plain one (the
   * Overview, Scout's outputs, Reels), Plan posts' two (also the Overview's shortlisted count) and the workflow strip's
   * totals, each only when some panel has it. Trailing debounce: actions within REFRESH_DEBOUNCE_MS of each other share one read; every
   * caller's promise settles when it is done.
   */
  const read = useCallback(async () => {
    const own = ideasFacetsUrl(base, filter.status);
    for (const other of [`${base}/opportunities`, `${base}/${PLAN_IDEAS_PATHS.open}`, `${base}/${PLAN_IDEAS_PATHS.shortlisted}`, ideasFacetsUrl(base, "review")]) {
      if (other !== own && sharedResponse(other) !== undefined) void fetchShared(other, true).catch(() => {});
    }
    setTail((t) => (t ? { ...t, stale: true, staleOf: dataNow.current } : t));
    // The counts are read here once; the total-moved effect then leaves them be.
    facetsByRefresh.current = true;
    try {
      await Promise.all([reload(), reloadFacets()]);
    } finally {
      facetsByRefresh.current = false;
    }
  }, [base, filter.status, reload, reloadFacets]);
  const readNow = useRef(read);
  readNow.current = read;
  const [burst] = useState(() => createBurst(() => readNow.current(), REFRESH_DEBOUNCE_MS));
  // Re-reads asked for (refresh) and not finished yet, succeeded or failed: the loaded pages are about to go stale.
  const [pendingReads, setPendingReads] = useState(0);
  // A hide() whose refresh() hasn't been called yet (the action's request is out): `hide` is always followed by
  // `refresh` (idea-list.tsx act and bulk, in success and failure). For this list URL only, so a new filter clears it.
  const [awaitingRead, setAwaitingRead] = useState<string | null>(null);
  /** `now`: read at once (a caller whose buttons wait for the read), else at the end of the burst. ponytail: delete `now` (refresh(true), burst.now) with the flag: only the flag-off panel buttons use it. */
  const refresh = useCallback((now = false) => {
    setAwaitingRead(null);
    setPendingReads((n) => n + 1);
    return (now ? burst.now() : burst.call()).finally(() => setPendingReads((n) => n - 1));
  }, [burst]);
  // Unmounting mid-burst: read now, so the shared lists other panels show still catch up.
  useEffect(() => () => void burst.flush(), [burst]);

  // Ideas an action moved out of this list: hidden at once, until the server's list agrees, `unhide`, or a new filter.
  const [hiddenState, setHidden] = useState<{ url: string; ids: ReadonlySet<string> }>({ url, ids: NO_IDS });
  const hidden = hiddenState.url === url ? hiddenState.ids : NO_IDS;
  const hide = useCallback((ids: readonly string[]) => {
    setAwaitingRead(url);
    setHidden((h) => ({ url, ids: new Set([...(h.url === url ? h.ids : []), ...ids]) }));
  }, [url]);
  const unhide = useCallback((ids: readonly string[]) => setHidden((h) => (ids.some((id) => h.ids.has(id)) ? { url: h.url, ids: new Set([...h.ids].filter((id) => !ids.includes(id))) } : h)), []);

  const settling = !!tail?.stale || refetchBusy || pendingReads > 0 || awaitingRead === url;
  // Rows changed in place (useInstant) wait here for the whole list, Load more pages too, to be read after the change.
  const waiting = useRef<(() => void)[]>([]);
  useEffect(() => {
    if (!settling) waiting.current.splice(0).forEach((done) => done());
  }, [settling]);
  const settled = useCallback(() => new Promise<void>((done) => void waiting.current.push(done)), []);

  const reloadAll = useCallback(async () => {
    void reloadFacets();
    await reload();
  }, [reload, reloadFacets]);

  const all = first ? mergeIdeaPages(first.opportunities, tailPages.map((p) => p.opportunities)) : null;
  // This filter's own answer, with no refetch of the Load more pages pending: the ids the server holds now.
  const settledIds = data && all && !tail?.stale ? all.map((o) => o.id).join(",") : null;
  useEffect(() => {
    setHidden((h) => settleHidden(h, url, settledIds === null ? null : settledIds.split(",")));
  }, [settledIds, url]);
  const items = all && hidden.size ? all.filter((o) => !hidden.has(o.id)) : all;
  return {
    items,
    /** How many of the loaded ideas are hidden while their action settles (for "Showing X of Y"). */
    hiddenCount: all ? all.length - (items?.length ?? 0) : 0,
    /** The ideas loaded, page 1 and the Load more pages, hidden ones included (what the load-on-scroll cap counts). */
    loaded: all?.length ?? 0,
    /**
     * A change here is settling: its request is out (hide, no refresh yet), its re-read is waiting or running
     * (refresh, REFRESH_DEBOUNCE_MS), the Load more pages are stale, or they are being fetched again. A Load more now
     * would race the change or cancel that refetch and fetch them all again (load on scroll waits). If the refetch of
     * stale pages fails, they stay stale, so this stays true until a later page 1 answer refetches them (the drawer's
     * next poll, 20 s); the Load more button still works meanwhile.
     */
    settling,
    /** Resolves when the change just made has settled (above). Call it right before that change's `refresh()`. */
    settled,
    hide,
    unhide,
    total: first?.total ?? null,
    facets: facetsJob.data,
    hasMore: !!nextCursor,
    /** The last loaded page's cursor: where review mode fetches on from (it pages on its own; the Ideas panel ignores it). */
    nextCursor,
    more,
    loadMore,
    failed,
    /** The server refused Best first (an older server): the drawer switches to Scout's ranking (sortRefused). */
    sortRefused: failed && sortRefused(filter, failedStatus, failedDetail),
    /** A new filter's first page is on its way; the previous filter's list is shown meanwhile. */
    updating: !data && !!first,
    reload: reloadAll,
    refresh,
  };
}
