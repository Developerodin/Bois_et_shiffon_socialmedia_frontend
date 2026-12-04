"use client";

import type { ReactNode } from "react";
import { PeekSlot } from "@/components/workspace/peek";
import { CHANNEL_LABEL } from "@/lib/post-labels";
import { TONE_CLASS, toneOf } from "@/lib/status";
import { cn } from "@/lib/utils";
import type { ContentItem } from "@/components/workspace/content-panels";

/**
 * In the peek's sticky header, under the title: where and when it goes out, and where it stands; then a link to its day
 * (`dateAction`), left-aligned on its own line so nothing floats or changes row with the panel's width. `when`: the
 * post's day as the caller words it ("no date" without one); `statusLabel`: its status in words.
 */
export function ReviewHeader({ item, when, statusLabel, dateAction }: { item: ContentItem; when: string; statusLabel: string; dateAction: ReactNode }) {
  return (
    <PeekSlot to="header">
      <div className="flex flex-col items-start gap-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
          <span>
            {CHANNEL_LABEL[item.channel]} · {when}
            {item.latest ? ` · draft v${item.latest.version}` : ""}
          </span>
          <span className={cn("rounded-full border px-2 py-0.5 font-medium", TONE_CLASS[toneOf(item.publishIssue ?? item.status)])}>{statusLabel}</span>
        </div>
        {dateAction}
      </div>
    </PeekSlot>
  );
}
