"use client";

import { useCallback, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { ArrowRight, Upload } from "lucide-react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useReveal } from "@/components/ui/skeleton";
import { errorMessage } from "@/components/settings/api";
import { LoadError } from "@/components/settings/shared";
import { cn } from "@/lib/utils";
import { libraryPhotos, siteLabel, type LibraryPhoto } from "@/shared";
import { initialSource, fileTitle, libraryApi, lostStatus, pickUploads, pictureCount, shownTitle, uploadedStatus, withFallback } from "./api";
import { PickerLoading } from "./library-skeleton";
import { RemovableGrid, SourceSwitch, UploadsKept, type Source } from "./photo-grid";
import { PhotoFileInput, StatusLines } from "./upload-parts";
import { useBrandLook } from "./use-brand-look";

const EMPTY: Record<Source, { title: string; body: string }> = {
  website: { title: "No photos", body: "No product photos from your website yet. Upload one instead." },
  uploads: { title: "No uploads", body: "No uploads yet. Use Upload new to add one." },
};

type Props = {
  workspaceId: string;
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedKey?: string | null;
  canUpload: boolean;
  title?: string;
  /** Called with the chosen photo; the dialog closes after. */
  onUse: (photo: LibraryPhoto) => void;
  /** Tick several instead, for a post with room for more than one; onUse isn't called then. */
  several?: Several;
  children?: ReactNode;
};

type Several = {
  /** Keys already in the post. */
  taken: readonly string[];
  /** How many more fit. */
  room: number;
  /** Why the channel can't post this photo, or null. Keep it stable: the grid is memoized. */
  refuse?: (key: string) => string | null;
  /** Called once with every ticked photo, in the order ticked; the dialog closes after. */
  onUse: (photos: LibraryPhoto[]) => void;
};

/** Pick one photo (or `several`) from the brand's library (website photos or uploads), or upload new ones in place. */
export function LibraryPicker({ open, onOpenChange, children, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The body mounts with the dialog, so every opening starts from the passed selection. */}
      {/* A flex column for several: a grid row would keep the footer from sticking. */}
      <DialogContent className={cn("max-w-3xl", rest.several && "flex flex-col")}>
        <PickerBody onOpenChange={onOpenChange} {...rest}>
          {children}
        </PickerBody>
      </DialogContent>
    </Dialog>
  );
}

function PickerBody({ workspaceId, brandId, onOpenChange, selectedKey = null, canUpload, title = "Choose a photo", onUse, several, children }: Omit<Props, "open">) {
  const { view, failed, reload, set } = useBrandLook(workspaceId, brandId);
  const lib = useMemo(() => libraryPhotos(view), [view]);
  // Null until the owner picks a tab or uploads: until then it follows the selection and what the library holds.
  const [picked, setPicked] = useState<Source | null>(null);
  const [selected, setSelected] = useState<string | null>(selectedKey);
  const [tickedKeys, setTicked] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  // The uploads' own answers, so the photos can be used even if the library can't be read back (it won't refetch for 50 min).
  const [uploaded, setUploaded] = useState<LibraryPhoto[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const reveal = useReveal(!view);

  const source = picked ?? initialSource(lib, selectedKey ?? undefined);
  const uploads = useMemo(() => uploaded.reduce<LibraryPhoto[]>(withFallback, lib.uploads), [lib, uploaded]);
  const all = useMemo(() => [...lib.website, ...uploads], [lib, uploads]);
  // Without those that have left the list since (replaced by a new upload, or removed elsewhere): they would take up a place unseen.
  const ticked = useMemo(() => tickedKeys.filter((key) => all.some((p) => p.key === key)), [all, tickedKeys]);
  // Said until the next upload or removal, which forgets them.
  const lost = tickedKeys.filter((key) => key !== removing && !ticked.includes(key)).length;
  const chosen = all.find((p) => p.key === selected);
  const chosenMany = ticked.flatMap((key) => all.find((p) => p.key === key) ?? []);
  const left = several ? several.room - ticked.length : 1;
  const toggle = useCallback((key: string) => setTicked((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key])), []);

  async function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const { files, errors } = several ? pickUploads(Array.from(input.files ?? []), left) : pickUploads(Array.from(input.files ?? []).slice(0, 1));
    setStatus("");
    setTicked(ticked);
    setError(errors.join(" "));
    if (files.length === 0) {
      input.value = "";
      return;
    }
    setUploading(true);
    let added = 0;
    let again = 0;
    const refused: string[] = [];
    let reason: string | null = null;
    try {
      // One by one, as the library page does.
      for (const [i, file] of files.entries()) {
        setStatus(several ? `Uploading ${i + 1} of ${files.length}…` : "Uploading…");
        const { key, previewUrl, reused } = await libraryApi.upload(workspaceId, brandId, file, (p) => {
          setPercent(p < 100 ? p : null);
          if (p >= 100) setStatus("Processing…");
        });
        added += 1;
        if (reused) again += 1;
        setUploaded((list) => [...list, { key, url: previewUrl, title: "Photo", name: fileTitle(file), kind: null, addedAt: new Date().toISOString() }]);
        setPicked("uploads");
        // One the list had already can be in the post, or ticked: it stays so.
        if (several?.taken.includes(key)) continue;
        const why = several?.refuse?.(key) ?? null;
        if (why) {
          reason = why;
          refused.push(file.name);
        } else if (several) setTicked((keys) => (keys.includes(key) ? keys : [...keys, key]));
        else setSelected(key);
      }
    } catch (err) {
      // The first refusal stops the rest: they would be refused the same way.
      errors.push(several ? `Not uploaded: ${files.slice(added).map((f) => f.name).join(", ")}. ${errorMessage(err)}` : errorMessage(err));
    }
    setPercent(null);
    if (reason) errors.push(`${reason}: ${refused.join(", ")} ${refused.length === 1 ? "is" : "are"} in your uploads but not selected.`);
    setError(errors.join(" "));
    if (added > 0) await reload();
    setStatus(uploadedStatus((n) => (several ? `Uploaded ${pictureCount(n)}.` : "Added 1 photo."), added - again, again));
    input.value = "";
    setUploading(false);
  }

  /** True when the photo is gone; it is then no longer selected or ticked either. */
  async function remove(p: LibraryPhoto): Promise<boolean> {
    setStatus("");
    setTicked(ticked);
    setError("");
    setRemoving(p.key);
    try {
      set(await libraryApi.edit(workspaceId, brandId, { removeUpload: p.key }));
      setUploaded((list) => list.filter((u) => u.key !== p.key));
      setSelected((key) => (key === p.key ? null : key));
      // Before `removing` ends, or it would count as one that left by itself.
      flushSync(() => setTicked((keys) => keys.filter((key) => key !== p.key)));
      setStatus(`Removed ${shownTitle(p)}.`);
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      // Flushed first: the remove button is off meanwhile, and focus goes back to it when this failed.
      flushSync(() => setRemoving(null));
    }
  }
  const grid = {
    name: "picker-photo",
    label: "Photos",
    photos: source === "uploads" ? uploads : lib.website,
    empty: EMPTY[source],
    byDay: source === "uploads",
    onRemove: source === "uploads" && view?.canRemoveUploads ? remove : undefined,
    // The removed tile is gone; land on the Uploads pill, right above the photos.
    afterRemove: () => document.querySelector<HTMLElement>('input[name="picker-source"]:checked')?.focus(),
    busyKey: uploading ? "" : removing,
  };

  return (
    <>
      <DialogHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-2">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>From your website or your uploads.</DialogDescription>
          </div>
          {canUpload ? (
            <>
              <PhotoFileInput ref={fileRef} multiple={!!several} onChange={addFiles} />
              <Button variant="outline" disabled={uploading || left <= 0} onClick={() => fileRef.current?.click()}>
                <Upload aria-hidden="true" />
                Upload new
              </Button>
            </>
          ) : null}
        </div>
        {several ? <p className="text-sm font-medium">{several.taken.length} in this post · {several.room} more fit</p> : null}
        <StatusLines status={[status, lostStatus(lost)].filter(Boolean).join(" ")} percent={percent} error={error} />
      </DialogHeader>

      {!view ? (
        failed ? <LoadError message="Couldn't load your photos." onRetry={() => void reload()} /> : <PickerLoading />
      ) : (
        <div className={cn("flex flex-col gap-4", reveal)}>
          <SourceSwitch name="picker-source" value={source} counts={{ website: lib.website.length, uploads: uploads.length }} onChange={setPicked} />
          {source === "website" && view.website ? (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{view.name} · Website</span>
              <span className="rounded-badge bg-muted px-2 py-0.5 text-xs text-muted-foreground">{siteLabel(view.website)}</span>
            </p>
          ) : null}
          {source === "uploads" ? <UploadsKept /> : null}
          {/* Several: on a phone the dialog scrolls alone; `relative` keeps the hidden checkboxes from stretching it. */}
          <div className={cn("max-h-[60vh] overflow-y-auto p-2", several && "relative max-sm:max-h-none max-sm:overflow-visible")}>
            {several ? (
              <RemovableGrid
                {...grid}
                mode="pickMany"
                ticked={ticked}
                onToggle={toggle}
                taken={several.taken}
                // Nothing new is ticked while files upload: their places are kept for them.
                full={uploading || left <= 0}
                refuse={several.refuse}
              />
            ) : (
              <RemovableGrid
                {...grid}
                mode="pick"
                selected={selected}
                onSelect={setSelected}
              />
            )}
          </div>
          {children}
        </div>
      )}

      {several ? (
        <DialogFooter className="sticky -bottom-6 z-10 -mx-6 -mb-6 flex-row items-center justify-between border-t border-border bg-card px-6 py-4 sm:-bottom-8 sm:-mx-8 sm:-mb-8 sm:justify-between sm:px-8">
          <div aria-live="polite" className="min-w-0 text-sm">
            <p className="font-medium">{chosenMany.length} of {several.room} selected</p>
            {left <= 0 ? <p className="text-muted-foreground">No more fit. Untick one to choose another.</p> : null}
          </div>
          <Button
            className="shrink-0"
            disabled={chosenMany.length === 0 || uploading}
            onClick={() => {
              several.onUse(chosenMany);
              onOpenChange(false);
            }}
          >
            {chosenMany.length > 1 ? `Add ${pictureCount(chosenMany.length)}` : "Add picture"}
            <ArrowRight aria-hidden="true" />
          </Button>
        </DialogFooter>
      ) : (
        <DialogFooter className="items-center sm:justify-between">
          <div className="min-w-0 text-sm">
            <p className="truncate font-medium">{chosen ? shownTitle(chosen) : "No photo selected"}</p>
            <p className="text-muted-foreground">{chosen ? "1 photo selected" : "Select a photo"}</p>
          </div>
          <Button
            disabled={!chosen || uploading}
            onClick={() => {
              if (!chosen) return;
              onUse(chosen);
              onOpenChange(false);
            }}
          >
            Use photo
            <ArrowRight aria-hidden="true" />
          </Button>
        </DialogFooter>
      )}
    </>
  );
}
