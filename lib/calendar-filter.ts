import { POST_STAGES, postStage, type PostStage } from "@/lib/agent-workflow";
import { CHANNEL_LABEL, forFacebookToo } from "@/lib/post-labels";
import { addDays, zoneDay } from "@/lib/zoned-time";
import { CHANNEL_GROUPS, channelsOf, inNextWeek, isBlocked, isChannelGroup, isOverdue, MAX_FILTER_PRODUCTS, STATUS_GROUPS } from "@/shared";

// The channel groups (meta, instagram) live in shared/ so the calendar export takes the same values.
export { CHANNEL_GROUPS, channelsOf, isBlocked, isOverdue };

/**
 * Its date has passed and it hasn't gone out: isOverdue, plus a blocked post, which the overdue counts leave to
 * "blocked". Two instants compared, so the same in every time zone; a date that can't be read hasn't passed.
 */
export const datePassed = (p: Parameters<typeof isOverdue>[0], now: Date): boolean =>
  Date.parse(p.scheduledFor ?? "") < now.getTime() && (p.status === "BLOCKED" || isOverdue(p, now));

/** A post waiting for someone to approve it (Today's count and the decisions box). */
export const isAwaiting = (p: { status: string }): boolean => (STATUS_GROUPS.awaiting as readonly string[]).includes(p.status);

/** The parts of a calendar post the filters read; ContentItem satisfies it. */
export type CalendarItem = {
  id: string;
  channel: string;
  status: string;
  scheduledFor: string | null;
  publishIssue: "FAILED" | "CHECK" | null;
  byHand?: boolean;
  campaignId?: string | null;
  /** Older servers omit it: undefined reads as unassigned. */
  owner?: { id: string; name: string | null } | null;
  latest: { check?: { overall: string } | null } | null;
  /** Read for a reel meant for Facebook too (forFacebookToo): Facebook's filter keeps it. */
  brief?: unknown;
  /** Catalogue products the post features; older servers omit it (read as none). */
  productIds?: string[];
  /** Made in the reels studio (its agent stages happen in Reels). */
  studio?: boolean;
};

export type StatusGroup = keyof typeof STATUS_GROUPS;
/** product: posts naming any of these catalogue products (GET content?product= reads them; the list tests them too).
 * stage: the agent stage (postStage). */
export type CalendarFilter = { channel?: string; status?: StatusGroup; campaignId?: string; owner?: "me" | "none"; need?: "overdue" | "blocked" | "week"; product?: string[]; stage?: PostStage };


const PUBLISHED: readonly string[] = STATUS_GROUPS.published;

/**
 * The Channel filter's choices: each group some present channel belongs to, then the present channels, then the
 * current value if it is neither (a group, or a channel with no posts yet, opened from the Social & Content page), so
 * the pill never reads "All channels" while a filter is on.
 */
export function channelOptions(present: readonly string[], current?: string): string[] {
  const groups = Object.keys(CHANNEL_GROUPS).filter((g) => g === current || channelsOf(g).some((c) => present.includes(c)));
  const out = [...groups, ...present];
  return current && !out.includes(current) ? [...out, current] : out;
}

/**
 * "Next 7 days": not yet published, from now to the end of the 7th day. With `zone` (the brand's) whole days, today and
 * the 6 after it there, so a day is never cut in half (N1: on 11 Dec a 10:00 post showed and an 11:00 one didn't).
 * Without it, 7 × 24 h from now, as before.
 */
export function isThisWeek(i: Pick<CalendarItem, "status" | "scheduledFor">, now: Date, zone?: string): boolean {
  if (PUBLISHED.includes(i.status) || !inNextWeek(i.scheduledFor, now)) return false;
  return !zone || zoneDay(new Date(i.scheduledFor!), zone) <= addDays(zoneDay(now, zone), 6);
}

/** The owner line, matching the Unassigned filter: no owner is "Unassigned"; an owner the server sent no name for is still someone. */
export function ownerLabel(owner: CalendarItem["owner"]): string {
  return owner == null ? "Unassigned" : owner.name || "A team member";
}

/** Whether a post shows under a channel filter: its own channel's, or Facebook's when it is meant for both. */
export const onChannel = (i: Pick<CalendarItem, "channel" | "brief">, filter: string): boolean => {
  const channels = channelsOf(filter);
  return channels.includes(i.channel) || (forFacebookToo(i) && channels.includes("FACEBOOK_POST"));
};

export function filterItems<T extends CalendarItem>(items: T[], f: CalendarFilter, me: string | null, now: Date, zone?: string): T[] {
  return items.filter(
    (i) =>
      (!f.channel || onChannel(i, f.channel)) &&
      (!f.status || (STATUS_GROUPS[f.status] as readonly string[]).includes(i.status)) &&
      (!f.campaignId || i.campaignId === f.campaignId) &&
      (f.owner !== "me" || !me || i.owner?.id === me) &&
      (f.owner !== "none" || i.owner == null) &&
      (f.need !== "overdue" || isOverdue(i, now)) &&
      (f.need !== "blocked" || isBlocked(i)) &&
      (f.need !== "week" || isThisWeek(i, now, zone)) &&
      (!f.product?.length || (i.productIds ?? []).some((p) => f.product!.includes(p))) &&
      (!f.stage || postStage(i) === f.stage),
  );
}

/**
 * The filter to test on posts the server already read for it: without the product test once the server applied it
 * (its answer names `filterProducts`), since it matches every variant of a picked product and a post may store a
 * sibling's id. The window's posts, or an older server's answer, are tested in full.
 */
export function localFilter(f: CalendarFilter, answer: { filterProducts?: unknown } | null | undefined): CalendarFilter {
  if (!f.product || answer?.filterProducts === undefined) return f;
  const rest = { ...f };
  delete rest.product;
  return rest;
}

const KEYS = ["channel", "status", "campaignId", "owner", "need", "product", "stage"] as const;
const param = (k: (typeof KEYS)[number]) => `cf_${k}`;
const OWNERS = ["me", "none"], NEEDS = ["overdue", "blocked", "week"];
const PRODUCT_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** A filter value as URL text: product ids comma-joined; an empty list is no value. */
const text = (v: CalendarFilter[(typeof KEYS)[number]]): string => (Array.isArray(v) ? v.join(",") : (v ?? ""));

export function filterFromSearch(q: URLSearchParams): CalendarFilter {
  const f: CalendarFilter = {};
  const channel = q.get("cf_channel"), status = q.get("cf_status"), campaignId = q.get("cf_campaignId"), owner = q.get("cf_owner"), need = q.get("cf_need");
  if (channel && (isChannelGroup(channel) || Object.hasOwn(CHANNEL_LABEL, channel))) f.channel = channel;
  if (status && Object.hasOwn(STATUS_GROUPS, status)) f.status = status as StatusGroup;
  if (campaignId) f.campaignId = campaignId;
  if (owner && OWNERS.includes(owner)) f.owner = owner as "me" | "none";
  if (need && NEEDS.includes(need)) f.need = need as NonNullable<CalendarFilter["need"]>;
  const product = [...new Set((q.get("cf_product") ?? "").split(",").map((s) => s.trim()).filter((s) => PRODUCT_ID.test(s)))].slice(0, MAX_FILTER_PRODUCTS);
  if (product.length) f.product = product;
  const stage = q.get("cf_stage");
  if (stage && (POST_STAGES as readonly string[]).includes(stage)) f.stage = stage as PostStage;
  return f;
}

/** The filter as query-string text without the leading "?" (empty for no filter). */
export function filterToSearch(f: CalendarFilter): string {
  const q = new URLSearchParams();
  for (const k of KEYS) if (text(f[k])) q.set(param(k), text(f[k]));
  return q.toString();
}

/** The Content calendar page with this filter, and the post open in its peek when given. */
export function calendarHref(f: CalendarFilter, post?: string): string {
  const q = new URLSearchParams(filterToSearch(f));
  if (post) q.set("post", post);
  const s = q.toString();
  return s ? `/calendar?${s}` : "/calendar";
}

/** Replace the cf_ params in a query string with this filter's, keeping every other param. */
export function withFilter(search: string, f: CalendarFilter): string {
  const q = new URLSearchParams(search);
  for (const k of KEYS) q.delete(param(k));
  for (const [k, v] of new URLSearchParams(filterToSearch(f))) q.set(k, v);
  return q.toString();
}

/** How many filters are set, for the Filters button's count. Not the channel: its pills sit above the calendar, outside Filters. */
export const activeFilterCount = (f: CalendarFilter): number => KEYS.filter((k) => k !== "channel" && text(f[k])).length;
