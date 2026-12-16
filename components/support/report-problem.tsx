"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { holdPage, settingsApi } from "@/components/settings/api";
import { ReportForm, useReport } from "@/components/support/report-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Props = { workspaceId: string | null; open: boolean; onOpenChange: (open: boolean) => void; /** What opened it: the focus goes back there. */ returnFocus: RefObject<HTMLElement | null> };

/** "Report a problem": a message to the platform admins. What was sent is said in the dialog, as /welcome shows no toasts. */
export function ReportProblemDialog({ workspaceId, open, onOpenChange, returnFocus }: Props) {
  const report = useReport(
    (message) => settingsApi.reportProblem({ message, page: window.location.pathname, ...(workspaceId && { workspaceId }) }),
    "You’ve been signed out. Copy your message, then sign in again.",
  );
  const { sent, sending, reset } = report;
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => (open ? holdPage() : undefined), [open]);
  useEffect(() => {
    if (sent) done.current?.focus();
  }, [sent]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // A failure that came after closing would be seen by nobody. At most the request's own timeout.
        if (sending) return;
        onOpenChange(next);
        if (!next && sent) reset();
      }}
    >
      <DialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          returnFocus.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{sent ? "Your message was sent." : "Report a problem"}</DialogTitle>
          <DialogDescription>{sent ? "Our team will read it. We don’t answer by e-mail." : "Tell us what went wrong and what you were doing."}</DialogDescription>
        </DialogHeader>
        {sent ? (
          <DialogFooter>
            <DialogClose asChild>
              <Button ref={done} variant="outline">Close</Button>
            </DialogClose>
          </DialogFooter>
        ) : (
          <ReportForm report={report} label="What happened?" hint={workspaceId ? "We also send the page you’re on and your workspace’s name." : "We also send the page you’re on."} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The same as a plain button, for a page without the account menu (/welcome). */
export function ReportProblemButton({ workspaceId, className }: { workspaceId: string | null; className?: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={button} type="button" aria-haspopup="dialog" className={className} onClick={() => setOpen(true)}>
        Report a problem
      </button>
      <ReportProblemDialog workspaceId={workspaceId} open={open} onOpenChange={setOpen} returnFocus={button} />
    </>
  );
}
