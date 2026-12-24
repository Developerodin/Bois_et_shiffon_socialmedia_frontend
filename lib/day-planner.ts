import { onChannel } from "@/lib/calendar-filter";
import { CHANNEL_PROVIDER } from "@/lib/social-channels";
import { addDays, zoneDay } from "@/lib/zoned-time";
import { channelsOf, isChannelGroup, PLATFORM_CHANNELS, PLATFORM_KEYS, platformOfChannel, postDateMode, postGroup, STATUS_GROUPS, type PlatformKey } from "@/shared";

/**
 * The calendar's day planner (components/calendar/day-planner.tsx), its rules: the picked day's week in real counts, the
 * posts still to date and the ones to copy. Facts from the posts only: no goal exists in the data, so none is measured.
 */

type Post = { id: string; channel: string; status: string; scheduledFor: string | null; brief?: unknown };

/** The week of `day` (YYYY-MM-DD), Monday to Sunday, as the calendar's grid draws it. */
export function weekOf(day: string): string[] {
  const monday = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, n) => addDays(monday, n));
}

/** Whether a post counts as planned on its day. A rejected or cancelled one doesn't, but is still there: `asideText` says so. */
export const isPlanned = (p: { status?: string }) => p.status !== "REJECTED" && p.status !== "CANCELLED";
/** The posts that don't count, in words ("1 rejected"); "" without any. */
export const asideText = (posts: readonly Pick<Post, "status">[]) =>
  ["REJECTED", "CANCELLED"].map((s) => ({ s, n: posts.filter((p) => p.status === s).length })).filter((x) => x.n).map((x) => `${x.n} ${x.s.toLowerCase()}`).join(", ");

/** The posts that count as planned: with a date, neither rejected nor cancelled, on the calendar's channel filter. */
export const plannedPosts = <T extends Post>(posts: readonly T[], channel?: string): T[] =>
  posts.filter((p) => p.scheduledFor && isPlanned(p) && (!channel || onChannel({ channel: p.channel, brief: p.brief }, channel)));

const isOut = (p: Post) => (STATUS_GROUPS.published as readonly string[]).includes(p.status);

/** A week's days with how many of `posts` each has (in `zone`, the business's), the total and how many are published. */
export function weekPlan<T extends Post>(posts: readonly T[], week: readonly string[], zone: string) {
  const byDay = new Map(week.map((day) => [day, [] as T[]]));
  for (const p of posts) if (p.scheduledFor) byDay.get(zoneDay(new Date(p.scheduledFor), zone))?.push(p);
  const inWeek = [...byDay.values()].flat();
  const days = week.map((day) => ({ day, count: byDay.get(day)!.length }));
  return { posts: inWeek, byDay, days, total: inWeek.length, onDays: days.filter((d) => d.count > 0).length, published: inWeek.filter(isOut).length };
}

/** The platforms a channel filter covers; all of them without one. */
export const platformsOf = (channel?: string): PlatformKey[] => {
  const on = channel ? channelsOf(channel).map(platformOfChannel) : PLATFORM_KEYS;
  return PLATFORM_KEYS.filter((k) => on.includes(k));
};
/** A platform's calendar filter value (its group, else its one channel) and the connection it publishes through. */
export const platformFilter = (k: PlatformKey): string => (isChannelGroup(k) ? k : PLATFORM_CHANNELS[k][0]);
export const platformProvider = (k: PlatformKey) => CHANNEL_PROVIDER[PLATFORM_CHANNELS[k][0]] ?? null;

/**
 * How many of a week's posts a platform's row says. One rule with the days beside it: under a channel filter theirs
 * (onChannel, where a reel marked for Facebook is Facebook's too), else each post once, on the platform it is made for.
 */
export const countOn = (posts: readonly Post[], k: PlatformKey, channel?: string) =>
  posts.filter((p) => (channel ? onChannel({ channel: p.channel, brief: p.brief }, platformFilter(k)) : platformOfChannel(p.channel) === k)).length;

/**
 * Whether the calendar's list may lack posts without a date: the server reads at most 200, those first. A count of them is
 * then a "+" one.
 */
export const undatedCut = (list: readonly Pick<Post, "scheduledFor">[]) => list.filter((p) => !p.scheduledFor).length >= 200;

/** Furthest along first; a status not listed goes last. */
const NEAREST = ["APPROVED", "AWAITING_APPROVAL", "DRAFT_REVIEW", "BRIEF_READY", "PLANNED"];
const place = (p: Post) => (NEAREST.indexOf(p.status) + NEAREST.length + 1) % (NEAREST.length + 1);

/** The posts without a date that can still get one, the ones nearest to going out first. */
export const draftsToDate = <T extends Post>(posts: readonly T[], channel?: string): T[] =>
  posts
    .filter((p) => !p.scheduledFor && postDateMode(p.status) === "free" && (!channel || onChannel({ channel: p.channel, brief: p.brief }, channel)))
    .sort((a, b) => place(a) - place(b));

/**
 * Posts to copy to another channel, at most `n`: the ones already out first, newest first; posts made together once. Only
 * those whose date has passed: the server gives a copy of any other the same date, not the day being planned.
 */
export function postsToCopy<T extends Post>(posts: readonly T[], can: (p: T) => boolean, channel?: string, n = 4): T[] {
  const at = (p: T) => (p.scheduledFor ? Date.parse(p.scheduledFor) : Infinity);
  const now = Date.now();
  const seen = new Set<string>();
  return posts
    .filter((p) => at(p) < now && can(p) && (!channel || onChannel({ channel: p.channel, brief: p.brief }, channel)))
    .sort((a, b) => Number(isOut(b)) - Number(isOut(a)) || at(b) - at(a))
    .filter((p) => !seen.has(postGroup(p)) && !!seen.add(postGroup(p)))
    .slice(0, n);
}
