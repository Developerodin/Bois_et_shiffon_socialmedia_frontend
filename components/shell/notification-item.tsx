"use client";

import { Activity, CircleCheck, Info, ListTodo, TriangleAlert, type LucideIcon } from "lucide-react";
import { notificationMeta, problemText, zoneCity, type AccountProblemId, type NotificationCategory, type NotificationDto } from "@/shared";
import { groupByDay as byKey } from "@/lib/calendar-month";
import { bothTimes, canonicalZone, dayStart, usableZone, yourTime, zonedDayTime, zoneDay, type Zones } from "@/lib/zoned-time";
import { PROVIDER_NAME } from "@/lib/social-channels";
import { scopeLine } from "@/lib/workflow";
import { cn } from "@/lib/utils";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const STAGE_NAME: Record<string, string> = { scout: "Scout", planner: "The Planner", brief: "The Brief writer", creator: "The Creator", quality: "Quality check" };

/**
 * A workflow notice in words: a title and a short explanation (the action is the server's). The numbers are the
 * server's, as they were when it happened; a group (one workflow's unread notices) shows its newest.
 */
export function workflowNoticeText(n: NotificationDto): { title: string; detail: string } | null {
  const w = n.workflow;
  if (!w) return null;
  switch (w.event) {
    case "started":
      return { title: "Workflow started", detail: `${n.actor?.name ?? "Someone"} started creating posts with agents. You'll hear when there's something to review.` };
    case "ideas":
      return { title: "Ideas ready for review", detail: `${plural(w.count, "new content idea is", "new content ideas are")} ready for review.` };
    case "plan":
      return { title: "Plan ready for review", detail: `${plural(w.count, "post has", "posts have")} been planned across your selected channels.` };
    case "briefs":
      return { title: "Briefs ready for review", detail: `${plural(w.count, "brief is", "briefs are")} ready for review.` };
    case "drafts":
      return w.count
        ? { title: "Drafts ready for approval", detail: `${plural(w.count, "draft is", "drafts are")} ready for approval.` }
        : { title: "Workflow finished", detail: "No drafts are waiting for approval." };
    case "blocked":
      return {
        title: "Drafts need attention",
        detail: `${plural(w.count, "draft needs", "drafts need")} attention before approval.${w.ready ? ` ${plural(w.ready, "other is", "others are")} ready.` : ""}`,
      };
    case "failed":
      return { title: "Workflow step failed", detail: `${(w.stage && STAGE_NAME[w.stage]) || "A step"} couldn't finish.` };
    case "cancelled":
      return { title: "Workflow cancelled", detail: `${n.actor?.name ?? "Someone"} cancelled it.` };
    default:
      return { title: "Workflow needs attention", detail: "It stopped before finishing. Open it to see what's left." };
  }
}

/**
 * A post-date notice in words, in the zone it was set in: "Harsh moved this approved post from Tue 9 Dec, 10:00 to
 * Fri 12 Dec, 14:00 Paris time. Approval remains valid." With `viewer` (their browser's zone), the new date in their
 * time too when their clock differs: "Paris time (18:30 your time)", as bothTimes writes it. Null when the notice carries no dates (an older row).
 */
export function postDateText(n: NotificationDto, viewer?: string): string | null {
  const d = n.postDate;
  if (!d) return null;
  const who = n.actor ? n.actor.name : "Someone";
  // A zone this browser can't format (an old browser, a dropped name) reads as UTC, and is named so.
  const tz = usableZone(d.timeZone);
  const brand = tz ?? "UTC";
  const at = (iso: string | null) => (iso ? zonedDayTime(iso, brand) : "no date");
  const verb = d.op === "move" ? "moved this scheduled post" : d.op === "clear" ? "removed the date of this approved post" : "moved this approved post";
  // One "your time", for the date that matters now (the new one; the old one when it was removed): two would crowd it.
  const key = d.to ?? d.from;
  const yours = viewer && key ? yourTime(key, { brand, viewer }) : null;
  const zone = `${tz ? `${zoneCity(canonicalZone(d.timeZone))} time` : "UTC"}${yours ? ` (${yours})` : ""}`;
  if (d.op === "set" && !d.from) return `${who} set this approved post for ${at(d.to)} ${zone}. Approval remains valid.`;
  const span = d.op === "clear" ? ` (was ${at(d.from)})` : ` from ${at(d.from)} to ${at(d.to)}`;
  return `${who} ${verb}${span} ${zone}. Approval remains valid.`;
}


/** A disconnected-channel notice in words: "3 planned Instagram posts can't go out: Instagram isn't connected". */
export function disconnectedText(n: NotificationDto): string {
  const d = n.disconnected;
  if (!d) return "Planned posts can't go out: a channel isn't connected";
  const name = PROVIDER_NAME[d.provider] ?? d.provider;
  return `${d.count === 1 ? "1 planned post" : `${d.count} planned posts`} on ${name} can't go out: ${name} isn't connected`;
}

/** The providers whose accounts can fail, as Connections names them. */
const ACCOUNT_NAME: Readonly<Record<string, string>> = {
  ...PROVIDER_NAME, META_ADS: "Meta Ads", GOOGLE: "Google", GOOGLE_ADS: "Google Ads", GOOGLE_BUSINESS: "Google Business Profile", SHOPIFY: "Shopify", REDDIT: "Reddit",
};
const WEEK = 7 * 86_400_000;

/**
 * An account problem in words: whose account, then the server's sentence. A weekly reminder says since when, as the
 * notice itself is new. `zone`: the brand's, for the day access ends and the day the problem began.
 */
export function accountProblemText(n: NotificationDto, zone?: string): { title: string; description: string | null; context: string | null } {
  const p = n.problem;
  if (!p) return { title: "A connection needs attention", description: null, context: null };
  // The posts sync reads Facebook, Instagram and Threads through one login.
  const name = p.place === "POST_METRICS" ? "Posts sync" : (ACCOUNT_NAME[p.provider] ?? "A connection");
  const day = (iso: string, month: "short" | "long") => new Date(iso).toLocaleDateString(undefined, { timeZone: zone && usableZone(zone) ? zone : undefined, day: "numeric", month });
  if (p.fixedAt) return { title: `Fixed: ${name} works again`, description: null, context: null };
  const text = (p.until && problemText(p.cause as AccountProblemId, name, day(p.until, "long"))) || p.text;
  if (p.attempt) return { title: `${name} couldn't be connected`, description: text, context: null };
  const reminder = new Date(n.createdAt).getTime() - new Date(p.since).getTime() >= WEEK - 86_400_000;
  return { title: `${name} needs attention`, description: text, context: reminder ? `Since ${day(p.since, "short")}` : null };
}

/** What happened, in words. The task's title shows beside it as text (never as HTML). A group says how many. `viewer`: see postDateText. */
export function notificationText(n: NotificationDto, viewer?: string): string {
  const flow = workflowNoticeText(n);
  if (flow) return flow.title;
  const who = n.actor ? n.actor.name : "Someone";
  const c = n.count;
  if (c > 1) {
    switch (n.kind) {
      case "TASK_ASSIGNED":
        return `${c} tasks assigned to you`;
      case "REVIEW_REQUESTED":
        return `${c} tasks waiting for your review`;
      case "TASK_OVERDUE":
        return `${c} of your tasks are overdue`;
      case "TASK_RECHECK":
        return `${c} tasks to recheck`;
      case "TASK_APPROVED":
        return `${c} of your tasks were approved`;
      case "TASK_CHANGES_REQUESTED":
        return `Changes asked for on ${c} of your tasks`;
      case "AD_ALERT":
        return `${c} ads alerts`;
      case "SEO_ALERT":
        return `${c} search traffic alerts`;
      case "POST_DATE":
        return `${c} approved posts changed date`;
      case "PUBLISH_PROBLEM":
        return `${c} approved posts couldn't be scheduled automatically`;
      case "CHANNEL_DISCONNECTED":
        return `${c} channels need connecting for planned posts`;
      default:
        return `${c} task updates`;
    }
  }
  switch (n.kind) {
    case "TASK_ASSIGNED":
      return `${who} assigned you a task`;
    case "REVIEW_REQUESTED":
      return `${who} asked you to review a task`;
    case "TASK_OVERDUE":
      return "A task of yours is overdue";
    case "TASK_RECHECK":
      return "Time to recheck a task";
    case "TASK_APPROVED":
      return `${who} approved your task`;
    case "TASK_CHANGES_REQUESTED":
      return `${who} asked for changes to your task`;
    case "AD_ALERT":
      // Written and cleaned on the server (one line, no control or bidi characters); shown as text, never as HTML.
      return n.alert?.text ?? "Ads alert";
    case "SEO_ALERT":
      // Server text too ("3 pages losing search traffic, e.g. /a"), shown as text.
      return n.alert?.text ?? "Pages losing search traffic";
    case "POST_DATE":
      return postDateText(n, viewer) ?? `${who} changed an approved post's date`;
    case "PUBLISH_PROBLEM":
      // The server's refusal (a PublishingError message), shown as text.
      return n.publishProblem?.message ? `Auto-publish couldn't schedule this post: ${n.publishProblem.message.replace(/\.?$/, ".")}` : "Auto-publish couldn't schedule an approved post.";
    case "CHANNEL_DISCONNECTED":
      return disconnectedText(n);
    case "ACCOUNT_PROBLEM":
      return accountProblemText(n).title;
    default:
      return "A task changed";
  }
}

/** Each category's icon, tint and the words a screen reader hears before the title. Tints use the status tokens. */
const CATEGORY: Record<NotificationCategory, { icon: LucideIcon; tint: string; label: string }> = {
  success: { icon: CircleCheck, tint: "bg-success/10 text-success-ink", label: "Done" },
  action: { icon: ListTodo, tint: "bg-warning/15 text-warning-ink", label: "Action needed" },
  error: { icon: TriangleAlert, tint: "bg-destructive/10 text-destructive", label: "Error" },
  info: { icon: Info, tint: "bg-status-info/10 text-status-info", label: "Insight" },
  activity: { icon: Activity, tint: "bg-muted text-muted-foreground", label: "Activity" },
};

/**
 * A notice's lines: a short title, the one-or-two-line description and an optional context line (a workflow's
 * products and channels). Alerts keep their server text as the description under a plain title. `viewer`: see
 * postDateText; `brand`: the brand's zone.
 */
export function itemText(n: NotificationDto, viewer?: string, brand?: string): { title: string; description: string | null; context: string | null } {
  const flow = workflowNoticeText(n);
  if (flow) {
    const context = n.workflow ? scopeLine({ input: n.workflow.input as Parameters<typeof scopeLine>[0]["input"] }) : null;
    return { title: flow.title, description: flow.detail, context: context || null };
  }
  if ((n.kind === "AD_ALERT" || n.kind === "SEO_ALERT") && n.count === 1) {
    return { title: n.kind === "AD_ALERT" ? "Ads alert" : "Search traffic alert", description: n.alert?.text ?? null, context: null };
  }
  if (n.kind === "ACCOUNT_PROBLEM") return accountProblemText(n, brand);
  if (n.kind === "POST_DATE" && n.count === 1) return { title: notificationText(n, viewer), description: n.postDate?.title || null, context: null };
  if (n.kind === "PUBLISH_PROBLEM" && n.count === 1) return { title: notificationText(n), description: n.publishProblem?.title || null, context: null };
  return { title: notificationText(n), description: n.count === 1 ? n.taskTitle : null, context: null };
}

/** "Just now", "5m ago", "3h ago", "2d ago", then a short date: the day it was in `zone` (the brand's; the viewer's when not given). */
export function relativeTime(iso: string, now: Date, zone?: string): string {
  const s = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { timeZone: zone, day: "numeric", month: "short" });
}

/**
 * One notice in the bell: the category icon, the title (stronger when unread, with "Unread" for screen readers and an
 * ink dot), the description clamped to two lines, the context line, when it happened, and its one action. The whole
 * row is one button: opening it marks it read and goes to the action's place. `zones`: the active brand's and the
 * viewer's; the full time is the tooltip, the brand's first.
 */
export function NotificationItem({ n, now, zones, action, onOpen }: { n: NotificationDto; now: Date; zones: Zones; action: NotificationDto["action"]; onOpen: (n: NotificationDto) => void }) {
  const cat = CATEGORY[n.category ?? notificationMeta(n).category] ?? CATEGORY.activity;
  const Icon = cat.icon;
  const unread = !n.readAt;
  const text = itemText(n, zones.viewer, zones.brand);
  return (
    <button
      type="button"
      data-notification-item=""
      data-unread={unread ? "" : undefined}
      onClick={() => onOpen(n)}
      className={cn(
        "group flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors motion-reduce:transition-none",
        "hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-popover",
        unread ? "bg-muted" : "bg-transparent",
      )}
    >
      <span aria-hidden="true" className={cn("mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full", cat.tint)}>
        <Icon className="size-4" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-start gap-2">
          <span className={cn("line-clamp-3 min-w-0 flex-1 break-words text-sm leading-5", unread ? "font-semibold text-foreground" : "font-medium text-foreground/90")}>
            {unread ? <span className="sr-only">Unread. </span> : null}
            <span className="sr-only">{cat.label}: </span>
            {text.title}
          </span>
          {unread ? <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" /> : null}
        </span>
        {text.description ? <span className="line-clamp-2 break-words text-sm text-muted-foreground">{text.description}</span> : null}
        {text.context ? <span className="truncate text-xs text-muted-foreground">{text.context}</span> : null}
        <span className="mt-0.5 flex items-center gap-2 text-xs">
          <time dateTime={n.createdAt} title={bothTimes(n.createdAt, zones, "dayTime")} className="text-muted-foreground">
            {relativeTime(n.createdAt, now, zones.brand)}
          </time>
          {action ? (
            <>
              <span aria-hidden="true" className="text-muted-foreground">·</span>
              <span className="font-medium text-foreground underline-offset-2 group-hover:underline">{action.label}</span>
            </>
          ) : null}
        </span>
      </span>
    </button>
  );
}

export type DayGroup = "Today" | "Yesterday" | "Earlier";

/** Today, Yesterday or Earlier, by the calendar day in `zone` (the brand's). */
export function dayGroup(iso: string, now: Date, zone: string): DayGroup {
  const day = zoneDay(new Date(iso), zone);
  const today = zoneDay(now, zone);
  if (day >= today) return "Today";
  // The day before today there: the one holding the instant just before today's start (DST-safe, unlike -24h).
  const yesterday = zoneDay(new Date(dayStart(today, zone).getTime() - 1), zone);
  return day >= yesterday ? "Yesterday" : "Earlier";
}

/** The list split into its day groups (days in `zone`, the brand's), in order, each newest first. */
export function groupByDay(list: NotificationDto[], now: Date, zone: string): { day: DayGroup; items: NotificationDto[] }[] {
  const newest = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const out = byKey(newest, (n) => dayGroup(n.createdAt, now, zone));
  return (["Today", "Yesterday", "Earlier"] as const).flatMap((day) => (out.has(day) ? [{ day, items: out.get(day)! }] : []));
}

export type NotificationFilter = "all" | "unread";
/** The list under a filter: everything, or only the unread ones. */
export const filterNotifications = (list: NotificationDto[], f: NotificationFilter) => (f === "unread" ? list.filter((n) => !n.readAt) : list);
