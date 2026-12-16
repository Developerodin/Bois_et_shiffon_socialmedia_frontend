"use client";

import { useRef, useState } from "react";
import { errorMessage } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";

/** The server's answer to "makeMain": the copy it saved, and whether the old version's approval still holds for it. */
export type MadeMain = { version: number; from: number; status: string; approvalKept: boolean };

/** The content route's call: `latest` is the version the person was shown (the server refuses it once a newer one exists). */
export const makeMainCall = (latest: number, from: number) => ({ action: "makeMain", version: latest, from });

/** What happens next, for the toast. */
export const madeMainDetail = (m: MadeMain) =>
  `Saved as v${m.version}. ${m.approvalKept ? "Its approval is kept: schedule it when you're ready." : m.status === "AWAITING_APPROVAL" ? "It waits for approval." : "The quality check or an approver's decision comes first."}`;

/**
 * "Make this the main version" on an older version, with its confirmation. The main version is always the latest one, so
 * the server saves a copy of the older one on top; nothing is scheduled or published. Show it only while the server says
 * this person may (canMakeMain) and no edit is open. `focusId`: where focus goes once it is done, as this button goes away.
 */
export function MakeMain({ from, latest, label, focusId, onMake }: { from: number; latest: number; /** Instead of "Make this the main version", on a row about more than one version. */ label?: string; focusId: string; onMake: () => Promise<MadeMain | undefined> }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);

  async function make() {
    setPending(true);
    setError(null);
    try {
      const made = await onMake();
      done.current = true;
      setOpen(false);
      toast({ title: `v${from} is the main version now`, ...(made ? { detail: madeMainDetail(made) } : {}), tone: "success" });
    } catch (e) {
      setError(errorMessage(e, "Couldn't change the main version. Try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (pending) return; setError(null); setOpen(o); }}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          {label ?? <>Make this the main version<span className="sr-only"> (v{from})</span></>}
        </Button>
      </DialogTrigger>
      <DialogContent
        role="alertdialog"
        className="sm:max-w-md"
        onCloseAutoFocus={(e) => {
          if (!done.current) return;
          done.current = false;
          e.preventDefault();
          document.getElementById(focusId)?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>Make v{from} the main version?</DialogTitle>
          <DialogDescription>v{from} becomes the version that goes out. v{latest} stays in the history.</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">It is saved as v{latest + 1}. Its approval is kept if it still holds; otherwise it waits for approval. Nothing is scheduled or published.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="button" disabled={pending} onClick={() => void make()}>{pending ? "Saving…" : `Make v${from} the main version`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
