"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ReportProblemDialog } from "@/components/support/report-problem";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { closePaywall, currentPaywall, onPaywallChange } from "@/lib/paywall";
import { loadPlanCredits } from "@/lib/plan-credits";
import type { PaywallRefusal } from "@/shared";

/** What the dialog says for each refusal. No purchase path: plans aren't on sale yet. */
export function paywallCopy(r: PaywallRefusal): { title: string; body: string } {
  if ("insufficientCredits" in r) {
    const needed = `${r.needed} ${r.needed === 1 ? "credit" : "credits"}`;
    return {
      title: "Not enough credits",
      body: `This needs ${needed}. The workspace has ${r.balance}. Credits are shared by every business in this workspace.`,
    };
  }
  return { title: r.title, body: "Plans aren't on sale yet. Ask us to turn one on for this workspace." };
}

/**
 * Says why the server refused a paid action (any recognisable 402 opens it via the paywall store). "Tell ProwPlus" opens
 * "Report a problem" in its place: that dialog sits beside this one, which leaves the page when its refusal is cleared.
 */
export function PaywallDialog({ workspaceId }: { workspaceId: string | null }) {
  const refusal = useSyncExternalStore(onPaywallChange, currentPaywall, () => null);
  // Once per opening: the balance may have moved since the last read.
  useEffect(() => {
    if (refusal && workspaceId) void loadPlanCredits(workspaceId, true);
  }, [refusal, workspaceId]);
  const [telling, setTelling] = useState(false);
  // What had the focus before the first of the two dialogs opened: it goes back there after the last one.
  const opener = useRef<HTMLElement | null>(null);
  const handingOver = useRef(false);
  // The last control that had the focus. A button that is off while it sends has lost it by the time the refusal comes.
  const last = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const note = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      if (el.tabIndex >= 0) last.current = el;
    };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);
  const copy = refusal && paywallCopy(refusal);
  return (
    <>
      {copy && (
        <Dialog open onOpenChange={(o) => !o && closePaywall()}>
          <DialogContent
            onOpenAutoFocus={() => {
              handingOver.current = false;
              const now = document.activeElement as HTMLElement | null;
              opener.current = now && now.tabIndex >= 0 ? now : last.current;
            }}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              if (!handingOver.current) opener.current?.focus();
            }}
          >
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.body}</DialogDescription>
            <DialogFooter className="flex-col sm:justify-start">
              <Button
                onClick={() => {
                  handingOver.current = true;
                  closePaywall();
                  setTelling(true);
                }}
              >
                Tell ProwPlus
              </Button>
              <DialogClose asChild>
                <Button variant="outline">Close</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      <ReportProblemDialog workspaceId={workspaceId} open={telling} onOpenChange={setTelling} returnFocus={opener} />
    </>
  );
}
