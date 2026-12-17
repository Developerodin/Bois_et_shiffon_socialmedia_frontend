"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { holdPage, settingsApi } from "@/components/settings/api";
import { ReportForm, useReport } from "@/components/support/report-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Props = { workspaceId: string | null; /** Opened away from the page the problem is on (Settings): asks which page instead of sending this one. */ askPage?: boolean; open: boolean; onOpenChange: (open: boolean) => void; /** What opened it: the focus goes back there. */ returnFocus: RefObject<HTMLElement | null> };

/** "Report a problem": a message to the platform admins. What was sent is said in the dialog, as /welcome shows no toasts. */
export function ReportProblemDialog({ workspaceId, askPage = false, open, onOpenChange, returnFocus }: Props) {
  const report = useReport(
    (message) => settingsApi.reportProblem({ message, ...(!askPage && { page: window.location.pathname }), ...(workspaceId && { workspaceId }) }),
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
          <DialogDescription>{sent ? "Our team will read it. We don’t answer by e-mail." : askPage ? "Tell us what went wrong, on which page, and what you were doing." : "Tell us what went wrong and what you were doing."}</DialogDescription>
        </DialogHeader>
        {sent ? (
          <DialogFooter>
            <DialogClose asChild>
              <Button ref={done} variant="outline">Close</Button>
            </DialogClose>
          </DialogFooter>
        ) : (
          <ReportForm report={report} label="What happened?" hint={askPage ? (workspaceId ? "We also send your workspace’s name." : undefined) : workspaceId ? "We also send the page you’re on and your workspace’s name." : "We also send the page you’re on."} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The dialog with its button: Settings, My account, and /welcome, which has no Settings. */
export function ReportProblemButton({ workspaceId, askPage, className }: { workspaceId: string | null; askPage?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={button} type="button" aria-haspopup="dialog" className={className} onClick={() => setOpen(true)}>
        Report a problem
      </button>
      <ReportProblemDialog workspaceId={workspaceId} askPage={askPage} open={open} onOpenChange={setOpen} returnFocus={button} />
    </>
  );
}
