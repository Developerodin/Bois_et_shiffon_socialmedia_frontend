"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Bell, X } from "lucide-react";
import { notificationMeta, type NotificationDto } from "@/shared";
import { setActiveContext } from "@/components/context/api";
import { guardedNavigate, withdrawAgreement } from "@/components/context/unsaved";
import { errorMessage } from "@/components/settings/api";
import { Line } from "@/components/settings/settings-skeletons";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { SHELL_STROKE, tool } from "@/components/shell/icon";
import { NotificationPile, filterNotifications, groupByDay, pileOf, type NotificationFilter } from "@/components/shell/notification-item";
import { groupByDay as byKey } from "@/lib/calendar-month";
import { LoadFailed } from "@/components/ui/load-failed";
import { Bar, LoadingArea, Reveal } from "@/components/ui/skeleton";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { toast } from "@/components/ui/toast";
import { JOB_INTERVALS, refetchShared } from "@/components/workspace/use-job";
import { useMediaQuery } from "@/lib/media-query";
import { UntilHydrated } from "@/components/shell/until-hydrated";
import { brandBase, listsCare, notificationsApi, onTasksChanged } from "@/lib/tasks-api";
import { badgeLabel } from "@/lib/badge-label";
import { focusTaken } from "@/lib/menu-motion";
import { cn } from "@/lib/utils";
import { navigate, samePage, taskHref } from "@/lib/workspace-view";

const POLL_MS = JOB_INTERVALS.tasks[0][1];

/** How many notices a bell row counts for: its group's count, except a workflow's row, which is one line of news. */
export const noticesIn = (n: Pick<NotificationDto, "kind" | "count">) => (n.kind === "WORKFLOW" ? 1 : n.count);

export function BellBadge({ count }: { count: number }) {
  const label = badgeLabel(count);
  if (!label) return null;
  return (
    <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-primary px-1 text-center text-xs font-semibold leading-5 text-primary-foreground">
      {label}
    </span>
  );
}

/**
 * Where a notice opens, or null when it has nowhere to go: an ads alert (one or a group) opens the Ads tab; a search
 * traffic alert opens its page's URL history (the server-built `seoUrl`), or the Search tab for a group or the whole
 * site, only with the `data` flag (`opts.data`; else nowhere); a low Google review its review on /reviews, only with
 * the `reviews` flag (`opts.reviews`); a task group the list it is about; a single task notice its task (the caller
 * places it in this page's peek when it can), neither where the Tasks page is off (`opts.tasks` false).
 */
export function notificationTarget(n: NotificationDto, opts: PageFlags = {}): string | null {
  // The server's action (notificationMeta): a workflow opens on the calendar, an ads alert the Ads tab, a task or list.
  if (!flagged(n, opts)) return null;
  return actionOf(n)?.href ?? null;
}

type PageFlags = { data?: boolean; reviews?: boolean; tasks?: boolean };

/** False when the notice's page is behind a web flag that is off: a SEO alert (`data`), a low review or review replies (`reviews`), a task (`tasks`). */
const flagged = (n: Pick<NotificationDto, "kind">, opts: PageFlags) =>
  !((n.kind === "SEO_ALERT" && !opts.data) || ((n.kind === "REVIEW_ALERT" || n.kind === "REVIEW_REPLY") && !opts.reviews) || (opts.tasks === false && pileOf(n) === "Tasks"));

/** The server's action, or the same mapping here when a server deployed before it sends none (deploy skew). */
export const actionOf = (n: NotificationDto) => (n.action !== undefined ? n.action : notificationMeta(n).action);

/** The list with an older page added after it, leaving out any notice it already holds. */
export const appendPage = (list: NotificationDto[], page: NotificationDto[]) => [...list, ...page.filter((n) => !list.some((x) => x.id === n.id))];

/** Below 640 px the panel is a full-screen sheet; above it, a popover under the bell. */
const NARROW = "(max-width: 639px)";
const GAP = 8; // between the bell and the panel, and the panel and the viewport's edge
const WIDTH = 380;
const MAX_HEIGHT = 560;

/** Where the popover sits: right-aligned to the bell, inside the viewport, at most 560 px tall. The credits box uses it too (`wide`). */
export function popoverPlacement(bell: { bottom: number; right: number }, viewport: { width: number; height: number }, wide = WIDTH): CSSProperties {
  const width = Math.min(wide, viewport.width - 2 * GAP);
  const right = Math.min(Math.max(GAP, viewport.width - bell.right), viewport.width - width - GAP);
  const top = bell.bottom + GAP;
  return { position: "fixed", top, right, width, maxHeight: Math.max(200, Math.min(MAX_HEIGHT, viewport.height - top - GAP)) };
}

/** Not in a closed pile. */
const reachable = (el: HTMLElement) => !el.closest("[inert]");

/** Arrow keys, Home and End move between the list's items (Tab still works too). */
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-notification-item]")].filter(reachable);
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
 * The top bar's bell, in every workspace: unread count polled every minute while the tab is visible, again when it is shown
 * and after any task change here. Opening it shows a panel (a popover under the bell; a full-screen sheet below 640 px):
 * the unread count and "Mark all as read", All / Unread, the notices by day (Today, Yesterday, Earlier), each day's
 * piled by what they are about (owner, 2026-12-17), with older ones a page at a time. Opening one marks it read and goes to its action, switching business first (asking about unsaved
 * work) when it belongs to another one.
 * ponytail: a page is 20 read notices plus the unread groups; "Show older" pages on, nothing stays past a close.
 */
export function NotificationBell({ workspaceId, brandId, dataOn = false, reviewsOn = false, tasksOn = true }: { workspaceId: string; brandId: string | null; dataOn?: boolean; reviewsOn?: boolean; tasksOn?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const narrow = useMediaQuery(NARROW);
  const bellRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pointerOutside = useRef(false);
  // A notice was opened: its peek may open while the panel still fades, and gives focus back to what has it then.
  const leaving = useRef(false);
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<NotificationDto[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const [listError, setListError] = useState("");
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [place, setPlace] = useState<CSSProperties>({});
  const [now, setNow] = useState(() => new Date());
  // The active brand's days and times; a notice from another brand shows in this one's zone too (one bell, one zone).
  const { zones } = useBrandTimes(brandId ? brandBase(workspaceId, brandId) : null);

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

  useEffect(() => {
    if (open || !leaving.current) return;
    leaving.current = false;
    bellRef.current?.focus();
  }, [open]);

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
      // A group of a post's steps (waiting, ready) is that step's, so a colleague's message stays unread.
      // A WORKFLOW group without its workflow id is marked by its own id only, never widened to every workflow's notices.
      const workflowId = n.workflowId ?? n.workflow?.id;
      const which =
        group && (n.kind !== "WORKFLOW" || workflowId)
          ? { group: { kind: n.kind, brandId: n.brandId, upTo: n.createdAt, ...(workflowId ? { workflowId } : {}), ...(n.postNotice ? { event: n.postNotice.event } : {}) } }
          : { ids: [n.id] };
      void notificationsApi.read(workspaceId, which).then(() => {
        refresh();
        if (openRef.current) load(true); // still open (nowhere to go): reload, as after Mark all as read
      }, () => undefined);
      setList((l) => l?.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)) ?? l);
    }
    // The post may be open here already: its messages are read again, as nothing else would show the new one.
    if (n.postNotice) refetchShared(`${brandBase(workspaceId, n.brandId)}/content/${encodeURIComponent(n.postNotice.itemId)}/messages`);
    const target = notificationTarget(n, { data: dataOn, reviews: reviewsOn, tasks: tasksOn });
    if (!target) return;
    if (n.brandId !== brandId) {
      // Another business: the same guard the business switcher uses, then its /tasks page opens the task or list.
      return guardedNavigate(async () => {
        setOpen(false);
        try {
          await setActiveContext({ workspaceId, brandId: n.brandId });
        } catch {
          withdrawAgreement();
          return toast({ title: "Couldn't switch business", detail: "Try again.", tone: "warning" });
        }
        router.push(target);
        router.refresh();
      });
    }
    const href = group || !n.taskId ? target : taskHref(pathname, window.location.search, n.taskId);
    // Leaving this page for /tasks: ask about unsaved work here (a page with a peek asks itself when its URL changes).
    const go = () => {
      leaving.current = true;
      setOpen(false);
      navigate(router, href, pathname);
    };
    if (samePage(href, pathname)) go();
    else guardedNavigate(go);
  };

  // The popover isn't modal, so it keeps Tab itself: past the last control Tab loops to the first, and Shift+Tab from the
  // first goes back to the bell, so focus never drops onto the page behind. The sheet (modal) loops both ways itself, but
  // its last control may be in a closed pile, which takes no focus, so it is kept here too.
  const keepTab = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Tab" || !panelRef.current) return;
    const all = [...panelRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:checked, a[href], [tabindex]:not([tabindex='-1'])")].filter(reachable);
    if (!all.length) return;
    if (e.shiftKey && document.activeElement === all[0]) {
      e.preventDefault();
      (narrow ? all.at(-1) : bellRef.current)?.focus();
    } else if (!e.shiftKey && document.activeElement === all.at(-1)) {
      e.preventDefault();
      all[0].focus();
    }
  };

  const label = badgeLabel(count);
  const unread = list?.filter((n) => !n.readAt).length ?? 0;
  // A grouped row stands for `count` notices: the header counts notices, like the badge. A workflow's row is one
  // line whatever it holds (its "started" and later news), and the badge counts it once. The same grouping lives in
  // the server's listNotifications (the groups) and countUnread (the badge): change the three together.
  const unreadNotices = list?.reduce((sum, n) => sum + (n.readAt ? 0 : noticesIn(n)), 0) ?? 0;
  const allNotices = list?.reduce((sum, n) => sum + noticesIn(n), 0) ?? 0;
  const shown = filterNotifications(list ?? [], filter);
  const headerCount = list ? unreadNotices : count;
  const trigger = (
        <button ref={bellRef} type="button" aria-haspopup="dialog" aria-label={label ? `Notifications, ${label} unread` : "Notifications"} className={cn(tool, "relative px-2.5")}>
          <Bell className="size-5" strokeWidth={SHELL_STROKE} aria-hidden="true" />
          <BellBadge count={count} />
        </button>
  );
  return (
    // A plain button until hydrated, so the server never renders Radix's useId ids (UntilHydrated).
    <UntilHydrated fallback={trigger}>
    <Dialog.Root
      open={open}
      modal={narrow}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          // Opened again while it still fades: Radix moves focus in only when the panel is new.
          pointerOutside.current = false;
          panelRef.current?.focus();
          setFilter("all");
          load();
        }
      }}
    >
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        {narrow ? <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" /> : null}
        <Dialog.Content
          ref={panelRef}
          aria-describedby={undefined}
          style={narrow ? undefined : place}
          onKeyDown={keepTab}
          // Radix skips returning focus once focus has visited the bell (Shift+Tab), so do it here: back to the bell,
          // unless the panel closed because someone clicked elsewhere on the page, or something else took focus meanwhile.
          onPointerDownOutside={(e) => (pointerOutside.current = !bellRef.current?.contains(e.target as Node))}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (!pointerOutside.current && !focusTaken()) bellRef.current?.focus();
            pointerOutside.current = false;
          }}
          className={cn(
            "menu-motion z-50 flex origin-top-right flex-col overflow-hidden bg-popover text-popover-foreground outline-none",
            // Full screen: a fade only.
            narrow ? "fixed inset-0 [--menu-from:1] [--menu-to:1] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]" : "rounded-2xl border border-border shadow-lg",
          )}
        >
          <div className="flex items-center gap-2 border-b border-border px-4 pb-2 pt-3">
            <Dialog.Title className="flex min-w-0 flex-1 items-center gap-2 text-base font-semibold">
              Notifications
              {headerCount > 0 ? (
                <span className="rounded-full bg-primary px-2 text-xs font-semibold leading-5 text-primary-foreground">
                  {badgeLabel(headerCount)}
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
          <div className="flex px-4 py-2">
            <SegmentedRadios
              label="Show"
              name="bell-show"
              size="sm"
              value={filter}
              onChange={setFilter}
              options={(["all", "unread"] as const).map((f) => ({
                value: f,
                label: (
                  <>
                    {f === "all" ? "All" : "Unread"}
                    {list ? (
                      <span className="ml-1.5 tabular-nums">
                        <span className="sr-only">, </span>
                        {f === "all" ? `${allNotices}${cursor ? "+" : ""}` : unreadNotices}
                      </span>
                    ) : null}
                  </>
                ),
              }))}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2" onKeyDown={moveFocus}>
            {listError ? (
              <LoadFailed what="your notifications" message={listError} onRetry={() => load()} className="px-2 py-4" />
            ) : (
              // In the panel, not the bell: each opening reads the list again, so each one fades in.
              <Reveal loading={list === null}>
                {list === null ? (
                  <NotificationSkeleton />
                ) : shown.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                    <span aria-hidden="true" className="inline-flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                      <Bell className="size-5" strokeWidth={SHELL_STROKE} />
                    </span>
                    <p className="text-sm font-medium">{filter === "unread" && list.length ? "No unread notifications" : "You're all caught up."}</p>
                    <p className="text-sm text-muted-foreground">{filter === "unread" && list.length ? "Everything here has been read." : "Messages, task updates, workflow news and alerts show here."}</p>
                  </div>
                ) : (
                  groupByDay(shown, now, zones.brand).map((g) => (
                    <section key={g.day} aria-label={g.day} className="pt-1">
                      <h3 className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">{g.day}</h3>
                      <ul className="flex flex-col gap-1">
                        {[...byKey(g.items, pileOf)].map(([name, items]) => (
                          <li key={name}>
                            <NotificationPile
                              name={name}
                              items={items}
                              unread={items.reduce((sum, n) => sum + (n.readAt ? 0 : noticesIn(n)), 0)}
                              now={now}
                              zones={zones}
                              actionFor={(n) => (flagged(n, { data: dataOn, reviews: reviewsOn, tasks: tasksOn }) ? actionOf(n) : null)}
                              onOpen={(x) => void openOne(x)}
                            />
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))
                )}
              </Reveal>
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
    </UntilHydrated>
  );
}

/** Three rows under a day while the list loads, as NotificationItem draws them. */
const NotificationSkeleton = () => (
  <LoadingArea label="Loading notifications" className="flex flex-col gap-1 pt-1">
    <div className="px-2 pt-2"><Line w="w-12" h="h-4" /></div>
    {[0, 1, 2].map((i) => (
      <div key={i} className="flex items-start gap-3 px-3 py-2.5">
        <Bar className="mt-0.5 size-9 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Line w="w-3/4" />
          <Line w="w-full" />
          <div className="mt-0.5"><Line w="w-20" h="h-4" /></div>
        </div>
      </div>
    ))}
  </LoadingArea>
);
