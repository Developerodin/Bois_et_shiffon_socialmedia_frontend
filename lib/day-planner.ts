import { datePassed, onChannel } from "@/lib/calendar-filter";
import type { ChannelState } from "@/lib/social-channels";
import { zoneDay } from "@/lib/zoned-time";
import { channelsOf, OPEN_STATUSES, PLATFORM_KEYS, platformOfChannel, postDateMode, postGroup, STATUS_GROUPS, type PlatformKey } from "@/shared";

/**
 * The calendar's day planner (components/calendar/day-planner.tsx), its rules: what a day holds in words, what is planned
 * next and on which channel, the posts still to date and the ones to copy. Facts from the posts only: no goal exists in
 * the data, so none is measured.
 */

type Post = { id: string; channel: string; status: string; scheduledFor: string | null; brief?: unknown; byHand?: boolean };

/** Whether a post counts as planned on its day. A rejected or cancelled one doesn't, but is still there: `asideText` says so. */
export const isPlanned = (p: { status?: string }) => p.status !== "REJECTED" && p.status !== "CANCELLED";
/** The posts that don't count, in words ("1 rejected"); "" without any. */
export const asideText = (posts: readonly Pick<Post, "status">[]) =>
  ["REJECTED", "CANCELLED"].map((s) => ({ s, n: posts.filter((p) => p.status === s).length })).filter((x) => x.n).map((x) => `${x.n} ${x.s.toLowerCase()}`).join(", ");

const passes = (p: Post, channel?: string) => !channel || onChannel({ channel: p.channel, brief: p.brief }, channel);
const time = (p: Post) => Date.parse(p.scheduledFor ?? "");

/** The posts that count as planned: with a date, neither rejected nor cancelled, on the calendar's channel filter. */
export const plannedPosts = <T extends Post>(posts: readonly T[], channel?: string): T[] => posts.filter((p) => p.scheduledFor && isPlanned(p) && passes(p, channel));

export const isOut = (p: Pick<Post, "status">) => (STATUS_GROUPS.published as readonly string[]).includes(p.status);
/** Its time is over and it isn't out: overdue by the app's own rule, or blocked (datePassed). */
export const isMissed = (p: Post, now: Date) => isPlanned(p) && !isOut(p) && datePassed(p, now);

/** A day's posts in words, what is behind first: "2 published, 1 missed", "3 scheduled, 1 awaiting approval". */
export function dayWords(posts: readonly Post[], now: Date): string {
  const missed = posts.filter((p) => isMissed(p, now));
  const rest = posts.filter((p) => !missed.includes(p));
  const n = (of: readonly string[]) => rest.filter((p) => of.includes(p.status)).length;
  return [
    [n(STATUS_GROUPS.published), "published"], [missed.length, "missed"], [n(STATUS_GROUPS.scheduled), "scheduled"], [n(STATUS_GROUPS.approved), "approved"],
    [n(STATUS_GROUPS.awaiting), "awaiting approval"], [n(STATUS_GROUPS.toWrite), "to write"], [n(["BLOCKED"]), "blocked"], [n(["REJECTED"]), "rejected"], [n(["CANCELLED"]), "cancelled"],
  ].filter(([k]) => k).map(([k, word]) => `${k} ${word}`).join(", ");
}

/** What was published or missed, newest first; with `upTo`, up to and including that day. */
export const goneBy = <T extends Post>(posts: readonly T[], now: Date, channel?: string, upTo?: { day: string; zone: string }): T[] =>
  posts.filter((p) => p.scheduledFor && (!upTo || zoneDay(new Date(p.scheduledFor), upTo.zone) <= upTo.day) && passes(p, channel) && ((isOut(p) && time(p) <= now.getTime()) || isMissed(p, now))).sort((a, b) => time(b) - time(a));

const isOpen = (p: Pick<Post, "status">) => (OPEN_STATUSES as readonly string[]).includes(p.status);
/** What is still to go out, soonest first. */
export const comingPosts = <T extends Post>(posts: readonly T[], now: Date, channel?: string): T[] =>
  posts.filter((p) => isOpen(p) && time(p) > now.getTime() && passes(p, channel)).sort((a, b) => time(a) - time(b));
/** The server's list holds at most 200 open posts, the soonest: with that many, a count of what is planned is "at least". */
export const openCut = (list: readonly Pick<Post, "status">[]) => list.filter(isOpen).length >= 200;

/** A channel of the calendar's pills with what is planned on it. */
export type ChannelPlan<T> = ChannelState & { planned: number; next: T | null };
/**
 * The Channels column's rows, from the pills' own states: what needs a person first (posts planned with no working account, a
 * login to renew), then the channels with nothing planned, then the rest. Under a channel filter a post counts as that
 * filter shows it (a reel marked for Facebook is Facebook's too), else once, on the network it is made for.
 */
export function channelPlans<T extends Post>(states: readonly ChannelState[], coming: readonly T[], channel?: string): ChannelPlan<T>[] {
  const wanted = platformsOf(channel);
  const rank = (r: ChannelPlan<T>) => (r.kind === "reconnect" || (r.kind === "none" && r.planned) ? 0 : r.planned ? 2 : 1);
  return states
    .filter((s) => channelsOf(s.filter).some((c) => wanted.includes(platformOfChannel(c)!)))
    .map((s) => {
      const mine = coming.filter((p) => (channel ? passes(p, s.filter) : channelsOf(s.filter).includes(p.channel)));
      return { ...s, planned: mine.length, next: mine[0] ?? null };
    })
    .sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? b.planned - a.planned : 0));
}

/** An idea's stored window holds the day (YYYY-MM-DD in `zone`). One without a window never says so. */
export function coversDay(o: { windowStartsAt?: string | null; windowEndsAt?: string | null }, day: string, zone: string): boolean {
  if (!o.windowEndsAt) return false;
  return (!o.windowStartsAt || zoneDay(new Date(o.windowStartsAt), zone) <= day) && day <= zoneDay(new Date(o.windowEndsAt), zone);
}

/** The platforms a channel filter covers; all of them without one. */
export const platformsOf = (channel?: string): PlatformKey[] => {
  const on = channel ? channelsOf(channel).map(platformOfChannel) : PLATFORM_KEYS;
  return PLATFORM_KEYS.filter((k) => on.includes(k));
};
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
    .filter((p) => !p.scheduledFor && postDateMode(p.status) === "free" && passes(p, channel))
    .sort((a, b) => place(a) - place(b));

/**
 * Posts to copy to another channel: what is out first, then what was planned and didn't go out, newest first; then what is
 * still to come, soonest first (the server gives a copy of those the same date, which the planner offers to change). Posts
 * made together once.
 */
export function postsToCopy<T extends Post>(posts: readonly T[], can: (p: T) => boolean, channel?: string): T[] {
  const now = Date.now();
  const place = (p: T) => (time(p) > now ? 2 : isOut(p) ? 0 : 1);
  const seen = new Set<string>();
  return posts
    .filter((p) => p.scheduledFor && can(p) && passes(p, channel))
    .sort((a, b) => place(a) - place(b) || (place(a) === 2 ? time(a) - time(b) : time(b) - time(a)))
    .filter((p) => !seen.has(postGroup(p)) && !!seen.add(postGroup(p)));
}
