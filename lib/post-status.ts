import type { ContentItem } from "@/components/workspace/content-panels";
import { isBlockedDraft } from "@/lib/agent-workflow";
import { statusLabel } from "@/lib/post-labels";

/** What went wrong with a post's last publish. */
export const PUBLISH_ISSUE = { FAILED: "Not posted", CHECK: "Check needed" };

/** A post's status as its badge and chip say it. Kept out of content-panels so the post editor doesn't load the Overview's panels. */
export const statusText = (i: ContentItem) =>
  i.publishIssue
    ? PUBLISH_ISSUE[i.publishIssue]
    : isBlockedDraft(i)
      ? i.needsAttention ? "Needs attention" : "Needs fixes"
      : statusLabel(i);
