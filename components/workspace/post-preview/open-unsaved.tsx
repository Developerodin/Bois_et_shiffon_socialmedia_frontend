"use client";

import { useState } from "react";
import { ExternalLink, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { UnsavedDraft } from "@/components/workspace/draft-editor";
import { DRAFT_KEY, type StoredDraft } from "@/components/workspace/post-preview/types";

/**
 * The editor's "Preview": the draft as typed, in the Post Preview, in a new tab labelled Unsaved (nothing is saved).
 * The draft goes through sessionStorage under a key used once: a tab opened with window.open (no noopener) starts with a
 * copy of this tab's sessionStorage, then the key is removed here; the new tab keeps its copy, so a reload still works.
 * Only keys and text are stored, never links: the server signs this brand's own keys itself.
 */
export function OpenUnsavedPreview({ workspaceId, brandId, postId, channel, draft }: { workspaceId: string; brandId: string; postId: string; channel: string; draft: UnsavedDraft }) {
  const [blocked, setBlocked] = useState(false);
  function open() {
    const id = crypto.randomUUID();
    const stored: StoredDraft = { workspaceId, brandId, postId, baseVersion: draft.baseVersion, channel, body: draft.body, savedAt: new Date().toISOString() };
    sessionStorage.setItem(DRAFT_KEY(id), JSON.stringify(stored));
    const w = window.open(`/calendar/${encodeURIComponent(postId)}/preview?draft=${id}`, "_blank");
    if (w) w.opener = null;
    sessionStorage.removeItem(DRAFT_KEY(id));
    setBlocked(!w);
  }
  return (
    <div className="flex flex-col gap-1">
      {/* An action, not a field: the ink button on the preview canvas, with a new-tab mark. */}
      <Button type="button" variant="secondary" size="sm" onClick={open} className="min-h-10 w-fit border border-control/40 bg-card shadow-sm hover:bg-accent pointer-coarse:min-h-11">
        <Eye aria-hidden /> Preview as it will look <ExternalLink aria-hidden className="text-muted-foreground" />
      </Button>
      {blocked && <p role="alert" className="text-xs text-destructive">The browser blocked the new tab. Allow pop-ups for this site, then press Preview again.</p>}
    </div>
  );
}
