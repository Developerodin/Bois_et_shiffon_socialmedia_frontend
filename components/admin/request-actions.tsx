"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PersonActions } from "@/components/admin/person-actions";
import { ApiError, settingsApi } from "@/components/settings/api";
import { rememberFocus } from "@/components/settings/return-focus";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { AdminRequests } from "@/shared";

/**
 * What an admin can do with an open request. Reactivating the person doesn't resolve it: they may have written about more
 * than access. Resolving asks nothing first, as nothing is lost: the message stays under Resolved until the clean-up.
 */
export function RequestActions({ request }: { request: Pick<AdminRequests["rows"][number], "id" | "person" | "canReactivate"> }) {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [reading, startReading] = useTransition();
  const busy = sending || reading;
  const resolve = useRef<HTMLButtonElement>(null);
  const { canReactivate } = request;

  // Reactivate goes once it worked, and the focus on it with it.
  const could = useRef(canReactivate);
  useEffect(() => {
    if (could.current && !canReactivate && document.activeElement === document.body) resolve.current?.focus();
    could.current = canReactivate;
  }, [canReactivate]);

  async function markResolved() {
    if (busy) return;
    setSending(true);
    const restoreFocus = rememberFocus("content");
    try {
      await settingsApi.resolveRequest(request.id);
    } catch (error) {
      toast({ title: error instanceof ApiError ? error.message : "Couldn’t mark it as resolved. Try again.", tone: "warning" });
      // 409 and 404: another admin was first, or the message is gone, so the list shown is old.
      if (!(error instanceof ApiError && (error.status === 409 || error.status === 404))) return setSending(false);
    }
    // The card goes with the new list: on to the next one's first link. Busy until then.
    restoreFocus({ removed: "content" });
    startReading(() => router.refresh());
    setSending(false);
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button ref={resolve} variant="outline" className="pointer-coarse:min-h-11 aria-disabled:opacity-50" aria-disabled={busy || undefined} aria-busy={busy} onClick={markResolved}>
        {busy ? "Marking as resolved…" : "Mark as resolved"}
      </Button>
      {canReactivate ? <PersonActions person={request.person} actions={["reactivate"]} soleOwnerOf={0} /> : null}
    </div>
  );
}
