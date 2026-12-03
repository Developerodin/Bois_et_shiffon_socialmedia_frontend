"use client";

import { Activity, CircleCheck, Info, ListTodo, TriangleAlert, type LucideIcon } from "lucide-react";
import { notificationMeta, type NotificationCategory, type NotificationDto } from "@/shared";
import { dayTime } from "@/lib/time";
import { scopeLine } from "@/lib/workflow";
import { cn } from "@/lib/utils";
import { notificationText, workflowNoticeText } from "@/components/shell/notification-bell";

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
 * products and channels). Alerts keep their server text as the description under a plain title.
 */
export function itemText(n: NotificationDto): { title: string; description: string | null; context: string | null } {
  const flow = workflowNoticeText(n);
  if (flow) {
    const context = n.workflow ? scopeLine({ input: n.workflow.input as Parameters<typeof scopeLine>[0]["input"] }) : null;
    return { title: flow.title, description: flow.detail, context: context || null };
  }
  if ((n.kind === "AD_ALERT" || n.kind === "SEO_ALERT") && n.count === 1) {
    return { title: n.kind === "AD_ALERT" ? "Ads alert" : "Search traffic alert", description: n.alert?.text ?? null, context: null };
  }
  return { title: notificationText(n), description: n.count === 1 ? n.taskTitle : null, context: null };
}

/** "Just now", "5m ago", "3h ago", "2d ago", then a short date: in the viewer's own time. */
export function relativeTime(iso: string, now: Date): string {
  const s = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/**
 * One notice in the bell: the category icon, the title (stronger when unread, with "Unread" for screen readers and an
 * ink dot), the description clamped to two lines, the context line, when it happened, and its one action. The whole
 * row is one button: opening it marks it read and goes to the action's place.
 */
export function NotificationItem({ n, now, action, onOpen }: { n: NotificationDto; now: Date; action: NotificationDto["action"]; onOpen: (n: NotificationDto) => void }) {
  const cat = CATEGORY[n.category ?? notificationMeta(n).category] ?? CATEGORY.activity;
  const Icon = cat.icon;
  const unread = !n.readAt;
  const text = itemText(n);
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
          <time dateTime={n.createdAt} title={dayTime(n.createdAt)} className="text-muted-foreground">
            {relativeTime(n.createdAt, now)}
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
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Today, Yesterday or Earlier, by the viewer's local calendar day. */
export function dayGroup(iso: string, now: Date): DayGroup {
  const t = new Date(iso).getTime();
  const today = dayStart(now);
  if (t >= today) return "Today";
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  return t >= yesterday ? "Yesterday" : "Earlier";
}

/** The list split into its day groups, in order, each newest first. */
export function groupByDay(list: NotificationDto[], now: Date): { day: DayGroup; items: NotificationDto[] }[] {
  const out: Record<DayGroup, NotificationDto[]> = { Today: [], Yesterday: [], Earlier: [] };
  const newest = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const n of newest) out[dayGroup(n.createdAt, now)].push(n);
  return (["Today", "Yesterday", "Earlier"] as const).filter((d) => out[d].length).map((day) => ({ day, items: out[day] }));
}

export type NotificationFilter = "all" | "unread";
/** The list under a filter: everything, or only the unread ones. */
export const filterNotifications = (list: NotificationDto[], f: NotificationFilter) => (f === "unread" ? list.filter((n) => !n.readAt) : list);
