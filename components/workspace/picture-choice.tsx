"use client";

import { cn } from "@/lib/utils";
import { mostPictures, pictureRefusal } from "@/lib/new-post";
import { PLATFORM_LABEL } from "@/lib/platform-filter";
import type { PostTick } from "@/shared";

/**
 * Which of the post's pictures a channel keeps, when it can't take them all. All start ticked, so the person takes off
 * what doesn't fit; one the channel never takes (a PNG on Instagram) can only be taken off. Their order is the post's.
 */
export function PictureChoice({ tick, pictures, keys, onChange }: { tick: PostTick; pictures: readonly { key: string; url: string }[]; keys: readonly string[]; onChange: (keys: string[]) => void }) {
  const most = mostPictures(tick);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-medium">
        Which pictures should {PLATFORM_LABEL[tick]} keep? <span className={cn("font-normal tabular-nums", keys.length > most ? "text-destructive" : "text-muted-foreground")}>{keys.length} chosen, {most} at most</span>
      </legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2">
        {pictures.map((p, n) => {
          const on = keys.includes(p.key);
          const refused = pictureRefusal(tick, p.key);
          return (
            <label key={p.key} className={cn("relative flex cursor-pointer flex-col overflow-hidden rounded-lg border border-border text-xs has-[:checked]:border-primary has-[:disabled]:cursor-not-allowed has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", !on && "opacity-60")}>
              <span className="block aspect-square w-full bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage link */}
                {p.url && <img src={p.url} alt="" className="size-full object-cover" />}
              </span>
              <span className="flex items-center gap-1 px-1.5 py-1">
                <input type="checkbox" checked={on} disabled={!!refused && !on} aria-label={`Picture ${n + 1}${refused ? ", not a JPEG" : ""}`} onChange={() => onChange(pictures.map((x) => x.key).filter((k) => (k === p.key ? !on : keys.includes(k))))} className="size-4 accent-primary" />
                {refused ? <span className="text-destructive">Not JPEG</span> : n + 1}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
