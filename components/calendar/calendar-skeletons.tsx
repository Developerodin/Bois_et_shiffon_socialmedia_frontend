"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { CSSProperties } from "react";
import { Badge, Control, Line, Two } from "@/components/settings/settings-skeletons";
import { useFeatureOn } from "@/components/shell/features";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import { BackButton } from "@/components/ui/back-button";
import { Card } from "@/components/ui/card";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { PeekSlot } from "@/components/workspace/peek";
import { editorBack } from "@/components/workspace/post-editor/editor-access";
import { filterFromSearch, filterToSearch } from "@/lib/calendar-filter";
import { CELL_FLOOR, monthGrid, zoneMonth } from "@/lib/calendar-month";
import { parseDay } from "@/lib/calendar-preview";
import { TONE_DOT, type Tone } from "@/lib/status";
import { cn } from "@/lib/utils";
import { ROWS } from "@/components/ui/skeleton-rows";

/**
 * What the content calendar and a post's own pages show while they load: grey bars in the page's own shape. The route
 * (loading.tsx), the panel and each view's own read draw the same parts, so nothing moves between them. Light on
 * purpose: the shell's loading.tsx imports it, so it must not import the calendar itself.
 */

export const VIEW_KEY = "cal.view.v1";
export type CalendarView = "list" | "month" | "preview" | "track";
export const VIEW_LABEL: Record<CalendarView, string> = { list: "List", month: "Month", preview: "Preview", track: "Track" };
export const parseCalendarView = (raw: string | null): CalendarView => (raw === "month" || raw === "preview" || raw === "track" ? raw : "list");
/** The view to show: Preview only where the post preview is offered (flag `posteditor`), else Month, which reads the same posts; Track with the ideas it follows (flag `scout-ideas`), else List. */
export const offeredView = (stored: CalendarView, previewOn: boolean, trackOn = false): CalendarView => (stored === "preview" && !previewOn ? "month" : stored === "track" && !trackOn ? "list" : stored);
export const viewsOffered = (previewOn: boolean, trackOn: boolean): CalendarView[] => ["list", "month", ...(previewOn ? (["preview"] as const) : []), ...(trackOn ? (["track"] as const) : [])];
export const VIEW_SWITCH = "relative flex h-8 items-center gap-1 rounded-control bg-muted p-1 text-xs pointer-coarse:h-auto";
/** `roomy`: only List and Month are offered. `pillPlaced`: the gliding pill is under the chosen view, which else draws its own. */
export const viewTab = (on: boolean, roomy: boolean, pillPlaced = false) => cn("relative h-6 rounded-inset font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-muted pointer-coarse:min-h-11", roomy ? "px-3" : "px-2.5", on ? "text-foreground ring-inset" : "text-muted-foreground hover:text-foreground", on && !pillPlaced && "bg-card ring-1 ring-control");

/** A column that fills the height it is given, its loading area too, so the month's weeks share it as they do once loaded. */
const FILL = "flex flex-1 flex-col [&>[role=status]]:flex [&>[role=status]]:flex-1 [&>[role=status]]:flex-col";

/** The view and month the calendar opens on, as CalendarPanel works them out: the address, then this browser's choice. */
function useOpening() {
  const q = useSearchParams();
  const previewOn = useFeatureOn("posteditor");
  const trackOn = useFeatureOn("scout-ideas");
  const { value: stored } = useStoredChoice(VIEW_KEY, parseCalendarView, "list");
  const at = q.get("at");
  const ym = at ? /^(\d{4})-(\d{2})$/.exec(at) : null;
  const instant = at && !ym && !Number.isNaN(Date.parse(at)) ? new Date(at) : null;
  const track = q.get("view") === "track" && trackOn;
  const linked = previewOn && !track && parseDay(q.get("day")) !== null;
  const filtered = stored === "track" && !!filterToSearch(filterFromSearch(new URLSearchParams(q.toString())));
  // An instant's month is the brand's once its zone is read: UTC here, so a post near a month's end may show the next one's weeks.
  return {
    view: linked ? "preview" : ym || instant ? "month" : offeredView(track ? "track" : filtered ? "list" : stored, previewOn, trackOn),
    month: ym ? { y: Number(ym[1]), m: Number(ym[2]) - 1 } : zoneMonth(instant ?? new Date(), "UTC"),
    views: viewsOffered(previewOn, trackOn),
  };
}

const Tool = ({ className }: { className?: string }) => <Control className={cn("h-8 shrink-0", className)} w="w-full" />;

const TrackFilterBars = () => (
  <div className="flex flex-wrap items-center gap-2">
    <Tool className="min-w-48 flex-1 basis-56" />
    <Tool className="w-24" />
    <Tool className="w-40" />
    <Tool className="w-36" />
  </div>
);

/** What stands beside the view switch in the toolbar's first row. */
export function ToolbarRowBars({ view }: { view: CalendarView }) {
  const byMonth = view === "month" || view === "preview";
  return (
    <>
      {byMonth && (
        <div className="flex items-center gap-1 @max-[640px]/cal:order-last @max-[640px]/cal:w-full">
          <div className="mx-1 @min-[900px]/cal:min-w-40 @max-[640px]/cal:mr-auto"><Line w="w-28" h="h-6" /></div>
          <Tool className="w-8 border-transparent" />
          <Tool className="w-8 border-transparent" />
          <Tool className="w-16" />
        </div>
      )}
      <div className="ml-auto flex items-center gap-2">
        {view !== "track" && (
          <>
            <Tool className={cn("w-10 @min-[720px]/cal:w-20", !byMonth && "@min-[960px]/cal:hidden")} />
            <Tool className="w-10 @min-[800px]/cal:w-24" />
            <Tool className="w-10 @min-[1100px]/cal:w-20" />
          </>
        )}
        <Tool className="w-10 @min-[1100px]/cal:w-44" />
        <Tool className={cn("w-24", view !== "track" && "@max-[310px]/cal:w-10")} />
      </div>
    </>
  );
}
/** List's filters, the toolbar's second row. */
export const ListFilterBars = () => (
  <div className="hidden flex-wrap items-center gap-2 @min-[960px]/cal:flex">
    {["w-28", "w-28", "w-32", "w-32", "w-24", "w-28"].map((w, n) => <Tool key={n} className={w} />)}
  </div>
);

function ToolbarBars({ view, views }: { view: CalendarView; views: CalendarView[] }) {
  return (
    <div className="flex flex-col gap-2 border-b border-border px-4 py-2 @max-[640px]/cal:px-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className={VIEW_SWITCH}>
          {views.map((v) => <span key={v} className={cn("inline-flex items-center", viewTab(v === view, views.length === 2))}>{VIEW_LABEL[v]}</span>)}
        </div>
        <ToolbarRowBars view={view} />
      </div>
      {view === "list" && <ListFilterBars />}
      {view === "track" && <TrackFilterBars />}
    </div>
  );
}

const PillBars = () => (
  <div className="px-4 pt-3 @max-[640px]/cal:px-2">
    <div className="flex w-fit max-w-full gap-1 overflow-hidden rounded-control bg-background p-1">
      {["w-16", "w-20", "w-20", "w-20", "w-16", "w-16", "w-8", "w-16"].map((w, n) => (
        <div key={n} className="flex h-6 shrink-0 items-center px-3 pointer-coarse:min-h-11"><Bar className={cn("h-2.5", w)} /></div>
      ))}
    </div>
  </div>
);

/** How many posts a day has, or how many days, isn't known: two days of three. */
const ListBars = () => (
  <div className="flex flex-col">
    {[0, 1].map((d) => (
      <div key={d}>
        <div className="bg-background/95 px-4 py-1"><Line w="w-20" h="h-4" /></div>
        <div className="divide-y divide-border">
          {ROWS.map((r) => (
            <div key={r} className="flex min-h-11 w-full items-center gap-3 px-4 py-1.5">
              <Bar className="size-8 rounded" />
              <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 @min-[640px]/cal:grid-cols-[9rem_minmax(0,1fr)_fit-content(35%)_auto]">
                <div className="col-start-1 row-start-1"><Line w="w-28" h="h-4" /></div>
                <div className="col-span-2 row-start-2 @min-[640px]/cal:col-span-1 @min-[640px]/cal:col-start-2 @min-[640px]/cal:row-start-1"><Line w={r === 1 ? "w-1/2" : "w-3/4"} /></div>
                <div className="col-span-2 row-start-3 @min-[640px]/cal:col-span-1 @min-[640px]/cal:col-start-3 @min-[640px]/cal:row-start-1"><Line w="w-32" h="h-4" /></div>
                <div className="col-start-2 row-start-1 justify-self-end @min-[640px]/cal:col-start-4"><Badge w="w-24" /></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>
);

/** The month's cards mark their status with a coloured edge: this says what each colour is, since colour alone is not a label. */
const LEGEND: readonly (readonly [Tone, string])[] = [["info", "Awaiting approval · Scheduled"], ["good", "Approved · Published"], ["warn", "Needs a look"], ["bad", "Blocked · Rejected"], ["muted", "To write"]];

/** What each colour means, in words: a dot and its label. Tight gaps keep it to one line from a 640 px panel
    (1280 x 720 with the assistant docked), so a six-week month there still fits without scrolling. */
export const MonthLegend = () => (
  <ul aria-label="Status colours" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-1 text-xs text-muted-foreground @max-[640px]/cal:px-2">
    {LEGEND.map(([tone, label]) => (
      <li key={label} className="flex items-center gap-1">
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE_DOT[tone])} />
        {label}
      </li>
    ))}
  </ul>
);

function MonthBars({ month, legend = true }: { month: { y: number; m: number }; legend?: boolean }) {
  const weeks = monthGrid(month.y, month.m).length / 7;
  return (
    <>
      <div className="flex flex-col gap-1.5 @min-[640px]/cal:flex-1">
        <div className="grid grid-cols-7 gap-1 @max-[640px]/cal:gap-x-0">
          {Array.from({ length: 7 }, (_, d) => <div key={d} className="px-1.5 @max-[640px]/cal:mx-auto @max-[640px]/cal:px-0"><Line w="w-7" h="h-4" /></div>)}
        </div>
        <div
          className="grid grid-cols-7 gap-1 @max-[640px]/cal:gap-x-0 @min-[640px]/cal:flex-1 @min-[640px]/cal:[grid-template-rows:repeat(var(--weeks),minmax(var(--floor),1fr))]"
          style={{ "--weeks": weeks, "--floor": `${CELL_FLOOR}px` } as CSSProperties}
        >
          {Array.from({ length: weeks * 7 }, (_, d) => (
            <div key={d} className="flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-lg border border-border bg-card px-1 pt-1.5 @max-[640px]/cal:min-h-11 @max-[640px]/cal:items-center @max-[640px]/cal:border-transparent">
              <Bar className="ml-1 w-3 @max-[640px]/cal:ml-0" />
              {/* Some days with a post: which ones isn't known. */}
              {d % 3 === 1 && <Bar className="h-5 w-full rounded @max-[640px]/cal:hidden" />}
            </div>
          ))}
        </div>
      </div>
      {legend ? <MonthLegend /> : null}
    </>
  );
}

/** The month's grid while its posts (or tasks, whose legend is their own) are read, inside MonthGrid's own box. */
export const MonthLoading = ({ month, label = "Loading this month", legend }: { month: { y: number; m: number }; label?: string; legend?: boolean }) => (
  <div className={FILL}>
    <LoadingArea label={label} className="flex flex-1 flex-col gap-1.5"><MonthBars month={month} legend={legend} /></LoadingArea>
  </div>
);

/** A phone with a post in it. */
const PhoneBars = () => (
  <div className="flex justify-center rounded-card border border-card-line bg-surface-canvas px-2 py-3 sm:p-6">
    <div className="w-full max-w-[391px] rounded-[2rem] border border-border bg-card p-[7px]">
      <div className="flex flex-col gap-3 py-3">
        <div className="flex items-center gap-2 px-3"><Bar className="size-8 rounded-full" /><Line w="w-32" /></div>
        <Bar className="aspect-[4/5] h-auto w-full rounded-none" />
        <div className="px-3"><Line w="w-full" /><Line w="w-2/3" /></div>
      </div>
    </div>
  </div>
);
export const PhoneLoading = () => <LoadingArea label="Loading the preview"><PhoneBars /></LoadingArea>;

/** Preview's columns: `peek` is a post open in the review panel, whose details then step aside. */
export const previewGrid = (peek: boolean) =>
  cn(
    "flex min-w-0 flex-col gap-3 p-4 @max-[640px]/cal:p-2 @min-[800px]/cal:grid @min-[800px]/cal:grid-cols-[4.75rem_15rem_minmax(0,1fr)] @min-[800px]/cal:items-start @min-[800px]/cal:gap-4",
    peek ? "@min-[1160px]/cal:grid-cols-[9rem_17rem_minmax(0,1fr)]" : "@min-[1160px]/cal:grid-cols-[9rem_17rem_minmax(0,1fr)_17rem]",
    // The days may be taller than the post: the room left goes under it, not under the day's heading.
    "@min-[800px]/cal:grid-rows-[auto_auto_1fr] @min-[1160px]/cal:grid-rows-[auto_1fr]",
  );

function PreviewBars() {
  const peek = useSearchParams().has("post");
  return (
    <div className={previewGrid(peek)}>
      <div className="flex gap-1 overflow-hidden pb-1 @min-[800px]/cal:col-span-full @min-[1160px]/cal:col-span-1 @min-[1160px]/cal:row-span-2 @min-[1160px]/cal:flex-col @min-[1160px]/cal:pb-0">
        {Array.from({ length: 14 }, (_, d) => (
          <div key={d} className="flex h-15 min-w-13 shrink-0 items-center justify-center px-2 @min-[1160px]/cal:h-8 @min-[1160px]/cal:justify-start"><Bar className="h-8 w-8 @min-[1160px]/cal:h-3 @min-[1160px]/cal:w-full" /></div>
        ))}
      </div>
      <div className="flex h-8 items-center @min-[800px]/cal:col-span-full @min-[1160px]/cal:col-[2/-1]"><Line w="w-56" /></div>
      <div className="flex min-w-0 flex-col gap-1 @min-[800px]/cal:row-span-2 @min-[1160px]/cal:row-span-1">
        <div className="flex justify-between @min-[800px]/cal:hidden"><Tool className="w-32" /><Tool className="w-17" /></div>
        {ROWS.map((r) => (
          <div key={r} className="flex items-start gap-2.5 px-2 py-2 @max-[799px]/cal:hidden">
            <Bar className="ml-5 size-10 rounded" />
            <div className="min-w-0 flex-1"><Line w="w-full" /><Line w="w-2/3" h="h-4" /></div>
          </div>
        ))}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex h-8 items-center"><Line w="w-40" /></div>
        <PhoneBars />
      </div>
      {!peek && (
        <div className="flex min-w-0 flex-col gap-4 rounded-card border border-card-line bg-card p-4 @min-[800px]/cal:col-start-2 @min-[1160px]/cal:col-start-4">
          <Line w="w-3/4" />
          {ROWS.map((r) => <Two key={r} a="w-20" b="w-32" />)}
        </div>
      )}
    </div>
  );
}
/** Preview below the toolbar: while its code comes, then while the month is read. */
export const PreviewLoading = () => <LoadingArea label="Loading this month"><PreviewBars /></LoadingArea>;

/** One set of columns for the ideas and their posts, so dates and steps line up; a post's title takes the State and Posts columns. */
export const TRACK_COLS = "@min-[900px]/cal:grid-cols-[minmax(0,5fr)_9rem_4rem_minmax(0,4fr)_minmax(0,4fr)]";
export const TRACK_TITLE = "Ideas and their posts";
export const TrackHeads = () => (
  <div aria-hidden className={cn("hidden gap-4 pb-1.5 pl-11 pr-4 text-xs text-muted-foreground @min-[900px]/cal:grid", TRACK_COLS)}>
    <span>Idea</span><span>State</span><span>Posts</span><span>Next date</span><span>Where the posts are</span>
  </div>
);
const TrackBars = () => (
  <div className="p-4 @max-[640px]/cal:px-2">
    <TrackHeads />
    <div className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
      {[...ROWS, 3].map((r) => (
        <div key={r} className="flex min-h-11 w-full items-center gap-3 px-4 py-2.5">
          <Bar className="size-4" />
          <div className={cn("flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5 @min-[900px]/cal:grid", TRACK_COLS)}>
            <div className="min-w-0 basis-full"><Line w={r % 2 ? "w-1/2" : "w-3/4"} /></div>
            <Line w="w-16" h="h-4" />
            <Line w="w-10" h="h-4" />
            <Line w="w-24" h="h-4" />
            <div className="basis-full"><Line w="w-32" h="h-4" /></div>
          </div>
        </div>
      ))}
    </div>
  </div>
);
export const TrackLoading = () => <LoadingArea label="Loading the ideas and their posts"><TrackBars /></LoadingArea>;
const TrackTitleBar = () => <p className="px-4 pt-3 text-sm font-semibold @max-[640px]/cal:px-2">{TRACK_TITLE}</p>;
/** Track below the toolbar's first row, while its code comes. */
export const TrackViewLoading = () => (
  <LoadingArea label="Loading the ideas and their posts">
    <div className="border-b border-border px-4 py-2 @max-[640px]/cal:px-2"><TrackFilterBars /></div>
    <TrackTitleBar />
    <TrackBars />
  </LoadingArea>
);

/** The workflow card, closed: it comes after the calendar and takes its height from Month's weeks, so its place is held. */
export const StripBars = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn("flex min-h-14 items-center rounded-card border border-card-line bg-card px-3 py-2", className)}><Two a="w-64" b="w-40" /></div>
);
/** The workflow card's margins; Month hides it in a window under 800 px tall. */
export const stripClass = (view: CalendarView) => cn("mx-4 my-3 @max-[640px]/cal:mx-2", view === "month" && "[@media(max-height:799px)]:hidden");

/** Below the toolbar, for each view. */
function ViewBars({ view, month }: { view: CalendarView; month: { y: number; m: number } }) {
  return (
    <>
      {view !== "track" && <PillBars />}
      {view === "month" ? (
        <>
          <div className="flex flex-1 flex-col gap-1.5 px-4 pt-2 pb-1.5 @max-[640px]/cal:px-1"><MonthBars month={month} /></div>
          <StripBars className={stripClass("month")} />
        </>
      ) : view === "preview" ? (
        <PreviewBars />
      ) : view === "track" ? (
        <>
          <TrackTitleBar />
          <TrackBars />
        </>
      ) : (
        <ListBars />
      )}
    </>
  );
}
const areaClass = (view: CalendarView) => (view === "month" ? "flex flex-1 flex-col" : undefined);
/** Below a toolbar that is already there: the posts weren't read yet when the view was picked (the calendar opened on Track). */
export const ViewLoading = ({ view, month }: { view: CalendarView; month: { y: number; m: number } }) => (
  <div className={view === "month" ? FILL : undefined}><LoadingArea label="Loading calendar" className={areaClass(view)}><ViewBars view={view} month={month} /></LoadingArea></div>
);

/** The whole calendar, in the view it opens on. */
export function CalendarSkeleton() {
  const { view, month, views } = useOpening();
  return (
    <div className={cn("@container/cal", view === "month" && FILL)}>
      <LoadingArea label="Loading calendar" className={areaClass(view)}>
        <ToolbarBars view={view} views={views} />
        <ViewBars view={view} month={month} />
      </LoadingArea>
    </div>
  );
}

/** An open post in the side peek: its facts under the peek's title, then the review's parts in order. */
export const PostDrawerSkeleton = () => (
  <>
    <PeekSlot to="header">
      <div aria-hidden className="flex flex-col items-start gap-1.5 max-sm:gap-1">
        <Line w="w-56" h="h-4" />
        <Badge w="w-28" />
        <div className="flex gap-2"><Tool className="w-32" /><Tool className="w-20" /></div>
      </div>
    </PeekSlot>
    <LoadingArea label="Loading post" className="flex flex-col gap-5 px-5 py-5">
      <div className="flex items-center gap-3"><Bar className="size-11 rounded-full" /><Two a="w-24" b="w-48" /></div>
      <Line w="w-64" />
      <div className="flex items-center gap-2"><Line w="w-12" /><Tool className="w-32" /></div>
      <div className="rounded-card border border-card-line bg-card p-5">
        <div className="border-b border-border pb-4"><Two a="w-32" b="w-48" /></div>
        <div className="flex flex-col gap-3 pt-4"><Bar className="aspect-square h-auto w-full max-w-sm rounded-lg" /><Line w="w-full" /><Line w="w-2/3" /></div>
      </div>
    </LoadingArea>
  </>
);

/** A story's frames: how many isn't known. */
export const FramesLoading = () => (
  <LoadingArea label="Loading frames" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
    {ROWS.map((r) => <div key={r} className="flex flex-col gap-1.5"><Bar className="aspect-[9/16] h-auto w-full rounded-lg" /><Line w="w-2/3" h="h-4" /></div>)}
  </LoadingArea>
);

/* ───────────── a post's own pages ───────────── */

export const EDITOR_PAGE = "mx-auto flex w-full min-w-0 max-w-[110rem] flex-col gap-4 @container/ed";
/** Over the page's padding and at its top while it scrolls: MainArea's padding counts for `top`, so it is taken back there too. */
export const EDITOR_HEAD = "sticky -top-4 z-20 -mx-4 -mt-4 flex flex-col gap-2 border-b border-border bg-background px-4 py-2 sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6";
/** The title between the way back and the action. The facts are under the title, or on a row of their own where the page is narrow. */
export const EDITOR_HEAD_ROW = "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 @min-[724px]/ed:gap-y-0";
export const EDITOR_HEAD_FACTS = "col-span-3 flex min-h-6 flex-wrap items-center justify-between gap-x-3 gap-y-1 @min-[724px]/ed:col-span-1 @min-[724px]/ed:col-start-2 @min-[724px]/ed:row-start-2";
export const EDITOR_TITLE = "text-lg font-semibold leading-6";
/** The arrow alone on a phone; the label stays its name. */
export const EDITOR_BACK_SHORT = "@min-[724px]/ed:row-span-2 max-sm:w-11 max-sm:gap-0 max-sm:px-0 max-sm:text-[0px]";
export const EDITOR_WORDS = { back: "Back to the post", title: "Edit post" };
/** The fields and the post as it goes out, side by side while the page (not the window: the docked chat takes from it) is 724 px wide: from a 1024 px window, not on an upright tablet. */
export const EDITOR_GRID = "grid gap-5 @min-[724px]/ed:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @min-[724px]/ed:items-start";
export const EDITOR_FIELDS = "flex min-w-0 flex-col gap-5 rounded-card border border-card-line bg-card p-4 sm:p-5";
export const EDITOR_PREVIEW = "min-w-0 rounded-card border border-card-line bg-card p-3 sm:p-4";
export const EDITOR_SECTION = "flex min-w-0 flex-col gap-4 border-b border-border pb-5 last:border-b-0 last:pb-0";
/** The save bar, over the page's padding like the header. */
export const EDITOR_BAR = "sticky -bottom-4 z-10 -mx-4 -mb-4 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6";
/** The line of facts under either page's title. */
export const FactsBar = () => <div aria-hidden><Line w="w-64" /></div>;

/** The editor's: its Edit and Preview switch too, where the page is narrow. */
export const EditorFactsBar = () => <><FactsBar /><div aria-hidden className="@min-[724px]/ed:hidden"><Control className="h-8 w-32 pointer-coarse:h-[52px]" /></div></>;

const FieldBars = ({ w, className }: { w: string; className?: string }) => <div className="flex flex-col gap-1.5"><Line w={w} /><Control className={cn("h-11 justify-start", className)} w="w-1/2" /></div>;
/** The sections' fields beside the post as it goes out, then the save bar. */
export const EditorLoading = () => (
  <LoadingArea label="Loading post" className="flex flex-col gap-4">
    <div className={EDITOR_GRID}>
      <div className={EDITOR_FIELDS}>
        <div className={EDITOR_SECTION}><Line w="w-28" /><div className="flex gap-2">{ROWS.map((r) => <Bar key={r} className="size-32 rounded-inset" />)}</div></div>
        <div className={EDITOR_SECTION}><Line w="w-20" /><Control className="w-36" /></div>
        <div className={EDITOR_SECTION}><Line w="w-20" /><FieldBars w="w-20" className="h-48 items-start py-3" /><FieldBars w="w-32" /></div>
      </div>
      <div className={cn(EDITOR_PREVIEW, "flex flex-col gap-3 @max-[724px]/ed:hidden")}><Line w="w-20" /><PhoneBars /></div>
    </div>
    <div className={cn(EDITOR_BAR, "flex gap-2")}><Control className="h-11 w-32" /><Control className="h-11 w-24" /></div>
  </LoadingArea>
);

export const PREVIEW_PAGE = "post-fields mx-auto flex w-full min-w-0 max-w-[90rem] flex-col gap-3 @container/pv";
export const PREVIEW_HEAD = "-mx-4 -mt-4 flex flex-col gap-2 px-4 py-3 sm:-mx-6 sm:-mt-6 sm:px-6 border-b border-border";
export const PREVIEW_TITLE = "text-xl font-semibold leading-7 break-words focus-visible:outline-none";
export const PREVIEW_WORDS = { back: "Back to post", title: "Post preview" };
const PANEL = "flex min-w-0 flex-col gap-3 rounded-card border border-card-line bg-card p-4";
/** The controls, then the summary, the post and its details: PostPreviewPage's columns for a phone. */
export const PostPreviewLoading = () => (
  <LoadingArea label="Loading the preview" className="flex flex-col gap-3">
    <div className="flex items-center gap-4"><Control className="w-40" /><Control className="w-56 max-sm:hidden" /></div>
    <div className="grid items-start gap-4 @min-[724px]/pv:grid-cols-[minmax(0,1fr)_21rem] @min-[724px]/pv:grid-rows-[auto_1fr] @min-[1000px]/pv:grid-cols-[minmax(13rem,0.8fr)_minmax(26rem,1.3fr)_minmax(21rem,1fr)] @min-[1000px]/pv:grid-rows-none">
      <div className={cn(PANEL, "@min-[724px]/pv:col-start-2 @min-[724px]/pv:row-start-1 @min-[1000px]/pv:col-start-1")}>
        <Line w="w-28" />
        {ROWS.map((r) => <Two key={r} a="w-32" b="w-20" />)}
      </div>
      <div className="min-w-0 @min-[724px]/pv:col-start-1 @min-[724px]/pv:row-span-2 @min-[724px]/pv:row-start-1 @min-[1000px]/pv:col-start-2 @min-[1000px]/pv:row-span-1"><PhoneBars /></div>
      <div className={cn(PANEL, "@min-[724px]/pv:col-start-2 @min-[724px]/pv:row-start-2 @min-[1000px]/pv:col-start-3 @min-[1000px]/pv:row-start-1")}>
        <div className="flex gap-2">{ROWS.map((r) => <Badge key={r} />)}</div>
        {[...ROWS, 3, 4].map((r) => <div key={r} className="flex gap-4 border-t border-border/60 py-2.5 first:border-t-0"><Line w="w-20" /><Line w="w-32" /></div>)}
      </div>
    </div>
  </LoadingArea>
);

/** The editor's page while its code comes: the way back works already. */
function EditorRouteLoading() {
  const id = decodeURIComponent(usePathname().split("/")[2] ?? "");
  return (
    <div className={EDITOR_PAGE}>
      <header className={EDITOR_HEAD}>
        <div className={EDITOR_HEAD_ROW}>
          <BackButton href={editorBack(id, useSearchParams().get("from"))} label={EDITOR_WORDS.back} className={EDITOR_BACK_SHORT} />
          <p aria-hidden className={EDITOR_TITLE}>{EDITOR_WORDS.title}</p>
          <div className={EDITOR_HEAD_FACTS}><EditorFactsBar /></div>
        </div>
      </header>
      <EditorLoading />
    </div>
  );
}

/** /calendar and a post's pages under it, for the shell's loading.tsx and their own. */
export function CalendarLoading() {
  const page = usePathname().split("/")[3];
  if (page === "edit") {
    return <EditorRouteLoading />;
  }
  if (page === "preview") {
    return (
      <div className={PREVIEW_PAGE}>
        <div aria-hidden className={PREVIEW_HEAD}>
          <BackButton label={PREVIEW_WORDS.back} />
          <div className="flex flex-col gap-1"><p className={PREVIEW_TITLE}>{PREVIEW_WORDS.title}</p><FactsBar /></div>
        </div>
        <PostPreviewLoading />
      </div>
    );
  }
  return (
    <div className="flex min-h-full w-full min-w-0 flex-col">
      <Card className="flex min-w-0 flex-1 flex-col"><CalendarSkeleton /></Card>
    </div>
  );
}
