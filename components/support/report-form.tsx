"use client";

import { useRef, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { ApiError } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { SUPPORT_MESSAGE_MAX } from "@/shared";

/** Refusals the server words for the person. Anything else (no answer, a server error, an older server) gets FAILED. */
const SERVER_SAYS = [403, 409, 413, 422, 429];
const FAILED = "We couldn’t send your message. It’s still here; try again in a moment.";

/**
 * A message to the platform admins, from being written to being sent: "Report a problem" and the form of a suspended
 * person. Also a message on a post. The text stays until it is sent. `signedOut`: what to say when the proof of who they
 * are has ended (401). `empty`: what to say without a text.
 */
export function useReport(send: (message: string) => Promise<unknown>, signedOut: string, empty = "Write what happened.") {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  /** `status`: the server's, for a form that offers a way on. */
  const [problem, setProblem] = useState<{ message: string; status?: number } | null>(null);

  async function submit() {
    if (sending) return;
    const message = text.trim();
    if (!message) return setProblem({ message: empty });
    if (message.length > SUPPORT_MESSAGE_MAX) return setProblem({ message: `Keep it under ${SUPPORT_MESSAGE_MAX.toLocaleString("en")} characters.` });
    setProblem(null);
    setSending(true);
    try {
      await send(message);
      setText("");
      setSent(true);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setProblem({ status, message: status === 401 ? signedOut : SERVER_SAYS.includes(status) ? (error as ApiError).message : FAILED });
    } finally {
      setSending(false);
    }
  }
  const reset = () => {
    setText("");
    setSent(false);
    setProblem(null);
  };
  return { text, setText, sending, sent, problem, submit, reset, /** Signed in again: the refusal is over, the text stays. */ clearProblem: () => setProblem(null) };
}

/**
 * The box and its Send button. `instead`: what takes the place of Send when sending again can't help. `note`: said above
 * the buttons. `sendText`: Send's words when they name who gets it; `sendName`: its accessible name when the words alone
 * don't tell two people apart. `onCancel`: a Cancel beside Send, both at the left.
 */
export function ReportForm({ report, label, hint, wide = false, instead, note, sendText, sendName, onCancel }: { report: ReturnType<typeof useReport>; label: string; hint?: string; wide?: boolean; instead?: ReactNode; note?: ReactNode; sendText?: string; sendName?: string; onCancel?: () => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const send = (
    <Button type="submit" size={wide ? "md" : "default"} disabled={report.sending} aria-busy={report.sending} aria-label={report.sending ? undefined : sendName} className={onCancel ? "min-w-0 max-sm:flex-1" : wide ? "w-full" : "self-end"}>
      {report.sending ? (
        <>
          <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Sending…
        </>
      ) : sendText ? (
        <span className="truncate">{sendText}</span>
      ) : (
        "Send"
      )}
    </Button>
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        // Send is disabled while sending and loses the focus: after a refusal it goes back to the text.
        void report.submit().then(() => box.current?.focus());
      }}
    >
      <Field label={label} hint={hint} error={report.problem ? <span role="alert">{report.problem.message}</span> : undefined}>
        {({ id, describedBy, invalid }) => (
          <Textarea ref={box} id={id} name="message" dir="auto" rows={5} required readOnly={report.sending} value={report.text} onChange={(e) => report.setText(e.target.value)} aria-describedby={describedBy} aria-invalid={invalid || undefined} />
        )}
      </Field>
      {note}
      {instead ?? (onCancel ? (
        <div className="flex gap-2">
          {send}
          <Button type="button" variant="ghost" disabled={report.sending} onClick={onCancel}>Cancel</Button>
        </div>
      ) : send)}
    </form>
  );
}
