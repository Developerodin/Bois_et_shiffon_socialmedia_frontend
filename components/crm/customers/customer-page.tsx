"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CRM_LIMITS, DEAL_STAGE_LABEL, type CompanyDto, type ConversationRow, type CustomerDto, type CustomerRow, type QuoteStatus } from "@/shared";
import { crmApi, type CustomerFields } from "@/components/crm/api";
import type { CrmAccess } from "@/components/crm/crm-link";
import { DETAIL } from "@/components/crm/crm-skeletons";
import { CompanyField } from "@/components/crm/customers/company-fields";
import { CustomerData, MergeDialog } from "@/components/crm/customers/customer-admin";
import { LogConversation } from "@/components/crm/follow-ups/log-conversation";
import { Identities } from "@/components/crm/customers/identities";
import { Notes } from "@/components/crm/customers/notes";
import { OwnerSelect } from "@/components/crm/customers/owner-select";
import { CHANNEL_LABEL, FOLLOW_UP_STATE_LABEL, stateTone } from "@/components/crm/follow-ups/labels";
import type { Owner } from "@/components/crm/customers/people";
import { CrmLink, crmHref } from "@/components/crm/crm-link";
import { QUOTE_STATUS_LABEL } from "@/components/crm/quotes/quotes-board";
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
import { bothTimes, type Zones } from "@/lib/zoned-time";

/** The customer's editable fields as typed (every one a string; empty means none). */
export type FieldsDraft = { displayName: string; role: string; language: string; companyId: string; ownerId: string; nextAction: string; nextActionDue: string };

export const draftOf = (c?: CustomerDto): FieldsDraft => ({
  displayName: c?.displayName ?? "",
  role: c?.role ?? "",
  language: c?.language ?? "",
  companyId: c?.company?.id ?? "",
  ownerId: c?.ownerId ?? "",
  nextAction: c?.nextAction ?? "",
  nextActionDue: c?.nextActionDue ?? "",
});

/** The draft as sent: trimmed, and an empty field as null (cleared). */
export const fieldsBody = (d: FieldsDraft): CustomerFields & { displayName: string } => ({
  displayName: d.displayName.trim(),
  role: d.role.trim() || null,
  language: d.language.trim() || null,
  companyId: d.companyId || null,
  ownerId: d.ownerId || null,
  nextAction: d.nextAction.trim() || null,
  nextActionDue: d.nextActionDue || null,
});

/** The inputs both the new-customer form and a customer's page edit. */
export function CustomerFieldInputs({ w, b, draft, onEdit, companies, current, onCompany, owners }: {
  w: string;
  b: string;
  draft: FieldsDraft;
  onEdit(patch: Partial<FieldsDraft>): void;
  companies: CompanyDto[] | null;
  current?: { id: string; name: string } | null;
  onCompany(c: CompanyDto): void;
  owners: readonly Owner[];
}) {
  return (
    <div className="grid gap-4 @lg:grid-cols-2">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">Name</span>
        <Input value={draft.displayName} onChange={(e) => onEdit({ displayName: e.target.value })} maxLength={CRM_LIMITS.name} required />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">Role (optional)</span>
        <Input value={draft.role} onChange={(e) => onEdit({ role: e.target.value })} maxLength={CRM_LIMITS.role} placeholder="Interior designer" />
      </label>
      <CompanyField w={w} b={b} value={draft.companyId} onChange={(companyId) => onEdit({ companyId })} companies={companies} current={current} onCreated={onCompany} />
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">Language (optional)</span>
        <Input value={draft.language} onChange={(e) => onEdit({ language: e.target.value })} maxLength={CRM_LIMITS.language} placeholder="fr, en-GB" />
      </label>
      <OwnerSelect value={draft.ownerId} onChange={(ownerId) => onEdit({ ownerId })} owners={owners} />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 @lg:col-span-2">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">Next action (optional)</span>
          <Input value={draft.nextAction} onChange={(e) => onEdit({ nextAction: e.target.value })} maxLength={CRM_LIMITS.nextAction} placeholder="Send fabric samples" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">Due</span>
          <Input type="date" value={draft.nextActionDue} onChange={(e) => onEdit({ nextActionDue: e.target.value })} />
        </label>
      </div>
    </div>
  );
}

/**
 * The customer's conversations, each opening on the Follow-ups tab: only for inbox.read holders (`null` otherwise, and
 * the page says who sees them). Each shows the brand's day (`zones`) of its last message.
 */
export function CustomerConversations({ conversations, zones }: { conversations: ConversationRow[] | null; zones: Zones }) {
  let body: React.ReactNode;
  if (conversations === null) body = <p className="text-sm text-muted-foreground">Conversations are visible to the inbox team.</p>;
  else if (!conversations.length) body = <p className="text-sm text-muted-foreground">No conversations yet.</p>;
  else
    body = (
      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border text-sm">
        {conversations.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <span className="min-w-0 break-words">
              <CrmLink href={crmHref("follow-ups", { c: c.id })} className="font-medium">
                {c.subject ?? CHANNEL_LABEL[c.channel]}
              </CrmLink>
              <span className="text-muted-foreground"> · {CHANNEL_LABEL[c.channel]}</span>
            </span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <StatusBadge tone={stateTone(c.state)}>{FOLLOW_UP_STATE_LABEL[c.state]}</StatusBadge>
              {c.overdue ? <StatusBadge tone="bad">Overdue</StatusBadge> : null}
              <time dateTime={c.lastMessageAt}>{bothTimes(c.lastMessageAt, zones, "date")}</time>
            </span>
          </li>
        ))}
      </ul>
    );
  return (
    <section aria-labelledby="customer-conversations-h" className="flex flex-col gap-2">
      <h3 id="customer-conversations-h" className="text-xs font-medium text-muted-foreground">
        Conversations
      </h3>
      {body}
    </section>
  );
}

/** The customer's deals, each a link to it on the Pipeline tab. */
export function CustomerDeals({ deals }: { deals: CustomerDto["deals"] }) {
  return (
    <section aria-labelledby="customer-deals-h" className="flex flex-col gap-2">
      <h3 id="customer-deals-h" className="text-xs font-medium text-muted-foreground">
        Deals
      </h3>
      {deals.length ? (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border text-sm">
          {deals.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <CrmLink href={crmHref("pipeline", { deal: d.id })} className="min-w-0 break-words font-medium">
                {d.title}
              </CrmLink>
              <span className="flex items-center gap-2">
                {d.value ? (
                  <span className="tabular-nums">
                    {d.value} {d.currency ?? ""}
                  </span>
                ) : null}
                <StatusBadge tone={d.stage === "WON" ? "good" : d.stage === "LOST" ? "muted" : "info"}>{DEAL_STAGE_LABEL[d.stage]}</StatusBadge>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No deals yet. Add one on the Pipeline tab.</p>
      )}
    </section>
  );
}

/** The customer's quotes, each a link to it on the Quotes tab. */
export function CustomerQuotes({ quotes }: { quotes: CustomerDto["quotes"] }) {
  return (
    <section aria-labelledby="customer-quotes-h" className="flex flex-col gap-2">
      <h3 id="customer-quotes-h" className="text-xs font-medium text-muted-foreground">
        Quotes
      </h3>
      {quotes.length ? (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border text-sm">
          {quotes.map((q) => (
            <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <CrmLink href={crmHref("quotes", { quote: q.id })} className="font-medium">
                {q.number}
              </CrmLink>
              <span className="flex items-center gap-2">
                <span className="tabular-nums">
                  {q.total} {q.currency}
                </span>
                <StatusBadge status={q.status}>{QUOTE_STATUS_LABEL[q.status as QuoteStatus] ?? q.status}</StatusBadge>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No quotes yet. A quote&rsquo;s Customer line links it here.</p>
      )}
    </section>
  );
}

/**
 * One customer (read by id: a linked customer may be past the list's loaded pages). Field edits save on the
 * `updatedAt` read (409 `crm.changed` offers a reload); contact details, notes, quotes and conversations below.
 */
export function CustomerPage({ sectionId, w, b, id, name, about, access, companies, onCompany, owners, onSaved, onOpen, onMerged, onErased, onCompanyErased }: {
  sectionId: string;
  w: string;
  b: string;
  id: string;
  /** The list row's name, for the heading while the customer loads. */
  name: string | null;
  /** The list row, for the line under the heading until then. */
  about: Pick<CustomerRow, "role" | "company"> | null;
  companies: CompanyDto[] | null;
  onCompany(c: CompanyDto): void;
  owners: readonly Owner[];
  onSaved(c: CustomerDto): void;
  onOpen(id: string): void;
  access: CrmAccess;
  /** `otherId` was merged into this customer and is gone. */
  onMerged(c: CustomerDto, otherId: string): void;
  onErased(): void;
  onCompanyErased(id: string): void;
}) {
  const { zones } = useBrandTimes(brandBase(w, b));
  const [merging, setMerging] = useState(false);
  const [customer, setCustomer] = useState<CustomerDto | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [draft, setDraft] = useState<FieldsDraft>(draftOf());
  const [dirty, setDirty] = useState(false);
  // Read in async answers (a closure's `dirty` may be old); `base`: the updatedAt the draft was taken from, sent on Save.
  const dirtyRef = useRef(false);
  const [base, setBase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; stale: boolean } | null>(null);

  /**
   * The server's customer. The form follows it when `force` (read, saved, merged) or when it has no unsaved edits;
   * edits stay otherwise, on the `base` they were made on, so a colleague's save in between is a 409 on Save.
   */
  const adopt = useCallback((c: CustomerDto, force: boolean) => {
    setCustomer(c);
    if (!force && dirtyRef.current) return;
    setDraft(draftOf(c));
    setBase(c.updatedAt);
    dirtyRef.current = false;
    setDirty(false);
  }, []);
  const load = useCallback(
    (fresh: boolean) => {
      setFailed(null);
      crmApi.customer(w, b, id).then(
        ({ customer: c }) => {
          adopt(c, fresh);
          if (fresh) setError(null);
        },
        (e: unknown) => setFailed(errorMessage(e, "Couldn't load this customer. Try again.")),
      );
    },
    [w, b, id, adopt],
  );
  useEffect(() => load(true), [load]);

  // A change elsewhere on the page (contact details): the customer as the server has it now.
  const changed = (c: CustomerDto, force = false) => {
    adopt(c, force);
    onSaved(c);
  };
  const save = async () => {
    if (!customer) return;
    setBusy(true);
    setError(null);
    try {
      const { customer: c } = await crmApi.updateCustomer(w, b, id, { ...fieldsBody(draft), updatedAt: base });
      changed(c, true);
    } catch (e) {
      setError({ message: errorMessage(e), stale: e instanceof ApiError && e.code === "crm.changed" });
    } finally {
      setBusy(false);
    }
  };

  const reveal = useReveal(!customer);
  let body: React.ReactNode;
  if (failed) body = <LoadFailed what="this customer" message={failed} onRetry={() => load(true)} />;
  else if (!customer) body = <LoadingArea label={DETAIL.customer.label}>{DETAIL.customer.bars}</LoadingArea>;
  else
    body = (
      <div className={cn("@container flex min-w-0 flex-col gap-5", reveal)}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <CustomerFieldInputs
            w={w}
            b={b}
            draft={draft}
            onEdit={(patch) => (setDraft((d) => ({ ...d, ...patch })), (dirtyRef.current = true), setDirty(true))}
            companies={companies}
            current={customer.company}
            onCompany={onCompany}
            owners={owners}
          />
          {error ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
              <span>{error.message}</span>
              {error.stale ? (
                <Button type="button" size="sm" variant="outline" onClick={() => load(true)}>
                  Reload the customer
                </Button>
              ) : null}
            </div>
          ) : null}
          <Button type="submit" className="self-start" disabled={busy || !dirty || !draft.displayName.trim()}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </form>
        <Identities w={w} b={b} customer={customer} onChange={changed} onOpen={onOpen} />
        <Notes w={w} b={b} customer={customer} owners={owners} onChanged={() => load(false)} />
        <CustomerQuotes quotes={customer.quotes} />
        <CustomerDeals deals={customer.deals} />
        <div className="flex flex-col gap-2">
          <CustomerConversations conversations={customer.conversations} zones={zones} />
          {access.inbox ? <LogConversation w={w} b={b} customerId={customer.id} onLogged={() => load(false)} /> : null}
        </div>
        {access.admin ? <CustomerData w={w} b={b} customer={customer} onErased={onErased} onCompanyErased={(companyId) => (onCompanyErased(companyId), load(true))} /> : null}
        {merging ? (
          <MergeDialog
            w={w}
            b={b}
            customer={customer}
            onClose={() => setMerging(false)}
            onStale={() => load(true)}
            onMerged={(c, otherId) => {
              setMerging(false);
              // The merge fills empty fields from the duplicate: the form shows them, so a Save keeps them.
              changed(c, true);
              onMerged(c, otherId);
            }}
          />
        ) : null}
      </div>
    );

  const known = customer ?? about;
  const meta = known ? [known.role, known.company?.name].filter(Boolean).join(" · ") : null;
  return (
    <PageSection
      id={sectionId}
      title={customer?.displayName ?? name ?? "Customer"}
      description={meta || undefined}
      actions={
        customer ? (
          <Button size="sm" variant="outline" onClick={() => setMerging(true)}>
            Merge a duplicate
          </Button>
        ) : failed ? undefined : DETAIL.customer.actions
      }
    >
      {body}
    </PageSection>
  );
}
