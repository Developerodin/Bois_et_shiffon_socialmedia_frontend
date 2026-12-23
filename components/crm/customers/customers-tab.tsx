"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Users } from "lucide-react";
import { CRM_LIMITS, type CompanyDto, type CustomerDto, type CustomerRow } from "@/shared";
import { crmApi, identityConflict, type ManualIdentity } from "@/components/crm/api";
import type { CrmAccess } from "@/components/crm/crm-link";
import { CUSTOMERS, CUSTOMERS_INTRO, DetailLoading } from "@/components/crm/crm-skeletons";
import { CompaniesView } from "@/components/crm/customers/companies";
import { CustomerFieldInputs, CustomerPage, draftOf, fieldsBody, type FieldsDraft } from "@/components/crm/customers/customer-page";
import { ClashNotice, type Clash } from "@/components/crm/customers/identities";
import { useOwners, type Owner } from "@/components/crm/customers/people";
import { searchResults, useCustomerSearch } from "@/components/crm/customers/search";
import { errorMessage } from "@/components/settings/api";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { useLoad } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ListCard, ListDetail, ListRow, useListSelection } from "@/components/ui/list-detail";
import { LoadFailed } from "@/components/ui/load-failed";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { focusSectionHeading, PageSection } from "@/components/ui/page-section";
import { useLoadOnScroll } from "@/components/workspace/use-load-on-scroll";
import { autoLoadOn } from "@/lib/ideas-filter";
import { brandBase } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";

const rowOf = (c: CustomerDto): CustomerRow => ({
  id: c.id,
  displayName: c.displayName,
  role: c.role,
  company: c.company,
  ownerId: c.ownerId,
  nextAction: c.nextAction,
  nextActionDue: c.nextActionDue,
  lastActivityAt: c.lastActivityAt,
});

/**
 * The Customers tab of /crm (crm.manage): the list (latest activity first, 50 a page, Load more), a search from 2
 * characters, a new customer, and one customer's page beside the list. `?customer=<id>` (a link from a quote) opens
 * that customer; `?company=<id>` opens that company on the Companies view. A switch shows the Companies view instead (companies.tsx), with New company in place of New customer;
 * the tab's state stays under it.
 */
export function CustomersTab({ w, b, access }: { w: string; b: string; access: CrmAccess }) {
  const { fmt } = useBrandTimes(brandBase(w, b));
  const [rows, setRows] = useState<CustomerRow[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState<"idle" | "busy" | "failed">("idle");
  const [typed, setTyped] = useState("");
  const search = useCustomerSearch(w, b, typed);
  const [creating, setCreating] = useState(false);
  const params = useSearchParams();
  const urlCustomer = params.get("customer");
  const urlCompany = params.get("company");
  // A ?company= link opens on that view from the first frame, so it has one skeleton.
  const [view, setView] = useState<"customers" | "companies">(urlCompany && !urlCustomer ? "companies" : "customers");
  const [creatingCompany, setCreatingCompany] = useState(false);
  const { selected, open, closed, ids } = useListSelection({ item: "customer", list: "customers-list", emptyHeadingId: "customers-empty-h" });

  const companiesFetch = useCallback(() => crmApi.companies(w, b).then((r) => r.companies), [w, b]);
  const { state: companiesLoad, reload: reloadCompanies } = useLoad(companiesFetch);
  const [added, setAdded] = useState<CompanyDto[]>([]);
  // Erased here: hidden at once, before the list read afresh comes back without them.
  const [erased, setErased] = useState<string[]>([]);
  const loadedCompanies = companiesLoad.kind === "ready" ? companiesLoad.data : null;
  const companies = loadedCompanies
    ? [...added.filter((c) => !loadedCompanies.some((x) => x.id === c.id)), ...loadedCompanies].filter((c) => !erased.includes(c.id)).sort((x, y) => x.name.localeCompare(y.name))
    : null;
  const owners = useOwners(w, b);

  const load = () => {
    setFailed(false);
    crmApi.customers(w, b).then(
      (r) => (setRows(r.customers), setNext(r.nextCursor)),
      () => setFailed(true),
    );
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once; the tab remounts on a brand switch
  useEffect(load, []);
  // Nothing loads by itself while one is open, and a page then on its way is dropped (asked for again later): on a phone
  // it sits below the list, and new rows would push it off the screen.
  const itemOpen = useRef(false);
  itemOpen.current = !!selected || creating;
  const loadMore = async (byItself = false) => {
    if (!next) return;
    setMore("busy");
    try {
      const r = await crmApi.customers(w, b, next);
      if (byItself && itemOpen.current) return setMore("idle");
      setRows((list) => [...(list ?? []), ...r.customers.filter((c) => !(list ?? []).some((x) => x.id === c.id))]);
      setNext(r.nextCursor);
      setMore("idle");
    } catch {
      setMore("failed");
    }
  };
  const loadRef = useLoadOnScroll(!selected && !creating && rows !== null && autoLoadOn({ hasMore: !!next, more, loaded: rows.length }), () => loadMore(true));
  /** A saved customer moves to the top: its activity is the newest. */
  const put = (c: CustomerDto) => setRows((list) => [rowOf(c), ...(list ?? []).filter((x) => x.id !== c.id)]);
  /** A company erased (here or from a customer's page): gone from the list at once, and from the customer rows (they stay, without it). */
  const eraseCompanyLocally = (id: string) => {
    setErased((l) => [...l, id]);
    setAdded((l) => l.filter((c) => c.id !== id));
    reloadCompanies();
    setRows((list) => list && list.map((x) => (x.company?.id === id ? { ...x, company: null } : x)));
  };
  const show = (id: string) => (setCreating(false), setView("customers"), open(id, "always"));

  // A link from another tab (?customer=<id>): open it once per link, then the list's own clicks decide.
  const handled = useRef<string | null>(null);
  // After the list is in: the customer's heading has to be on the page to take focus.
  const listed = rows !== null || failed;
  // A layout effect: no frame with the empty pane between the customer's skeleton here and its own.
  useLayoutEffect(() => {
    if (!urlCustomer || !listed || handled.current === urlCustomer) return;
    handled.current = urlCustomer;
    setCreating(false);
    setView("customers");
    open(urlCustomer, "always");
  }, [urlCustomer, listed, open]);
  // ?company=<id>: the Companies view, once per link; CompaniesView opens the company when it's in the list, then
  // `pendingCompany` clears, so switching to Customers and back doesn't open it again. With ?customer= too, the
  // customer wins (the more specific link) and ?company= is ignored.
  const handledCompany = useRef<string | null>(null);
  const [pendingCompany, setPendingCompany] = useState(view === "companies" ? urlCompany : null);
  const clearPendingCompany = useCallback(() => setPendingCompany(null), []);
  useEffect(() => {
    if (!urlCompany || urlCustomer || handledCompany.current === urlCompany) return;
    handledCompany.current = urlCompany;
    setCreating(false);
    setCreatingCompany(false);
    setView("companies");
    setPendingCompany(urlCompany);
  }, [urlCompany, urlCustomer]);

  const results = searchResults(search);
  const searching = results !== null;
  const shown = results ?? rows;
  const current = shown?.find((c) => c.id === selected) ?? rows?.find((c) => c.id === selected) ?? null;

  const newCustomer = (
    <Button disabled={creating} onClick={() => setCreating(true)}>
      <Plus aria-hidden="true" />
      New customer
    </Button>
  );
  const newCompany = (
    <Button disabled={creatingCompany} onClick={() => setCreatingCompany(true)}>
      <Plus aria-hidden="true" />
      New company
    </Button>
  );
  const searchBox = (
    <div className="flex flex-col gap-1.5">
      <Input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search by name, email or phone" aria-label="Search customers" aria-describedby="customers-search-hint" maxLength={100} />
      <p id="customers-search-hint" className="text-xs text-muted-foreground" role="status">
        {typed.trim().length > 0 && typed.trim().length < CRM_LIMITS.searchMin
          ? `Type at least ${CRM_LIMITS.searchMin} characters.`
          : search.kind === "loading"
            ? "Searching…"
            : search.kind === "ready"
              ? `${search.customers.length} ${search.customers.length === 1 ? "match" : "matches"}${search.customers.length >= CRM_LIMITS.searchResults ? " (the first 20)" : ""}`
              : null}
      </p>
      {search.kind === "error" ? (
        <p className="text-sm text-destructive" role="alert">
          {search.message}
        </p>
      ) : null}
    </div>
  );

  const viewSwitch = (
    <SegmentedRadios
      label="Show customers or companies"
      name="crm-customers-view"
      size="sm"
      value={view}
      // Companies read afresh: customer counts change with every customer saved, merged or erased here.
      onChange={(v) => (setView(v), setCreatingCompany(false), v === "companies" && reloadCompanies())}
      options={[{ value: "customers", label: "Customers" }, { value: "companies", label: "Companies" }]}
    />
  );

  let body: React.ReactNode;
  if (view === "companies")
    body = (
      <CompaniesView
        w={w}
        b={b}
        companies={companies}
        failed={companiesLoad.kind === "error" || companiesLoad.kind === "forbidden"}
        onRetry={reloadCompanies}
        owners={owners}
        admin={access.admin}
        creating={creatingCompany}
        linked={pendingCompany}
        onLinked={clearPendingCompany}
        onCancelCreate={() => setCreatingCompany(false)}
        onCreated={(c) => {
          setAdded((l) => [c, ...l]);
          setCreatingCompany(false);
        }}
        onErased={eraseCompanyLocally}
        onSaved={(c) => {
          reloadCompanies();
          // A renamed company reads right on the customer rows without reading them again.
          setRows((list) => list && list.map((x) => (x.company?.id === c.id ? { ...x, company: { id: c.id, name: c.name } } : x)));
        }}
        onOpenCustomer={show}
      />
    );
  else if (failed)
    body = <LoadFailed what="the customers" onRetry={load} />;
  else if (rows && !rows.length && !creating)
    body = (
      <EmptyState
        icon={Users}
        title="No customers yet"
        headingId={ids.emptyHeading}
        description="A customer record keeps a person's contact details, the team's notes and their quotes together. Add one with New customer above, or save a quote's contact as a customer from the Quotes tab."
      />
    );
  else
    body = (
      <ListDetail
        list={
          <ListCard id={ids.list} title={searching ? "Search results" : CUSTOMERS.list.title} description={searching ? undefined : CUSTOMERS.list.description} top={rows ? searchBox : CUSTOMERS.list.top} loading={rows ? undefined : CUSTOMERS.list.loading}>
            {(shown ?? []).map((c) => (
              <ListRow key={c.id} selected={!creating && c.id === selected} onSelect={() => (setCreating(false), open(c.id))} className="flex-col gap-1">
                <span className="w-full truncate font-medium">{c.displayName}</span>
                <span className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate">{[c.role, c.company?.name].filter(Boolean).join(" · ") || "No company"}</span>
                  <time dateTime={c.lastActivityAt} className="shrink-0">{fmt(c.lastActivityAt, "date")}</time>
                </span>
                {c.nextAction ? (
                  <span className="w-full truncate text-xs">
                    Next: {c.nextAction}
                    {c.nextActionDue ? <span className="text-muted-foreground"> · due {c.nextActionDue}</span> : null}
                  </span>
                ) : null}
              </ListRow>
            ))}
            {search.kind === "ready" && !search.customers.length ? <li className="px-5 py-3 text-sm text-muted-foreground">No customer matches that.</li> : null}
            {search.kind === "idle" && next ? (
              <li ref={loadRef} className="px-5 pt-2">
                <Button size="sm" variant="outline" disabled={more === "busy"} onClick={() => void loadMore()}>
                  {more === "busy" ? "Loading…" : "Load more"}
                </Button>
                {more === "failed" ? (
                  <span className="ml-2 text-sm text-destructive" role="alert">
                    Couldn&rsquo;t load more. Try again.
                  </span>
                ) : null}
              </li>
            ) : null}
          </ListCard>
        }
        detail={
          !rows ? (
            urlCustomer ? <DetailLoading kind="customer" /> : null
          ) : creating ? (
            <NewCustomer
              w={w}
              b={b}
              companies={companies}
              onCompany={(c) => setAdded((l) => [c, ...l])}
              owners={owners}
              onCancel={() => setCreating(false)}
              onCreated={(c) => (put(c), show(c.id))}
              onOpen={show}
            />
          ) : selected ? (
            <CustomerPage
              key={selected}
              sectionId={ids.item}
              w={w}
              b={b}
              id={selected}
              name={current?.displayName ?? null}
              about={current}
              companies={companies}
              onCompany={(c) => setAdded((l) => [c, ...l])}
              owners={owners}
              onSaved={put}
              onOpen={show}
              access={access}
              onMerged={(_c, otherId) => setRows((list) => (list ?? []).filter((x) => x.id !== otherId))}
              onErased={() => {
                setRows((list) => (list ?? []).filter((x) => x.id !== selected));
                closed();
              }}
              onCompanyErased={eraseCompanyLocally}
            />
          ) : null
        }
        placeholder={<EmptyState variant="card" {...CUSTOMERS.placeholder} />}
      />
    );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-muted-foreground">{CUSTOMERS_INTRO}</p>
        {view === "customers" ? newCustomer : newCompany}
      </div>
      {viewSwitch}
      {body}
    </>
  );
}

/** A new customer: the fields, plus an email and a phone (each optional). A detail already on a customer is 409. */
function NewCustomer({ w, b, companies, onCompany, owners, onCancel, onCreated, onOpen }: {
  w: string;
  b: string;
  companies: CompanyDto[] | null;
  onCompany(c: CompanyDto): void;
  owners: readonly Owner[];
  onCancel(): void;
  onCreated(c: CustomerDto): void;
  onOpen(id: string): void;
}) {
  const [draft, setDraft] = useState<FieldsDraft>(draftOf());
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clash, setClash] = useState<Clash | null>(null);
  // The New customer button stays, but the form is where the work is now (below the list when stacked).
  useEffect(() => focusSectionHeading("customer-new"), []);

  const create = async () => {
    setBusy(true);
    setError(null);
    setClash(null);
    const identities: ManualIdentity[] = [];
    if (email.trim()) identities.push({ kind: "EMAIL", value: email.trim() });
    if (phone.trim()) identities.push({ kind: "PHONE", value: phone.trim() });
    try {
      const { customer } = await crmApi.createCustomer(w, b, { ...fieldsBody(draft), identities });
      onCreated(customer);
    } catch (e) {
      const c = identityConflict(e);
      if (c) setClash(c);
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageSection id="customer-new" title="New customer">
      <form
        className="@container flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <CustomerFieldInputs w={w} b={b} draft={draft} onEdit={(patch) => setDraft((d) => ({ ...d, ...patch }))} companies={companies} onCompany={onCompany} owners={owners} />
        <div className="grid gap-4 @lg:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground">Email (optional)</span>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={CRM_LIMITS.identity} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground">Phone (optional)</span>
            <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={CRM_LIMITS.identity} />
          </label>
        </div>
        {clash ? <ClashNotice clash={clash} onOpen={onOpen} /> : null}
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || !draft.displayName.trim()}>
            {busy ? "Adding…" : "Add customer"}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        </div>
      </form>
    </PageSection>
  );
}
