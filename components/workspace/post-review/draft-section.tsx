"use client";

import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DraftEditor } from "@/components/workspace/draft-editor";
import { YouTubeSummary } from "@/components/workspace/youtube-post-fields";
import type { ContentItem } from "@/components/workspace/content-panels";

/**
 * The draft under review: its text as written, or the in-drawer editor. `canEdit`: this person may edit it now (the
 * Edit button); `onEdit`/`onCancel`/`onSaved` move the drawer in and out of editing.
 */
export function DraftSection({ base, item, editing, canEdit, onEdit, onCancel, onSaved }: { base: string; item: ContentItem; editing: boolean; canEdit: boolean; onEdit: () => void; onCancel: () => void; onSaved: () => void }) {
  const b = item.latest?.body;
  return (
    <section aria-labelledby="draft-h" className="border-t border-border pt-5">
      <div className="flex items-center justify-between gap-2">
        {/* Focusable for "Show vN" (release panel), which moves focus here. */}
        <h2 id="draft-h" data-review tabIndex={-1} className="text-sm font-semibold focus-visible:outline-none">
          {editing ? "Edit draft" : `Draft ${item.latest ? `v${item.latest.version}` : ""}`}
          {!editing && item.latest?.byPerson && <span className="ml-2 font-normal text-muted-foreground">edited by a person</span>}
        </h2>
        {!editing && b && canEdit && (
          <Button size="sm" variant="ghost" onClick={onEdit}>
            <Pencil aria-hidden /> Edit
          </Button>
        )}
      </div>
      {editing ? (
        <DraftEditor url={`${base}/content/${encodeURIComponent(item.id)}`} item={item} onCancel={onCancel} onSaved={onSaved} />
      ) : !b ? (
        <p className="mt-2 text-sm text-muted-foreground">No draft yet.</p>
      ) : (
        <div className="mt-3 flex flex-col gap-3 text-sm">
          {b.pinTitle && <p className="font-medium">{b.pinTitle}</p>}
          {b.youtube && <YouTubeSummary settings={b.youtube} />}
          {b.hook && item.channel !== "PINTEREST_PIN" && !b.caption.startsWith(b.hook) && <p className="font-medium">{b.hook}</p>}
          <p className="whitespace-pre-wrap">{b.caption}</p>
          {b.hashtags.length > 0 && <p className="text-muted-foreground">{b.hashtags.join(" ")}</p>}
          {b.slides.length > 0 && (
            <ol className="grid gap-2 sm:grid-cols-2">
              {b.slides.map((s, i) => (
                <li key={i} className="rounded-lg bg-muted px-3 py-2">
                  <span className="text-xs text-muted-foreground">Slide {i + 1}</span>
                  <p>{s}</p>
                </li>
              ))}
            </ol>
          )}
          {b.script.length > 0 && (
            <ol className="list-decimal pl-5">{b.script.map((s, i) => <li key={i}>{s}</li>)}</ol>
          )}
          {b.altText && <p className="text-xs text-muted-foreground">Alt text: {b.altText}</p>}
          {item.channel === "PINTEREST_PIN" && b.pinLink && <p className="break-all text-xs text-muted-foreground">Link: {b.pinLink}</p>}
        </div>
      )}
    </section>
  );
}
