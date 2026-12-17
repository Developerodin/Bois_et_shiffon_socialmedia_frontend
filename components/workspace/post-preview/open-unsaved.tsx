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
 * `draft` is asked for at the press, so the header it stands in doesn't draw again on every key. `channel`: the saved one.
 */
export function OpenUnsavedPreview({ workspaceId, brandId, postId, channel, draft: read }: { workspaceId: string; brandId: string; postId: string; channel: string; draft: () => UnsavedDraft | null }) {
  const [problem, setProblem] = useState<string | null>(null);
  function open() {
    const draft = read();
    if (!draft) return;
    const id = crypto.randomUUID();
    const stored: StoredDraft = { workspaceId, brandId, postId, baseVersion: draft.baseVersion, channel: draft.channel ?? channel, body: draft.body, savedAt: new Date().toISOString() };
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
    <div className="flex shrink-0 flex-col items-end gap-1">
      {/* A phone has room for the eye alone; its name stays. */}
      <Button type="button" variant="outline" onClick={open} className="w-fit max-sm:w-11 max-sm:px-0">
        <Eye aria-hidden /> <span className="max-sm:sr-only">Preview as it will look</span> <ExternalLink aria-hidden className="text-muted-foreground max-sm:hidden" />
      </Button>
      {problem && <p role="alert" className="max-w-60 text-right text-xs text-destructive">{problem}</p>}
    </div>
  );
}
