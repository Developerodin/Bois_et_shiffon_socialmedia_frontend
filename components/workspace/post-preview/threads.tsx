"use client";

import { Heart, MessageCircle, MoreHorizontal, Repeat2, Send } from "lucide-react";
import { Avatar, Linked, PLATFORM_FONT, SinglePicture } from "@/components/workspace/post-preview/platform-bits";
import type { MockProps } from "@/components/workspace/post-preview/types";
import { cn } from "@/lib/utils";

/**
 * A Threads post: text first, the avatar in its own column, the whole text (Threads shows all of its 500 characters;
 * scheduling refuses more, which the panel says), then its one picture at its own shape, and the actions as icons only
 * (no counts). One post: the publisher sends a single post, never a chain of replies. Desktop and Expanded show it as
 * threads.net's centred column does, a little wider.
 */
export function ThreadsPost({ view, name, device, failed, onFailed, nonce }: MockProps) {
  const f = view.fields.platform === "threads" ? view.fields : null;
  // A server older than these fields sends only the posted text and pictures: show those rather than "No text."
  const text = f ? f.text : view.text;
  const pictureKey = f ? f.picture : view.pictures[0]?.key ?? null;
  return (
    <article aria-label="Threads post preview" style={PLATFORM_FONT} className={cn("mx-auto w-full overflow-hidden rounded-lg border border-neutral-200 bg-white text-neutral-950 shadow-sm", device === "expanded" && "max-w-[640px]")}>
      <div className="flex gap-3 px-4 py-3">
        <Avatar name={name} className="size-9 text-sm" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-center gap-2 leading-tight">
            <p className="truncate text-[15px] font-semibold">{name}</p>
            <span className="shrink-0 text-sm text-neutral-500">now</span>
            <MoreHorizontal aria-hidden className="ml-auto size-5 shrink-0 text-neutral-500" />
          </div>
          {text ? (
            <p className="whitespace-pre-wrap break-words text-[15px] leading-snug">
              <Linked text={text} linkClass="text-sky-700" />
            </p>
          ) : (
            <p className="text-sm text-neutral-500">No text.</p>
          )}
          <SinglePicture view={view} pictureKey={pictureKey} label="Threads picture" alt={f?.altText} min={0.75} max={1.91} frame="w-full overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100" failed={failed} onFailed={onFailed} nonce={nonce} />
          <div aria-hidden className="flex items-center gap-5 pt-1 text-neutral-700">
            <Heart className="size-5" />
            <MessageCircle className="size-5 -scale-x-100" />
            <Repeat2 className="size-5" />
            <Send className="size-5" />
          </div>
        </div>
      </div>
    </article>
  );
}
