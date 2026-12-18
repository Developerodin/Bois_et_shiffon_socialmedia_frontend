"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import { errorMessage } from "@/components/settings/api";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { Button } from "@/components/ui/button";
import { ChannelText } from "@/components/workspace/channel-text";
import { canShorten } from "@/lib/new-post";
import { X_PAUSED, type XPostView } from "@/shared";

/**
 * X's "Made with AI" label on a post with pictures. Saved at once, beside the draft: the approval holds. Whoever the server
 * lets change it (`canChange`) gets the tick box, everyone else reads it. `booked`: it is fixed until the schedule is
 * cancelled, and this person could change it then.
 */
export function MadeWithAi({ label, booked, onSet }: { label: NonNullable<XPostView["madeWithAi"]>; booked: boolean; onSet: (value: boolean) => Promise<void> }) {
  // What was just ticked, until the post says it: a failed save goes back to what is stored.
  const [saving, setSaving] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function set(value: boolean) {
    // Not disabled while it saves: the box would lose the keyboard's focus.
    if (saving !== null) return;
    setSaving(value);
    setError(null);
    try {
      await onSet(value);
    } catch (e) {
      setError(errorMessage(e, "Couldn’t save it. Try again."));
    } finally {
      setSaving(null);
    }
  }

  if (!label.canChange) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm"><span className="text-muted-foreground">“Made with AI” label on X</span> {label.value ? "Yes" : "No"}</p>
        {booked && <p className="text-xs text-muted-foreground">Cancel the schedule first to change this.</p>}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <label className="flex min-h-11 w-fit items-center gap-2 text-sm">
        <input type="checkbox" checked={saving ?? label.value} onChange={(e) => void set(e.target.checked)} aria-busy={saving !== null} aria-describedby="x-ai-help" className="size-4 accent-primary" />
        Made with AI
      </label>
      <p id="x-ai-help" className="text-xs text-muted-foreground">X shows this label on the post. It starts ticked when a picture comes from a photoshoot. Changing it keeps the approval.</p>
      <p role="status" className="text-xs text-muted-foreground empty:hidden">{saving === null ? "" : "Saving…"}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** In whole cents, half a cent up; by tenths of a cent first, the server's own unit, since 9.015 * 100 is 901.4999. */
const cents = (n: number) => Math.round(Math.round(n * 1000) / 10);
/** "$9", "$9.80", "$0.02". */
const usd = (c: number) => `$${c % 100 ? (c / 100).toFixed(2) : c / 100}`;

/**
 * What the publish form says about X's side: posting is paused for everyone (trying is still allowed), what this month's
 * posts used, and that this one no longer fits. None of it stops booking: the server stops the sending.
 * `at`: when it goes out (null: now); another month (UTC, as the server counts) has its own allowance.
 * `refused`: the server's words, when the last try hit the limit.
 */
export function XNotes({ x, at, refused }: { x: XPostView; at: Date | null; refused: string | null }) {
  const { spend, paused } = x;
  const note = "flex items-start gap-2 text-sm";
  const icon = <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />;
  // A thousandth of slack: the amounts are sums of fractions ($0.015).
  const full = !!spend && spend.used + spend.thisPost > spend.limit + 0.001 && (at ?? new Date()).toISOString().slice(0, 7) === spend.month;
  return (
    <>
      {paused && <p className={note}>{icon}{X_PAUSED}</p>}
      {spend && (
        <p className="text-sm text-muted-foreground">
          {usd(cents(spend.used))} used of {usd(cents(spend.limit))} this month.{spend.hasLink && ` Posts with links use more: ${usd(Math.max(0, cents(spend.limit) - cents(spend.used)))} is left.`}
        </p>
      )}
      {full && <p className={note}>{icon}{refused ?? "What is left of this month’s X allowance isn’t enough for this post. Post it by hand, or schedule it for next month."}</p>}
    </>
  );
}

/**
 * The posted text of an approved post that is too long for the account, to shorten (the same Shorten as New post) or cut
 * by hand, and save as a new draft. `text`: as it posts, hashtags included (postedTextEdit).
 */
export function ShortenToPost({ base, version, text: posted, onSave }: { base: string; version: number; text: string; onSave: (text: string) => Promise<void> }) {
  const [text, setText] = useState(posted);
  const [before, setBefore] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnsavedGuard(text !== posted);
  const ready = !!text.trim() && text !== posted && !canShorten("X_POST", text);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(text);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <fieldset disabled={saving} className="flex min-w-0 flex-col gap-2 rounded-lg border border-border p-3">
      <ChannelText
        base={base}
        channel="X_POST"
        id="x-shorten"
        label="Shorter text"
        value={text}
        onChange={(t) => { setText(t); setBefore(null); }}
        onShortened={(t) => { setBefore(text); setText(t); }}
        onUndo={before === null ? undefined : () => { setText(before); setBefore(null); }}
        onBusy={setAsking}
      />
      <p id="x-shorten-help" className="text-xs text-muted-foreground">Saving makes draft v{version + 1}: it needs approval again before it can post.</p>
      <Button type="button" variant="outline" className="w-fit pointer-coarse:min-h-11" disabled={!ready || asking || saving} aria-describedby="x-shorten-help" onClick={() => void save()}>
        {saving ? "Saving…" : `Save as draft v${version + 1}`}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </fieldset>
  );
}
