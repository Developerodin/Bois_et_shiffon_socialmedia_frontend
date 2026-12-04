"use client";

import { QualityCheck } from "@/components/workspace/quality-check";
import type { ContentItem } from "@/components/workspace/content-panels";

/** The review's checks: the quality check's summary of the latest draft. */
export function ChecksSection({ item }: { item: ContentItem }) {
  if (!item.latest?.check) return null;
  return (
    <div className="border-t border-border pt-5">
      <QualityCheck check={item.latest.check} />
    </div>
  );
}
