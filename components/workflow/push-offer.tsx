"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { wasJustStarted } from "@/components/workflow/api";
import { markAsked, mayOfferPush, readPush, turnOnPush } from "@/lib/push";

const AFTER = {
  on: "On for this browser.",
  off: "Notifications stay off. You can turn them on in Settings, My account.",
  blocked: "Notifications are blocked for this site. Allow them in your browser’s site settings.",
  failed: "We couldn’t turn them on. Try again in Settings, My account.",
};

/**
 * Asks once per browser, right after a workflow was started in this page, whether it should notify. "Once" is kept when
 * it appears, not when it is answered. The browser's own prompt only opens from Turn on. It doesn't take the focus.
 */
export function PushOffer({ workflowId }: { workflowId: string }) {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [after, setAfter] = useState<keyof typeof AFTER | null>(null);
  useEffect(() => {
    if (!wasJustStarted(workflowId) || !mayOfferPush()) return;
    let live = true;
    readPush().then(
      (push) => {
        if (live && push.status === "off" && markAsked()) setPublicKey(push.publicKey);
      },
      () => undefined, // no answer: no offer
    );
    return () => {
      live = false;
    };
  }, [workflowId]);
  if (!publicKey) return null;

  async function turnOn() {
    setBusy(true);
    const status = await turnOnPush(publicKey!).catch(() => "failed" as const);
    setAfter(status in AFTER ? (status as keyof typeof AFTER) : "failed");
    setBusy(false);
  }

  return (
    <div role="group" aria-label="Browser notifications" aria-describedby={after ? undefined : "push-offer"} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border px-3 py-2">
      <div className="min-w-0 flex-1 basis-64 text-sm">
        {!after && <p id="push-offer">Want a browser notification when this needs you or finishes? It names the business and can show on a locked screen.</p>}
        {/* Only the answer is announced: the question would talk over the workflow's own status. */}
        <p role="status">{after && AFTER[after]}</p>
      </div>
      {!after && (
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setPublicKey(null)} disabled={busy}>Not now</Button>
          <Button size="sm" variant="outline" onClick={() => void turnOn()} disabled={busy}>Turn on</Button>
        </div>
      )}
    </div>
  );
}
