import { forwardRef, useEffect, useRef, useState, type ChangeEventHandler, type RefObject } from "react";

/** The hidden JPG/PNG file input behind an "Add photos" or "Upload new" button. */
export const PhotoFileInput = forwardRef<HTMLInputElement, { multiple?: boolean; onChange: ChangeEventHandler<HTMLInputElement> }>(function PhotoFileInput({ multiple, onChange }, ref) {
  return <input ref={ref} type="file" accept="image/jpeg,image/png" multiple={multiple} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onChange} />;
});

/**
 * How far one upload is: `text` ends in "…", and `percent` takes the dots' place while its bytes go out. Screen readers
 * get the words only, so they hear the start and "Processing", not every percent.
 */
export function UploadText({ text, percent }: { text: string; percent: number | null }) {
  const words = text.replace(/…$/, "");
  return <>{words}{words !== text && <span aria-hidden="true">{percent === null ? "…" : ` · ${percent}%`}</span>}</>;
}

/** Always mounted so screen readers hear each change; empty lines take no height. */
export function StatusLines({ status, percent = null, error }: { status: string; percent?: number | null; error: string }) {
  return (
    <div>
      <p aria-live="polite" className="text-sm text-muted-foreground"><UploadText text={status} percent={percent} /></p>
      <p role="alert" className="text-sm text-destructive">{error}</p>
    </div>
  );
}

/**
 * Files dropped on the dialog that holds `inside`; `onFiles` null takes none. While mounted, no dropped file makes the
 * browser open it and leave the page. Returns the dialog's place on screen while files are over it, else null.
 */
export function useFileDrop(inside: RefObject<HTMLElement | null>, onFiles: ((files: File[]) => void) | null): DOMRect | null {
  const [over, setOver] = useState<DOMRect | null>(null);
  const quiet = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const on = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      if (e.type === "dragleave") {
        // Null: it left the window. Moving from one element to the next names that one.
        if (!e.relatedTarget) setOver(null);
        return;
      }
      e.preventDefault();
      // What is under the dialog has drops of its own, which React would pass these to.
      e.stopPropagation();
      const dialog = inside.current?.closest('[role="dialog"]');
      // A picture dragged from a page counts as a file too, but brings its link.
      const takes = onFiles && !e.dataTransfer.types.includes("text/uri-list") && dialog?.contains(e.target as Node);
      e.dataTransfer.dropEffect = takes ? "copy" : "none";
      // The browser repeats dragover even while the mouse is still, so silence means a cancelled drag (Escape) that sent no dragleave.
      clearTimeout(quiet.current);
      quiet.current = setTimeout(() => setOver(null), 1000);
      setOver((was) => (takes && e.type !== "drop" ? (was ?? dialog?.getBoundingClientRect() ?? null) : null));
      if (takes && e.type === "drop") onFiles(Array.from(e.dataTransfer.files));
    };
    const types = ["dragenter", "dragover", "dragleave", "drop"] as const;
    types.forEach((t) => window.addEventListener(t, on, true));
    return () => types.forEach((t) => window.removeEventListener(t, on, true));
  });
  return over;
}
