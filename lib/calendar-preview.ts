import { dayKey, monthGrid } from "@/lib/calendar-month";
import { isAwaiting } from "@/lib/calendar-filter";
import { isPlanned } from "@/lib/day-planner";
import { PLATFORM_KEYS, platformOfChannel, postGroup } from "@/shared";

/**
 * The calendar's Preview view, its rules: which day shows first, the day's queue and its channel tabs, and which post is
 * selected after anything changes. The queue is the only navigation: a tab only filters it, and stepping walks what it
 * shows and stops at the ends of the day. The view is components/calendar/preview-view.tsx.
 */

/** The parts of a calendar post these rules read; ContentItem satisfies it. */
type Post = { id: string; title: string; channel: string; scheduledFor: string | null };

/** The day of the posts without a date, in the selection, the address and `byDay`: a queue like any day's, in every month. */
export const NO_DATE = "none";

/** The id of what the picked day shows (the planner or the post): it takes keyboard focus when what had it is gone. */
export const PREVIEW_DAY = "preview-day";

/** The month's own days as YYYY-MM-DD, from the 1st. */
export const monthDays = (month: { y: number; m: number }): string[] => monthGrid(month.y, month.m).filter((d) => d.getMonth() === month.m).map(dayKey);

/**
 * The day a month opens on. The month `today` is in: today if it has posts, else the next day that has, else the last
 * one before. Any other month: its first day with posts. Null for a month without any.
 */
export function firstDay(days: readonly string[], has: (day: string) => boolean, today: string): string | null {
  const full = days.filter(has);
  if (!days.includes(today)) return full[0] ?? null;
  return full.find((d) => d >= today) ?? full[full.length - 1] ?? null;
}

/** The same day by what is planned; only a month without any opens on a day with just rejected or cancelled posts. */
export const openingDay = (days: readonly string[], postsOf: (day: string) => readonly { status?: string }[], today: string): string | null =>
  firstDay(days, (d) => postsOf(d).some(isPlanned), today) ?? firstDay(days, (d) => postsOf(d).length > 0, today);

/** A day's posts by time, then title, then id, so the order is the same on every poll. */
export const queueOrder = <T extends Post>(posts: readonly T[]): T[] =>
  [...posts].sort((a, b) => (a.scheduledFor ?? "").localeCompare(b.scheduledFor ?? "") || a.title.localeCompare(b.title) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** The tab a channel is under: its platform, so Instagram's formats share one; a channel newer than this page, itself. */
export const tabOf = (channel: string): string => platformOfChannel(channel) ?? channel;

/** The month's posts in the order its days' queues walk them. */
export const monthOrder = <T extends Post>(byDay: ReadonlyMap<string, readonly T[]>, days: readonly string[]): T[] => days.flatMap((d) => queueOrder(byDay.get(d) ?? []));

/** The other posts of the same idea. */
export const sameIdea = <T extends { id: string; opportunityId?: string | null }>(posts: readonly T[], of: T): T[] =>
  of.opportunityId ? posts.filter((p) => p.opportunityId === of.opportunityId && p.id !== of.id) : [];

/** The other posts made together with this one on other channels (shared postGroup), also from before groups were stored. */
export const sameGroup = <T extends { id: string; brief?: unknown }>(posts: readonly T[], of: T): T[] => posts.filter((p) => p.id !== of.id && postGroup(p) === postGroup(of));

/** "Also on": the posts made together, then the same idea's others. `group`: as the server lists them (the post view's alsoOn), else found among `posts`. */
export const alsoOnPosts = <T extends { id: string; brief?: unknown; opportunityId?: string | null }, G extends { id: string } = T>(posts: readonly T[], of: T, group: readonly (G | T)[] = sameGroup(posts, of)): (G | T)[] => [
  ...group,
  ...sameIdea(posts, of).filter((p) => !group.some((g) => g.id === p.id)),
];

/**
 * The next post waiting for approval after the selected one, from the month's posts in order (monthOrder): past the last,
 * the earliest. Null when no other waits. A selected post that isn't among them (just approved under a filter, say)
 * counts as the start of its day (`day` null, or in no month: the 1st).
 */
export function nextWaiting<T extends Post & { status: string }>(posts: readonly T[], id: string | null, day: string | null, dayOf: (p: T) => string): T | null {
  const at = posts.findIndex((p) => p.id === id);
  const from = at >= 0 ? at + 1 : day === null || day === NO_DATE ? 0 : posts.findIndex((p) => dayOf(p) >= day);
  const turned = from > 0 ? [...posts.slice(from), ...posts.slice(0, from)] : posts;
  return turned.find((p) => p.id !== id && isAwaiting(p)) ?? null;
}

/** A day's channel tabs: one per platform present, in the platforms' usual order, with its count. */
export function dayTabs(posts: readonly Pick<Post, "channel">[]): { key: string; count: number }[] {
  const count = new Map<string, number>();
  for (const p of posts) count.set(tabOf(p.channel), (count.get(tabOf(p.channel)) ?? 0) + 1);
  const known = PLATFORM_KEYS.filter((k) => count.has(k)) as string[];
  return [...known, ...[...count.keys()].filter((k) => !known.includes(k))].map((key) => ({ key, count: count.get(key)! }));
}

/** The post after picking a tab: the same one if the new queue has it, else the one at the same place, else the first. */
export function afterTab(from: readonly string[], id: string | null, to: readonly string[]): string | null {
  if (id !== null && to.includes(id)) return id;
  return (id !== null ? to[from.indexOf(id)] : undefined) ?? to[0] ?? null;
}

/** The post after `id` left the queue (deleted, moved to another day, filtered out): the next one still there, else the one before. */
export function afterChange(before: readonly string[], id: string, now: readonly string[]): string | null {
  const at = before.indexOf(id);
  if (at < 0) return now[0] ?? null;
  return before.slice(at + 1).find((x) => now.includes(x)) ?? before.slice(0, at).reverse().find((x) => now.includes(x)) ?? now[0] ?? null;
}

/** The post `by` places on in the queue, or null past its ends. With none selected, the first. */
export function step(ids: readonly string[], id: string | null, by: 1 | -1): string | null {
  const at = id === null ? -1 : ids.indexOf(id);
  return at < 0 ? (ids[0] ?? null) : (ids[at + by] ?? null);
}

/** What the person chose: the day, its tab (null: All) and post, and the queue that post was last seen in. */
export type PreviewSelection = { day: string | null; tab: string | null; id: string | null; order: readonly string[] };
export const EMPTY_SELECTION: PreviewSelection = { day: null, tab: null, id: null, order: [] };

/**
 * What shows, from what was chosen and the posts as they are now. While the review panel has a post open (`openId`) that
 * post is the selected one, its day and channel with it, so nobody approves one post while looking at another; a post
 * this list doesn't hold (another month, no date, filtered out) selects nothing (`elsewhere`). A month without posts
 * shows today, else its 1st.
 */
export function resolvePreview<T extends Post & { status?: string }>({ sel, byDay, days, today, openId, withTabs }: {
  sel: PreviewSelection;
  byDay: ReadonlyMap<string, readonly T[]>;
  days: readonly string[];
  today: string;
  openId: string | null;
  /** The day offers channel tabs: the calendar itself isn't filtered to a channel. */
  withTabs: boolean;
}): { day: string | null; tabs: { key: string; count: number }[]; tab: string | null; all: T[]; queue: T[]; id: string | null; elsewhere: boolean } {
  const postsOf = (d: string) => byDay.get(d) ?? [];
  const openDay = openId === null ? undefined : [...days, NO_DATE].find((d) => postsOf(d).some((p) => p.id === openId));
  const chosen = sel.day !== null && (sel.day === NO_DATE || days.includes(sel.day)) ? sel.day : null;
  const day = openDay ?? chosen ?? openingDay(days, postsOf, today) ?? (days.includes(today) ? today : (days[0] ?? null));
  const all = day ? queueOrder(postsOf(day)) : [];
  const present = withTabs ? dayTabs(all) : [];
  const tabs = present.length > 1 ? present : [];
  const open = openDay === undefined ? undefined : all.find((p) => p.id === openId);
  const tab = tabs.some((t) => t.key === sel.tab) && (!open || tabOf(open.channel) === sel.tab) ? sel.tab : null;
  const queue = tab ? all.filter((p) => tabOf(p.channel) === tab) : all;
  const ids = queue.map((p) => p.id);
  const elsewhere = openId !== null && !open;
  const id = elsewhere ? null : open ? open.id : sel.id === null || day !== sel.day ? (ids[0] ?? null) : ids.includes(sel.id) ? sel.id : afterChange(sel.order, sel.id, ids);
  return { day, tabs, tab, all, queue, id, elsewhere };
}

/** A ?day= value: a real YYYY-MM-DD or NO_DATE, else null. */
export function parseDay(raw: string | null): string | null {
  if (raw === NO_DATE) return raw;
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const at = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(raw) ? raw : null;
}

/** A ?show= value: a post's id, else null. */
export const parseShow = (raw: string | null): string | null => (raw && /^[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : null);

/** The day and post an address names (?day=&show=). */
export type PreviewLink = { day: string | null; show: string | null };

/** A query string with the day and post Preview shows, or without either (null), keeping every other parameter. */
export function withPreviewLink(search: string, link: PreviewLink | null): string {
  const q = new URLSearchParams(search);
  for (const k of ["day", "show"] as const) {
    const v = link?.[k];
    if (v) q.set(k, v);
    else q.delete(k);
  }
  return q.toString();
}

/** Read previews by key, oldest first; `value` null while its read is out. */
export type Kept<T> = Map<string, { at: number; read: Promise<T>; value: T | null }>;
const KEEP_MOST = 30;
/** Short: whether a post can go out also hangs on its account and products, which its revision doesn't name. */
const KEEP_MS = 60_000;

/** What was read for `key`, while it may still be shown; else null. */
export function keptValue<T>(kept: Kept<T>, key: string, now: number): T | null {
  const hit = kept.get(key);
  return hit && now - hit.at < KEEP_MS ? hit.value : null;
}

/** Reads `key`, joining a read that is out for it or kept. An answer that isn't `ok` is handed on but not kept. */
export function readKept<T>(kept: Kept<T>, key: string, now: number, read: () => Promise<T>, ok: (v: T) => boolean): Promise<T> {
  const hit = kept.get(key);
  if (hit && now - hit.at < KEEP_MS) return hit.read;
  kept.delete(key);
  const entry: { at: number; read: Promise<T>; value: T | null } = {
    at: now,
    value: null,
    read: read().then((v) => {
      if (ok(v)) entry.value = v;
      else if (kept.get(key) === entry) kept.delete(key);
      return v;
    }),
  };
  kept.set(key, entry);
  if (kept.size > KEEP_MOST) kept.delete(kept.keys().next().value!);
  return entry.read;
}

/** The month (m from 0) of a YYYY-MM-DD day; null for NO_DATE, which is in none. */
export const monthOfDay = (day: string): { y: number; m: number } | null => (day === NO_DATE ? null : { y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)) - 1 });
