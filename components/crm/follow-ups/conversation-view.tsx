"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CRM_LIMITS, type ConversationDto } from "@/shared";
import { crmApi, type ConversationPatch } from "@/components/crm/api";
import { DETAIL } from "@/components/crm/crm-skeletons";
import { CrmLink, crmHref } from "@/components/crm/crm-link";
import { CustomerPicker } from "@/components/crm/customers/customer-picker";
import { OwnerSelect } from "@/components/crm/customers/owner-select";
import type { Owner } from "@/components/crm/customers/people";
import { ConversationAi } from "@/components/crm/follow-ups/conversation-ai";
import { CHANNEL_LABEL, FOLLOW_UP_STATE_LABEL, MEDIUM_LABEL, stateTone } from "@/components/crm/follow-ups/labels";
import { messageBody, MessageFields, useMessageDraft } from "@/components/crm/follow-ups/log-message";
import { ApiError, errorMessage } from "@/components/settings/api";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadFailed } from "@/components/ui/load-failed";
import { PageSection } from "@/components/ui/page-section";
import { LoadingArea, useReveal } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { brandBase } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";

/** A conversation's heading: its subject, else who it is with. */
export const conversationTitle = (c: { subject: string | null; customer: { displayName: string } | null }) => c.subject ?? (c.customer ? `Conversation with ${c.customer.displayName}` : "Conversation");

/**
 * One conversation (inbox.read): its state, owner and next action (saved on the `updatedAt` read; 409 offers a
 * reload), waiting and close, logging a message, and the messages newest first. The customer links to their page
 * only for crm.manage holders, who can also move the conversation to another customer (Decision 17: both keys).
 */
export function ConversationView({ sectionId, w, b, id, name, owners, canManage, canDraft, onChanged }: {
  sectionId: string;
  w: string;
  b: string;
  id: string;
  /** The row's title, for the heading while the conversation loads. */
  name: string | null;
  owners: readonly Owner[];
  canManage: boolean;
  /** content.create: an AI reply draft. */
  canDraft: boolean;
  onChanged(c: ConversationDto): void;
}) {
  const [c, setC] = useState<ConversationDto | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [form, setForm] = useState({ subject: "", ownerId: "", nextAction: "", nextActionDue: "" });
  const [dirty, setDirty] = useState(false);
  // Read in async answers (a closure's `dirty` may be old); `base`: the updatedAt the form was taken from, sent on Save.
  const dirtyRef = useRef(false);
  const [base, setBase] = useState("");
  const markDirty = () => {
    dirtyRef.current = true;
    setDirty(true);
  };
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; stale: boolean } | null>(null);
  const times = useBrandTimes(brandBase(w, b));
  const { draft, edit, reset } = useMessageDraft(times.zone);
  const [moving, setMoving] = useState(false);

  /**
   * The server's conversation. The form follows it when `force` (read, saved, a suggestion used) or when it has no
   * unsaved edits; edits stay otherwise, and keep the `base` they were made on, so a colleague's change in between is a 409.
   */
  const take = (x: ConversationDto, force: boolean) => {
    setC(x);
    if (!force && dirtyRef.current) return;
    setForm({ subject: x.subject ?? "", ownerId: x.ownerId ?? "", nextAction: x.nextAction ?? "", nextActionDue: x.nextActionDue ?? "" });
    setBase(x.updatedAt);
    dirtyRef.current = false;
    setDirty(false);
  };
  const load = useCallback(() => {
    setFailed(null);
    setError(null);
    crmApi.conversation(w, b, id).then(
      (r) => take(r.conversation, true),
      (e: unknown) => setFailed(errorMessage(e, "Couldn't load this conversation. Try again.")),
    );
  }, [w, b, id]);
  useEffect(load, [load]);

  const run = async (what: string, call: () => Promise<{ conversation: ConversationDto }>, after?: () => void) => {
    setBusy(what);
    setError(null);
    try {
      const { conversation } = await call();
      take(conversation, what === "save" || what === "use");
      onChanged(conversation);
      after?.();
    } catch (e) {
      setError({ message: errorMessage(e), stale: e instanceof ApiError && e.code === "crm.changed" });
    } finally {
      setBusy(null);
    }
  };
  /** One change on the conversation as last read; Save sends the form's `base` instead. */
  const patch = (what: string, body: Omit<ConversationPatch, "updatedAt">, at = c?.updatedAt) => at && run(what, () => crmApi.updateConversation(w, b, id, { ...body, updatedAt: at }));

  const reveal = useReveal(!c);
  let body: React.ReactNode;
  if (failed) body = <LoadFailed what="this conversation" message={failed} onRetry={load} />;
  else if (!c) body = <LoadingArea label={DETAIL.conversation.label}>{DETAIL.conversation.bars}</LoadingArea>;
  else {
    const message = messageBody(draft, times.zone);
    body = (
      <div className={cn("@container flex min-w-0 flex-col gap-5", reveal)}>
        <div className="flex flex-wrap gap-2">
          {c.state !== "CLOSED" ? (
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void patch("waiting", { waiting: c.state !== "WAITING" })}>
              {c.state === "WAITING" ? "Back to needs reply" : "Mark waiting on customer"}
            </Button>
          ) : null}
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void patch("closed", { closed: c.state !== "CLOSED" })}>
            {c.state === "CLOSED" ? "Reopen" : "Close"}
          </Button>
          {canManage ? (
            <Button size="sm" variant="ghost" disabled={!!busy} aria-expanded={moving} onClick={() => setMoving((m) => !m)}>
              Move to another customer
            </Button>
          ) : null}
        </div>
        {canManage && moving ? (
          <section aria-labelledby="conversation-move-h" className="flex flex-col gap-2 rounded-xl border border-border p-3">
            <h3 id="conversation-move-h" className="text-xs font-medium text-muted-foreground">
              Move to another customer
            </h3>
            <p className="text-sm text-muted-foreground">The conversation and all its messages go to the customer you pick.</p>
            <CustomerPicker
              w={w}
              b={b}
              label="Find the customer to move this conversation to"
              exclude={c.customer?.id}
              // Closes only once moved: a refusal shows below and the picker stays for another try.
              onPick={(to) => !busy && void run("move", () => crmApi.updateConversation(w, b, id, { customerId: to.id, updatedAt: c.updatedAt }), () => setMoving(false))}
            />
            {busy === "move" ? (
              <p className="text-sm text-muted-foreground" role="status">
                Moving…
              </p>
            ) : null}
            <Button size="sm" variant="ghost" className="self-start" disabled={!!busy} onClick={() => setMoving(false)}>
              Cancel
            </Button>
          </section>
        ) : null}
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void patch("save", { subject: form.subject.trim() || null, ownerId: form.ownerId || null, nextAction: form.nextAction.trim() || null, nextActionDue: form.nextActionDue || null }, base);
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground">Subject (optional)</span>
            <Input value={form.subject} onChange={(e) => (setForm((f) => ({ ...f, subject: e.target.value })), markDirty())} maxLength={CRM_LIMITS.subject} />
          </label>
          <div className="grid gap-3 @lg:grid-cols-[12rem_minmax(0,1fr)_auto]">
            <OwnerSelect value={form.ownerId} onChange={(ownerId) => (setForm((f) => ({ ...f, ownerId })), markDirty())} owners={owners} />
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted-foreground">Next action</span>
              <Input value={form.nextAction} onChange={(e) => (setForm((f) => ({ ...f, nextAction: e.target.value })), markDirty())} maxLength={CRM_LIMITS.nextAction} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted-foreground">Due</span>
              <Input type="date" value={form.nextActionDue} onChange={(e) => (setForm((f) => ({ ...f, nextActionDue: e.target.value })), markDirty())} />
            </label>
          </div>
          <Button type="submit" size="sm" className="self-start" disabled={!!busy || !dirty}>
            {busy === "save" ? "Saving…" : "Save"}
          </Button>
        </form>
        {error ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
            <span>{error.message}</span>
            {error.stale ? (
              <Button size="sm" variant="outline" onClick={load}>
                Reload the conversation
              </Button>
            ) : null}
          </div>
        ) : null}
        {/* A new message starts the AI help afresh from the saved summary; Close, Waiting or a save keep a draft. */}
        <ConversationAi key={c.messages[0]?.id ?? "none"} w={w} b={b} conversation={c} canDraft={canDraft} busy={!!busy} onUseNext={(p) => void patch("use", p)} />
        <section aria-labelledby="conversation-log-h" className="flex flex-col gap-2 rounded-xl border border-border p-3">
          <h3 id="conversation-log-h" className="text-xs font-medium text-muted-foreground">
            Log a message
          </h3>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (message) void run("log", () => crmApi.logMessage(w, b, id, message), reset);
            }}
          >
            <MessageFields idPrefix="conversation-log" draft={draft} onEdit={edit} times={times} />
            <Button type="submit" size="sm" variant="outline" className="self-start" disabled={!!busy || !message}>
              {busy === "log" ? "Logging…" : "Log the message"}
            </Button>
          </form>
        </section>
        <section aria-labelledby="conversation-messages-h" className="flex flex-col gap-2">
          <h3 id="conversation-messages-h" className="text-xs font-medium text-muted-foreground">
            Messages, newest first
          </h3>
          {c.messages.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {c.messages.map((m) => (
                <li key={m.id} className={cn("flex flex-col gap-1 rounded-xl border px-3 py-2", m.fromCustomer ? "border-border" : "border-border bg-muted/50")}>
                  <span className="text-xs text-muted-foreground">
                    {m.fromCustomer ? "The customer" : "Us"}
                    {m.medium ? ` · ${MEDIUM_LABEL[m.medium]}` : ""} · <time dateTime={m.sentAt}>{times.fmt(m.sentAt, "full")}</time>
                  </span>
                  <p className="whitespace-pre-wrap break-words">{m.text}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No messages kept (messages go after 13 months).</p>
          )}
        </section>
      </div>
    );
  }

  return (
    <PageSection
      id={sectionId}
      title={c ? conversationTitle(c) : (name ?? "Conversation")}
      description={
        c ? (
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={stateTone(c.state)}>{FOLLOW_UP_STATE_LABEL[c.state]}</StatusBadge>
            {c.overdue ? <StatusBadge tone="bad">Overdue</StatusBadge> : null}
            <span>{CHANNEL_LABEL[c.channel]}</span>
            {c.customer ? (
              canManage ? (
                <CrmLink href={crmHref("customers", { customer: c.customer.id })}>{c.customer.displayName}</CrmLink>
              ) : (
                <span>{c.customer.displayName}</span>
              )
            ) : null}
          </span>
        ) : failed ? undefined : DETAIL.conversation.description
      }
    >
      {body}
    </PageSection>
  );
}
