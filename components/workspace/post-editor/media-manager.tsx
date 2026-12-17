"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from "lucide-react";
import { LibraryPicker } from "@/components/library/library-picker";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CHANNEL_SPEC, type LibraryPhoto, type SpecChannel } from "@/shared";

/** A change to the pictures, so the editor can move a carousel's slide notes with their pictures (they pair by position). */
export type PictureOp = { kind: "move"; from: number; to: number } | { kind: "remove"; at: number } | { kind: "add"; /** The pictures added, with their signed links for as long as the editor is open. */ photos?: LibraryPhoto[] };

/** The channel's pictures as CHANNEL_SPEC says it posts them, or null when it posts none (reels, stories, YouTube). */
export function pictureSpec(channel: string) {
  const m = CHANNEL_SPEC[channel as SpecChannel]?.media;
  return m && m.kind === "pictures" ? m : null;
}

const isJpeg = (key: string) => /\.jpe?g$/i.test(key);
const needsJpeg = (key: string) => (isJpeg(key) ? null : "Instagram needs a JPG");

/**
 * Why these pictures can't be saved, checked before sending as the server checks them (saveDraft): no more than the
 * channel posts when one is added, and Instagram's added pictures JPEG only. Fewer than the minimum still saves (a
 * draft can be completed later), and the manager says so. `had`: the keys of the version being edited.
 */
export function picturesProblem(channel: string, keys: readonly string[], had: readonly string[]): string | null {
  const spec = pictureSpec(channel);
  if (!spec) return null;
  const added = keys.filter((k) => !had.includes(k));
  if (added.length && keys.length > spec.max) return `This channel posts ${spec.max} picture${spec.max === 1 ? "" : "s"} at most. Remove one before adding another.`;
  if (!spec.types.includes("png") && added.some((k) => !isJpeg(k))) return "Instagram only accepts JPEG photos. Choose a .jpg instead.";
  return null;
}

/** `list` with the item at `from` moved to `to`. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return [...list];
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it!);
  return next;
}

/** A carousel's slide notes after a picture change: a moved picture takes its note along, a removed one takes it off. */
export function slidesAfter(slides: readonly string[], op: PictureOp): string[] {
  if (op.kind === "move") return op.from < slides.length && op.to < slides.length ? moveItem(slides, op.from, op.to) : [...slides];
  if (op.kind === "remove") return slides.filter((_, n) => n !== op.at);
  return [...slides];
}

/**
 * The form's slide notes (one per line) after a picture change on a carousel of `pictures` pictures: padded to the
 * pictures first, so a picture past the last note takes its blank place along, then trailing blanks trimmed.
 */
export function notesAfter(notes: string, pictures: number, op: PictureOp): string {
  const list = notes.split("\n");
  const padded = list.length >= pictures ? list : [...list, ...Array<string>(pictures - list.length).fill("")];
  return slidesAfter(padded, op).join("\n").replace(/(\n)+$/, "");
}

/**
 * The draft's pictures on the full-page editor: add from the brand's library, remove, and reorder with up and down
 * buttons (the first is the cover). Changes stay in the form until Save, which sends the ordered photoKeys with the
 * text as one new version (Quality and a fresh approval again). `most`: how many can be added when the post can grow past
 * its channel's own most (an Instagram post becoming a carousel). `note`: what the editor says about them.
 */
export function MediaManager({ channel, keys, previews, onChange, workspaceId, brandId, most, note, describedBy }: { most?: number; /** The line in `note` that says what is wrong with them. */ describedBy?: string; note?: ReactNode; channel: string; keys: string[]; /** Signed links by key: the version's own pictures, and those added here (PictureOp's url). */ previews: Record<string, string>; onChange: (keys: string[], op: PictureOp) => void; workspaceId: string; brandId: string }) {
  const spec = pictureSpec(channel);
  const [picking, setPicking] = useState(false);
  if (!spec) return null;
  const room = (most ?? spec.max) - keys.length;
  const full = room <= 0;
  // One change for all of them: onChange builds on `keys`, so a call per picture would keep only the last.
  const add = (photos: LibraryPhoto[]) => {
    const added = photos.filter((p) => !keys.includes(p.key));
    if (added.length) onChange([...keys, ...added.map((p) => p.key)], { kind: "add", photos: added });
  };
  const url = (k: string) => previews[k];
  return (
    <section aria-labelledby="ed-media-h" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="ed-media-h" tabIndex={-1} aria-describedby={describedBy} className="rounded-sm text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Pictures <span className="font-normal text-muted-foreground">({keys.length} of {spec.max}{spec.min > 1 ? `, at least ${spec.min}` : ""})</span>
        </h3>
        <Button type="button" variant="outline" className="min-h-11" disabled={full} onClick={() => setPicking(true)}>
          <ImagePlus aria-hidden /> Add from library
        </Button>
      </div>
      {keys.length < spec.min && (
        <p className="text-xs text-destructive">{spec.min > 1 ? "A carousel" : "This channel"} needs at least {spec.min} picture{spec.min === 1 ? "" : "s"} before it can be scheduled.</p>
      )}
      {full && <p className="text-xs text-muted-foreground">Remove a picture to add another: this channel posts {spec.max} at most.</p>}
      {note}
      {keys.length > 0 && (
        <ol className="flex flex-col gap-2" aria-label="Pictures, in posting order">
          {keys.map((k, n) => {
            const name = `picture ${n + 1}`;
            return (
              <li key={k} className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-background p-2 transition-colors hover:border-control focus-within:border-control">
                {url(k) ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
                  <img src={url(k)} alt={`Picture ${n + 1}`} className="size-14 shrink-0 rounded-md object-cover ring-1 ring-border" />
                ) : (
                  <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-md bg-muted text-xs text-muted-foreground ring-1 ring-border">{n + 1}</span>
                )}
                <span className="min-w-0 flex-1 truncate text-sm">
                  <span className={cn(n === 0 && "font-medium")}>{n === 0 ? "Cover" : `Picture ${n + 1}`}</span>
                  {!spec.types.includes("png") && !isJpeg(k) && <span className="block text-xs text-destructive">Not a JPEG: this channel can&rsquo;t post it.</span>}
                </span>
                <span className="flex shrink-0 items-center gap-0.5 border-l border-border pl-1.5">
                <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" disabled={n === 0} aria-label={`Move ${name} up`} onClick={() => onChange(moveItem(keys, n, n - 1), { kind: "move", from: n, to: n - 1 })}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" disabled={n === keys.length - 1} aria-label={`Move ${name} down`} onClick={() => onChange(moveItem(keys, n, n + 1), { kind: "move", from: n, to: n + 1 })}>
                  <ArrowDown aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Remove ${name}`} onClick={() => onChange(keys.filter((_, i) => i !== n), { kind: "remove", at: n })}>
                  <Trash2 aria-hidden />
                </Button>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <LibraryPicker
        workspaceId={workspaceId}
        brandId={brandId}
        open={picking}
        onOpenChange={setPicking}
        canUpload
        title={room > 1 ? "Add pictures" : "Add a picture"}
        onUse={(photo) => add([photo])}
        several={room > 1 ? { taken: keys, room, refuse: spec.types.includes("png") ? undefined : needsJpeg, onUse: add } : undefined}
      />
    </section>
  );
}
