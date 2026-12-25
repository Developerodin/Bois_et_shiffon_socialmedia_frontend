import type { Connection, Provider } from "@/components/settings/api";
import { channelsOf, onChannel, type CalendarItem } from "@/lib/calendar-filter";
import { channelLabel } from "@/lib/post-labels";
import { connectionBadge, type Tone } from "@/lib/status";
import { zoneDay } from "@/lib/zoned-time";
import { CHANNEL_SPEC, LINKEDIN_NOT_YET, OPEN_STATUSES, postsByHand, STATUS_GROUPS, type SpecChannel } from "@/shared";

/** The Settings tab where channels are connected and reconnected. */
export const CONNECTIONS_PAGE = "/settings?tab=connections";
/** Instead of a link there, for people without integrations.manage. */
export const NEEDS_CONNECTOR = "Someone who manages connections needs to connect it.";

/** A connection's provider as people name it ("on Facebook", "Instagram needs reconnecting"). */
export const PROVIDER_NAME: Readonly<Record<string, string>> = { META: "Facebook", INSTAGRAM: "Instagram", THREADS: "Threads", PINTEREST: "Pinterest", LINKEDIN: "LinkedIn", X: "X", YOUTUBE: "YouTube" };

/**
 * The networks whose row stays in view while the server can't connect them (owner, 2026-12-18), with what it says then.
 * Their posts go by hand until an account is connected (CHANNEL_SPEC handWhenUnconnected).
 */
export const NOT_YET: Readonly<Record<string, string>> = {
  LINKEDIN: LINKEDIN_NOT_YET,
  X: "Connecting isn't available yet. You can still write and approve X posts, and post them by hand.",
};

/** The next planned post on a channel, as GET content/summary sends it. */
export type NextPost = { id: string; title: string; scheduledFor: string; status: string; /** See ContentItem. */ wontGoOut?: string };
/** One channel's line of GET content/summary. */
/**
 * `disconnected`: future open posts that can't go out because the channel isn't connected. `byHand`: this brand posts it
 * by hand now (postedByHand). Both absent from older servers.
 */
export type ChannelSummary = { channel: string; awaiting: number; next: NextPost | null; disconnected?: number; byHand?: boolean; /** Only on X: its account has X Premium. */ premium?: boolean };

/**
 * The connection each channel publishes through; null: no publishing API, posted by hand (and LinkedIn
 * and X are too while no account is connected: postedByHand, handNow). Mirrors the server's
 * CHANNEL_PROVIDER (server/services/publishing.ts): Facebook goes through a Facebook Pages login (META) and every
 * Instagram format through its own Instagram login (INSTAGRAM), two separate connections.
 */
export const CHANNEL_PROVIDER: Readonly<Record<string, Provider | null>> = {
  FACEBOOK_POST: "META",
  FACEBOOK_REEL: "META",
  FACEBOOK_STORY: "META",
  INSTAGRAM_POST: "INSTAGRAM",
  INSTAGRAM_CAROUSEL: "INSTAGRAM",
  INSTAGRAM_REEL: "INSTAGRAM",
  INSTAGRAM_STORY: "INSTAGRAM",
  PINTEREST_PIN: "PINTEREST",
  THREADS_POST: "THREADS",
  LINKEDIN_POST: "LINKEDIN",
  X_POST: "X",
  YOUTUBE_VIDEO: "YOUTUBE",
};

/**
 * Whether a brand posts a channel by hand. `byHand`: the server's answer, which decides. A server from before that field
 * can't post to LinkedIn or X at all, so without it both are by hand.
 */
export const postedByHand = (channel: string, byHand?: boolean): boolean => byHand ?? (CHANNEL_PROVIDER[channel] === null || !!CHANNEL_SPEC[channel as SpecChannel]?.handWhenUnconnected);

/** The same for a calendar channel filter (a channel or a group), from GET content/summary. */
export const rowByHand = (summary: readonly ChannelSummary[], filter: string): boolean => channelsOf(filter).every((c) => postedByHand(c, summary.find((s) => s.channel === c)?.byHand));

/** The same where only the brand's connections are at hand (the server's own rule, shared postsByHand). */
export const handNow = (filter: string, connections: readonly Connection[]): boolean => channelsOf(filter).every((c) => !Object.hasOwn(CHANNEL_SPEC, c) || postsByHand(c as SpecChannel, connections));

/** The connections a calendar channel filter (a channel or a group) publishes through, each once; none: always posted by hand. */
export function providersOf(filter: string): Provider[] {
  const out: Provider[] = [];
  for (const c of channelsOf(filter)) {
    const p = CHANNEL_PROVIDER[c];
    if (p && !out.includes(p)) out.push(p);
  }
  return out;
}

/**
 * The Social & Content page's rows, in order; a channel calendar's header names its channel from them too. `filter`:
 * the calendar's cf_channel value the row opens (a channel or a channel group); its connections are providersOf(filter).
 * The Blog row is the page's own (it links to /blog, not the calendar).
 */
export const SOCIAL_ROWS = [
  { key: "meta", label: "Meta", blurb: "Facebook Pages · Instagram", filter: "meta" },
  { key: "instagram", label: "Instagram", blurb: "Posts, carousels, Reels and stories", filter: "instagram" },
  { key: "pinterest", label: channelLabel("PINTEREST_PIN"), blurb: "Pins that lead to your store", filter: "PINTEREST_PIN" },
  { key: "linkedin", label: channelLabel("LINKEDIN_POST"), blurb: "Company page updates", filter: "LINKEDIN_POST" },
  { key: "x", label: channelLabel("X_POST"), blurb: "Short posts", filter: "X_POST" },
  { key: "threads", label: channelLabel("THREADS_POST"), blurb: "Conversation posts", filter: "THREADS_POST" },
  { key: "youtube", label: channelLabel("YOUTUBE_VIDEO"), blurb: "Shorts and videos", filter: "YOUTUBE_VIDEO" },
] as const satisfies readonly { key: string; label: string; blurb: string; filter: string }[];
export type SocialRow = (typeof SOCIAL_ROWS)[number];

/** A channel filter's short name for a heading: a row's name ("Meta", "Instagram"), "Facebook" for its group (no row of its own), else the channel's label. */
export const channelName = (filter: string): string => SOCIAL_ROWS.find((r) => r.filter === filter)?.label ?? channelLabel(filter === "facebook" ? "FACEBOOK_POST" : filter);

/** A row's future posts that can't go out because its channel isn't connected, summed over its channels (owner answer 6). */
export function rowDisconnected(summary: readonly ChannelSummary[], filter: string): number {
  return summary.filter((s) => channelsOf(filter).includes(s.channel)).reduce((n, l) => n + (l.disconnected ?? 0), 0);
}

/** A row's posts awaiting approval (summed over its channels) and its earliest next post. */
export function rowSummary(summary: readonly ChannelSummary[], filter: string): { awaiting: number; next: NextPost | null } {
  const lines = summary.filter((s) => channelsOf(filter).includes(s.channel));
  let next: NextPost | null = null;
  for (const l of lines) if (l.next && (!next || new Date(l.next.scheduledFor).getTime() < new Date(next.scheduledFor).getTime())) next = l.next;
  return { awaiting: lines.reduce((n, l) => n + l.awaiting, 0), next };
}

export type ConnectionLine = { provider: Provider; name: string; tone: Tone; label: string };

/**
 * Each of a row's connections as a badge: none → "Not connected"; any account not working → "Needs reconnect" (the worst
 * wins when a provider has several); else "Connected". `names`: the providers' labels from GET connections.
 * "byHand": the row has no publishing connection.
 */
export function connectionLines(providers: readonly Provider[], connections: readonly Connection[], names: ReadonlyMap<string, string>): ConnectionLine[] | "byHand" {
  if (!providers.length) return "byHand";
  return providers.map((provider) => {
    const mine = connections.filter((c) => c.provider === provider);
    const name = names.get(provider) ?? provider;
    if (!mine.length) return { provider, name, tone: "muted", label: "Not connected" };
    return { provider, name, ...connectionBadge(mine.find((c) => c.status !== "ACTIVE")?.status ?? "ACTIVE") };
  });
}

export type ConnectionKind = "connected" | "partial" | "reconnect" | "none" | "manual";
/** A channel's connection as one state, with the per-connection lines behind it (none when posted by hand). */
export type ConnectionState = { kind: ConnectionKind; label: string; tone: Tone; lines: ConnectionLine[] };

/**
 * One state from a channel's connections (GET connections), so the Meta and Instagram rows and a channel's calendar
 * read the same records: no connection to publish through → Manual publishing; every connection working → Connected;
 * some working → Partially connected (Meta with only one of Facebook Pages and Instagram); none working but one on
 * record → Needs reconnect; else Not connected.
 */
export function connectionState(providers: readonly Provider[], connections: readonly Connection[], names: ReadonlyMap<string, string>): ConnectionState {
  const lines = connectionLines(providers, connections, names);
  if (lines === "byHand") return { kind: "manual", label: "Manual publishing", tone: "muted", lines: [] };
  const good = lines.filter((l) => l.tone === "good").length;
  if (good === lines.length) return { kind: "connected", label: "Connected", tone: "good", lines };
  if (good) return { kind: "partial", label: "Partially connected", tone: "warn", lines };
  if (lines.some((l) => l.tone === "bad")) return { kind: "reconnect", label: "Needs reconnect", tone: "bad", lines };
  return { kind: "none", label: "Not connected", tone: "muted", lines };
}

/** One of the calendar's channels as its connection stands. `closed`: the server can't connect it now (NOT_YET). */
export type ChannelState = { filter: string; name: string; kind: ConnectionKind; label: string; closed: boolean };
/**
 * The state of each channel filter, from GET connections: the calendar's pills and its Channels column both show these. A
 * channel without an account that is posted by hand then is "manual", as on the Social & Content page.
 */
export const channelStates = (filters: readonly string[], conns: { list: readonly Connection[]; names: ReadonlyMap<string, string>; open?: ReadonlySet<string> }): ChannelState[] =>
  filters.map((filter) => {
    const providers = providersOf(filter);
    const { kind, label } = connectionState(handNow(filter, conns.list) ? [] : providers, conns.list, conns.names);
    return { filter, name: channelName(filter), kind, label, closed: providers.some((p) => p in NOT_YET && !conns.open?.has(p)) };
  });

/**
 * The working accounts behind a row, in its providers' order ("Bois & Chiffons · @boisandchiffons" for Meta): the Page
 * and the Instagram handle each named, so Meta's two connections read separately. A provider with several working
 * accounts shows its first and "+N".
 */
export function accountNames(providers: readonly Provider[], connections: readonly Connection[]): string {
  return providers
    .map((p) => connections.filter((c) => c.provider === p && c.status === "ACTIVE").map((c) => c.displayName))
    .filter((names) => names.length)
    .map((names) => (names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0]))
    .join(" · ");
}

/** Every connection a channel row publishes through (Facebook Pages, Instagram, Pinterest, LinkedIn, X, Threads, YouTube). */
const SOCIAL_PROVIDERS: ReadonlySet<Provider> = new Set(SOCIAL_ROWS.flatMap((r) => providersOf(r.filter)));

/**
 * The page's three figures. `accounts`: working accounts on the channels' connections (null when the role can't see
 * connections or they haven't loaded). `scheduled`: posts in the calendar's list with status Scheduled, as its Scheduled
 * filter counts them. `awaiting`: posts awaiting approval on every channel, from GET content/summary (the whole table,
 * not the list's window). Summed per channel, never per row: the Meta and Instagram rows share Instagram's posts.
 */
export function landingCounts(summary: readonly ChannelSummary[], items: readonly Pick<CalendarItem, "status">[], connections: readonly Connection[] | null) {
  const scheduled: readonly string[] = STATUS_GROUPS.scheduled;
  return {
    accounts: connections ? connections.filter((c) => SOCIAL_PROVIDERS.has(c.provider) && c.status === "ACTIVE").length : null,
    scheduled: items.filter((i) => scheduled.includes(i.status)).length,
    awaiting: summary.reduce((n, s) => n + s.awaiting, 0),
  };
}

type Listed = Pick<CalendarItem, "id" | "status" | "scheduledFor">;
const UPCOMING: readonly string[] = OPEN_STATUSES.filter((s) => s !== "BLOCKED" && s !== "AWAITING_APPROVAL");
const at = (i: Listed) => (i.scheduledFor ? new Date(i.scheduledFor).getTime() : Infinity);

/**
 * The page's short lists under the channels: posts awaiting approval (soonest first, undated last) and the next dated
 * posts that can still go out (open, not blocked, from now on; those awaiting approval are in the first list, so not
 * repeated). At most `n` each.
 */
export function attentionPosts<T extends Listed>(items: readonly T[], now: Date, n = 5): { awaiting: T[]; upcoming: T[] } {
  const awaitingStatus: readonly string[] = STATUS_GROUPS.awaiting;
  const awaiting = items.filter((i) => awaitingStatus.includes(i.status)).sort((a, b) => at(a) - at(b));
  const upcoming = items.filter((i) => UPCOMING.includes(i.status) && at(i) >= now.getTime() && at(i) < Infinity).sort((a, b) => at(a) - at(b));
  return { awaiting: awaiting.slice(0, n), upcoming: upcoming.slice(0, n) };
}

/**
 * A channel calendar's counts over the posts it has loaded, in the calendar's status groups: scheduled, awaiting approval
 * and published. `month` (the Month view's, in `zone`, the brand's): only posts dated in it; without it, every post given (the
 * List view's open posts and last 30 days of changes).
 */
export function channelCounts(items: readonly Pick<CalendarItem, "channel" | "status" | "scheduledFor" | "brief">[], filter: string, month: { y: number; m: number } | undefined, zone: string) {
  const inMonth = (iso: string | null) => {
    if (!month) return true;
    if (!iso) return false;
    return zoneDay(new Date(iso), zone).slice(0, 7) === `${month.y}-${String(month.m + 1).padStart(2, "0")}`;
  };
  const mine = items.filter((i) => onChannel(i, filter) && inMonth(i.scheduledFor));
  const count = (group: readonly string[]) => mine.filter((i) => group.includes(i.status)).length;
  return { scheduled: count(STATUS_GROUPS.scheduled), awaiting: count(STATUS_GROUPS.awaiting), published: count(STATUS_GROUPS.published) };
}
