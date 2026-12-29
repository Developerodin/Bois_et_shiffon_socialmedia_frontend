"use client";

import { memo, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, Images, Loader2, X } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { ConfirmDialog } from "@/components/settings/shared";
import { cn } from "@/lib/utils";
import { browserZone } from "@/lib/zoned-time";
import { UPLOAD_DAYS, type LibraryPhoto } from "@/shared";
import { byDayAdded, shownTitle } from "./api";
import { PHOTO_GRID } from "./library-skeleton";

export type Source = "website" | "uploads";

/** Website / Uploads pills. */
export function SourceSwitch({ name, value, counts, onChange }: { name: string; value: Source; counts: Record<Source, number>; onChange: (s: Source) => void }) {
  return (
    <SegmentedRadios
      label="Source"
      name={name}
      value={value}
      onChange={onChange}
      options={[
        { value: "website", label: "Website", count: counts.website },
        { value: "uploads", label: "Uploads", count: counts.uploads },
      ]}
    />
  );
}

/** What the Uploads tab says above its photos. */
export const UploadsKept = () => <p className="text-sm text-muted-foreground">Uploads are kept for {UPLOAD_DAYS} days. Posts keep their pictures.</p>;

type Props = {
  photos: LibraryPhoto[];
  label: string;
  empty: { title: string; body: string };
  /** Under a heading for each day they were added (uploads). */
  byDay?: boolean;
  /** Puts a remove button on each photo; gets the button too, to give focus back to. */
  onRemove?: (p: LibraryPhoto, button: HTMLButtonElement) => void;
  /** The photo being removed: every remove button is off meanwhile. */
  busyKey?: string | null;
} & (
  | { mode: "browse" }
  | { mode: "pick"; name: string; selected: string | null; onSelect: (key: string) => void }
  | {
      mode: "pickMany";
      name: string;
      /** The ticked keys, in the order they were ticked. */
      ticked: readonly string[];
      onToggle: (key: string) => void;
      /** Keys already in the post. */
      taken: readonly string[];
      /** No more can be ticked; ticked ones can still be unticked. */
      full: boolean;
      /** Why this photo can't be used, or null. */
      refuse?: (key: string) => string | null;
    }
);

/** One tile's picture: its small copy, or the full one when it has none or that fails. With a preview (`blur`), that shows blurred behind it and the picture fades in once loaded. */
function Photo({ photo, dim = false }: { photo: LibraryPhoto; dim?: boolean }) {
  // The first read's: a photo just uploaded is on screen without one, and must not go back to a blur when the library is read again.
  const [blur] = useState(photo.blur);
  const [state, setState] = useState<"loading" | "loaded" | "faded" | "failed">("loading");
  const [noSmall, setNoSmall] = useState(!photo.smallUrl);
  const src = (!noSmall && photo.smallUrl) || photo.url;
  const fail = () => (noSmall ? setState("failed") : setNoSmall(true));
  const img = useRef<HTMLImageElement>(null);
  // Already in the browser's cache (or already failed): settled before the first paint, so nothing flashes.
  useLayoutEffect(() => {
    if (!img.current?.complete) return;
    if (img.current.naturalWidth > 0) setState("loaded");
    else fail();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the tile is put on the page
  }, []);
  const plain = "size-full rounded-xl bg-muted object-cover";
  if (!blur) {
    // eslint-disable-next-line @next/next/no-img-element -- signed storage links; next/image needs each host allowed
    return <img ref={img} src={src} alt="" loading="lazy" onError={fail} className={cn(plain, dim && "opacity-50")} />;
  }
  return (
    <span className={cn("relative block size-full", state !== "failed" && "overflow-hidden rounded-xl", dim && "opacity-50")}>
      {/* A little larger than the box, so the blur's soft edge falls outside it. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- a data: link */}
      {state === "failed" ? null : <img src={blur} alt="" aria-hidden="true" className="absolute inset-0 size-full scale-110 bg-muted object-cover blur-md" />}
      {/* eslint-disable-next-line @next/next/no-img-element -- signed storage links; next/image needs each host allowed */}
      <img
        ref={img}
        src={src}
        alt=""
        loading="lazy"
        onLoad={() => setState((s) => (s === "loaded" ? s : "faded"))}
        onError={fail}
        className={cn(plain, state !== "failed" && "relative", state === "loading" && "opacity-0", state === "faded" && "skeleton-reveal")}
      />
    </span>
  );
}

/** The photos under their day's heading, or all together. */
function Days({ photos, byDay, children }: { photos: LibraryPhoto[]; byDay?: boolean; children: (photos: LibraryPhoto[], day?: string) => ReactNode }) {
  if (!byDay) return children(photos);
  // Only ever drawn from an answer read in the browser, so its clock and zone can't differ from a server render's.
  return (
    <div className="flex flex-col gap-5">
      {byDayAdded(photos, new Date(), browserZone()).map((d) => (
        <div key={d.day} className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{d.day}</h3>
          {children(d.photos, d.day)}
        </div>
      ))}
    </div>
  );
}

/** The round X at a tile's top right. */
function RemoveButton({ photo, busyKey, onRemove }: { photo: LibraryPhoto; busyKey: string | null; onRemove: NonNullable<Props["onRemove"]> }) {
  return (
    <button
      type="button"
      aria-label={`Remove ${shownTitle(photo)}`}
      disabled={busyKey !== null}
      onClick={(e) => onRemove(photo, e.currentTarget)}
      className="absolute right-2 top-2 inline-flex size-8 pointer-coarse:size-11 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      {busyKey === photo.key ? (
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        <X className="size-4" aria-hidden="true" />
      )}
    </button>
  );
}

/** The library's photos as 4:5 tiles: to look at (and remove uploads), or to choose one with radios or several with checkboxes. Memoized so a confirm dialog opening above it doesn't re-render every tile. */
export const PhotoGrid = memo(function PhotoGrid(props: Props) {
  const { photos, label, empty, byDay, onRemove, busyKey = null } = props;
  if (photos.length === 0) return <EmptyState icon={Images} title={empty.title} description={empty.body} variant="bare" className="py-6" />;

  if (props.mode !== "browse") {
    const { name } = props;
    const many = props.mode === "pickMany" ? props : null;
    const tile = (key: string) => {
      if (props.mode === "pick") return { order: 0, checked: props.selected === key, why: null, off: false };
      const order = props.ticked.indexOf(key) + 1;
      const why = props.taken.includes(key) ? "In this post" : (props.refuse?.(key) ?? null);
      return { order, checked: order > 0, why, off: why !== null || (props.full && order === 0) };
    };
    return (
      <fieldset>
        <legend className="sr-only">{label}</legend>
        <Days photos={photos} byDay={byDay}>{(shown) => <div className={PHOTO_GRID}>
          {shown.map((p) => {
            const { order, checked, why, off } = tile(p.key);
            return (
              <div key={p.key} className="relative">
              {/* Chosen: the border and the check; the ring is for keyboard focus only (primary and ring are one colour). */}
              <label
                className={cn("block cursor-pointer rounded-xl border-2 border-transparent ring-offset-2 ring-offset-background has-[:checked]:border-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", off && "cursor-not-allowed")}
              >
                <input
                  type={many ? "checkbox" : "radio"}
                  name={name}
                  value={p.key}
                  checked={checked}
                  disabled={off}
                  onChange={() => (props.mode === "pick" ? props.onSelect(p.key) : props.onToggle(p.key))}
                  className="peer sr-only"
                />
                <span className="relative block aspect-[4/5]">
                  <Photo photo={p} dim={off} />
                  {checked ? (
                    <span className={cn("absolute left-2 top-2 inline-flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground", many && "w-auto gap-0.5 px-1.5 text-xs font-medium tabular-nums")} aria-hidden="true">
                      <Check className={many ? "size-3.5" : "size-4"} />
                      {many ? order : null}
                    </span>
                  ) : null}
                  {why ? <span className="absolute inset-x-2 bottom-2 rounded-badge bg-foreground/80 px-2 py-0.5 text-center text-xs text-background">{why}</span> : null}
                </span>
                <span title={shownTitle(p)} className="block truncate px-1 py-2 text-center text-xs">{shownTitle(p)}</span>
                {many && checked ? <span className="sr-only">Number {order} to add</span> : null}
              </label>
              {/* Beside the label, not in it: pressing it must not choose the photo. The check has the other corner. */}
              {onRemove ? <RemoveButton photo={p} busyKey={busyKey} onRemove={onRemove} /> : null}
              </div>
            );
          })}
        </div>}</Days>
      </fieldset>
    );
  }

  return (
    <Days photos={photos} byDay={byDay}>{(shown, day) => <ul aria-label={day ? `${label}, ${day}` : label} className={PHOTO_GRID}>
      {shown.map((p) => (
        <li key={p.key}>
          <figure>
            <div className="relative aspect-[4/5]">
              <Photo photo={p} />
              {p.kind ? <span className="absolute bottom-2 right-2 rounded-badge bg-foreground/80 px-2 text-xs text-background">{p.kind}</span> : null}
              {onRemove ? <RemoveButton photo={p} busyKey={busyKey} onRemove={onRemove} /> : null}
            </div>
            <figcaption title={shownTitle(p)} className="truncate pt-2 text-center text-xs">{shownTitle(p)}</figcaption>
          </figure>
        </li>
      ))}
    </ul>}</Days>
  );
});

// One mode's props at a time: a plain Omit would merge the modes into one.
type GridProps = Props extends infer P ? (P extends Props ? Omit<P, "onRemove"> : never) : never;

/**
 * The grid, asking before an upload is removed (the library page and the picker). The "confirming" state lives here, so
 * opening the dialog re-renders this wrapper but not the memoized grid. `onRemove` answers whether the photo is gone.
 */
export function RemovableGrid({ onRemove, afterRemove, ...grid }: GridProps & { onRemove?: (p: LibraryPhoto) => Promise<boolean>; afterRemove: () => void }) {
  const [confirming, setConfirming] = useState<LibraryPhoto | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const deleted = useRef(false);
  const ask = useCallback((p: LibraryPhoto, button: HTMLButtonElement) => {
    opener.current = button;
    deleted.current = false;
    setConfirming(p);
  }, []);
  return (
    <>
      <PhotoGrid {...(grid as Props)} onRemove={onRemove ? ask : undefined} />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
        title="Delete this photo from the library?"
        description={confirming ? `${shownTitle(confirming)} is removed from your uploads. Posts that use it keep it. This can't be undone.` : ""}
        confirmLabel="Delete photo"
        onConfirm={async () => {
          if (confirming && onRemove) deleted.current = await onRemove(confirming);
        }}
        // The dialog has no trigger element, so focus would fall to <body>: place it ourselves.
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (deleted.current) afterRemove();
          else opener.current?.focus();
        }}
      />
    </>
  );
}
