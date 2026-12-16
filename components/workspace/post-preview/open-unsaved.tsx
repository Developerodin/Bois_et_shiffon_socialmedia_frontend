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
  const [problem, setProblem] = useState<string | null>(null);
  function open() {
    const id = crypto.randomUUID();
    const stored: StoredDraft = { workspaceId, brandId, postId, baseVersion: draft.baseVersion, channel, body: draft.body, savedAt: new Date().toISOString() };
    try {
      sessionStorage.setItem(DRAFT_KEY(id), JSON.stringify(stored));
    } catch {
      // Storage blocked or full: the new tab would have no draft to show.
      return setProblem("The browser couldn't hand the draft to a new tab. Allow this site to store data, or save the draft and preview that.");
    }
    const w = window.open(`/calendar/${encodeURIComponent(postId)}/preview?draft=${id}`, "_blank");
    if (w) w.opener = null;
    sessionStorage.removeItem(DRAFT_KEY(id));
    setProblem(w ? null : "The browser blocked the new tab. Allow pop-ups for this site, then press Preview again.");
  }
  return (
    <div className="flex flex-col gap-1">
      {/* An action, not a field: the ink button on the preview canvas, with a new-tab mark. */}
      <Button type="button" variant="outline" size="sm" onClick={open} className="min-h-10 w-fit hover:bg-accent">
        <Eye aria-hidden /> Preview as it will look <ExternalLink aria-hidden className="text-muted-foreground" />
      </Button>
      {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}
    </div>
  );
}
