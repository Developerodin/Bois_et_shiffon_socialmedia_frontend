"use client";

import { useRef, useState, type ReactNode } from "react";
import { CalendarClock, History } from "lucide-react";
import { EDITOR_BACK_SHORT, EDITOR_HEAD, EDITOR_HEAD_FACTS, EDITOR_HEAD_ROW, EDITOR_TITLE, EDITOR_WORDS, EditorFactsBar } from "@/components/calendar/calendar-skeletons";
import { ListSkeleton } from "@/components/settings/shared";
import { READ_ONCE, STOP_GONE, useBrandTimes } from "@/components/shell/brand-zone";
import { useBarHeightVar } from "@/components/shell/use-bar-height-var";
import { BackButton } from "@/components/ui/back-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { LoadFailed } from "@/components/ui/load-failed";
import { StatusBadge } from "@/components/ui/status-badge";
import type { ContentItem } from "@/components/workspace/content-panels";
import { ChangeDateButton } from "@/components/workspace/post-date-field";
import { PostHistory } from "@/components/workspace/post-preview/preview-page";
import { usePostPreview } from "@/components/workspace/post-preview/use-post-preview";
import { approvalPill, type ReleaseSummary } from "@/components/workspace/post-review/review-state";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { badgeStatus, CHANNEL_LABEL, channelIcon } from "@/lib/post-labels";
import { statusText } from "@/lib/post-status";
import { cn } from "@/lib/utils";

/**
 * The editor's one bar, at the top while the page scrolls: the way back, the title on one line (a press shows it whole),
 * the button that renames it, the post's facts and the page's action. Its height is published as --ed-head-h, which
 * the preview beside the form stays under. `title` null: the post is still read.
 */
export function EditorHeader({ back, backLabel, title, rename, facts, views, action }: { back: string; backLabel: string; title: string | null; rename?: ReactNode; facts?: ReactNode; /** The switch between the fields and the preview, where the page is too narrow for both. */ views?: ReactNode; action?: ReactNode }) {
  const [whole, setWhole] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useBarHeightVar("--ed-head-h", ref, true);
  return (
    <header ref={ref} className={EDITOR_HEAD}>
      <div className={EDITOR_HEAD_ROW}>
        <BackButton href={back} label={backLabel} className={EDITOR_BACK_SHORT} />
        <div className="flex min-w-0 items-center gap-1">
          <h1 className={cn(EDITOR_TITLE, "min-w-0")}>
            {title === null ? EDITOR_WORDS.title : (
              <button type="button" aria-expanded={whole} title={title} onClick={() => setWhole((w) => !w)} className={cn("block max-w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 @min-[724px]/ed:pointer-coarse:min-h-0", whole ? "break-words" : "truncate")}>
                {title}
              </button>
            )}
          </h1>
          {rename}
        </div>
        {action && <div className="col-start-3 row-start-1 @min-[724px]/ed:row-span-2">{action}</div>}
        {(title === null || facts) && <div className={EDITOR_HEAD_FACTS}>{title === null ? <EditorFactsBar /> : facts}{views && <div className="shrink-0 @min-[724px]/ed:hidden">{views}</div>}</div>}
      </div>
    </header>
  );
}

const pickRelease = (d: ReleaseSummary & { scheduledFor?: string | null }) => d;
/** A control in the facts' line: as low as the text, with a 44 px target on touch that reaches past it. */
const FACT = "relative inline-flex min-h-6 items-center gap-1 rounded-sm text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-2.5";

/**
 * Where the post stands, its channel, its planned date (changed here at once, apart from the draft) and the version
 * being edited (opens the history). The date and the approval come from the post view, which a date change refreshes;
 * the draft beside them is never read again, so neither touches what is typed.
 */
export function EditorFacts({ base, item, perms }: { base: string; item: ContentItem; perms: readonly string[] }) {
  const times = useBrandTimes(base);
  const { data: release } = useJob(`${base}/content/${encodeURIComponent(item.id)}`, { pick: pickRelease as (d: never) => ReturnType<typeof pickRelease>, intervals: JOB_INTERVALS.publishing, done: READ_ONCE, stopOn: STOP_GONE });
  const approval = approvalPill(item.status, release ?? undefined);
  const scheduledFor = release?.scheduledFor !== undefined ? release.scheduledFor : item.scheduledFor;
  const date = scheduledFor ? times.fmt(scheduledFor, "full") : "No date yet";
  const Channel = channelIcon(item.channel);
  return (
    <div className="flex flex-1 basis-44 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {approval ? <StatusBadge tone={approval.tone}>{approval.text}</StatusBadge> : <StatusBadge status={badgeStatus(item)}>{statusText(item)}</StatusBadge>}
      <span className="inline-flex items-center gap-1.5">
        <Channel aria-hidden className="size-4 shrink-0" />
        <span className="max-sm:sr-only">{CHANNEL_LABEL[item.channel] ?? item.channel}</span>
      </span>
      <ChangeDateButton
        base={base}
        item={{ id: item.id, title: item.title, status: item.status, scheduledFor }}
        perms={perms}
        text={date}
        inEditor={{
          note: "The new date is saved at once, apart from your draft: what you typed stays as it is.",
          trigger: (
            <button type="button" aria-label={scheduledFor ? `Planned for ${date}. Change date` : "No date yet. Set date"} className={FACT}>
              <CalendarClock aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              {date}
            </button>
          ),
        }}
      />
      {item.latest && <VersionHistory base={base} postId={item.id} version={item.latest.version} />}
    </div>
  );
}

/** "v3", which opens the post's versions and steps to read. Making an older one the main version is left to the post: it would replace the version being edited. */
function VersionHistory({ base, postId, version }: { base: string; postId: string; version: number }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-label={`Editing v${version}. Version history`} className={FACT}>
          <History aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />v{version}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Version history</DialogTitle>
          <DialogDescription>You are editing v{version}. To go back to an older version, open the post.</DialogDescription>
        </DialogHeader>
        <HistoryBody base={base} postId={postId} />
      </DialogContent>
    </Dialog>
  );
}

function HistoryBody({ base, postId }: { base: string; postId: string }) {
  const { load, retry } = usePostPreview({ base, postId });
  if (load.state === "loading") return <ListSkeleton label="Loading the history" rows={3} />;
  if (load.state !== "ok") return <LoadFailed what="the history" onRetry={retry} />;
  return <PostHistory base={base} data={load.data} />;
}
