"use client";

import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { ApiError, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { downloadFile } from "@/lib/download";

/** The server's package of an approved LinkedIn or X post (GET content/[id]/package): the text exactly as approved. */
type ManualPackage = { text: string; pictures: { n: number; url: string; ext: string }[] };

const packageUrl = (base: string, id: string) => `${base}/content/${encodeURIComponent(id)}/package`;
const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Try again.");

/**
 * Posting an approved LinkedIn or X post by hand (no publishing API): copy the approved text, exactly as it would be
 * posted (the server's postText, read fresh so it is the approved version's), and download its pictures in order.
 * The server refuses both unless the approval still holds. Shown to people who can download packages.
 */
export function ManualPostTools({ base, id, hasPictures }: { base: string; id: string; hasPictures: boolean }) {
  const [pending, setPending] = useState<"copy" | "download" | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function copy() {
    setPending("copy");
    setError(null);
    // The write starts within the click, with the text still on its way: Safari refuses a clipboard write made after
    // an await. Where ClipboardItem is missing, the text is awaited and written.
    const text = request<ManualPackage>(packageUrl(base, id)).then((p) => p.text);
    try {
      try {
        if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
          await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
        } else await navigator.clipboard.writeText(await text);
      } catch (e) {
        await text; // the server's refusal, when that is what stopped it
        throw e;
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch (e) {
      setError(e instanceof ApiError ? errText(e) : "Couldn't copy. Allow clipboard access, or try again.");
    } finally {
      setPending(null);
    }
  }
  async function download() {
    setPending("download");
    setError(null);
    try {
      await downloadFile(`${packageUrl(base, id)}?format=zip`, `post-${id}.zip`);
    } catch (e) {
      setError(errText(e));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="w-fit" disabled={pending !== null} onClick={() => void copy()}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {pending === "copy" ? "Copying…" : copied ? "Copied" : "Copy approved text"}
        </Button>
        {hasPictures && (
          <Button variant="outline" className="w-fit" disabled={pending !== null} onClick={() => void download()}>
            <Download aria-hidden /> {pending === "download" ? "Preparing…" : "Download pictures"}
          </Button>
        )}
      </div>
      <span aria-live="polite" className="sr-only">{copied ? "Approved text copied" : ""}</span>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
