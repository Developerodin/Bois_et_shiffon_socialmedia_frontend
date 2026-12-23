"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { LoaderCircle, Scissors, Undo2 } from "lucide-react";
import { errorMessage, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { canShorten } from "@/lib/new-post";
import { cn } from "@/lib/utils";
import { counterMaxFor, postedLength, premiumNote } from "@/shared";

/** "123/280", red past the limit (`noted`: past an advisory one, said in words beside it). */
export const Count = ({ n, max, id, noted = false }: { n: number; max: number; id: string; noted?: boolean }) => (
  <span id={id} className={cn("text-xs font-normal tabular-nums", n > max && !noted ? "text-destructive" : "text-muted-foreground")}>
    {n}/{max}
  </span>
);

/**
 * One channel's text in New post and Add channel: counted as that channel counts it, with Shorten when it is too long
 * (the server's AI, POST content/shorten; nothing is saved). The shortened text shows in the field; `onUndo`, given once it
 * was, brings the earlier one back. `onBusy`: while it is asked, the form around it must hold still. `children`: lines under the field.
 */
export function ChannelText({ base, channel, id, label, value, onChange, onShortened, onUndo, onBusy, premium: has, children }: {
  base: string; channel: string; id: string; label: string; value: string;
  onChange: (text: string) => void; onShortened: (text: string) => void; onUndo?: () => void; onBusy: (busy: boolean) => void; /** The X account has X Premium: over 280 is fine. */ premium?: boolean; children?: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  // The button pressed goes or was held back: focus moves to the text it changed.
  const toField = useRef(false);
  useEffect(() => {
    if (asking || !toField.current) return;
    toField.current = false;
    field.current?.focus();
  });
  const length = postedLength(channel, value.trim());
  const premium = premiumNote(channel, length, has);

  async function shorten() {
    setAsking(true);
    onBusy(true);
    setError("");
    setSaid("");
    try {
      const r = await request<{ text: string; length: number; max: number }>(`${base}/content/shorten`, { method: "POST", body: JSON.stringify({ channel, text: value.trim() }) });
      // Closed or on another tab since: the answer has no field to go to.
      if (!live.current) return;
      onShortened(r.text);
      setSaid(`Shortened to ${r.length} characters. Read it before you save.`);
    } catch (e) {
      if (live.current) setError(errorMessage(e, "Couldn’t shorten the text. Try again."));
    } finally {
      if (live.current) {
        toField.current = true;
        setAsking(false);
        onBusy(false);
      }
    }
  }

  return (
    <div className="flex flex-col gap-1.5 text-sm font-medium">
      <span className="flex justify-between gap-2">
        <label htmlFor={id}>{label}</label>
        <Count n={length} max={counterMaxFor(channel, length, has)} id={`${id}-count`} noted={!!premium} />
      </span>
      <Textarea ref={field} id={id} value={value} rows={6} aria-describedby={premium ? `${id}-count ${id}-premium` : `${id}-count`}
        onChange={(e) => {
          setError("");
          setSaid("");
          onChange(e.target.value);
        }}
      />
      {/* Always there, so a screen reader hears the note once, as the text passes 280. */}
      <p id={`${id}-premium`} aria-live="polite" className={premium ? "text-xs font-normal text-warning-ink" : "sr-only"}>{premium}</p>
      {(canShorten(channel, value) || asking || onUndo) && (
        <div className="flex flex-wrap items-center gap-2">
          {(canShorten(channel, value) || asking) && (
            <Button type="button" size="sm" variant="outline" className="pointer-coarse:min-h-11" disabled={asking} onClick={() => void shorten()}>
              {asking ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Scissors aria-hidden />}
              {asking ? "Shortening…" : `Shorten to ${counterMaxFor(channel, 0)}`}
            </Button>
          )}
          {onUndo && (
            <Button type="button" size="sm" variant="ghost" className="pointer-coarse:min-h-11" disabled={asking}
              onClick={() => {
                setSaid("");
                toField.current = true;
                onUndo();
              }}
            >
              <Undo2 aria-hidden /> Undo shortening
            </Button>
          )}
        </div>
      )}
      <p aria-live="polite" className={said ? "text-xs font-normal text-muted-foreground" : "sr-only"}>{said}</p>
      {error && <p role="alert" className="text-xs font-normal text-destructive">{error}</p>}
      {children}
    </div>
  );
}
