import { cn } from "@/lib/utils";

export type StoryFrameView = { n: number; url: string | null; kind: "photo" | "video" | null; headline: string };

/**
 * A story's frames in order, 9:16, as rendered: a clip plays in place, a picture opens full size (`onZoom`), a frame not
 * rendered yet says so in its place. Shared by the drawer (StoryFrames, the latest version) and the Post Preview (the
 * chosen version's own frames, never the latest's).
 */
export function StoryFrameStrip({ frames, onZoom, className }: { frames: readonly StoryFrameView[]; onZoom: (f: StoryFrameView) => void; className?: string }) {
  return (
    <ol className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5", className)}>
      {frames.map((f) => (
        <li key={f.n} className="flex flex-col gap-1.5">
          {f.url && f.kind === "video" ? (
            <video controls preload="metadata" src={f.url} aria-label={`Frame ${f.n}`} className="aspect-[9/16] w-full rounded-lg bg-muted object-cover" />
          ) : f.url ? (
            <button type="button" onClick={() => onZoom(f)} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Frame ${f.n}, full size`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage link */}
              <img src={f.url} alt={`Frame ${f.n}${f.headline ? `: ${f.headline}` : ""}`} className="aspect-[9/16] w-full rounded-lg bg-muted object-cover" />
            </button>
          ) : (
            <div className="flex aspect-[9/16] w-full items-center justify-center rounded-lg bg-muted p-2 text-center text-xs text-muted-foreground">Frame {f.n}: no picture yet</div>
          )}
          <p className="text-xs text-muted-foreground">
            {f.n}. {f.headline || "No headline"}
          </p>
        </li>
      ))}
    </ol>
  );
}
