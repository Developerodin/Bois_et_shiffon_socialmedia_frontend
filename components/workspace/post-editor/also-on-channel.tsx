"use client";

import { useState } from "react";
import Link from "next/link";
import { LoaderCircle, Plus } from "lucide-react";
import { errorMessage, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import type { ContentItem } from "@/components/workspace/content-panels";
import { calendarHref } from "@/lib/calendar-filter";
import { channelText, forFacebookToo } from "@/lib/post-labels";

/**
 * The editor's Channels row: puts an Instagram post on Facebook too, or a Facebook one on Instagram (the server's
 * addChannel): a post of its own from the saved draft, or a mark on a reel. `waits`: unsaved changes, which the new post
 * would miss. Nothing on other channels.
 */
export function AlsoOnChannel({ url, item, waits }: { url: string; item: ContentItem; waits: boolean }) {
  const reel = item.channel === "INSTAGRAM_REEL";
  const other = reel || item.channel === "INSTAGRAM_POST" || item.channel === "INSTAGRAM_CAROUSEL" ? "Facebook" : item.channel === "FACEBOOK_POST" ? "Instagram" : null;
  const [marked, setMarked] = useState(forFacebookToo(item));
  const [made, setMade] = useState<{ id: string; repeated: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!other) return null;

  async function send() {
    setBusy(true);
    setError("");
    try {
      const r = await request<{ id: string; repeated: boolean }>(url, { method: "POST", body: JSON.stringify({ action: "addChannel", ...(reel ? { off: marked } : { version: item.latest?.version }) }) });
      if (reel) setMarked(!marked);
      else setMade(r);
    } catch (e) {
      setError(errorMessage(e, `Couldn't add ${other}. Try again.`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="ed-channels-h" className="flex flex-col gap-2">
      <h3 id="ed-channels-h" className="text-sm font-medium">Channels</h3>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span>{reel ? channelText({ channel: item.channel, brief: { alsoFacebook: marked } }) : channelText(item)}</span>
        {!made && (
          <Button type="button" variant="outline" className="min-h-11" disabled={busy || (waits && !reel)} aria-describedby="ed-channels-help" onClick={() => void send()}>
            {busy ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : !marked && <Plus aria-hidden />}
            {marked ? "Remove Facebook" : `Add ${other}`}
          </Button>
        )}
      </div>
      <p id="ed-channels-help" className="text-xs text-muted-foreground">
        {reel
          ? "For now it is published on Instagram only: Facebook Reels are coming."
          : made
            ? null
            : waits
              ? `Save your changes first: the ${other} post is made from the saved draft.`
              : `Makes a ${other} post from v${item.latest?.version}: same text, pictures and time, approved on its own.`}
      </p>
      <p aria-live="polite" className={made ? "text-sm" : "sr-only"}>
        {made && (
          <>
            {made.repeated ? `It already has its ${other} post.` : `${other} post made. It waits for approval.`}{" "}
            <Link href={calendarHref({}, made.id)} className="font-medium underline underline-offset-4">Open it</Link>
          </>
        )}
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
