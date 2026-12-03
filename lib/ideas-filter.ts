import { cleanSelection, platformParams } from "@/lib/platform-filter";
import { IDEAS_PAGE_SIZE, MAX_WORKFLOW_IDEAS } from "@/shared";

/**
 * The Ideas panel's filters: the status (To decide / All) and the platforms. Kept per brand at panel level, outside
 * the component (IdeasPanel mounts in the Overview, the workflow peek and Scout's drawer, which remounts it after a
 * run), so they survive closing and reopening the panel, opening an idea's post, Shortlist and Plan posts. Mirrored to
 * sessionStorage so a reload in the same tab keeps them; a new tab starts at To decide, every platform.
 * Not in the URL: the peek's URL names only what is open, and closing it drops its parameters.
 */
export type IdeasStatus = "open" | "all";
export type IdeasFilter = { status: IdeasStatus; platforms: string[] };
export const DEFAULT_IDEAS_FILTER: IdeasFilter = { status: "open", platforms: [] };
export { IDEAS_PAGE_SIZE };

const memory = new Map<string, IdeasFilter>();
const listeners = new Set<() => void>();
const storageKey = (base: string) => `ideas-filter:${base}`;

/** The saved filter for a brand, cleaned (a value a newer server dropped is never sent); one object per change, so React sees no change between. */
export function readIdeasFilter(base: string): IdeasFilter {
  const known = memory.get(base);
  if (known) return known;
  let saved: IdeasFilter = DEFAULT_IDEAS_FILTER;
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(storageKey(base)) ?? "null") as { status?: unknown; platforms?: unknown } | null;
    if (raw) saved = { status: raw.status === "all" ? "all" : "open", platforms: Array.isArray(raw.platforms) ? cleanSelection(raw.platforms) : [] };
  } catch {
    // No storage (private window, server render) or a bad entry: the default.
  }
  memory.set(base, saved);
  return saved;
}

export function writeIdeasFilter(base: string, next: IdeasFilter): void {
  const clean = { status: next.status, platforms: cleanSelection(next.platforms) };
  memory.set(base, clean);
  try {
    window.sessionStorage.setItem(storageKey(base), JSON.stringify(clean));
  } catch {
    // Storage full or blocked: the filter still holds for this page's life.
  }
  listeners.forEach((fn) => fn());
}

export function subscribeIdeasFilter(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/**
 * A page of ideas. Page 1 is polled with facets=0 (the server skips the counts); Load more pages carry a cursor and no
 * counts either. The counts come from ideasFacetsUrl.
 */
export function ideasPageUrl(base: string, f: IdeasFilter, cursor?: string): string {
  const q = new URLSearchParams([["status", f.status], ...platformParams(f.platforms), ["limit", String(IDEAS_PAGE_SIZE)], ["facets", "0"], ...(cursor ? [["cursor", cursor] as [string, string]] : [])]);
  return `${base}/opportunities?${q}`;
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
