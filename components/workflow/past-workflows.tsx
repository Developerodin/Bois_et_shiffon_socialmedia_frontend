"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { reloadWorkflowList, useWorkflowList } from "@/components/workflow/api";
import { pastWorkflowRow } from "@/lib/workflow";

/**
 * The brand's latest workflows (20 at most, newest first) in a compact list: when it started, where from, its
 * status and its scope. A row calls `onPick` with its id (the card then opens it in its WorkflowDialog). The list is
 * the card's own request (shared cache), read again on opening.
 */
export function PastWorkflowsDialog({ base, canRun, open, onOpenChange, onPick }: { base: string; /** Holds agents.run. */ canRun: boolean; open: boolean; onOpenChange: (open: boolean) => void; onPick: (id: string) => void }) {
  const list = useWorkflowList(base, !open);
  const { fmt } = useBrandTimes(base);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    setFailed(false);
    reloadWorkflowList(base).catch(() => setFailed(true));
  }, [base, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Past workflows</DialogTitle>
          <DialogDescription>The latest 20. Open one to see its steps, its live status and what it made.</DialogDescription>
        </DialogHeader>
        {failed && <p role="alert" className="text-sm text-destructive">Couldn&rsquo;t refresh the list. It may be out of date.</p>}
        {!list ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : !list.length ? (
          <p className="text-sm text-muted-foreground">No workflows yet.</p>
        ) : (
          <ul className="-mx-1 flex max-h-[60vh] flex-col overflow-y-auto">
            {list.map((w) => {
              const row = pastWorkflowRow(w, canRun);
              return (
                <li key={w.id}>
                  <button
                    type="button"
                    onClick={() => onPick(w.id)}
                    className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-md px-1 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
                        <span className="font-medium">{fmt(w.createdAt, "date")}</span>
                        <span className="text-muted-foreground">{row.source}</span>
                        <span className="text-muted-foreground">· {row.status}</span>
                      </span>
                      <span className="truncate text-xs text-muted-foreground">{row.scope}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
