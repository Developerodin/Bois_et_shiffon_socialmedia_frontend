import { cleanSelection, platformParams } from "@/lib/platform-filter";
import { IDEA_FORMATS, IDEA_FRESHNESS, IDEA_HISTORY_KINDS, IDEA_SIGNAL_FILTERS, IDEA_SORTS, IDEA_TABS, IDEAS_MAX_PAGE, IDEAS_PAGE_SIZE, MAX_WORKFLOW_IDEAS, type IdeaFormat, type IdeaFreshness, type IdeaHistoryKind, type IdeaSignalFilter, type IdeaSort, type IdeaTab } from "@/shared";

/**
 * The Ideas panel's filters: the status (To decide / Shortlisted / All) and the platforms. Kept per brand at panel level, outside
 * the component (IdeasPanel mounts in the Overview, the workflow peek and Scout's drawer, which remounts it after a
 * run), so they survive closing and reopening the panel, opening an idea's post, Shortlist and Plan posts. Mirrored to
 * sessionStorage so a reload in the same tab keeps them; a new tab starts at To decide, every platform. Sign-out clears
 * them (clearIdeasFilters), so the next person in this tab starts from the defaults.
 * Not in the URL: the peek's URL names only what is open, and closing it drops its parameters.
 */
export type IdeasStatus = "open" | "all" | IdeaTab;
/**
 * The status set and platforms (both lists), then what only Scout's drawer sets (flag scout-ideas): the sort, a title
 * search, one product, formats, freshness, evergreen timing, Strong product fit only (signal) and, on History only,
 * Window passed (kind) (server/content/opportunity-list.ts parseIdeasQuery).
 */
export type IdeasFilter = {
  status: IdeasStatus;
  platforms: string[];
  sort?: IdeaSort;
  q?: string;
  product?: string;
  format?: IdeaFormat[];
  fresh?: IdeaFreshness;
  timing?: "evergreen";
  signal?: IdeaSignalFilter;
  kind?: IdeaHistoryKind;
};
/** The Ideas panel opened from a day of the calendar: its filter for that visit, never kept (CalendarBoard holds it), with its product's name. */
export type IdeasVisit = { filter: IdeasFilter; productName?: string };
/** A new idea Scout recommends, still to be decided on (Today's count and the decisions box). */
export const isNewRecommended = (o: { status: string; decision: string }): boolean => o.status === "NEW" && o.decision === "RECOMMEND";
export const DEFAULT_IDEAS_FILTER: IdeasFilter = { status: "open", platforms: [] };
/**
 * Scout's drawer starts on To review, Best first (sort=fit: advice, then a live product; owner Q2). Scout's ranking
 * (sort=best) stays in the menu, and is where a server that refuses fit sends the drawer (sortRefused).
 */
export const DEFAULT_DRAWER_FILTER: IdeasFilter = { status: "review", platforms: [], sort: "fit" };
export { IDEAS_PAGE_SIZE };

/** Whose filter: the Ideas panel's or Scout's drawer's; each keeps its own per brand (plan 1c). */
export type IdeasFilterKind = "panel" | "drawer";
const memory = new Map<string, IdeasFilter>();
const listeners = new Set<() => void>();
const storageKey = (base: string, kind: IdeasFilterKind) => (kind === "panel" ? `ideas-filter:${base}` : `scout-ideas-filter:${base}`);
const DEFAULTS: Record<IdeasFilterKind, IdeasFilter> = { panel: DEFAULT_IDEAS_FILTER, drawer: DEFAULT_DRAWER_FILTER };

const oneOf = <T extends string>(values: readonly T[], v: unknown): T | undefined => (values as readonly unknown[]).includes(v) ? (v as T) : undefined;

/**
 * A filter as it may be kept and sent: only values this web knows (a value a newer server dropped is never sent). The
 * panel keeps status and platforms only; the drawer a tab, "overlooked" only on To review (the server returns NEW
 * ideas only for it, so it would empty every other tab), and Window passed (kind) only on History (the server refuses
 * it elsewhere), so leaving History drops it.
 */
export function cleanIdeasFilter(raw: Partial<Record<keyof IdeasFilter, unknown>> | null, kind: IdeasFilterKind): IdeasFilter {
  const platforms = Array.isArray(raw?.platforms) ? cleanSelection(raw.platforms) : [];
  if (kind === "panel") return { status: oneOf(["all", "shortlisted"] as const, raw?.status) ?? "open", platforms };
  const status = oneOf(IDEA_TABS, raw?.status) ?? "review";
  const sort = oneOf(IDEA_SORTS, raw?.sort) ?? DEFAULT_DRAWER_FILTER.sort!;
  const q = typeof raw?.q === "string" ? raw.q.trim().slice(0, 200) : "";
  const product = typeof raw?.product === "string" && raw.product.length > 0 && raw.product.length <= 64 ? raw.product : undefined;
  const format = Array.isArray(raw?.format) ? IDEA_FORMATS.filter((f) => (raw.format as unknown[]).includes(f)) : [];
  const fresh = oneOf(IDEA_FRESHNESS, raw?.fresh);
  const signal = oneOf(IDEA_SIGNAL_FILTERS, raw?.signal);
  const historyKind = status === "history" ? oneOf(IDEA_HISTORY_KINDS, raw?.kind) : undefined;
  return {
    status,
    platforms,
    sort: sort === "overlooked" && status !== "review" ? DEFAULT_DRAWER_FILTER.sort! : sort,
    ...(q ? { q } : {}),
    ...(product ? { product } : {}),
    ...(format.length ? { format } : {}),
    ...(fresh ? { fresh } : {}),
    ...(raw?.timing === "evergreen" ? { timing: "evergreen" as const } : {}),
    ...(signal ? { signal } : {}),
    ...(historyKind ? { kind: historyKind } : {}),
  };
}

/**
 * Whether a server refused Best first: a 400 on sort=fit whose detail names the sort or the cursor, which an older
 * server says (EC2 deploys first, owner Q18, but a web ahead of it must still list). The drawer then switches to
 * Scout's ranking, once: on best a refusal is a real error. Its signal and kind an older server ignores (unknown
 * parameters), so those just don't narrow until it updates.
 */
export const sortRefused = (f: IdeasFilter, status: number | null, detail: string | null): boolean =>
  f.sort === "fit" && status === 400 && /^(sort|cursor):/.test(detail ?? "");

const memoryKey = (base: string, kind: IdeasFilterKind) => `${kind}:${base}`;

/**
 * The drawer's saved filter carries `v`. Before Best first (v absent) a saved sort=best was only the old default, so
 * it is read as Best first, once: every write since stores v 2, so Scout's ranking chosen after the change sticks
 * (owner, Phase 3 answer 1). Recently found and Previously overlooked were always a choice and stay.
 */
const DRAWER_FILTER_VERSION = 2;
const fromBeforeBestFirst = (raw: Partial<Record<keyof IdeasFilter | "v", unknown>>) => raw.v !== DRAWER_FILTER_VERSION && raw.sort === "best";

/** The saved filter for a brand, cleaned; one object per change, so React sees no change between. */
export function readIdeasFilter(base: string, kind: IdeasFilterKind = "panel"): IdeasFilter {
  const known = memory.get(memoryKey(base, kind));
  if (known) return known;
  let saved: IdeasFilter = DEFAULTS[kind];
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(storageKey(base, kind)) ?? "null") as Partial<Record<keyof IdeasFilter | "v", unknown>> | null;
    if (raw) saved = cleanIdeasFilter(kind === "drawer" && fromBeforeBestFirst(raw) ? { ...raw, sort: undefined } : raw, kind);
  } catch {
    // No storage (private window, server render) or a bad entry: the default.
  }
  memory.set(memoryKey(base, kind), saved);
  return saved;
}

export function writeIdeasFilter(base: string, next: IdeasFilter, kind: IdeasFilterKind = "panel"): void {
  const clean = cleanIdeasFilter(next, kind);
  memory.set(memoryKey(base, kind), clean);
  try {
    window.sessionStorage.setItem(storageKey(base, kind), JSON.stringify(kind === "drawer" ? { ...clean, v: DRAWER_FILTER_VERSION } : clean));
  } catch {
    // Storage full or blocked: the filter still holds for this page's life.
  }
  listeners.forEach((fn) => fn());
}

type Store = Pick<Storage, "length" | "key" | "removeItem">;
/** Sign-out: forgets every brand's saved filters, the panel's (ideas-filter:) and the drawer's (scout-ideas-filter:). */
export function clearIdeasFilters(s: Store | null = typeof window === "undefined" ? null : window.sessionStorage): void {
  memory.clear();
  try {
    const keys: string[] = [];
    for (let i = 0; i < (s?.length ?? 0); i++) {
      const k = s!.key(i);
      if (k?.startsWith("ideas-filter:") || k?.startsWith("scout-ideas-filter:")) keys.push(k);
    }
    keys.forEach((k) => s!.removeItem(k));
  } catch {
    // storage blocked: nothing kept to clear
  }
  listeners.forEach((fn) => fn());
}

/** How many of the drawer's Filters popover values are set (product, formats, freshness, evergreen, product fit, Window passed): "Filters (n)". */
export const narrowCount = (f: IdeasFilter): number =>
  (f.product ? 1 : 0) + (f.format?.length ? 1 : 0) + (f.fresh ? 1 : 0) + (f.timing ? 1 : 0) + (f.signal ? 1 : 0) + (f.kind ? 1 : 0);

export function subscribeIdeasFilter(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** The filter's query parameters (status, platforms, sort and the narrowing): the list's pages and bulk-filter send the same. */
export function ideasFilterParams(f: IdeasFilter): [string, string][] {
  // Only what is set: the sort is in the URL whenever it isn't the server's default (best), so a new sort is a new URL
  // and its pages start over without the old sort's cursor (the server refuses a cursor from another sort).
  const narrow: [string, string][] = [
    ...(f.sort && f.sort !== "best" ? [["sort", f.sort] as [string, string]] : []),
    ...(f.q ? [["q", f.q] as [string, string]] : []),
    ...(f.product ? [["product", f.product] as [string, string]] : []),
    ...(f.format?.length ? [["format", f.format.join(",")] as [string, string]] : []),
    ...(f.fresh ? [["fresh", f.fresh] as [string, string]] : []),
    ...(f.timing ? [["timing", f.timing] as [string, string]] : []),
    ...(f.signal ? [["signal", f.signal] as [string, string]] : []),
    ...(f.kind ? [["kind", f.kind] as [string, string]] : []),
  ];
  return [["status", f.status], ...platformParams(f.platforms), ...narrow];
}

/**
 * A page of ideas. Page 1 is polled with facets=0 (the server skips the counts); Load more pages carry a cursor and no
 * counts either. The counts come from ideasFacetsUrl.
 */
export function ideasPageUrl(base: string, f: IdeasFilter, cursor?: string, limit = IDEAS_PAGE_SIZE): string {
  const q = new URLSearchParams([...ideasFilterParams(f), ["limit", String(limit)], ["facets", "0"], ...(cursor ? [["cursor", cursor] as [string, string]] : [])]);
  return `${base}/opportunities?${q}`;
}

/**
 * The limits to fetch `count` loaded ideas again after a cursor: one request up to the server's most (IDEAS_MAX_PAGE),
 * more only past it, instead of one request per loaded page (plan review, performance I2).
 */
export function tailLimits(count: number): number[] {
  const out: number[] = [];
  for (let left = Math.max(0, count); left > 0; left -= IDEAS_MAX_PAGE) out.push(Math.min(left, IDEAS_MAX_PAGE));
  return out;
}

/** The facet counts for a status (they ignore the platform selection, so one URL serves every selection). */
export const ideasFacetsUrl = (base: string, status: IdeasStatus): string => `${base}/opportunities?status=${status}&limit=1`;

/** The first page then the Load more pages, each idea once (the first copy: page 1 is the freshest). */
export function mergeIdeaPages<T extends { id: string }>(first: readonly T[], tail: readonly (readonly T[])[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const o of [first, ...tail].flat()) {
    if (seen.has(o.id)) continue;
    seen.add(o.id);
    out.push(o);
  }
  return out;
}

/** What a screen reader hears after the list changes: how many match, and how many are shown. */
export function ideasAnnouncement(total: number, shown: number): string {
  if (total === 0) return "No ideas match these filters.";
  const noun = total === 1 ? "idea matches" : "ideas match";
  return shown < total ? `${total} ${noun}. Showing ${shown}.` : `${total} ${noun}.`;
}

/**
 * Scout's drawer loads the next page by itself while scrolling, up to this many loaded ideas (owner, Q13); past it only
 * the Load more button does. Ceiling: every action burst and every poll that moves page 1 refetches the whole loaded
 * tail (tailLimits, 100 a request: 2 requests at 200), and the DOM holds every loaded card. The upgrade past it is the
 * 2026-12-04 Phase 4 rule: virtualise past 200 rendered cards (a virtualiser dependency, which needs the owner's OK,
 * and the roving focus moved onto the virtual rows).
 */
export const AUTO_LOAD_MAX = 200;

/**
 * Whether scrolling may load the next page now: more remain, no page is loading and none failed (after a failure the
 * button and its error take over until a click succeeds), no new filter's page 1 is on its way (`updating`), no
 * action's refetch of the loaded pages is pending (`settling`: a Load more now would cancel it and fetch them all
 * again), page 1 itself didn't fail, and fewer than AUTO_LOAD_MAX are loaded (hidden ones included). Lists that don't
 * refetch by themselves (customers, follow-ups) leave out what they don't have.
 */
export function autoLoadOn(s: { hasMore: boolean; more: "idle" | "loading" | "busy" | "failed"; updating?: boolean; settling?: boolean; loaded: number; failed?: boolean }): boolean {
  return s.hasMore && s.more === "idle" && !s.updating && !s.settling && !s.failed && s.loaded < AUTO_LOAD_MAX;
}

/** The drawer's "Showing 40 of 151", or null once every match is loaded (nothing more to say). */
export const countText = (shown: number, total: number, hasMore: boolean): string | null => (hasMore ? `Showing ${shown} of ${total}` : null);

/** Jump to top's count: "40 of 151". */
export const jumpLabel = (shown: number, total: number): string => `${shown} of ${total}`;

/**
 * What Plan posts reads (paths under the brand): the best 100 open ideas, and every shortlisted one up to what a
 * workflow takes, apart, so a shortlisted idea ranked below 100 others is never missed. No facet counts (facets=0).
 * The Overview's shortlisted count reads the second one's total, so it agrees with the Ideas panel.
 */
export const PLAN_IDEAS_PATHS = {
  open: "opportunities?status=open&limit=100&facets=0",
  shortlisted: `opportunities?status=shortlisted&limit=${MAX_WORKFLOW_IDEAS}&facets=0`,
} as const;

/** The two lists as one, each idea once (open first: the order plannableIdeas then sorts). */
export const planIdeas = <T extends { id: string }>(open: readonly T[] | null, shortlisted: readonly T[] | null): T[] | null =>
  open && shortlisted ? mergeIdeaPages(open, [shortlisted]) : null;

/** What the Load more pages were fetched against: page 1's nextCursor and total then, and whether a change made them stale. */
export type TailKey = { from: string; total: number | null; stale?: boolean };
/**
 * After page 1 answers again, what to do with the loaded Load more pages: keep them, drop them (page 1 now holds every
 * match), or fetch them again from page 1's cursor (it moved, the total changed, or a Shortlist/Dismiss made them
 * stale). Never while a Load more is out: that click's own pages would be cancelled; the next answer decides.
 */
export function tailAction(tail: TailKey | null, page: { nextCursor: string | null; total?: number }, loadingMore: boolean): "keep" | "drop" | "refetch" {
  if (!tail || loadingMore) return "keep";
  if (!page.nextCursor) return "drop";
  return tail.stale || tail.from !== page.nextCursor || tail.total !== (page.total ?? null) ? "refetch" : "keep";
}

/**
 * A trailing debounce for "read the list again" after actions: calls within `ms` of each other share one run of
 * `run`, and every caller's promise resolves when the run that includes it ends (failed or not). At most one run at a
 * time: a fire while one runs queues one more run behind it, which takes every caller waiting by then (so a read never
 * races an older one). `now()` runs at once, or next if a run is out (and folds in any call waiting), for a caller that
 * waits on the read (the panel's flag-off buttons; ponytail: delete with the flag). `flush()`: run now if anything waits.
 */
export function createBurst(run: () => Promise<void>, ms: number) {
  let waiting: (() => void)[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let queued = false;
  const fire = async () => {
    clearTimeout(timer);
    timer = undefined;
    if (running) {
      queued = true;
      return;
    }
    running = true;
    try {
      do {
        queued = false;
        const done = waiting;
        waiting = [];
        try {
          await run();
        } catch {
          // The read reports its own failure (the list's failed state); callers only wait for it to end.
        } finally {
          done.forEach((fn) => fn());
        }
      } while (queued);
    } finally {
      running = false;
    }
  };
  return {
    call: () => new Promise<void>((resolve) => {
      waiting.push(resolve);
      clearTimeout(timer);
      timer = setTimeout(() => void fire(), ms);
    }),
    now: () => new Promise<void>((resolve) => {
      waiting.push(resolve);
      void fire();
    }),
    flush: () => (waiting.length ? fire() : Promise.resolve()),
  };
}

/**
 * The ideas still hidden after the server's list answered: an idea an action moved out stays hidden until the list
 * (page 1 and the refetched Load more pages) no longer has it. Hidden ids belong to one list URL: a new filter starts
 * with none, so an idea moved into the list now shown is never hidden there. The same set when nothing changes.
 */
export function settleHidden(hidden: { url: string; ids: ReadonlySet<string> }, url: string, present: readonly string[] | null): { url: string; ids: ReadonlySet<string> } {
  if (hidden.url !== url) return hidden.ids.size ? { url, ids: new Set() } : { url, ids: hidden.ids };
  if (!present || !hidden.ids.size) return hidden;
  const here = new Set(present);
  return [...hidden.ids].every((id) => here.has(id)) ? hidden : { url, ids: new Set([...hidden.ids].filter((id) => here.has(id))) };
}
