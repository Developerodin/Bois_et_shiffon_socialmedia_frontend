"use client";

import type { ReactNode } from "react";
import { PeekSlot } from "@/components/workspace/peek";
import { CHANNEL_LABEL } from "@/lib/post-labels";
import { StatusBadge } from "@/components/ui/status-badge";
import type { ContentItem } from "@/components/workspace/content-panels";
import { approvalPill, goesOutAccount, type ReleaseSummary } from "@/components/workspace/post-review/review-state";
import { cn } from "@/lib/utils";
import { SectionStrip, type ReviewSection } from "@/components/workspace/post-review/section-strip";

/**
 * In the peek's sticky header, under the title: the channel, the account it goes out on and when, then where it stands
 * (its status, and whether the latest draft's approval holds), then a link to its day (`dateAction`), left-aligned on
 * its own line so nothing floats or changes row with the panel's width, and the section strip.
 * `when`: the post's day as the caller words it ("no date" without one; null while the brand's zone is read, so no day
 * shows in the wrong zone first); `statusLabel`: its status in words.
 * `release`: the post view (the release read), shared with the release panel; until it arrives the account and the
 * approval pill are left out, which only shortens the line.
 * `extra`: more pills (publishing readiness).
 * Phones: the status pill moves up beside the title (the peek's status slot), so its row shows only when it has other
 * pills, and the lines sit closer.
 */
export function ReviewHeader({ item, when, statusLabel, dateAction, release, sections = [], extra }: { item: ContentItem; when: string | null; statusLabel: string; dateAction: ReactNode; release?: ReleaseSummary; sections?: readonly ReviewSection[]; extra?: ReactNode }) {
  const account = goesOutAccount(release, item.status);
  const approval = approvalPill(item.status, release);
  const status = <StatusBadge status={item.publishIssue ?? item.status} className="px-2">{statusLabel}</StatusBadge>;
  return (
    <>
      <PeekSlot to="status">
        <span className="sm:hidden">{status}</span>
      </PeekSlot>
      <PeekSlot to="header">
        <div className="flex flex-col items-start gap-1.5 text-xs max-sm:gap-1">
          <p className="text-muted-foreground">
            {CHANNEL_LABEL[item.channel]}
            {account ? ` · ${account}` : ""}
            {when ? ` · ${when}` : ""}
            {item.latest ? ` · draft v${item.latest.version}` : ""}
          </p>
          <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", !approval && !extra && "max-sm:hidden")}>
            <span className="contents max-sm:hidden">{status}</span>
            {approval && <StatusBadge tone={approval.tone} className="px-2">{approval.text}</StatusBadge>}
            {extra}
          </div>
          {dateAction}
          <SectionStrip sections={sections} refresh={release ? "release" : ""} />
        </div>
      </PeekSlot>
    </>
  );
}
