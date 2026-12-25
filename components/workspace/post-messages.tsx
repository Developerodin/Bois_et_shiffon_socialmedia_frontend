"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { ApiError, holdPage, request } from "@/components/settings/api";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { ReportForm, useReport } from "@/components/support/report-form";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LoadFailed } from "@/components/ui/load-failed";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { fetchShared, JOB_INTERVALS, putShared, useJob } from "@/components/workspace/use-job";
import { initials } from "@/lib/initials";
import { requestId } from "@/lib/net";
import { TONE_CLASS } from "@/lib/status";
import { cn } from "@/lib/utils";
import type { PostMessageBody, PostMessageDto, PostMessagesDto } from "@/shared";

const EMPTY = "Write your message.";
const SIGNED_OUT = "You’ve been signed out. Copy your message, then sign in again.";
const DELETED = "This post was deleted, so your message wasn’t sent. Copy it if you still need it.";
const CHOOSE = "Choose who it’s for.";
const CHOOSE_ANSWER = "Choose who your answer is for: press Answer beside a message.";
const CANT_ANSWER = "You can’t answer here any more. Copy your text if you still need it.";
const TEAM_ONLY = "Only your team sees this. Clients don’t.";
/** How many messages show before "Show earlier messages". */
const NEWEST = 3;

const joinNames = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`);

const asIs = (d: PostMessagesDto) => d;

/**
 * The messages on a post, on the shared cache. Read when the post opens and again when `refreshKey` changes ("" while
 * the post itself is being read: both are read at once, so the messages don't push it down later), never on a timer;
 * pressing a notice in the bell reads them too. A 404 (an older server, a deleted post) shows nothing.
 */
export function usePostMessages(base: string, id: string, refreshKey: string, on = true) {
  const url = `${base}/content/${encodeURIComponent(id)}/messages`;
  const job = useJob(url, { pick: asIs, intervals: JOB_INTERVALS.always, off: true });
  // An answer without a list is no thread.
  const data = Array.isArray(job.data?.messages) ? job.data : null;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const read = useCallback(() => {
    fetchShared(url, true).then(() => setFailedUrl(null), (e) => setFailedUrl(e instanceof ApiError && e.status === 404 ? null : url));
  }, [url]);
  const early = useRef("");
  useEffect(() => {
    if (!on) return;
    // The post has arrived: its messages are being read already.
    const started = early.current === url;
    early.current = refreshKey ? "" : url;
    if (!started) read();
  }, [on, url, read, refreshKey]);
  return { url, data, failed: failedUrl === url, read };
}
export type PostThread = ReturnType<typeof usePostMessages>;

/** One id for a message while its text and its person stay the same, so sending again after a lost answer can't send twice. */
function useRequestId() {
  const last = useRef({ key: "", id: "" });
  return {
    idFor: (person: string, text: string) => {
      const key = `${person}\n${text}`;
      if (last.current.key !== key) last.current = { key, id: requestId() };
      return last.current.id;
    },
    done: () => void (last.current = { key: "", id: "" }),
  };
}

/** Sends and shows the new thread; returns who got it, in words. `onRefused`: who it goes to, or what this person may do, isn't what the page said (409, 403). */
async function send(url: string, body: PostMessageBody, onRefused: () => void): Promise<string> {
  try {
    const thread = await request<PostMessagesDto>(url, { method: "POST", body: JSON.stringify(body) });
    putShared(url, thread);
    return `Sent to ${thread.messages.filter((m) => m.mine).at(-1)?.to ?? "the team"}.`;
  } catch (e) {
    // As a refusal the form shows: a 404 alone would read as "try again in a moment".
    if (e instanceof ApiError && e.status === 404) throw new ApiError(409, DELETED);
    if (e instanceof ApiError && (e.status === 409 || e.status === 403)) {
      onRefused();
      // Also so that nothing stays on screen that this person may not see any more.
      void fetchShared(url, true).catch(() => undefined);
    }
    throw e;
  }
}

const Circle = ({ name }: { name: string }) => (
  <Avatar aria-hidden="true" className="size-9">
    <AvatarFallback className="bg-border text-xs font-medium">{initials(name)}</AvatarFallback>
  </Avatar>
);

/** Who an answer goes to, as the page said it when typing began. */
type Held = { id: string; names: string; client: boolean };
const heldFrom = (m: PostMessageDto): Held => ({ id: m.id, names: joinNames(m.answerTo!.names), client: m.answerTo!.client });

/** The section "Messages" with its answer box under the last one. Nothing without messages. Bodies are plain text. */
export function PostMessages({ thread, base }: { thread: PostThread; base: string }) {
  const times = useBrandTimes(base);
  const { url, data, failed, read } = thread;
  const messages = data?.messages ?? [];
  const [all, setAll] = useState(false);
  const [said, setSaid] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const lineId = useId();
  const errorId = useId();
  const attempt = useRequestId();

  // From the first letter (or a press on Answer) the box keeps its person and whether they are a client: a note for a
  // colleague must never turn into something a client reads. "lost": that is no longer true, so nobody is chosen.
  const [held, setHeld] = useState<Held | "lost" | null>(null);
  const report = useReport(async (text) => {
    if (!target) throw new ApiError(409, nobody);
    const sent = await send(url, { text, requestId: attempt.idFor(`${target.id} ${target.client}`, text), replyTo: target.id, client: target.client }, () => setHeld("lost"));
    attempt.done();
    setHeld(null);
    setSaid(sent);
  }, SIGNED_OUT, EMPTY);
  const dirty = report.text.trim() !== "";
  if (held && held !== "lost") {
    const now = messages.find((m) => m.id === held.id);
    const same = now?.answerTo && now.answerTo.client === held.client && joinNames(now.answerTo.names) === held.names;
    if (!same) setHeld(report.text ? "lost" : null);
  }
  if (held === "lost" && !report.text) setHeld(null);
  // Never starts on a colleague's message to a client: a note for the colleague would reach the client.
  const start = [...messages].reverse().find((m) => !m.mine && m.answerTo && !m.forClient);
  const nobody = messages.some((m) => m.answerTo) ? CHOOSE_ANSWER : CANT_ANSWER;
  const target = held === "lost" ? null : (held ?? (start ? heldFrom(start) : null));
  // After the render: a press on Answer may be what shows the box.
  const [pressed, setPressed] = useState(0);
  useEffect(() => {
    if (pressed) box.current?.focus();
  }, [pressed]);
  useUnsavedGuard(dirty, { bar: false });
  useEffect(() => (dirty ? holdPage() : undefined), [dirty]);

  // Without messages a text left in the box still shows, to be copied.
  if (!messages.length && !report.text) {
    if (!failed || data) return null;
    return (
      <section aria-labelledby="messages-h" className="flex flex-col gap-3">
        <h2 id="messages-h" className="text-sm font-semibold">Messages</h2>
        <LoadFailed what="the messages" message="Couldn’t load the messages." onRetry={read} />
      </section>
    );
  }
  const shown = all ? messages : messages.slice(-NEWEST);
  const problem = report.problem?.message;
  return (
    <section aria-labelledby="messages-h" className="flex flex-col gap-3">
      <h2 ref={heading} id="messages-h" data-review tabIndex={-1} className="text-sm font-semibold focus-visible:outline-none">Messages</h2>
      {shown.length < messages.length ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="self-start"
          onClick={() => {
            setAll(true);
            heading.current?.focus(); // this button goes away
          }}
        >
          Show earlier messages ({messages.length - shown.length})
        </Button>
      ) : data?.more ? (
        <p className="text-xs text-muted-foreground">Only the newest 200 messages show.</p>
      ) : null}
      <ol className="flex flex-col gap-3">
        {shown.map((m) => (
          <li key={m.id} className="flex items-start gap-3">
            <Circle name={m.by} />
            <div className="min-w-0 flex-1 rounded-xl rounded-tl-sm bg-card px-4 py-3 text-sm">
              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                <span className="min-w-0 break-words text-sm font-semibold text-foreground">{m.mine ? "You" : m.by}</span>
                {m.gone && !m.mine ? <span>(no longer on this business)</span> : null}
                {m.byClient && !m.mine ? <StatusBadge tone="muted">Client</StatusBadge> : null}
                <span aria-hidden="true">·</span>
                <time dateTime={m.at}>{times.fmt(m.at, "clock")}</time>
                {m.mine ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="min-w-0 break-words">sent to {m.to ?? "the team"}</span>
                  </>
                ) : null}
                {m.forClient ? <StatusBadge tone="muted" className="whitespace-normal">{m.to ?? "A client"} can see this</StatusBadge> : null}
              </p>
              <p dir="auto" className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
              {m.answerTo ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="-ml-3 mt-1"
                  disabled={report.sending}
                  onClick={() => {
                    setHeld(heldFrom(m));
                    report.clearProblem();
                    setPressed((n) => n + 1);
                  }}
                >
                  Answer <span className="sr-only">{joinNames(m.answerTo.names)}</span>
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {target || report.text ? (
        <form
          noValidate
          aria-label="Your answer"
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void report.submit().then(() => box.current?.focus());
          }}
        >
          <p id={lineId} role="status" className={cn("break-words text-xs", target?.client ? "text-warning-ink" : "text-muted-foreground")}>
            {target ? `Answer to ${target.names}${target.client ? ` (client). ${target.names} will see this.` : ""}` : problem === nobody ? "" : nobody}
          </p>
          <div className="flex items-end gap-2">
            <Textarea
              ref={box}
              dir="auto"
              rows={1}
              aria-label="Your answer"
              aria-describedby={problem ? `${lineId} ${errorId}` : lineId}
              aria-invalid={problem ? true : undefined}
              placeholder={target && !target.client ? `Write an answer to ${target.names}` : "Write an answer"}
              className="max-h-48 min-h-11 resize-none bg-card [field-sizing:content]"
              readOnly={report.sending}
              value={report.text}
              onChange={(e) => {
                if (!held && target) setHeld(target);
                setSaid("");
                report.setText(e.target.value);
              }}
            />
            <Button type="submit" size="md" disabled={report.sending} aria-busy={report.sending}>{report.sending ? "Sending…" : "Send"}</Button>
          </div>
          {problem ? <p id={errorId} role="alert" className="text-xs text-destructive">{problem}</p> : null}
        </form>
      ) : null}
      <p role="status" className="sr-only">{said}</p>
    </section>
  );
}

/** Why these people get a message to the team: about one person, and about several. */
const WHY: Record<PostMessagesDto["toKind"], { one: string; many: string }> = {
  owner: { one: "looks after this post", many: "look after this post" },
  admins: { one: "runs this project", many: "run this project" },
  workers: { one: "works on posts here", many: "work on posts here" },
};
const NOBODY = "Nobody else works on this post yet";
const whyOf = (d: PostMessagesDto) => WHY[d.toKind][d.to.length > 1 ? "many" : "one"];

const TEAM = "team";

/**
 * "Tell the team": the button on a post and its window. It says who gets the message before it is sent. People who work
 * on posts may choose a client instead; each opening starts on the team, and a refusal leaves nobody chosen.
 * Under other actions in the drawer's footer the button is plain; alone it is outlined, with a hint beside it.
 */
export function TellTeam({ thread }: { thread: PostThread }) {
  const { url, data } = thread;
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<string | null>(TEAM);
  const [said, setSaid] = useState("");
  const sent = useRef("");
  const button = useRef<HTMLButtonElement>(null);
  const attempt = useRequestId();
  const radios = useId();
  const clients = data?.clients ?? [];
  const client = clients.find((c) => c.id === choice);
  // The chosen client left the project while the window was open. Never the team instead: the text was meant for a client.
  if (choice !== null && choice !== TEAM && !client) setChoice(null);
  const report = useReport(async (text) => {
    if (!client && (choice !== TEAM || !data?.to.length)) throw new ApiError(409, clients.length ? CHOOSE : `${NOBODY}.`);
    sent.current = await send(url, { text, requestId: attempt.idFor(client?.id ?? TEAM, text), ...(client ? { clientId: client.id } : {}) }, () => setChoice(clients.length ? null : TEAM));
    attempt.done();
    setOpen(false);
  }, SIGNED_OUT, EMPTY);
  const dirty = report.text.trim() !== "";
  useUnsavedGuard(dirty, { bar: false });
  // Closed with a text too: it is still here to be sent.
  useEffect(() => (open || dirty ? holdPage() : undefined), [open, dirty]);

  if (!data || (!data.to.length && !clients.length && !open && !report.text)) return null;
  const chooses = clients.length > 0 || choice !== TEAM;
  const names = joinNames(data.to);
  const why = whyOf(data);
  const each = data.to.length > 1 ? "Each gets" : "Gets";
  // Their own aside: a client has no other client's messages here.
  const clientWrote = data.messages.some((m) => (m.byClient && !m.mine) || m.forClient);
  const problem = report.problem?.message;
  return (
    <>
      {/* Clear of the assistant's floating button, as the actions above it (release-panel). */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pr-[max(0px,calc(var(--assistant-fab-w,0px)-1rem))] sm:pr-[max(0px,calc(var(--assistant-fab-w,0px)-0.5rem))]">
        <Button
          ref={button}
          type="button"
          variant="outline"
          aria-haspopup="dialog"
          className="[[data-peek-footer]:not(:empty)+*_&]:border-transparent [[data-peek-footer]:not(:empty)+*_&]:bg-transparent [[data-peek-footer]:not(:empty)+*_&]:hover:bg-muted"
          onClick={() => {
            setChoice(TEAM);
            setSaid("");
            report.clearProblem();
            setOpen(true);
          }}
        >
          <MessageCircle aria-hidden="true" />
          {data.messages.some((m) => m.mine) ? "Write another message" : "Tell the team"}
        </Button>
        <span className="text-xs text-muted-foreground [[data-peek-footer]:not(:empty)+*_&]:hidden">Seen a mistake or have a question?</span>
        <span role="status" className="sr-only">{said}</span>
      </div>
      <Dialog open={open} onOpenChange={(next) => !report.sending && setOpen(next)}>
        <DialogContent
          aria-describedby={undefined}
          // The list of clients gives way, down to two of them, so the note and Send stay in view.
          className="flex flex-col max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).querySelector("textarea")?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            button.current?.focus();
            // Said once the page behind the window can be heard again.
            setSaid(sent.current);
            sent.current = "";
          }}
        >
          <DialogHeader>
            <DialogTitle>{chooses ? "Write a message" : "Tell the team"}</DialogTitle>
          </DialogHeader>
          {chooses ? (
            <div className="-m-1 min-h-40 overflow-y-auto p-1">
              <ChoiceCards
                legend="Who is it for?"
                name={radios}
                columns={1}
                value={choice}
                onChange={(v) => {
                  setChoice(v);
                  report.clearProblem();
                }}
                options={[
                  { value: TEAM, title: "The team", description: data.to.length ? `Goes to ${names}, who ${why}` : NOBODY, leading: <Circle name={data.to[0] ?? "The team"} /> },
                  ...clients.map((c) => ({ value: c.id, title: c.name, tag: "Client", description: `${c.email ? `${c.email} · ` : ""}Gets a notice and can answer here`, leading: <Circle name={c.name} /> })),
                ]}
              />
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-xl bg-muted px-4 py-3 text-sm">
              <Circle name={data.to[0] ?? "The team"} />
              <div className="min-w-0">
                {data.to.length ? <p className="break-words font-semibold">{names}</p> : null}
                <p className="text-xs text-muted-foreground">{data.to.length ? `${why[0]!.toUpperCase()}${why.slice(1)}. ${each} a notice in the app.` : `${NOBODY}.`}</p>
              </div>
            </div>
          )}
          <ReportForm
            report={report}
            label="Your message"
            hint={chooses ? undefined : `Your name and a link to this post go with it. The post itself doesn’t change.${clientWrote ? ` ${TEAM_ONLY}` : ""}`}
            note={chooses ? (
              <p role="status" className={client ? cn("break-words rounded-xl px-4 py-3 text-sm font-medium", TONE_CLASS.warn) : "text-xs text-muted-foreground"}>
                {client ? `${client.name}${client.email ? ` (${client.email})` : ""} will read this. Other clients won’t see it.` : choice === TEAM ? TEAM_ONLY : problem === CHOOSE ? "" : CHOOSE}
              </p>
            ) : undefined}
            sendText={client && `Send to ${client.name}`}
            sendName={client?.email && `Send to ${client.name}, ${client.email}`}
            onCancel={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
