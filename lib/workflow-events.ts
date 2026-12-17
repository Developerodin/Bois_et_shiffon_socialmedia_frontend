import type { AgentEvent } from "@/components/agents/api";
import { CHANNEL_LABEL, channelLabel } from "@/lib/post-labels";
import type { WorkflowStage, WorkflowView } from "@/shared";

/**
 * The workflow dialog's activity feed: the pure parts. Lines come only from the running stage's real agent events
 * (GET .../agent-events?runId=), each worded for people by a known pattern of what the agents log (server
 * agents/engine.ts and agents/definitions/{scout,planner,brief,creator,quality}.ts, stories/writer.ts). Whitelist:
 * a message no pattern knows shows nothing, so error text ("Attempt failed, will retry: <raw>", "Failed: …",
 * "Story not saved (<error>)") never reaches the feed. A new message an agent starts logging shows only once it gets
 * a pattern here.
 */

/** Lines the feed shows at most. */
export const FEED_MAX = 3;
const TITLE_MAX = 60;

/** A post or idea title as the feed quotes it: one line, cut to TITLE_MAX. Shown as plain text (React escapes it). */
function quote(t: string) {
  const s = t.replace(/\s+/g, " ").trim();
  return `“${s.length > TITLE_MAX ? `${s.slice(0, TITLE_MAX - 1).trimEnd()}…` : s}”`;
}
const plural = (n: string, one: string, many = `${one}s`) => `${n} ${n === "1" ? one : many}`;
/** The Planner logs a channel as "instagram post" (its enum, lowercased, spaces for _). */
const channel = (logged: string) => channelLabel(logged.trim().toUpperCase().replace(/ /g, "_"));
/**
 * A channel as the thing being written ("Writing the Threads post"): CHANNEL_LABEL names some channels by network
 * alone, which reads well after "for" (the Planner's lines) but not after "the".
 */
const POST_NOUN: Record<string, string> = {
  FACEBOOK_POST: "Facebook post", PINTEREST_PIN: "Pinterest Pin", THREADS_POST: "Threads post", LINKEDIN_POST: "LinkedIn post", X_POST: "X post", YOUTUBE_VIDEO: "YouTube video",
};
const postNoun = (logged: string) => {
  const c = logged.trim().toUpperCase().replace(/ /g, "_");
  return POST_NOUN[c] ?? channelLabel(c);
};
/** A YYYY-MM-DD day as "3 Dec" (the day itself: read as UTC so no timezone shifts it). */
const day = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

/** The channels as the agents log them ("instagram post": the enum lowercased, spaces for _); nothing else reads as one. */
const CHANNELS = Object.keys(CHANNEL_LABEL).map((c) => c.toLowerCase().replace(/_/g, " ")).join("|");
const AGENT_NAMES = "Opportunities|Planner|Brief writer|Creator|Quality check";
const RULES: readonly (readonly [RegExp, (m: RegExpMatchArray) => string])[] = [
  [new RegExp(`^(?:${AGENT_NAMES}) started$`), () => "Started work"],
  [new RegExp(`^(?:${AGENT_NAMES}) finished$`), () => "Finished"],
  // Scout
  [/^Looking for seasonal moments, trends and customer questions$/, () => "Looking for seasonal moments, trends and customer questions"],
  [/^Analysing business context$/, () => "Analysing business context"],
  [/^Reading the product catalogue$/, () => "Reading the product catalogue"],
  [/^Evaluating content opportunities$/, () => "Evaluating content opportunities"],
  [/^Recommend: (.+)$/, (m) => `Recommended ${quote(m[1]!)}`],
  [/^Hold: (.+)$/, (m) => `Kept ${quote(m[1]!)} for later`],
  [/^Reject: (.+)$/, (m) => `Passed on ${quote(m[1]!)}`],
  [/^(\d+) new idea\(s\), (\d+) refreshed$/, (m) => `Found ${plural(m[1]!, "new idea", "new ideas")}${m[2] === "0" ? "" : `, ${m[2]} refreshed`}`],
  // Planner
  [/^Checking campaigns and priorities$/, () => "Checking campaigns and priorities"],
  [/^Reading the chosen products$/, () => "Reading the chosen products"],
  [/^Finding free dates on the calendar$/, () => "Finding free dates on the calendar"],
  [/^Planning (\d+) idea\(s\)(?: and (\d+) campaign\(s\) or priorities)?$/, (m) => `Planning ${plural(m[1]!, "idea")}${m[2] ? ` with ${plural(m[2], "campaign")} or priorities` : ""}`],
  [new RegExp(`^Planned (${CHANNELS}) for (\\d{4}-\\d{2}-\\d{2}): (.+)$`), (m) => `Planned ${quote(m[3]!)} for ${channel(m[1]!)}, ${day(m[2]!)}`],
  [new RegExp(`^Planned (${CHANNELS}) \\(no free slot in 30 days\\): (.+)$`), (m) => `Planned ${quote(m[2]!)} for ${channel(m[1]!)}, no free date in the next 30 days`],
  // A WARN of a workflow with several accounts on a channel: its post limit fell between one post's copies.
  [/^The workflow's \d+-post limit is reached: the posts left were not planned\. "(.+)" is planned for (\d+) of its (\d+) destinations$/, (m) => `Post limit reached: ${quote(m[1]!)} is planned for ${m[2]} of its ${m[3]} accounts, and the posts after it aren't planned`],
  // A WARN: posts this run wrote for an idea its person snoozed, dismissed or archived meanwhile, cancelled; and the INFO
  // the run ends with when that left it nothing (the engine logs a NothingToDoError's text as it is).
  [/^(\d+) post\(s\) cancelled: their idea was snoozed, dismissed or archived while planning$/, (m) => `Cancelled ${plural(m[1]!, "post")}: ${m[1] === "1" ? "its idea was" : "their ideas were"} snoozed, dismissed or archived while planning`],
  [/^Nothing to plan: the ideas were snoozed, dismissed or archived while planning$/, () => "Nothing to plan: the ideas were snoozed, dismissed or archived while planning"],
  // Brief writer ("Analysing business context" and "Reading the product catalogue" as Scout's, above)
  [/^Writing a brief: (.+)$/, (m) => `Writing the brief for ${quote(m[1]!)}`],
  [/^Brief ready: (.+)$/, (m) => `Wrote the brief for ${quote(m[1]!)}`],
  // Creator (its stories through stories/writer.ts)
  [/^Drafted v\d+(?: \([^)]*\))?: (.+)$/, (m) => `Wrote the draft for ${quote(m[1]!)}`],
  [/^Revised v\d+(?: \([^)]*\))?: (.+)$/, (m) => `Revised the draft for ${quote(m[1]!)}`],
  [new RegExp(`^(Writing|Revising) the (${CHANNELS}): (.+)$`), (m) => `${m[1]} the ${postNoun(m[2]!)} for ${quote(m[3]!)}`],
  [/^(Wrote|Revised) story v\d+: (.+)$/, (m) => `${m[1]} the story for ${quote(m[2]!)}`],
  [/^(Wrote|Revised) story, preparing its clips: (.+)$/, (m) => `${m[1]} the story for ${quote(m[2]!)}, preparing its clips`],
  // Quality
  [/^Checking product claims: (.+)$/, (m) => `Checking product claims for ${quote(m[1]!)}`],
  [/^Checking the draft: (.+)$/, (m) => `Checking ${quote(m[1]!)}`],
  [/^Ready for approval \(v\d+, \d+ notes?\): (.+)$/, (m) => `Checked ${quote(m[1]!)}: ready for approval`],
  [/^Ready for approval, with notes \(v\d+, (\d+) notes?\): (.+)$/, (m) => `Checked ${quote(m[2]!)}: ready, with ${plural(m[1]!, "note")}`],
  [/^Needs fixes \(v\d+, \d+ notes?\): (.+)$/, (m) => `Checked ${quote(m[1]!)}: needs fixes`],
];

/** An event's message in plain words, or null when it isn't one the feed knows (never shown then). */
export function friendlyLine(message: string): string | null {
  // One line: a title may carry line breaks.
  const one = message.replace(/\s+/g, " ").trim();
  for (const [re, line] of RULES) {
    const m = one.match(re);
    if (m) return line(m);
  }
  return null;
}

export type FeedLine = { id: string; at: string; text: string };

/** The latest FEED_MAX known lines of a run's events (given oldest first), oldest first; ERROR events never. */
export function feedLines(events: readonly AgentEvent[]): FeedLine[] {
  const out: FeedLine[] = [];
  for (let i = events.length - 1; i >= 0 && out.length < FEED_MAX; i--) {
    const e = events[i]!;
    const text = e.level === "ERROR" ? null : friendlyLine(e.message);
    if (text) out.unshift({ id: e.id, at: e.createdAt, text });
  }
  return out;
}

/**
 * The kept lines plus the new events' (read with ?after=), deduped by event id and ordered by it, the latest FEED_MAX.
 * Deduping makes a full resend (an older server ignores ?after= with ?runId=) change nothing.
 */
export function mergeFeedLines(kept: readonly FeedLine[], events: readonly AgentEvent[]): FeedLine[] {
  const byId = new Map(kept.map((l) => [l.id, l]));
  for (const l of feedLines(events)) byId.set(l.id, l);
  return [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id)).slice(-FEED_MAX);
}

/** The stage whose run is running now (the first in stage order) and that run; null when none runs (queued isn't). */
export function runningStage(w: Pick<WorkflowView, "stages">): { stage: WorkflowStage; runId: string } | null {
  const s = w.stages.find((x) => x.state === "running" && x.runId);
  return s ? { stage: s.stage, runId: s.runId! } : null;
}
