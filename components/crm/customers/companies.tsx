"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { CRM_LIMITS, type CompanyDto, type CustomerRow } from "@/shared";
import { crmApi } from "@/components/crm/api";
import { BoxRows, COMPANIES, DETAIL, DetailLoading } from "@/components/crm/crm-skeletons";
import { ERASE_COMPANY } from "@/components/crm/customers/customer-admin";
import { OwnerSelect } from "@/components/crm/customers/owner-select";
import { ownerName, type Owner } from "@/components/crm/customers/people";
import { ApiError, errorMessage } from "@/components/settings/api";
import { ConfirmDialog } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ListCard, ListDetail, ListRow, useListSelection } from "@/components/ui/list-detail";
import { LoadFailed } from "@/components/ui/load-failed";
import { focusSectionHeading, PageSection } from "@/components/ui/page-section";
import { LoadingArea, useReveal } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** A company's editable fields as typed (empty means none). */
export type CompanyDraft = { name: string; website: string; ownerId: string };
export const companyDraft = (c: CompanyDto): CompanyDraft => ({ name: c.name, website: c.website ?? "", ownerId: c.ownerId ?? "" });
/** The draft as sent: trimmed, and an empty website or owner as null (cleared). */
export const companyBody = (d: CompanyDraft) => ({ name: d.name.trim(), website: d.website.trim() || null, ownerId: d.ownerId || null });
/** The server takes only an http(s) address; say so before Save. */
export function websiteProblem(website: string): string | null {
  const v = website.trim();
  if (!v) return null;
  try {
    if (["http:", "https:"].includes(new URL(v).protocol)) return null;
  } catch {
    // not a URL at all
  }
  return "A website starts with http:// or https://";
}
export const customersLabel = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "customer" : "customers"}`;
/**
 * The company a `?company=<id>` link opens: only one in the loaded list, so an unknown or another business's id leaves
 * the list showing instead of a failed read. ponytail: the list holds the first 500 by name (listCompanies); a link to a
 * later one shows the list too.
 */
export const linkedCompany = (companies: readonly CompanyDto[] | null, id: string | null) => (id && companies?.some((c) => c.id === id) ? id : null);

/**
 * The Companies view of the Customers tab (crm.manage): the business's companies by name, each with its customer
 * count, and one company beside the list. `companies` null: still loading (`failed`: the read failed). `creating`: the
 * New company form (the tab's button) instead of the open company. `linked`: a `?company=<id>` to open once the list is
 * in, then `onLinked` (the tab clears it, so coming back to this view doesn't open it again).
 * `admin` (members.manage with crm.manage): Erase on a company.
 */
export function CompaniesView({ w, b, companies, failed, onRetry, owners, admin, creating, linked, onLinked, onCancelCreate, onCreated, onSaved, onErased, onOpenCustomer }: {
  w: string;
  b: string;
  companies: CompanyDto[] | null;
  failed: boolean;
  onRetry(): void;
  owners: readonly Owner[];
  admin: boolean;
  creating: boolean;
  linked: string | null;
  onLinked(): void;
  onCancelCreate(): void;
  onCreated(c: CompanyDto): void;
  onSaved(c: CompanyDto): void;
  onErased(id: string): void;
  onOpenCustomer(id: string): void;
}) {
  const { selected, open, closed, ids } = useListSelection({ item: "company", list: "companies-list", emptyHeadingId: "companies-empty-h" });
  const current = companies?.find((c) => c.id === selected) ?? null;

  // A link from elsewhere (?company=<id>), after the list is in; an unknown id leaves the list. A layout effect: no
  // frame with the empty pane between the two skeletons.
  useLayoutEffect(() => {
    if (!linked || !companies) return;
    const id = linkedCompany(companies, linked);
    if (id) open(id, "always");
    onLinked();
  }, [linked, companies, open, onLinked]);

  if (failed) return <LoadFailed what="the companies" onRetry={onRetry} />;
  if (companies && !companies.length && !creating)
    return (
      <EmptyState
        icon={Building2}
        title="No companies yet"
        headingId={ids.emptyHeading}
        description="A company groups the customers who buy together, such as a design studio or a trade buyer. Add one with New company above, or from a customer's Company field."
      />
    );
  return (
    <ListDetail
      list={
        <ListCard {...COMPANIES.list} id={ids.list} loading={companies ? undefined : COMPANIES.list.loading}>
          {companies?.map((c) => (
            <ListRow key={c.id} selected={!creating && c.id === selected} onSelect={() => (onCancelCreate(), open(c.id))} className="flex-col gap-1">
              <span className="w-full truncate font-medium">{c.name}</span>
              <span className="w-full truncate text-xs text-muted-foreground">{[customersLabel(c.customers), ownerName(owners, c.ownerId)].filter(Boolean).join(" · ")}</span>
            </ListRow>
          ))}
        </ListCard>
      }
      detail={
        !companies ? (
          linked ? <DetailLoading kind="company" /> : null
        ) : creating ? (
          <NewCompany w={w} b={b} owners={owners} onCancel={onCancelCreate} onCreated={(c) => (onCreated(c), open(c.id, "always"))} />
        ) : selected ? (
          <CompanyPage
            key={selected}
            sectionId={ids.item}
            w={w}
            b={b}
            id={selected}
            name={current?.name ?? null}
            owners={owners}
            admin={admin}
            onSaved={onSaved}
            onErased={() => {
              onErased(selected);
              closed();
            }}
            onOpenCustomer={onOpenCustomer}
          />
        ) : null
      }
      placeholder={<EmptyState variant="card" {...COMPANIES.placeholder} />}
    />
  );
}

/** A new company: name, website and owner, as on a company's page. */
function NewCompany({ w, b, owners, onCancel, onCreated }: { w: string; b: string; owners: readonly Owner[]; onCancel(): void; onCreated(c: CompanyDto): void }) {
  const [draft, setDraft] = useState<CompanyDraft>({ name: "", website: "", ownerId: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The New company button stays, but the form is where the work is now (below the list when stacked).
  useEffect(() => focusSectionHeading("company-new"), []);

  const problem = websiteProblem(draft.website);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { company } = await crmApi.createCompany(w, b, companyBody(draft));
      onCreated(company);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageSection id="company-new" title="New company">
      <form
        className="@container flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem && draft.name.trim()) void create();
        }}
      >
        <CompanyInputs draft={draft} onEdit={(p) => setDraft((d) => ({ ...d, ...p }))} owners={owners} problem={problem} idPrefix="company-new" />
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || !!problem || !draft.name.trim()}>
            {busy ? "Adding…" : "Add company"}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        </div>
      </form>
    </PageSection>
  );
}

/** A company's name, website and owner fields, with the website's problem under them. */
function CompanyInputs({ draft, onEdit, owners, problem, idPrefix }: { draft: CompanyDraft; onEdit(p: Partial<CompanyDraft>): void; owners: readonly Owner[]; problem: string | null; idPrefix: string }) {
  const problemId = `${idPrefix}-website-problem`;
  return (
    <>
      <div className="grid gap-4 @lg:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">Name</span>
          <Input value={draft.name} onChange={(e) => onEdit({ name: e.target.value })} maxLength={CRM_LIMITS.name} required />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">Website (optional)</span>
          <Input
            type="url"
            value={draft.website}
            onChange={(e) => onEdit({ website: e.target.value })}
            maxLength={CRM_LIMITS.website}
            placeholder="https://"
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? problemId : undefined}
          />
        </label>
        <OwnerSelect value={draft.ownerId} onChange={(ownerId) => onEdit({ ownerId })} owners={owners} />
      </div>
      {problem ? (
        <p id={problemId} className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
    </>
  );
}

/**
 * One company (read by id): its fields, saved on the `updatedAt` read (409 `crm.changed` offers a reload), its
 * customers, and for owners and admins Erase (the server checks the same).
 */
function CompanyPage({ sectionId, w, b, id, name, owners, admin, onSaved, onErased, onOpenCustomer }: {
  sectionId: string;
  w: string;
  b: string;
  id: string;
  /** The list row's name, for the heading while the company loads. */
  name: string | null;
  owners: readonly Owner[];
  admin: boolean;
  onSaved(c: CompanyDto): void;
  onErased(): void;
  onOpenCustomer(id: string): void;
}) {
  const [company, setCompany] = useState<CompanyDto | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [draft, setDraft] = useState<CompanyDraft>({ name: "", website: "", ownerId: "" });
  const [dirty, setDirty] = useState(false);
  // `base`: the updatedAt the draft was taken from, sent on Save, so a colleague's save in between is a 409.
  const [base, setBase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; stale: boolean } | null>(null);

  const adopt = (c: CompanyDto) => {
    setCompany(c);
    setDraft(companyDraft(c));
    setBase(c.updatedAt);
    setDirty(false);
  };
  const load = useCallback(() => {
    setFailed(null);
    setError(null);
    crmApi.company(w, b, id).then(
      (r) => adopt(r.company),
      (e: unknown) => setFailed(errorMessage(e, "Couldn't load this company. Try again.")),
    );
  }, [w, b, id]);
  useEffect(load, [load]);

  const reveal = useReveal(!company);
  const problem = websiteProblem(draft.website);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { company: c } = await crmApi.updateCompany(w, b, id, { ...companyBody(draft), updatedAt: base });
      adopt(c);
      onSaved(c);
    } catch (e) {
      setError({ message: errorMessage(e), stale: e instanceof ApiError && e.code === "crm.changed" });
    } finally {
      setBusy(false);
    }
  };
  const edit = (p: Partial<CompanyDraft>) => (setDraft((d) => ({ ...d, ...p })), setDirty(true));

  let body: React.ReactNode;
  if (failed) body = <LoadFailed what="this company" message={failed} onRetry={load} />;
  else if (!company) body = <LoadingArea label={DETAIL.company.label}>{DETAIL.company.bars}</LoadingArea>;
  else
    body = (
      <div className={cn("@container flex min-w-0 flex-col gap-5", reveal)}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!problem && draft.name.trim()) void save();
          }}
        >
          <CompanyInputs draft={draft} onEdit={edit} owners={owners} problem={problem} idPrefix="company" />
          {error ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
              <span>{error.message}</span>
              {error.stale ? (
                <Button type="button" size="sm" variant="outline" onClick={load}>
                  Reload the company
                </Button>
              ) : null}
            </div>
          ) : null}
          <Button type="submit" className="self-start" disabled={busy || !dirty || !!problem || !draft.name.trim()}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </form>
        <CompanyCustomers w={w} b={b} companyId={id} onOpen={onOpenCustomer} />
        <CompanyErase w={w} b={b} company={company} admin={admin} onErased={onErased} />
      </div>
    );

  return (
    <PageSection id={sectionId} title={company?.name ?? name ?? "Company"} description={company ? customersLabel(company.customers) : failed ? undefined : DETAIL.company.description}>
      {body}
    </PageSection>
  );
}

/**
 * Erase the company, for workspace owners and admins holding crm.manage (`admin`; nothing for anyone else). The
 * server checks the same; the confirm says what happens to its customers and deals.
 */
export function CompanyErase({ w, b, company, admin, onErased }: { w: string; b: string; company: Pick<CompanyDto, "id" | "name">; admin: boolean; onErased(): void }) {
  const [erasing, setErasing] = useState(false);
  if (!admin) return null;
  return (
    <section aria-labelledby="company-data-h" className="flex flex-col gap-2 rounded-xl border border-border p-3 text-sm">
      <h3 id="company-data-h" className="text-xs font-medium text-muted-foreground">
        Its data (owners and admins)
      </h3>
      <Button size="sm" variant="outline" className="self-start text-destructive" onClick={() => setErasing(true)}>
        Erase this company
      </Button>
      <ConfirmDialog
        open={erasing}
        onOpenChange={setErasing}
        title={`Erase the company ${company.name}?`}
        description={ERASE_COMPANY}
        confirmLabel="Erase the company"
        onConfirm={async () => {
          await crmApi.eraseCompany(w, b, company.id);
          onErased();
        }}
      />
    </section>
  );
}

/** The company's customers, latest activity first (50 a page, Load more); each opens on the Customers view. */
function CompanyCustomers({ w, b, companyId, onOpen }: { w: string; b: string; companyId: string; onOpen(id: string): void }) {
  const [rows, setRows] = useState<CustomerRow[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState<"idle" | "busy" | "failed">("idle");

  const load = useCallback(() => {
    setFailed(false);
    crmApi.companyCustomers(w, b, companyId).then(
      (r) => (setRows(r.customers), setNext(r.nextCursor)),
      () => setFailed(true),
    );
  }, [w, b, companyId]);
  useEffect(load, [load]);
  const loadMore = async () => {
    if (!next) return;
    setMore("busy");
    try {
      const r = await crmApi.companyCustomers(w, b, companyId, next);
      setRows((list) => [...(list ?? []), ...r.customers.filter((c) => !(list ?? []).some((x) => x.id === c.id))]);
      setNext(r.nextCursor);
      setMore("idle");
    } catch {
      setMore("failed");
    }
  };

  const reveal = useReveal(!rows);
  let body: React.ReactNode;
  if (failed) body = <LoadFailed what="the company's customers" onRetry={load} />;
  else if (!rows) body = <LoadingArea label="Loading the company's customers"><BoxRows rows={3} plain /></LoadingArea>;
  else if (!rows.length) body = <p className="text-sm text-muted-foreground">No customers yet. Pick this company in a customer&rsquo;s Company field.</p>;
  else
    body = (
      <>
        <ul className={cn("flex flex-col divide-y divide-border rounded-xl border border-border text-sm", reveal)}>
          {rows.map((c) => (
            <li key={c.id}>
              <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted pointer-coarse:py-3" onClick={() => onOpen(c.id)}>
                <span className="min-w-0 truncate font-medium">{c.displayName}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{c.role ?? ""}</span>
              </button>
            </li>
          ))}
        </ul>
        {next ? (
          <div>
            <Button size="sm" variant="outline" disabled={more === "busy"} onClick={() => void loadMore()}>
              {more === "busy" ? "Loading…" : "Load more"}
            </Button>
            {more === "failed" ? (
              <span className="ml-2 text-sm text-destructive" role="alert">
                Couldn&rsquo;t load more. Try again.
              </span>
            ) : null}
          </div>
        ) : null}
      </>
    );
  return (
    <section aria-labelledby="company-customers-h" className="flex flex-col gap-2">
      <h3 id="company-customers-h" className="text-xs font-medium text-muted-foreground">
        Customers
      </h3>
      {body}
    </section>
  );
}
