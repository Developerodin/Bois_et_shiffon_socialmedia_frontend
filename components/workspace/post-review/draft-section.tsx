"use client";

import { ChevronRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DraftCard } from "@/components/workspace/draft-card";
import { DraftEditor } from "@/components/workspace/draft-editor";
import { YouTubeSummary } from "@/components/workspace/youtube-post-fields";
import type { ContentItem } from "@/components/workspace/content-panels";
import { CHANNEL_LABEL } from "@/lib/post-labels";
import { postedByHand } from "@/lib/social-channels";
import { cn } from "@/lib/utils";
import { CAPTION_LIMITS, CHANNEL_SPEC, CHANNEL_TEXT_MAX, counterMaxFor, postedLength, premiumNote } from "@/shared";

/** The text a post is sent with (the post view's `posted`): a Pin also has its title and link, cut as Pinterest takes them. */
export type Posted = { text: string; title?: string; link?: string | null };

/**
 * The draft under review: its text as written, or the in-drawer editor. `canEdit`: this person may edit it now (the
 * Edit button); `onEdit`/`onCancel`/`onSaved` move the drawer in and out of editing.
 */
export function DraftSection({ base, item, editing, canEdit, onEdit, onCancel, onSaved, posted, byHand, premium }: { base: string; item: ContentItem; editing: boolean; canEdit: boolean; onEdit: () => void; onCancel: () => void; onSaved: () => void; /** The text as the publisher sends it (the post view); until it arrives, the draft's fields as written. */ posted?: Posted | null; /** This brand posts it by hand (the post view). */ byHand?: boolean; /** Its X account has X Premium (the post view). */ premium?: boolean | null }) {
  const b = item.latest?.body;
  return (
    <DraftCard
      labelledBy="draft-h"
      kind={CHANNEL_LABEL[item.channel] ?? item.channel}
      title={
        // Focusable for "Show vN" (release panel), which moves focus here.
        <h2 id="draft-h" data-review tabIndex={-1} className="scroll-mt-12 text-feature focus-visible:outline-none">
          {editing ? "Edit draft" : `Draft ${item.latest ? `v${item.latest.version}` : ""}`}
          {!editing && item.latest?.byPerson && <span className="ml-2 text-body text-muted-foreground">edited by a person</span>}
        </h2>
      }
      aside={
        !editing && b && canEdit && (
          <Button size="sm" variant="ghost" onClick={onEdit}>
            <Pencil aria-hidden /> Edit
          </Button>
        )
      }
    >
      {editing ? (
        <DraftEditor url={`${base}/content/${encodeURIComponent(item.id)}`} item={item} onCancel={onCancel} onSaved={onSaved} />
      ) : !b ? (
        <p className="text-body text-muted-foreground">No draft yet.</p>
      ) : posted ? (
        <div className="flex flex-col gap-3 text-body">
          {b.youtube && <YouTubeSummary settings={b.youtube} />}
          <ChannelPostPreview channel={item.channel} posted={posted} byHand={byHand} premium={premium} />
          <CreativeNotes hook={b.hook && !b.caption.startsWith(b.hook) && item.channel !== "PINTEREST_PIN" ? b.hook : ""} slides={b.slides} script={b.script} />
        </div>
      ) : (
        <div className="flex flex-col gap-3 text-body">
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
    </DraftCard>
  );
}

/**
 * The post as its channel receives it: only what the publisher sends (the server's posted text, never worked out
 * again here), with the channel's character count. A Pin: its title, description and link. Facebook takes no link field.
 * `byHand`: what the server says (absent: postedByHand's answer for the channel).
 */
export function ChannelPostPreview({ channel, posted, byHand, premium }: { channel: string; posted: Posted; byHand?: boolean; premium?: boolean | null }) {
  const pin = channel === "PINTEREST_PIN";
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <p className="text-xs font-medium text-muted-foreground">As it posts on {CHANNEL_LABEL[channel] ?? channel}</p>
      {pin && posted.title && <p className="font-medium">{posted.title}</p>}
      {/* Shown whole, never cut: scheduling refuses a title over the limit, so the count says so before approval. */}
      {pin && <PinTitleOver title={posted.title} />}
      {posted.text ? <p className="whitespace-pre-wrap">{posted.text}</p> : <p className="text-muted-foreground">No text.</p>}
      {pin && (posted.link ? <p className="break-all text-xs text-muted-foreground">Leads to {posted.link}</p> : <p className="text-xs text-muted-foreground">No destination link.</p>)}
      <PostedCount channel={channel} text={posted.text} byHand={byHand} premium={premium} />
    </div>
  );
}

/** A Pin's title past Pinterest's limit. */
export function PinTitleOver({ title }: { title?: string }) {
  if (!title || title.length <= CAPTION_LIMITS.pinTitleMax) return null;
  return <p className="text-xs font-medium tabular-nums text-destructive">Title: {title.length} / {CAPTION_LIMITS.pinTitleMax} characters</p>;
}

/** How long the posted text is against the channel's limit, and that a format is posted by hand: what the post itself doesn't show. `note` false: the X Premium note is already beside it (the editor). `premium`: the X account has it, so nothing asks for it. */
export function PostedCount({ channel, text, byHand, note = true, premium: has }: { channel: string; text: string; byHand?: boolean; note?: boolean; premium?: boolean | null }) {
  const n = postedLength(channel, text);
  const limit = channel in CHANNEL_TEXT_MAX ? counterMaxFor(channel, n, has) : undefined;
  const premium = premiumNote(channel, n, has);
  return (
    <>
      <p className={cn("text-xs tabular-nums", limit && n > limit && !premium ? "font-medium text-destructive" : "text-muted-foreground")}>
        {limit ? `${n} / ${limit} characters` : `${n} characters`}
        {channel === "FACEBOOK_POST" && ` · Facebook gets this message and up to ${CHANNEL_SPEC.FACEBOOK_POST.media.max} pictures`}
      </p>
      {note && premium && <p className="text-xs text-warning-ink">{premium}</p>}
      {postedByHand(channel, byHand) && <p className="text-xs text-muted-foreground">Posted by hand: copy this text when you post it.</p>}
    </>
  );
}

/** The draft's notes for the team, which no channel receives: the hook (when not in the caption), slide texts and script. */
function CreativeNotes({ hook, slides, script }: { hook: string; slides: string[]; script: string[] }) {
  if (!hook && !slides.length && !script.length) return null;
  return (
    <details className="group text-sm">
      {/* A flex summary loses the browser's disclosure triangle: the chevron says it opens. */}
      <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-1 rounded-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        Creative notes (not posted)
      </summary>
      <div className="flex flex-col gap-2 pb-1">
        {hook && <p><span className="text-muted-foreground">Hook: </span>{hook}</p>}
        {slides.length > 0 && (
          <ol className="flex flex-col gap-1">
            {slides.map((s, i) => <li key={i}><span className="text-muted-foreground">Slide {i + 1}: </span>{s}</li>)}
          </ol>
        )}
        {script.length > 0 && (
          <>
            <p className="text-muted-foreground">Script</p>
            <ol className="list-decimal pl-5">{script.map((s, i) => <li key={i}>{s}</li>)}</ol>
          </>
        )}
      </div>
    </details>
  );
}
