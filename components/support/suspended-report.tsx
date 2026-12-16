"use client";

import { useEffect, useRef } from "react";
import { ReportForm, type useReport } from "@/components/support/report-form";
import { Button } from "@/components/ui/button";

/**
 * In place of the sign-in fields, for a suspended person who proved who they are. `onSignIn`: back to the fields with the
 * message kept, when the proof has ended (401) or the account works again (409). `onOther`: back to them for someone else.
 */
export function SuspendedReport({ report, onSignIn, onOther }: { report: ReturnType<typeof useReport>; onSignIn: () => void; onOther: () => void }) {
  const lead = useRef<HTMLParagraphElement>(null);
  const { sent, problem } = report;
  // The button that had the focus is gone, in both states.
  useEffect(() => lead.current?.focus(), [sent]);
  const over = problem?.status === 401 || problem?.status === 409;
  return (
    <div className="rise-in mt-6 flex flex-col gap-6">
      {sent ? (
        <p key="sent" ref={lead} tabIndex={-1} className="text-sm text-muted-foreground focus:outline-none">
          <strong className="font-medium text-foreground">Your message was sent.</strong> Our team will read it. We don’t answer messages by e-mail. If we restore your account, we’ll e-mail you and you can sign in here again.
        </p>
      ) : (
        <>
          <p key="lead" ref={lead} tabIndex={-1} className="text-sm text-muted-foreground focus:outline-none">
            <strong className="font-medium text-foreground">This account is suspended.</strong> Tell us what happened and our team will read it.
          </p>
          <ReportForm
            wide
            report={report}
            label="What happened?"
            instead={over ? <Button type="button" size="md" className="w-full" onClick={onSignIn}>{problem.status === 409 ? "Sign in" : "Sign in again"}</Button> : undefined}
          />
        </>
      )}
      <Button type="button" variant="link" className="h-auto self-center py-1 font-normal" disabled={report.sending} onClick={onOther}>
        Use another account
      </Button>
    </div>
  );
}
