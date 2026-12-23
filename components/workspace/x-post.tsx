"use client";

import { useId, useState } from "react";
import { Info } from "lucide-react";
import { errorMessage } from "@/components/settings/api";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChannelText } from "@/components/workspace/channel-text";
import { canShorten } from "@/lib/new-post";
import { cents, usd } from "@/lib/x-cost";
import { X_PAUSED, type XPostView } from "@/shared";

/**
 * X's "Made with AI" label on a post with pictures. Saved at once, beside the draft: the approval holds. Whoever the server
 * lets change it (`canChange`) gets the tick box, everyone else reads it. `hint`: who or what can still
 * change it, for someone who only reads it. `byHand`: no account posts it, so X shows only what the person ticks there (TickOnX).
 */
export function MadeWithAi({ label, hint, byHand, onSet }: { label: NonNullable<XPostView["madeWithAi"]>; hint: string | null; byHand: boolean; onSet: (value: boolean) => Promise<void> }) {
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
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <label className="flex min-h-11 w-fit items-center gap-2 text-sm">
        <input type="checkbox" checked={saving ?? label.value} onChange={(e) => void set(e.target.checked)} aria-busy={saving !== null} aria-describedby="x-ai-help" className="size-4 accent-primary" />
        Made with AI
      </label>
      <p id="x-ai-help" className="text-xs text-muted-foreground">{!byHand && "X shows this label on the post. "}It starts ticked when a picture comes from a photoshoot. Changing it keeps the approval.</p>
      <p role="status" className="text-xs text-muted-foreground empty:hidden">{saving === null ? "" : "Saving…"}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Beside the tools to post it by hand: the label is X's own there, and nobody ticks it for them. */
export const TickOnX = () => <p className="text-sm text-muted-foreground">Posting it by hand? Tick X’s own “Made with AI” label when you post it.</p>;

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
  const month = (d: Date) => d.toISOString().slice(0, 7);
  const full = !!spend && spend.used + spend.thisPost > spend.limit + 0.001 && month(at ?? new Date()) === spend.month;
  return (
    <>
      {paused && <p className={note}>{icon}{X_PAUSED}</p>}
      {spend?.month === month(new Date()) && (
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
 * by hand, and save as a new draft. `posted`: as it posts, hashtags included (postedTextEdit). `typed`: what the person
 * made of it (null: nothing yet), held by the panel so it outlives this box (UnsavedShorter).
 */
export function ShortenToPost({ base, version, posted, typed, onType, onSave }: { base: string; version: number; posted: string; typed: string | null; onType: (text: string | null) => void; onSave: (text: string) => Promise<void> }) {
  const text = typed ?? posted;
  const setText = (t: string) => onType(t === posted ? null : t);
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

/**
 * A shorter text that was not saved and whose box is gone: someone saved a newer draft first. Nothing is written over
 * theirs: the person copies what they need from here, then removes it.
 */
export function UnsavedShorter({ text, onRemove }: { text: string; onRemove: () => void }) {
  useUnsavedGuard(true);
  const id = useId(); // there can be several, one for each draft
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-border p-3">
      <label htmlFor={id} className="text-sm font-medium">Your shorter text, not saved</label>
      <Textarea id={id} readOnly rows={4} value={text} onFocus={(e) => e.target.select()} aria-describedby={`${id}-help`} />
      <p id={`${id}-help`} className="text-xs text-muted-foreground">The post has changed since you typed it. Copy what you need before you remove it.</p>
      <Button type="button" variant="outline" className="w-fit pointer-coarse:min-h-11" onClick={onRemove}>Remove</Button>
    </div>
  );
}
