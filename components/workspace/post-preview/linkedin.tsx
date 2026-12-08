"use client";

import { MessageSquare, MoreHorizontal, Repeat2, Send, ThumbsUp } from "lucide-react";
import { Avatar, Expandable, Linked, PLATFORM_FONT, SinglePicture } from "@/components/workspace/post-preview/platform-bits";
import type { MockProps } from "@/components/workspace/post-preview/types";
import { cn } from "@/lib/utils";

/** Where LinkedIn's feed folds a post behind "…more": about three lines, roughly 210 characters. */
export const LINKEDIN_FOLD = 210;

/**
 * A LinkedIn company Page post: the Page's square logo (its initial) and name, the text with "…more" past about three
 * lines, its one picture at its own shape, and Like, Comment, Repost and Send as labels with no counts. It is posted
 * by hand (the panel says so): nothing here implies it goes out on its own. Expanded shows it as the post's own page,
 * a wider column.
 */
export function LinkedInPost({ view, name, device, failed, onFailed, nonce }: MockProps) {
  const f = view.fields.platform === "linkedin" ? view.fields : null;
  // A server older than these fields sends only the posted text and pictures: show those rather than "No text."
  const text = f ? f.text : view.text;
  const pictureKey = f ? f.picture : view.pictures[0]?.key ?? null;
  return (
    <article aria-label="LinkedIn post preview" style={PLATFORM_FONT} className={cn("mx-auto w-full overflow-hidden rounded-lg border border-neutral-200 bg-white text-neutral-900 shadow-sm", device === "expanded" && "max-w-[680px]")}>
      <div className="flex items-start gap-2.5 px-4 pt-3">
        <Avatar name={name} className="size-12 rounded-md text-lg" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="text-xs text-neutral-500">Company page</p>
          <p className="text-xs text-neutral-500">Now</p>
        </div>
        <MoreHorizontal aria-hidden className="size-5 text-neutral-500" />
      </div>
      {text ? (
        <p className="whitespace-pre-wrap break-words px-4 pb-3 pt-2 text-sm leading-snug">
          <Expandable text={text} limit={LINKEDIN_FOLD} more="…more" moreClass="text-neutral-500" render={(t) => <Linked text={t} linkClass="font-semibold text-sky-700" />} />
        </p>
      ) : (
        <p className="px-4 pb-3 pt-2 text-sm text-neutral-500">No text.</p>
      )}
      <SinglePicture view={view} pictureKey={pictureKey} label="LinkedIn picture" min={0.8} max={1.91} frame="w-full bg-neutral-100" failed={failed} onFailed={onFailed} nonce={nonce} />
      <div aria-hidden className="mx-4 mt-1 grid grid-cols-4 border-t border-neutral-200 py-1 text-xs font-semibold text-neutral-600">
        <span className="flex items-center justify-center gap-1.5 py-2"><ThumbsUp className="size-4" /> Like</span>
        <span className="flex items-center justify-center gap-1.5 py-2"><MessageSquare className="size-4" /> Comment</span>
        <span className="flex items-center justify-center gap-1.5 py-2"><Repeat2 className="size-4" /> Repost</span>
        <span className="flex items-center justify-center gap-1.5 py-2"><Send className="size-4" /> Send</span>
      </div>
    </article>
  );
}
