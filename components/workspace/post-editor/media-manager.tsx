"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from "lucide-react";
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
 * The draft's pictures on the full-page editor, as thumbnails in posting order (the first is the cover): add from the
 * brand's library, remove, and reorder by dragging or, for keyboard and touch, with buttons (browsers start no drag by touch). Changes stay in the form until Save, which sends the ordered photoKeys with the
 * text as one new version (Quality and a fresh approval again). `most`: how many can be added when the post can grow past
 * its channel's own most (an Instagram post becoming a carousel). `note`: what the editor says about them.
 */
export function MediaManager({ locked = false, quiet, channel, keys, previews, onChange, workspaceId, brandId, most, note, describedBy }: { /** Being saved: a disabled form stops the buttons, not dragging. */ locked?: boolean; /** New post says itself what is missing. */ quiet?: boolean; most?: number; /** The line in `note` that says what is wrong with them. */ describedBy?: string; note?: ReactNode; channel: string; keys: string[]; /** Signed links by key: the version's own pictures, and those added here (PictureOp's url). */ previews: Record<string, string>; onChange: (keys: string[], op: PictureOp) => void; workspaceId: string; brandId: string }) {
  const spec = pictureSpec(channel);
  const [picking, setPicking] = useState(false);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const [said, setSaid] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  // The button pressed moves or goes with its picture: focus follows it once the new order is drawn.
  const goTo = useRef<{ key?: string; act: string } | null>(null);
  useEffect(() => {
    const to = goTo.current;
    if (!to) return;
    goTo.current = null;
    const card = [...(list.current?.children ?? [])].find((li) => (li as HTMLElement).dataset.key === to.key);
    const button = card?.querySelector<HTMLElement>(`[data-act="${to.act}"]:not(:disabled)`) ?? card?.querySelector<HTMLElement>("button:not(:disabled)");
    (button ?? addButton.current)?.focus();
  }, [keys]);
  if (!spec) return null;
  const room = (most ?? spec.max) - keys.length;
  const full = room <= 0;
  // One change for all of them: onChange builds on `keys`, so a call per picture would keep only the last.
  const add = (photos: LibraryPhoto[]) => {
    const added = photos.filter((p) => !keys.includes(p.key));
    if (added.length) onChange([...keys, ...added.map((p) => p.key)], { kind: "add", photos: added });
  };
  const move = (from: number, to: number, act?: "earlier" | "later") => {
    if (from === to) return;
    if (act) goTo.current = { key: keys[from], act };
    setSaid(`Picture ${from + 1} is now ${to === 0 ? "the cover" : `picture ${to + 1}`}.`);
    onChange(moveItem(keys, from, to), { kind: "move", from, to });
  };
  const remove = (at: number) => {
    goTo.current = { key: keys[at + 1] ?? keys[at - 1], act: "remove" };
    setSaid(`Picture ${at + 1} removed.`);
    onChange(keys.filter((_, i) => i !== at), { kind: "remove", at });
  };
  const url = (k: string) => previews[k];
  return (
    <section aria-labelledby="ed-media-h" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="ed-media-h" tabIndex={-1} aria-describedby={describedBy} className="rounded-sm text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Pictures <span className="font-normal text-muted-foreground">({keys.length} of {most ?? spec.max}{spec.min > 1 ? `, at least ${spec.min}` : ""})</span>
        </h3>
        <Button ref={addButton} type="button" variant="outline" className="min-h-11" disabled={full} onClick={() => setPicking(true)}>
          <ImagePlus aria-hidden /> Add from library
        </Button>
      </div>
      {!quiet && keys.length < spec.min && (
        <p className="text-xs text-destructive">{spec.min > 1 ? "A carousel" : "This channel"} needs at least {spec.min} picture{spec.min === 1 ? "" : "s"} before it can be scheduled.</p>
      )}
      {full && <p className="text-xs text-muted-foreground">Remove a picture to add another: this channel posts {most ?? spec.max} at most.</p>}
      {note}
      <span aria-live="polite" className="sr-only">{said}</span>
      {keys.length > 0 && (
        <ol ref={list} className="grid grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] gap-2" aria-label="Pictures, in posting order">
          {keys.map((k, n) => {
            const name = `picture ${n + 1}`;
            return (
              <li
                key={k}
                data-key={k}
                draggable={keys.length > 1 && !locked}
                onDragStart={(e) => {
                  // A type of its own, so a picture dropped on a text field types nothing there.
                  e.dataTransfer.setData("application/x-draft-picture", k);
                  e.dataTransfer.effectAllowed = "move";
                  setDrag({ from: n, over: n });
                }}
                onDragOver={(e) => {
                  if (!drag) return;
                  e.preventDefault();
                  if (drag.over !== n) setDrag({ ...drag, over: n });
                }}
                onDrop={(e) => {
                  if (!drag) return;
                  e.preventDefault();
                  setDrag(null);
                  move(drag.from, n);
                }}
                onDragEnd={() => setDrag(null)}
                className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-background transition-colors hover:border-control focus-within:border-control", keys.length > 1 && !locked && "cursor-grab", drag?.from === n && "opacity-50", drag && drag.over === n && drag.from !== n && "ring-2 ring-ring")}
              >
                <span className="relative block aspect-square w-full bg-muted">
                  {url(k) && (
                    // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
                    <img src={url(k)} alt={`Picture ${n + 1}`} draggable={false} className="size-full object-cover" />
                  )}
                  <span className="absolute left-1.5 top-1.5 rounded-badge bg-card px-1.5 py-0.5 text-xs font-medium tabular-nums ring-1 ring-border">{n === 0 ? "Cover" : n + 1}</span>
                </span>
                {!spec.types.includes("png") && !isJpeg(k) && <span className="px-2 pt-1 text-xs text-destructive">Not a JPEG: this channel can&rsquo;t post it.</span>}
                <span className="mt-auto flex justify-between">
                  <Button type="button" variant="ghost" size="icon" data-act="earlier" className="shrink-0 pointer-coarse:size-11" disabled={n === 0} aria-label={`Move ${name} earlier`} onClick={() => move(n, n - 1, "earlier")}>
                    <ArrowLeft aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" data-act="later" className="shrink-0 pointer-coarse:size-11" disabled={n === keys.length - 1} aria-label={`Move ${name} later`} onClick={() => move(n, n + 1, "later")}>
                    <ArrowRight aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" data-act="remove" className="shrink-0 pointer-coarse:size-11" aria-label={`Remove ${name}`} onClick={() => remove(n)}>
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
