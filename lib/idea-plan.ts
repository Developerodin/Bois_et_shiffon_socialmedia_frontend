import { newPostTime } from "@/lib/calendar-month";
import { instantOf, wallIn } from "@/lib/zoned-time";
import { autoPublishNeedsAccount, channelsOf, isReelChannel, type IdeaPlanRefusal, type IdeaPlanRequest, type IdeaPlanStart, type IdeaPost, type PostChannel } from "@/shared";

/* Pure helpers for "Plan post" (an idea onto the calendar by hand) and for naming a post's idea; no React or DOM. */

/** The title of the idea a post came from, when it has one and it isn't the post's own title; else null. */
export function fromIdeaTitle(p: { title: string; opportunity?: { title: string } | null }): string | null {
  const idea = p.opportunity?.title.trim();
  return idea && idea.toLowerCase() !== p.title.trim().toLowerCase() ? idea : null;
}

/** Made by a person, not the agents: the post waits on the calendar for the video they add. */
export const handMade = (channel: string): boolean => isReelChannel(channel);

/**
 * One channel of the window. `at` is the instant that is sent; `wall` is how the fields show it, in the zone chosen.
 * Both are kept so that showing the times in another zone never moves one, not even in the hour a clock change repeats.
 * `at` is null while the fields hold no real time (empty, half typed, or an hour the clocks skip).
 */
export type PlanRow = { channel: PostChannel; on: boolean; connectionId: string | null; wall: string; at: string | null };

/**
 * The account a row starts on. A post that names a LinkedIn Page or an X account goes out there by itself once approved, so among
 * several the person picks (owner, 2026-12-18); the only one is filled in. Elsewhere the first, as auto-publish would.
 */
const firstAccount = (c: IdeaPlanStart["channels"][number]) => (c.accounts.length > 1 && autoPublishNeedsAccount(c.channel) ? null : (c.accounts[0]?.connectionId ?? null));

const wallOf = (at: string | null, zone: string) => (at && !Number.isNaN(Date.parse(at)) ? wallIn(new Date(at), zone) : "");

/**
 * The rows the window starts with: Scout's channels first; those with an account are ticked; each at its next free day.
 * A reel is never ticked at the start, even when Scout suggests it: the agents don't make reels (owner, 2026-12-15).
 * `day`: the calendar day (in `zone`, the business's) it was opened from: every channel then starts on it, at the time New post
 * would (newPostTime); a day that is over changes nothing. `channel`: the calendar's channel filter: only what Scout
 * suggests on it is ticked, with an account or not (the window says what a post without one waits for).
 */
export function startRows(s: IdeaPlanStart, zone: string, day?: string, channel?: string): PlanRow[] {
  const wall = day ? newPostTime(day, new Date(), zone) : null;
  const picked = wall && instantOf(wall, zone)?.toISOString();
  return [...s.channels].sort((a, b) => Number(b.suggested) - Number(a.suggested)).map((c) => {
    const next = picked || c.next;
    return {
      channel: c.channel,
      on: c.suggested && (channel ? channelsOf(channel).includes(c.channel) : c.accounts.length > 0) && !handMade(c.channel),
      connectionId: firstAccount(c),
      wall: wallOf(next, zone),
      at: wallOf(next, zone) ? next : null,
    };
  });
}

/** A time as typed in `zone`. */
export const typeWall = (r: PlanRow, wall: string, zone: string): PlanRow => ({ ...r, wall, at: instantOf(wall, zone)?.toISOString() ?? null });

/** The same instants shown in another zone; a field with no real time yet stays as typed, read in the new zone. */
export const showIn = (rows: readonly PlanRow[], zone: string): PlanRow[] => rows.map((r) => (r.at ? { ...r, wall: wallOf(r.at, zone) } : typeWall(r, r.wall, zone)));

/** The rows against a fresh answer (an account went meanwhile): the choices stay; an account that is gone becomes the first one left, a LinkedIn Page or X account none (the person picks again). */
export const withAccounts = (rows: readonly PlanRow[], s: IdeaPlanStart): PlanRow[] =>
  rows.map((r) => {
    const accounts = s.channels.find((c) => c.channel === r.channel)?.accounts ?? [];
    return accounts.some((a) => a.connectionId === r.connectionId) ? r : { ...r, connectionId: autoPublishNeedsAccount(r.channel) ? null : (accounts[0]?.connectionId ?? null) };
  });

/** A ticked LinkedIn or X row with an account to have and none picked: it isn't sent until one is. */
export const needsPage = (r: PlanRow, s: IdeaPlanStart | null): boolean =>
  r.on && !r.connectionId && autoPublishNeedsAccount(r.channel) && !!s?.channels.find((c) => c.channel === r.channel)?.accounts.length;

/** Whether the person changed anything the window started with (the zone shown is not a change). */
export const rowsChanged = (a: readonly PlanRow[], b: readonly PlanRow[]): boolean =>
  a.some((r, i) => r.on !== b[i]?.on || r.connectionId !== b[i]?.connectionId || r.at !== b[i]?.at || (!r.at && r.wall !== b[i]?.wall));

/** A ticked channel's time has passed (or is now). */
export const rowPast = (r: PlanRow, now: number): boolean => r.at !== null && Date.parse(r.at) <= now;

export const planRequest = (requestId: string, rows: readonly PlanRow[]): IdeaPlanRequest => ({
  requestId,
  posts: rows.flatMap((r) => (r.on && r.at ? [{ channel: r.channel, connectionId: r.connectionId, scheduledFor: r.at }] : [])),
});

/**
 * Whether the posts made are the ones asked for. They differ when an earlier try went through but its answer was lost,
 * and the person changed something before trying again: the server then answers with the first try's posts.
 */
export function madeAsAsked(asked: IdeaPlanRequest["posts"], made: readonly IdeaPost[]): boolean {
  const key = (p: { channel: string; scheduledFor: string | null }) => `${p.channel}|${p.scheduledFor ? Math.floor(Date.parse(p.scheduledFor) / 60_000) : ""}`;
  return asked.map(key).sort().join() === made.map(key).sort().join();
}

/** Each refusal in plain words. */
export const REFUSAL_TEXT: Record<IdeaPlanRefusal, string> = {
  already_planned: "This idea is already planned. Nothing new was added.",
  in_workflow: "This idea is waiting in a workflow. Finish or cancel that workflow first, then plan it here.",
  planner_running: "The Planner is working. Try again in a minute.",
  not_plannable: "This idea can't be planned now: it was dismissed, snoozed, or its time has passed.",
  past_date: "One of the times has passed. Pick a later one.",
  bad_channel: "This idea can't be planned on one of these channels. Choose another.",
  bad_account: "One of the accounts is not connected any more. Check the accounts and try again.",
  same_twice: "The same channel is in the list twice. Choose another account for one of them, or remove it.",
};
/** The refusals about the choices, not the idea: the window goes back to them. */
export const FIX_CHOICES: readonly IdeaPlanRefusal[] = ["past_date", "bad_channel", "bad_account", "same_twice"];
/** The refusals that say the idea moved on since the list was read: the lists are read again. */
export const IDEA_MOVED: readonly IdeaPlanRefusal[] = ["already_planned", "in_workflow", "not_plannable"];
