"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Bell, X } from "lucide-react";
import { notificationMeta, type NotificationDto } from "@/shared";
import { setActiveContext } from "@/components/context/api";
import { okToDiscard } from "@/components/context/unsaved";
import { errorMessage } from "@/components/settings/api";
import { SHELL_STROKE, tool } from "@/components/shell/icon";
import { NotificationItem, filterNotifications, groupByDay, type NotificationFilter } from "@/components/shell/notification-item";
import { LoadFailed } from "@/components/ui/load-failed";
import { toast } from "@/components/ui/toast";
import { JOB_INTERVALS } from "@/components/workspace/use-job";
import { useMediaQuery } from "@/lib/media-query";
import { listsCare, notificationsApi, onTasksChanged } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";
import { navigate, samePage, taskHref } from "@/lib/workspace-view";

/** The server counts unread up to 100; past 99 the badge says so instead of a number it doesn't know. */
const CAP = 100;
const POLL_MS = JOB_INTERVALS.tasks[0][1];

/** The badge's text: null (no badge) at 0, "99+" at the server's cap. */
export function badgeLabel(count: number): string | null {
  if (count <= 0) return null;
  return count >= CAP ? "99+" : String(count);
}

export function BellBadge({ count }: { count: number }) {
  const label = badgeLabel(count);
  if (!label) return null;
  return (
    <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-primary px-1 text-center text-xs font-semibold leading-5 text-primary-foreground">
      {label}
    </span>
  );
}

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

/** What happened, in words. The task's title shows beside it as text (never as HTML). A group says how many. */
export function notificationText(n: NotificationDto): string {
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
    default:
      return "A task changed";
  }
}

/**
 * Where a notice opens, or null when it has nowhere to go: an ads alert (one or a group) opens the Ads tab; a search
 * traffic alert opens its page's URL history (the server-built `seoUrl`), or the Search tab for a group or the whole
 * site, only with the `data` flag (`opts.data`; else nowhere); a task group the list it is about; a single task notice
 * its task (the caller places it in this page's peek when it can).
 */
export function notificationTarget(n: NotificationDto, opts: { data?: boolean } = {}): string | null {
  // The server's action (notificationMeta): a workflow opens on the calendar, an ads alert the Ads tab, a task or list.
  if (n.kind === "SEO_ALERT" && !opts.data) return null;
  return actionOf(n)?.href ?? null;
}

/** The server's action, or the same mapping here when a server deployed before it sends none (deploy skew). */
export const actionOf = (n: NotificationDto) => (n.action !== undefined ? n.action : notificationMeta(n).action);

/** The list with an older page added after it, leaving out any notice it already holds. */
export const appendPage = (list: NotificationDto[], page: NotificationDto[]) => [...list, ...page.filter((n) => !list.some((x) => x.id === n.id))];

/** Below 640 px the panel is a full-screen sheet; above it, a popover under the bell. */
const NARROW = "(max-width: 639px)";
const GAP = 8; // between the bell and the panel, and the panel and the viewport's edge
const WIDTH = 380;
const MAX_HEIGHT = 560;

/** Where the popover sits: right-aligned to the bell, inside the viewport, at most 560 px tall. */
export function popoverPlacement(bell: { bottom: number; right: number }, viewport: { width: number; height: number }): CSSProperties {
  const width = Math.min(WIDTH, viewport.width - 2 * GAP);
  const right = Math.min(Math.max(GAP, viewport.width - bell.right), viewport.width - width - GAP);
  const top = bell.bottom + GAP;
  return { position: "fixed", top, right, width, maxHeight: Math.max(200, Math.min(MAX_HEIGHT, viewport.height - top - GAP)) };
}

/** Arrow keys, Home and End move between the list's items (Tab still works too). */
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-notification-item]")];
  if (!items.length) return;
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next =
    e.key === "ArrowDown" ? items[Math.min(items.length - 1, at + 1)]
    : e.key === "ArrowUp" ? items[Math.max(0, at - 1)]
    : e.key === "Home" ? items[0]
    : e.key === "End" ? items.at(-1)
    : null;
  if (!next) return;
  e.preventDefault();
  next.focus();
}

/**
 * The top bar's bell (flag `tasks`): unread count polled every minute while the tab is visible, again when it is shown
 * and after any task change here. Opening it shows a panel (a popover under the bell; a full-screen sheet below 640 px):
 * the unread count and "Mark all as read", All / Unread, the notices by day (Today, Yesterday, Earlier) with older ones
 * a page at a time. Opening one marks it read and goes to its action, switching business first (asking about unsaved
 * work) when it belongs to another one.
 * ponytail: a page is 20 read notices plus the unread groups; "Show older" pages on, nothing stays past a close.
 */
export function NotificationBell({ workspaceId, brandId, dataOn = false }: { workspaceId: string; brandId: string | null; dataOn?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const narrow = useMediaQuery(NARROW);
  const bellRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<NotificationDto[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const [listError, setListError] = useState("");
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [place, setPlace] = useState<CSSProperties>({});
  const [now, setNow] = useState(() => new Date());

  const refresh = useCallback(() => {
    notificationsApi.count(workspaceId).then(setCount, () => {
      // keep the last count: the next poll tries again
    });
  }, [workspaceId]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const visible = () => document.visibilityState === "visible";
    const loop = () => {
      clearTimeout(timer);
      if (!visible()) return;
      refresh();
      timer = setTimeout(loop, POLL_MS);
    };
    loop();
    // Shown again, or a task changed here (an action may have assigned or reviewed one): count now. Not on focus too:
    // switching back to the tab fires both, and one count is enough.
    document.addEventListener("visibilitychange", loop);
    const off = onTasksChanged((d) => listsCare(d) && loop());
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", loop);
      off();
    };
  }, [refresh]);

  // Kept under the bell while open: a resize or a page scroll moves the bell (the panel's own scroll doesn't).
  useLayoutEffect(() => {
    if (!open || narrow) return;
    // One measure per frame, and a state update only when the bell actually moved.
    let frame = 0;
    let last = "";
    const measure = () => {
      frame = 0;
      const r = bellRef.current?.getBoundingClientRect();
      if (!r) return;
      const key = `${r.bottom},${r.right},${window.innerWidth},${window.innerHeight}`;
      if (key === last) return;
      last = key;
      setPlace(popoverPlacement(r, { width: window.innerWidth, height: window.innerHeight }));
    };
    const place = (e?: Event) => {
      if (e?.target instanceof Node && panelRef.current?.contains(e.target)) return;
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, narrow]);

  // Each list load bumps this; a response (first page or older) from an earlier load is dropped.
  const loadId = useRef(0);
  const openRef = useRef(false);
  openRef.current = open;

  /** The first page again; `quiet` keeps the current rows on screen until it lands (after a mark-read). */
  const load = (quiet = false) => {
    const id = ++loadId.current;
    setListError("");
    setMore("idle");
    if (!quiet) setList(null);
    setNow(new Date());
    notificationsApi.page(workspaceId).then(
      (p) => {
        if (id !== loadId.current) return;
        setList(p.notifications);
        setCursor(p.nextCursor);
      },
      (e) => id === loadId.current && setListError(errorMessage(e, "Couldn't load your notifications. Try again.")),
    );
  };

  const loadMore = () => {
    if (!cursor || more === "loading") return;
    const id = loadId.current;
    setMore("loading");
    notificationsApi.page(workspaceId, cursor).then(
      (p) => {
        if (id !== loadId.current) return;
        setList((l) => appendPage(l ?? [], p.notifications));
        setCursor(p.nextCursor);
        setMore("idle");
      },
      () => id === loadId.current && setMore("failed"),
    );
  };

  const markAll = async () => {
    try {
      await notificationsApi.read(workspaceId, { all: true });
      const at = new Date().toISOString();
      setList((l) => l?.map((n) => ({ ...n, readAt: n.readAt ?? at })) ?? l);
      setCount(0);
      // Read groups come back as their single notices: reload rather than page on from a stale cursor (double rows).
      load(true);
    } catch (e) {
      toast({ title: "Couldn't mark them read", detail: errorMessage(e, "Try again."), tone: "warning" });
    }
  };

  const openOne = async (n: NotificationDto) => {
    const group = n.count > 1;
    if (!n.readAt) {
      // Fire and forget: opening the task matters more than the badge, which the next poll corrects.
      // A workflow's group is that workflow's notices only.
      // A WORKFLOW group without its workflow id is marked by its own id only, never widened to every workflow's notices.
      const workflowId = n.workflowId ?? n.workflow?.id;
      const which =
        group && (n.kind !== "WORKFLOW" || workflowId) ? { group: { kind: n.kind, brandId: n.brandId, upTo: n.createdAt, ...(workflowId ? { workflowId } : {}) } } : { ids: [n.id] };
      void notificationsApi.read(workspaceId, which).then(() => {
        refresh();
        if (openRef.current) load(true); // still open (nowhere to go): reload, as after Mark all as read
      }, () => undefined);
      setList((l) => l?.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)) ?? l);
    }
    const target = notificationTarget(n, { data: dataOn });
    if (!target) return;
    if (n.brandId !== brandId) {
      // Another business: the same guard the business switcher uses, then its /tasks page opens the task or list.
      if (!okToDiscard()) return;
      setOpen(false);
      try {
        await setActiveContext({ workspaceId, brandId: n.brandId });
      } catch {
        return toast({ title: "Couldn't switch business", detail: "Try again.", tone: "warning" });
      }
      router.push(target);
      router.refresh();
      return;
    }
    const href = group || !n.taskId ? target : taskHref(pathname, window.location.search, n.taskId);
    // Leaving this page for /tasks: ask about unsaved work here (a page with a peek asks itself when its URL changes).
    if (!samePage(href, pathname) && !okToDiscard()) return;
    setOpen(false);
    navigate(router, href, pathname);
  };

  // The popover isn't modal, so it keeps Tab itself: past the last control Tab loops to the first, and Shift+Tab from the
  // first goes back to the bell, so focus never drops onto the page behind. The sheet (modal) traps focus already.
  const keepTab = (e: KeyboardEvent<HTMLElement>) => {
    if (narrow || e.key !== "Tab" || !panelRef.current) return;
    const all = [...panelRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])")];
    if (!all.length) return;
    if (e.shiftKey && document.activeElement === all[0]) {
      e.preventDefault();
      bellRef.current?.focus();
    } else if (!e.shiftKey && document.activeElement === all.at(-1)) {
      e.preventDefault();
      all[0].focus();
    }
  };

  const label = badgeLabel(count);
  const unread = list?.filter((n) => !n.readAt).length ?? 0;
  // A grouped row stands for `count` notices: the header counts notices, like the badge.
  const unreadNotices = list?.reduce((sum, n) => sum + (n.readAt ? 0 : n.count), 0) ?? 0;
  const allNotices = list?.reduce((sum, n) => sum + n.count, 0) ?? 0;
  const shown = filterNotifications(list ?? [], filter);
  const headerCount = list ? unreadNotices : count;
  return (
    <Dialog.Root
      open={open}
      modal={narrow}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setFilter("all");
          load();
        }
      }}
    >
      <Dialog.Trigger asChild>
        <button ref={bellRef} type="button" aria-label={label ? `Notifications, ${label} unread` : "Notifications"} className={cn(tool, "relative px-2.5")}>
          <Bell className="size-5" strokeWidth={SHELL_STROKE} aria-hidden="true" />
          <BellBadge count={count} />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        {narrow ? <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" /> : null}
        <Dialog.Content
          ref={panelRef}
          aria-describedby={undefined}
          style={narrow ? undefined : place}
          onKeyDown={keepTab}
          className={cn(
            "z-50 flex flex-col overflow-hidden bg-popover text-popover-foreground outline-none",
            narrow ? "fixed inset-0" : "rounded-2xl border border-border shadow-lg",
          )}
        >
          <div className="flex items-center gap-2 border-b border-border px-4 pb-2 pt-3">
            <Dialog.Title className="flex min-w-0 flex-1 items-center gap-2 text-base font-semibold">
              Notifications
              {headerCount > 0 ? (
                <span className="rounded-full bg-primary px-2 text-xs font-semibold leading-5 text-primary-foreground">
                  {headerCount >= CAP ? "99+" : headerCount}
                  <span className="sr-only"> unread</span>
                </span>
              ) : null}
            </Dialog.Title>
            {/* Stays rendered once loaded (aria-disabled when nothing is unread), so focus isn't lost to the page after use. */}
            {list ? (
              <button
                type="button"
                aria-disabled={unread === 0}
                onClick={() => unread > 0 && void markAll()}
                className="rounded-md px-2 py-1 text-sm font-medium text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:text-muted-foreground aria-disabled:hover:bg-transparent"
              >
                Mark all as read
              </button>
            ) : null}
            {narrow ? (
              <Dialog.Close aria-label="Close notifications" className="inline-flex size-9 items-center justify-center rounded-md hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <X className="size-5" aria-hidden="true" />
              </Dialog.Close>
            ) : null}
          </div>
          <div role="group" aria-label="Show" className="flex gap-1 px-4 py-2">
            {(["all", "unread"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  filter === f ? "border-control bg-accent font-medium text-foreground" : "border-transparent text-muted-foreground hover:bg-accent",
                )}
              >
                {f === "all" ? "All" : "Unread"}
                {list ? (
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    <span className="sr-only">, </span>
                    {f === "all" ? `${allNotices}${cursor ? "+" : ""}` : unreadNotices}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2" onKeyDown={moveFocus}>
            {listError ? (
              <LoadFailed what="your notifications" message={listError} onRetry={() => load()} className="px-2 py-4" />
            ) : list === null ? (
              <NotificationSkeleton />
            ) : shown.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <span aria-hidden="true" className="inline-flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Bell className="size-5" strokeWidth={SHELL_STROKE} />
                </span>
                <p className="text-sm font-medium">{filter === "unread" && list.length ? "No unread notifications" : "You're all caught up."}</p>
                <p className="text-sm text-muted-foreground">{filter === "unread" && list.length ? "Everything here has been read." : "Task updates, workflow news and alerts show here."}</p>
              </div>
            ) : (
              groupByDay(shown, now).map((g) => (
                <section key={g.day} aria-label={g.day} className="pt-1">
                  <h3 className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">{g.day}</h3>
                  <ul className="flex flex-col gap-1">
                    {g.items.map((n) => (
                      <li key={n.id}>
                        <NotificationItem n={n} now={now} action={n.kind === "SEO_ALERT" && !dataOn ? null : actionOf(n)} onOpen={(x) => void openOne(x)} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}
            {list && cursor && filter === "all" ? (
              <div className="px-2 pt-2">
                <button
                  type="button"
                  disabled={more === "loading"}
                  onClick={loadMore}
                  className="w-full rounded-lg py-2 text-sm font-medium text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  {more === "loading" ? "Loading…" : more === "failed" ? "Couldn't load older ones. Try again" : "Show older"}
                </button>
              </div>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Three grey rows while the list loads. */
function NotificationSkeleton() {
  return (
    <div role="status" aria-label="Loading notifications" className="flex flex-col gap-1 pt-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-start gap-3 px-3 py-2.5">
          <span className="size-9 shrink-0 rounded-full bg-muted motion-safe:animate-pulse" />
          <span className="flex flex-1 flex-col gap-2 pt-1">
            <span className="h-3.5 w-3/4 rounded bg-muted motion-safe:animate-pulse" />
            <span className="h-3 w-1/2 rounded bg-muted motion-safe:animate-pulse" />
          </span>
        </div>
      ))}
    </div>
  );
}
