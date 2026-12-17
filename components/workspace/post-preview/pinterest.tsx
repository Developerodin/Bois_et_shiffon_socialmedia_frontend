"use client";

import { useState } from "react";
import { MoreHorizontal, Share } from "lucide-react";
import { PictureStage } from "@/components/workspace/picture-stage";
import { Avatar, PLATFORM_FONT } from "@/components/workspace/post-preview/platform-bits";
import type { MockProps } from "@/components/workspace/post-preview/types";
import { domainOf } from "@/shared";
import { cn } from "@/lib/utils";

/**
 * A Pin as its close-up shows it: the picture at its own shape (Pinterest doesn't crop a Pin), Save as a visual mark
 * only, then the title and description exactly as the publisher sends them (cut to Pinterest's 100 and 500 characters;
 * the panel says when that blocks publishing), the destination's domain, the board when one is planned, and the brand.
 * Desktop and Expanded lay it out side by side, as pinterest.com does.
 */
export function PinterestPin({ view, item, name, device, failed, onFailed, nonce }: MockProps) {
  const f = view.fields.platform === "pinterest" ? view.fields : null;
  const [ratio, setRatio] = useState(2 / 3);
  const pictures = (f?.pictures ?? (f?.picture ? [f.picture] : [])).map((key) => view.pictures.find((p) => p.key === key) ?? { key, url: null });
  const [at, setAt] = useState(0);
  const index = Math.min(at, Math.max(0, pictures.length - 1));
  const count = pictures.length > 1 && <span className="absolute left-3 top-3 rounded-full bg-neutral-900/70 px-2 py-0.5 text-xs font-medium tabular-nums text-white">{index + 1}/{pictures.length}</span>;
  const shape = (key: string, w: number, h: number) => key === pictures[0]?.key && w && h && setRatio(Math.max(0.5, Math.min(1.91, w / h)));
  const wide = device === "expanded";
  const domain = f?.link ? domainOf(f.link) : null;
  if (device === "desktop") {
    // Desktop: the Pin as a tile in the home feed grid (about 250 px wide): the picture, its title, the account.
    return (
      <article aria-label="Pinterest Pin preview" style={PLATFORM_FONT} className="mx-auto flex w-[252px] max-w-full flex-col gap-2 text-[#111]">
        {pictures.length ? (
          <PictureStage nonce={nonce} pictures={pictures} at={index} onAt={setAt} failed={failed} onFailed={onFailed} frame="w-full rounded-2xl bg-neutral-100" frameStyle={{ aspectRatio: String(ratio) }} controls="overlay" label="Pin picture" onLoad={shape} overlay={<>{count}<span aria-hidden className="absolute right-2 top-2 rounded-full bg-[#e60023] px-3 py-2 text-sm font-semibold text-white">Save</span></>} />
        ) : (
          <div role="img" aria-label="No picture on this Pin" className="flex aspect-[2/3] w-full items-center justify-center rounded-2xl bg-neutral-100 text-sm text-neutral-500">No picture on this version</div>
        )}
        {f?.title ? <h3 className="line-clamp-2 break-words px-1 text-sm font-semibold leading-snug">{f.title}</h3> : <p className="px-1 text-sm text-neutral-500">No title.</p>}
        <p className="flex items-center gap-2 px-1 text-xs">
          <Avatar name={name} className="size-6 text-xs" />
          {name}
        </p>
      </article>
    );
  }
  return (
    <article aria-label="Pinterest Pin preview" style={PLATFORM_FONT} className={cn("w-full overflow-hidden rounded-[2rem] bg-white text-[#111] shadow-[0_1px_20px_rgba(0,0,0,0.1)]", wide && "@container")}>
      <div className={cn("flex flex-col", wide && "@xl:flex-row")}>
        <div className={cn("p-3", wide && "@xl:w-1/2")}>
          {pictures.length ? (
            <PictureStage
              nonce={nonce}
              pictures={pictures}
              at={index}
              onAt={setAt}
              failed={failed}
              onFailed={onFailed}
              frame="w-full rounded-2xl bg-neutral-100"
              frameStyle={{ aspectRatio: String(ratio) }}
              controls="overlay"
              label="Pin picture"
              onLoad={shape}
              overlay={<>{count}<span aria-hidden className="absolute right-3 top-3 rounded-full bg-[#e60023] px-4 py-2.5 text-sm font-semibold text-white">Save</span></>}
            />
          ) : (
            <div role="img" aria-label="No picture on this Pin" className="flex aspect-[2/3] w-full items-center justify-center rounded-2xl bg-neutral-100 text-sm text-neutral-500">No picture on this version</div>
          )}
        </div>
        <div className={cn("flex min-w-0 flex-col gap-3 px-5 pb-6 pt-1", wide && "@xl:w-1/2 @xl:pt-6")}>
          <div aria-hidden className="flex items-center gap-3 text-neutral-800">
            <MoreHorizontal className="size-5" />
            <Share className="size-5" />
          </div>
          {domain && <p className="text-sm underline underline-offset-2">{domain}</p>}
          {f?.title ? <h3 className="break-words text-2xl font-semibold leading-tight">{f.title}</h3> : <p className="text-sm text-neutral-500">No title.</p>}
          {f?.description ? <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{f.description}</p> : <p className="text-sm text-neutral-500">No description.</p>}
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Avatar name={name} className="size-8 text-sm" />
            {name}
          </p>
          {item.plannedBoardName && <p className="text-sm text-neutral-600">Saved to <span className="font-semibold text-neutral-900">{item.plannedBoardName}</span></p>}
        </div>
      </div>
    </article>
  );
}
