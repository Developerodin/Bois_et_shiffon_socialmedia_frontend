"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Undo2 } from "lucide-react";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { ApiError, errorMessage } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { PeekSlot } from "@/components/workspace/peek";
import { CHANNEL_PROVIDER, PROVIDER_NAME } from "@/lib/social-channels";
import { formatter, yourTime, type Zones } from "@/lib/zoned-time";

const EMPTY = "Write what needs to change, so the team knows what to fix.";

/** What the server offers this person on an approved or scheduled post (releaseState's sendBack). */
export type SendBackAsk = { from: "approved" | "scheduled"; client: boolean };
/** The server's word on what happens after it was sent back. */
export type SentBack = "rewriting" | "limit" | "edit" | "told";

/** For somebody who can't edit posts. */
const TEAM_EDITS: Partial<Record<SentBack, string>> = {
  limit: "The limit for automatic rewrites is used up, so the team has to edit it.",
  edit: "The team has to edit it, then it needs approval again.",
};
const AFTER: Record<SentBack, string> = {
  rewriting: "The AI is writing a new version.",
  limit: "The limit for automatic rewrites is used up, so edit it yourself.",
  edit: "Edit it to send it for approval again.",
  told: "The team has been told.",
};
export const sentBackText = (s: SentBack, canEdit: boolean) => `Sent back. It won’t go out. ${(!canEdit && TEAM_EDITS[s]) || (AFTER[s] ?? "")}`.trim();

/** "It won’t go out on 3 January at 09:00 on Instagram (Oak Studio)." Brand time, the person's own beside it when it differs. */
function wontGoOut(booked: { runAt: string; provider: string; account: string } | undefined, zones: Zones): string {
  if (!booked) return "It won’t go out.";
  const at = new Date(booked.runAt);
  const day = formatter(undefined, { timeZone: zones.brand, day: "numeric", month: "long" }).format(at);
  const time = formatter(undefined, { timeZone: zones.brand, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  const yours = yourTime(booked.runAt, zones);
  return `It won’t go out on ${day} at ${time}${yours ? ` (${yours})` : ""} on ${PROVIDER_NAME[booked.provider] ?? booked.provider} (${booked.account}).`;
}

function copiesText(channels: readonly string[]): string | null {
  const names = [...new Set(channels.flatMap((c) => PROVIDER_NAME[CHANNEL_PROVIDER[c] ?? ""] ?? []))];
  if (!names.length) return null;
  const on = new Intl.ListFormat("en-GB", { type: "conjunction" }).format(names);
  return names.length === 1 ? `The copy on ${on} stays as it is.` : `The copies on ${on} stay as they are.`;
}

/**
 * Request changes on a post that is approved (the note opens in place) or scheduled (a window asks first, as it won't go
 * out). `ask` null: not offered. Open, it stays with the note typed and the server's reason, also when the post is going
 * out by now. `onSend` sends the note, for a scheduled post with the schedule's cancel.
 */
export function SendBack({ ask, booked, zones, copies, hidden, onSend, onSent }: { ask: SendBackAsk | null; booked?: { runAt: string; provider: string; account: string }; zones: Zones; copies: readonly string[]; /** The draft is being edited: nothing shows, the note is kept. */ hidden: boolean; onSend: (note: string, from: SendBackAsk["from"]) => Promise<void>; /** Moves the focus on, once it was sent or isn't offered any more. */ onSent: () => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // What it is about, kept while open: the post may stop being offered with a note half typed.
  const [about, setAbout] = useState({ ask, booked });
  if (ask && (about.ask?.from !== ask.from || about.ask.client !== ask.client || about.booked?.runAt !== booked?.runAt)) setAbout({ ask, booked });
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // Closed with a note too: it is still here to be sent.
  useUnsavedGuard(note.trim() !== "" && (open || !!ask), { bar: false });
  const from = about.ask?.from;
  const inPlace = open && from === "approved" && !hidden;
  // Where focus goes once the form or the window has closed: back to the button, or on, when there is none (any more).
  const after = useRef<(() => void) | null>(null);
  // The window is open, but the post went out or was sent back meanwhile: nothing to ask any more.
  const gone = from === "scheduled" && !ask && !sending;
  const toButton = () => (button.current ? button.current.focus() : onSent());
  const moveFocus = () => {
    (after.current ?? toButton)();
    after.current = null;
  };
  useEffect(() => {
    if (inPlace) box.current?.focus();
    else if (after.current && from === "approved") moveFocus();
  }, [inPlace, from]);

  if (!from || (!ask && !open && !after.current)) return null;

  const close = () => {
    setOpen(false);
    setError(null);
  };
  async function submit() {
    if (!note.trim()) {
      setError(EMPTY);
      box.current?.focus();
      return;
    }
    setSending(true);
    setError(null);
    try {
      await onSend(note, from!);
      after.current = onSent;
      setNote("");
      setOpen(false);
    } catch (e) {
      // Scheduled by somebody meanwhile: the window about its schedule comes up with the note, which says enough.
      if (!(e instanceof ApiError && e.code === "approval.scheduled")) setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }
  const field = (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-note`} className="text-sm font-medium">What should change?</label>
      {from === "approved" ? <p id={`${id}-help`} className="text-xs text-muted-foreground">The post goes back to draft and needs approval again.</p> : null}
      <Textarea id={`${id}-note`} ref={box} value={note} onChange={(e) => { setNote(e.target.value); if (error === EMPTY) setError(null); }} rows={3} maxLength={2000} aria-invalid={Boolean(error)} aria-describedby={[from === "approved" && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined} />
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
  const buttons = (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={sending}
        onClick={() => {
          if (from === "approved") after.current = toButton;
          close();
        }}
      >
        {gone ? "OK" : from === "approved" ? "Keep it approved" : "Keep it scheduled"}
      </Button>
      {!gone && <Button type="button" onClick={() => void submit()} disabled={sending}>{sending ? "Sending…" : "Send back"}</Button>}
    </div>
  );
  const copy = copiesText(copies);

  return (
    <>
      {/* Sent, or not offered any more: no button, and nothing left in the footer. */}
      {hidden || !(inPlace || ask) ? null : (
        <PeekSlot to="footer">
          {/* Clear of the assistant's floating button, as the approval's own actions. */}
          <div className="flex flex-col gap-3 pr-[max(0px,calc(var(--assistant-fab-w,0px)-1rem))] sm:pr-[max(0px,calc(var(--assistant-fab-w,0px)-0.5rem))]">
            {inPlace ? <>{field}{buttons}</> : (
              <Button ref={button} type="button" variant="outline" className="w-fit" aria-haspopup={from === "scheduled" ? "dialog" : undefined} onClick={() => setOpen(true)}>
                <Undo2 aria-hidden /> Request changes
              </Button>
            )}
          </div>
        </PeekSlot>
      )}
      <Dialog open={open && from === "scheduled" && !hidden} onOpenChange={(next) => !next && !sending && close()}>
        <DialogContent
          className="flex flex-col max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            box.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            moveFocus();
          }}
        >
          {/* On a low screen this part scrolls, so the buttons stay in view. */}
          <div className="-m-1 flex min-h-0 flex-col gap-5 overflow-y-auto p-1">
            <DialogHeader>
              <DialogTitle>{gone ? "This post can’t be sent back any more" : "Take this post off the schedule?"}</DialogTitle>
              <DialogDescription>{gone ? "It went out, is going out, or was changed meanwhile." : `${wontGoOut(about.booked, zones)} After the changes it needs approval again, and someone has to schedule it.`}</DialogDescription>
            </DialogHeader>
            {copy && !gone ? <p className="text-sm text-muted-foreground">{copy}</p> : null}
            {about.ask?.client && !gone ? <p className="rounded-xl bg-muted px-4 py-3 text-sm">The team will read your note and take it from there.</p> : null}
            {field}
          </div>
          {buttons}
        </DialogContent>
      </Dialog>
    </>
  );
}
