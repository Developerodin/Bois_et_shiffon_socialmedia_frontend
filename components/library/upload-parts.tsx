import { forwardRef, type ChangeEventHandler } from "react";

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
