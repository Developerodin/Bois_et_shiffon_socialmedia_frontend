"use client";

import { useState } from "react";
import { Globe, MessageCircle, MoreHorizontal, Share2, ThumbsUp } from "lucide-react";
import { PictureStage } from "@/components/workspace/picture-stage";
import { Avatar, Expandable, Linked, PLATFORM_FONT } from "@/components/workspace/post-preview/platform-bits";
import type { MockProps } from "@/components/workspace/post-preview/types";

/**
 * A Facebook Page post: the Page's avatar and name, the text (See more past about five lines), then its one picture or
 * nothing (a text post). No link card: the publisher sends no link field (the photo's caption or the feed message only).
 * Like, Comment and Share as labels, with no counts.
 */
export function FacebookPost({ view, name, failed, onFailed, nonce }: MockProps) {
  const f = view.fields.platform === "facebook" ? view.fields : null;
  const picture = f?.picture ? view.pictures.find((p) => p.key === f.picture) ?? { key: f.picture, url: null } : null;
  // The picture's own shape, kept between 4:5 and 1.91:1 as the feed shows it.
  const [ratio, setRatio] = useState(1.25);
  return (
    <article aria-label="Facebook post preview" style={PLATFORM_FONT} className="w-full overflow-hidden rounded-lg border border-neutral-200 bg-white text-[#050505] shadow-sm">
      <div className="flex items-center gap-2.5 px-4 pt-3">
        <Avatar name={name} className="size-10 text-base" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[15px] font-semibold">{name}</p>
          <p className="flex items-center gap-1 text-xs text-[#65676b]">Just now · <Globe aria-label="Public" className="size-3" /></p>
        </div>
        <MoreHorizontal aria-hidden className="size-5 text-[#65676b]" />
      </div>
      {f?.text ? (
        <p className="whitespace-pre-wrap break-words px-4 pb-3 pt-2 text-[15px] leading-snug">
          <Expandable text={f.text} limit={280} more="… See more" moreClass="font-semibold" render={(t) => <Linked text={t} linkClass="text-[#385898]" />} />
        </p>
      ) : (
        <p className="px-4 pb-3 pt-2 text-sm text-[#65676b]">No text.</p>
      )}
      {picture && (
        <PictureStage nonce={nonce} pictures={[picture]} at={0} onAt={() => undefined} failed={failed} onFailed={onFailed} frame="w-full bg-neutral-100" frameStyle={{ aspectRatio: String(ratio) }} controls="overlay" label="Facebook picture" onLoad={(_k, w, h) => w && h && setRatio(Math.min(1.91, Math.max(0.8, w / h)))} />
      )}
      <div aria-hidden className="mx-4 mt-1 grid grid-cols-3 border-t border-neutral-200 py-1 text-sm font-semibold text-[#65676b]">
        <span className="flex items-center justify-center gap-1.5 py-1.5"><ThumbsUp className="size-4" /> Like</span>
        <span className="flex items-center justify-center gap-1.5 py-1.5"><MessageCircle className="size-4" /> Comment</span>
        <span className="flex items-center justify-center gap-1.5 py-1.5"><Share2 className="size-4" /> Share</span>
      </div>
    </article>
  );
}
