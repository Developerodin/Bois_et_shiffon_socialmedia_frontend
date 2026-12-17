"use client";

import { useState } from "react";
import { Globe, MessageCircle, MoreHorizontal, Share2, ThumbsUp } from "lucide-react";
import { PictureStage } from "@/components/workspace/picture-stage";
import { Avatar, Expandable, Linked, PLATFORM_FONT } from "@/components/workspace/post-preview/platform-bits";
import type { MockProps } from "@/components/workspace/post-preview/types";

/**
 * A Facebook Page post: the Page's avatar and name, the text (See more past about five lines), then its pictures in
 * order, one at a time with arrows and "n/total" (Facebook's own feed lays several out as a grid), or nothing (a text
 * post). No link card: the publisher sends no link field (the photo's caption or the feed message only).
 * Like, Comment and Share as labels, with no counts.
 */
export function FacebookPost({ view, name, device, failed, onFailed, nonce }: MockProps) {
  const f = view.fields.platform === "facebook" ? view.fields : null;
  // An older server sends only the first one (`picture`).
  const pictures = (f?.pictures ?? (f?.picture ? [f.picture] : [])).map((key) => view.pictures.find((p) => p.key === key) ?? { key, url: null });
  const total = pictures.length;
  const [at, setAt] = useState(0);
  const index = Math.min(at, Math.max(0, total - 1));
  // The first picture's own shape, kept between 4:5 and 1.91:1 as the feed shows it.
  const [ratio, setRatio] = useState(1.25);
  // Expanded with a picture: Facebook's photo viewer on desktop, the picture on dark at the left and the post at the
  // right. A text post has no viewer: it shows as in the feed, wider.
  const viewer = device === "expanded" && total > 0;
  const stage = total > 0 && (
    <PictureStage
      nonce={nonce} pictures={pictures} at={index} onAt={setAt} failed={failed} onFailed={onFailed} frame="w-full bg-neutral-100" frameStyle={{ aspectRatio: String(ratio) }} controls="overlay" label={total > 1 ? "Facebook pictures" : "Facebook picture"}
      onLoad={(key, w, h) => key === pictures[0]?.key && w && h && setRatio(Math.min(1.91, Math.max(0.8, w / h)))}
      overlay={total > 1 ? <span className="absolute right-3 top-3 rounded-full bg-neutral-900/70 px-2 py-0.5 text-xs font-medium tabular-nums text-white">{index + 1}/{total}</span> : null}
    />
  );
  const head = (
      <div className="flex items-center gap-2.5 px-4 pt-3">
        <Avatar name={name} className="size-10 text-base" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[15px] font-semibold">{name}</p>
          <p className="flex items-center gap-1 text-xs text-[#65676b]">Just now · <Globe aria-label="Public" className="size-3" /></p>
        </div>
        <MoreHorizontal aria-hidden className="size-5 text-[#65676b]" />
      </div>
  );
  const text = f?.text ? (
        <p className="whitespace-pre-wrap break-words px-4 pb-3 pt-2 text-[15px] leading-snug">
          <Expandable text={f.text} limit={280} more="… See more" moreClass="font-semibold" render={(t) => <Linked text={t} linkClass="text-[#385898]" />} />
        </p>
      ) : (
        <p className="px-4 pb-3 pt-2 text-sm text-[#65676b]">No text.</p>
      );
  const actions = (
      <div aria-hidden className="mx-4 mt-1 grid grid-cols-3 border-t border-neutral-200 py-1 text-sm font-semibold text-[#65676b]">
        <span className="flex items-center justify-center gap-1.5 py-1.5"><ThumbsUp className="size-4" /> Like</span>
        <span className="flex items-center justify-center gap-1.5 py-1.5"><MessageCircle className="size-4" /> Comment</span>
        <span className="flex items-center justify-center gap-1.5 py-1.5"><Share2 className="size-4" /> Share</span>
      </div>
  );
  if (viewer) {
    return (
      <article aria-label="Facebook post preview" style={PLATFORM_FONT} className="flex w-full flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white text-[#050505] shadow-sm @2xl:flex-row">
        <div className="flex items-center bg-[#18191a] @2xl:w-[62%]"><div className="w-full">{stage}</div></div>
        <div className="flex min-w-0 flex-col @2xl:w-[38%]">
          {head}
          <div className="@2xl:flex-1">{text}</div>
          {actions}
        </div>
      </article>
    );
  }
  return (
    <article aria-label="Facebook post preview" style={PLATFORM_FONT} className="w-full overflow-hidden rounded-lg border border-neutral-200 bg-white text-[#050505] shadow-sm">
      {head}
      {text}
      {stage}
      {actions}
    </article>
  );
}
