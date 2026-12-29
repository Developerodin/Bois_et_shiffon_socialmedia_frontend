"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Package, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { one, productsApi, stockLabel, thumbUrl, type CatalogSync, type FullProduct, type PageQuery, type Product } from "@/components/products/api";
import { FixProblem } from "@/components/data/fix-problem";
import { CampaignsSection } from "@/components/products/campaigns";
import { CATALOGUE, CatalogueHead, CatalogueRows, CatalogueSkeleton, SyncBars } from "@/components/products/products-skeletons";
import { ImportDialog } from "@/components/products/import-dialog";
import { ProductCell, ProductTable } from "@/components/products/product-table";
import { SimilarButton } from "@/components/products/similar";
import { useProductTable } from "@/components/products/use-product-table";
import { guardedNavigate, useUnsavedGuard } from "@/components/context/unsaved";
import { ApiError, errorMessage } from "@/components/settings/api";
import { ConfirmDialog, LoadError, selectClass, useLoad } from "@/components/settings/shared";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { useReveal } from "@/components/ui/skeleton";
import { brandApi } from "@/lib/data-api";
import { knownProblem } from "@/lib/known-problem";
import { pollDelay } from "@/lib/sync-poll";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { personOwned, SYNC_PROVIDER } from "@/shared";

const SOURCE_LINE = {
  SHOPIFY: "From your Shopify store",
  WEBSITE: "From your website's product feed",
  SITE: "From your website's product pages",
} as const;
/**
 * The line above the catalogue about the last sync: the site reader's progress (not a failure), the 5,000-page cap,
 * or the server's message for a failed or refused sync. Null when there's nothing to say.
 */
export function syncBanner(sync: CatalogSync | null): { text: string; tone: "info" | "warning" } | null {
  if (!sync) return null;
  // A feed that missed one day isn't a failure yet: it's checked again tomorrow before reading pages instead.
  if (sync.error) return { text: sync.error, tone: sync.reason === "feed-missing" ? "info" : "warning" };
  if (sync.source !== "SITE" || !sync.pages) return null;
  const { read, total, capped } = sync.pages;
  const cap = capped ? `Your sitemap lists more than ${count(total)} product pages, so we read the newest ${count(total)}.` : "";
  if (sync.reason === "reading") return { text: `Reading your website's product pages: ${count(read)} of ${count(total)} so far. More each day. ${cap}`.trim(), tone: "info" };
  return cap ? { text: cap, tone: "info" } : null;
}

/** Sync now's own limit (the server allows 6 an hour per person and business) said plainly; other errors as sent. */
export function syncNowError(err: unknown) {
  return err instanceof ApiError && err.status === 429
    ? "Sync now can run 6 times an hour. The daily sync still runs; try again later."
    : errorMessage(err);
}

/** How a person-owned row came in, under its name. */
const OWNED_LINE: Partial<Record<Product["source"], string>> = { MANUAL: "Added by hand", IMPORT: "Imported" };

/** A product's price in its currency ("—" when unknown). Also the workflow picker's and reviews'. */
export function price(p: Pick<Product, "price" | "currency">) {
  if (p.price === null) return "—";
  if (!p.currency) return p.price;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: p.currency }).format(Number(p.price));
  } catch {
    return `${p.price} ${p.currency}`;
  }
}

/**
 * `canVouch` (rules.approve): may set stock, prices and product facts; the server refuses them otherwise.
 * `canManageCommercial` (commercial.manage): may set campaigns, offers and priorities.
 * `canManage` (integrations.manage): is told how to fix a failed sync; others, who to ask.
 */
type Props = { workspaceId: string; brandId: string; canEdit: boolean; canVouch: boolean; canManageCommercial: boolean; canManage: boolean };
const count = (n: number) => n.toLocaleString();

export function ProductsBoard({ workspaceId, brandId, canEdit, canVouch, canManageCommercial, canManage }: Props) {
  const { fmt } = useBrandTimes(brandApi(workspaceId, brandId));
  const fetcher = useCallback(() => productsApi.status(workspaceId, brandId), [workspaceId, brandId]);
  const { state, reload } = useLoad(fetcher);
  const [editing, setEditing] = useState<FullProduct | "new" | null>(null);
  const [removing, setRemoving] = useState<Product | null>(null);
  const [importing, setImporting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  // The status the last poll returned (fresher than the board's own until it's read again), and whether polling gave up.
  const [live, setLive] = useState<CatalogSync | null>(null);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The table pages on the server (?page=); the status above has the count of the whole catalogue.
  const table = useProductTable(`${workspaceId}|${brandId}`, useCallback((at: PageQuery) => productsApi.page(workspaceId, brandId, at), [workspaceId, brandId]));
  const { shown } = table;

  const { reload: reloadTable } = table;
  const reloadAll = useCallback(() => {
    reload();
    reloadTable();
  }, [reload, reloadTable]);

  const data = state.kind === "ready" ? state.data : null;
  // The later of the two: a sync that just ended shows before the status has been read again.
  const listed = data?.catalogSync ?? null;
  const lastSync = live && (!listed || live.at >= listed.at) ? live : listed;
  // The site reader's chain is reading pages: the banner says how far; the button doesn't claim a sync.
  const readingPages = lastSync?.source === "SITE" && lastSync.reason === "reading";

  // A sync (or the site reader's daily chain) already going when the page opens is followed too.
  useEffect(() => {
    if (data?.running) setSyncing(true);
  }, [data?.running]);

  // While a sync is queued or running, poll the light status (pollDelay), showing each answer's progress; read
  // everything again once it's done. Past the poll limit the last known progress stays, with Refresh.
  useEffect(() => {
    if (!syncing) return;
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const delay = pollDelay(started, Date.now());
      if (delay === null) {
        setSyncing(false);
        setStale(true);
      } else timer = setTimeout(tick, delay);
    };
    const tick = async () => {
      const status = await productsApi.status(workspaceId, brandId).catch(() => null);
      if (status?.catalogSync) setLive(status.catalogSync);
      if (status && !status.running) {
        setSyncing(false);
        reloadAll();
        return;
      }
      next();
    };
    next();
    return () => clearTimeout(timer);
  }, [syncing, workspaceId, brandId, reloadAll]);
  const banner = syncBanner(lastSync);
  // Not announced: the minutes passing would have a screen reader read the whole box again.
  const when = lastSync ? <span aria-live="off" className="text-muted-foreground">({timeAgo(lastSync.at)})</span> : null;
  const board = useRef<HTMLDivElement>(null);
  // A failure whose cause is known stays on the page while the sync waits to be tried again (up to about 7 minutes).
  const cause = lastSync?.error && knownProblem(lastSync.cause) ? lastSync.cause : undefined;
  const refresh = () => {
    setStale(false);
    reloadAll();
    setSyncing(true);
  };

  async function syncNow() {
    setError(null);
    try {
      await productsApi.sync(workspaceId, brandId);
      setStale(false);
      setSyncing(true);
    } catch (err) {
      setError(syncNowError(err));
    }
  }

  // The list leaves descriptions out; editing reads the whole product first. Stable, so memoized rows don't re-render.
  const loadFull = useCallback(
    async (p: Product) => (await productsApi.get(workspaceId, brandId, p.id)).product,
    [workspaceId, brandId],
  );

  // The catalogue's size: the status says it, else (an older server) the table's page while nothing filters it.
  const inTable = table.filtered ? undefined : shown?.pagination.total;
  const all = data?.total ?? inTable;
  // An empty page kept from before the first products came says nothing once reading it again failed.
  const empty = all === 0 || (inTable === 0 && !table.failed);
  // Campaigns pick products, so they show only once there are some.
  const campaignsShow = state.kind === "loading" || (data && all === undefined && !table.data && !table.failed) ? "loading" : data && !empty ? "shown" : "hidden";
  // Empty and error states are boxes of their own, so only the skeleton and the table go in the card.
  const inCard = state.kind === "loading" || (state.kind === "ready" && !empty);
  // The status and the table's page are two reads: each shows in its own place as it comes.
  const revealTools = useReveal(!data);
  let body: React.ReactNode;
  if (state.kind === "loading") body = <CatalogueSkeleton />;
  else if (state.kind === "forbidden")
    body = <EmptyState icon={Package} title="You can't see this business's products" description="Your role doesn't include access to this business." />;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else if (empty)
    body = (
      <EmptyState
        icon={Package}
        title="No products yet"
        description="Products come from your Shopify store when it's connected (Connections), else from your website's public product feed, which Shopify stores publish. Each sync runs daily. You can also add products by hand."
      />
    );
  else
    body = (
      <ProductTable
        table={table}
        all={all}
        searchHint="Search by name or SKU"
        toolsClass={revealTools}
        head={(busy) => <CatalogueHead busy={busy} />}
        loading={<CatalogueRows />}
        row={(p) => <ProductRow key={p.id} p={p} href={one(workspaceId, brandId, p.id)} canEdit={canEdit} load={loadFull} onLoaded={setEditing} onRemove={setRemoving} />}
      />
    );

  return (
    <div ref={board} tabIndex={-1} className="flex w-full flex-col gap-5 focus:outline-none">
      <PageHeader
        title="Products"
        actions={
          <>
            {state.kind === "loading" ? <SyncBars canEdit={canEdit} /> : null}
            {data?.source && lastSync && !lastSync.error && !syncing ? (
              <span className="self-center text-sm text-muted-foreground">Synced {timeAgo(lastSync.at)}</span>
            ) : null}
            {canEdit ? (
            <>
              {data?.source ? (
                <Button variant="outline" onClick={syncNow} disabled={syncing}>
                  <RefreshCw aria-hidden="true" />
                  {syncing ? (readingPages ? "Reading pages…" : "Syncing…") : "Sync now"}
                </Button>
              ) : null}
              <Button variant="outline" onClick={() => setImporting(true)}>Import file</Button>
              <Button onClick={() => setEditing("new")}>Add product</Button>
            </>
            ) : null}
          </>
        }
      >
        {data ? (
          <>
            {data.source ? SOURCE_LINE[data.source] : "No synced source"}
          </>
        ) : null}
      </PageHeader>
      {banner && lastSync && (!syncing || cause || banner.tone === "info") ? (
        <div
          role="status"
          className={cn(
            "rounded-xl border px-4 py-3 text-sm",
            banner.tone === "warning" ? "border-warning/40 bg-warning/10" : "border-border bg-muted/40",
          )}
        >
          {cause ? (
            <FixProblem
              cause={cause}
              provider={SYNC_PROVIDER.SHOPIFY_ORDERS}
              canManage={canManage}
              asOf={fmt(lastSync.at, "clock")}
              syncing={syncing}
              onSync={canEdit && data?.source ? () => void syncNow() : undefined}
              onGone={() => board.current?.focus()}
            >
              {" "}{when}
            </FixProblem>
          ) : (
            <>{banner.text} {when}</>
          )}
        </div>
      ) : null}
      {stale ? (
        <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          This page stopped checking for progress; reading carries on in the background.
          <Button variant="outline" size="sm" onClick={refresh}>
            <RefreshCw aria-hidden="true" />
            Refresh
          </Button>
        </p>
      ) : null}
      <p aria-live="polite" className="text-sm text-destructive empty:hidden">{error}</p>
      <CampaignsSection workspaceId={workspaceId} brandId={brandId} show={campaignsShow} version={table.version} canManage={canManageCommercial} />
      {inCard ? (
        <PageSection {...CATALOGUE}>
          {body}
        </PageSection>
      ) : (
        body
      )}
      {editing !== null ? (
        <ProductDialog
          workspaceId={workspaceId}
          brandId={brandId}
          product={editing === "new" ? null : editing}
          canVouch={canVouch}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reloadAll();
          }}
        />
      ) : null}
      {importing ? <ImportDialog workspaceId={workspaceId} brandId={brandId} onClose={() => setImporting(false)} onImported={reloadAll} /> : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Delete ${removing?.title ?? ""}?`}
        description={
          removing?.source === "IMPORT"
            ? "This removes the imported product. It can't be undone, but importing a file that has it adds it again."
            : "This removes the product you added by hand. It can't be undone."
        }
        confirmLabel="Delete"
        onConfirm={async () => {
          await productsApi.remove(workspaceId, brandId, removing!.id);
          reloadAll();
        }}
      />
    </div>
  );
}

const PERSON = [
  ["materials", "Materials"],
  ["dimensions", "Dimensions"],
  ["certifications", "Certifications"],
] as const;
const STORE_TEXT = [
  ["title", "Name"],
  ["sku", "SKU"],
  ["category", "Category"],
  ["url", "Product link"],
  ["imageUrl", "Image link"],
] as const;
type FieldKey = (typeof PERSON)[number][0] | (typeof STORE_TEXT)[number][0] | "description" | "price" | "currency" | "stock";

/**
 * One row. The Edit loading flag and a failed load live here, so a click re-renders this row only (memo + stable props).
 */
const ProductRow = memo(function ProductRow({
  p,
  href,
  canEdit,
  load,
  onLoaded,
  onRemove,
}: {
  p: Product;
  /** Its address in the API. */
  href: string;
  canEdit: boolean;
  load: (p: Product) => Promise<FullProduct>;
  onLoaded: (p: FullProduct) => void;
  onRemove: (p: Product) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  async function edit() {
    setLoading(true);
    setLoadError(null);
    try {
      onLoaded(await load(p));
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <tr>
      <td className="px-3 py-2 sm:px-5">
        <ProductCell
          title={p.title}
          url={p.url}
          picture={
            p.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- store images come from any host; next/image needs each one allowed
              <img src={thumbUrl(p.imageUrl, 64)} alt="" loading="lazy" className="size-8 shrink-0 rounded-md bg-muted object-cover" />
            ) : (
              <span className="size-8 shrink-0 rounded-md bg-muted" aria-hidden="true" />
            )
          }
          // The facts a person added; nothing when there are none, rather than a filler line on every row.
          facts={[OWNED_LINE[p.source], p.materials, p.dimensions]}
        >
          {p.similar ? <SimilarButton title={p.title} href={href} className="mt-1.5 sm:hidden" /> : null}
          {loadError ? <p className="text-xs text-destructive">{loadError}</p> : null}
        </ProductCell>
      </td>
      <td className="hidden px-3 py-2 sm:px-5 whitespace-nowrap text-muted-foreground md:table-cell">{p.sku ?? "—"}</td>
      <td className="px-3 py-2 sm:px-5 text-right whitespace-nowrap tabular-nums">{price(p)}</td>
      <td className="px-3 py-2 sm:px-5">
        <p className="whitespace-nowrap">{stockLabel(p)}</p>
        {/* Synced stock is as of the last sync (shown once, in the header); only a hand-set check gets its own time. */}
        {personOwned(p.source) && p.stockCheckedAt ? <p className="text-xs whitespace-nowrap text-muted-foreground">checked {timeAgo(p.stockCheckedAt)}</p> : null}
      </td>
      <td className="px-3 py-2 sm:px-5 text-right whitespace-nowrap *:align-middle">
        {p.similar ? <SimilarButton title={p.title} href={href} className="max-sm:hidden" /> : null}
        {canEdit ? (
          <Button size="sm" variant="ghost" aria-label={`Edit ${p.title}`} disabled={loading} onClick={() => void edit()}>
            {loading ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Edit
          </Button>
        ) : null}
        {canEdit && personOwned(p.source) ? (
          <Button size="sm" variant="ghost" aria-label={`Delete ${p.title}`} onClick={() => onRemove(p)}>Delete</Button>
        ) : null}
      </td>
    </tr>
  );
});

/** Edit a product: the person-owned fields on a synced row, every field on one added by hand. */
function ProductDialog({
  workspaceId,
  brandId,
  product,
  canVouch,
  onClose,
  onSaved,
}: {
  workspaceId: string;
  brandId: string;
  product: FullProduct | null;
  canVouch: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  // Added by hand or imported: every field is the person's.
  const manual = !product || personOwned(product.source);
  const [form, setForm] = useState<Record<FieldKey, string>>(() => ({
    title: product?.title ?? "",
    sku: product?.sku ?? "",
    category: product?.category ?? "",
    url: product?.url ?? "",
    imageUrl: product?.imageUrl ?? "",
    description: product?.description ?? "",
    materials: product?.materials ?? "",
    dimensions: product?.dimensions ?? "",
    certifications: product?.certifications ?? "",
    price: product?.price ?? "",
    currency: product?.currency ?? "",
    stock: product?.inStock === null || product?.inStock === undefined ? "" : product.inStock ? "yes" : "no",
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Closing with typed changes asks first; the guard also covers in-app links and the tab.
  const [initial] = useState(form);
  useUnsavedGuard((Object.keys(form) as FieldKey[]).some((k) => form[k] !== initial[k]));
  const close = () => guardedNavigate(onClose);
  const set = (k: FieldKey) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // Stock, price and facts are left out without rules.approve: the server refuses them, even unchanged.
    const body: Record<string, unknown> = canVouch ? Object.fromEntries(PERSON.map(([k]) => [k, form[k]])) : {};
    if (manual) {
      for (const [k] of STORE_TEXT) body[k] = form[k];
      body.description = form.description;
      body.currency = form.currency.trim() || null;
      if (canVouch) {
        body.price = form.price.trim() ? Number(form.price.replace(",", ".")) : null;
        if (body.price !== null && !Number.isFinite(body.price)) return setError("Enter the price as a number, like 29.90.");
        // Sent only when changed: saving stock stamps "checked just now".
        const inStock = form.stock === "" ? null : form.stock === "yes";
        if (inStock !== (product?.inStock ?? null)) body.inStock = inStock;
      }
    }
    setBusy(true);
    setError(null);
    try {
      if (product) await productsApi.update(workspaceId, brandId, product.id, body);
      else await productsApi.create(workspaceId, brandId, body);
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the product."));
      setBusy(false);
    }
  }

  const field = (k: FieldKey, label: string, props: React.ComponentProps<"input"> = {}) => (
    <label key={k} className="flex flex-col gap-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Input value={form[k]} onChange={set(k)} {...props} />
    </label>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{product ? product.title : "Add a product"}</DialogTitle>
          <DialogDescription>
            {manual
              ? "Agents use these details when they write about the product."
              : "Name, price and stock come from your store and update on each sync. Add what the store doesn't say."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {manual ? (
            <>
              {field("title", "Name", { required: true, maxLength: 300 })}
              <div className="grid gap-4 sm:grid-cols-2">
                {field("sku", "SKU", { maxLength: 100 })}
                {field("category", "Category", { maxLength: 120 })}
                {field("price", "Price", { inputMode: "decimal", placeholder: "29.90", disabled: !canVouch })}
                {field("currency", "Currency", { maxLength: 3, placeholder: "EUR" })}
              </div>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-muted-foreground">Stock</span>
                <select value={form.stock} onChange={set("stock")} disabled={!canVouch} className={selectClass}>
                  <option value="">Unknown</option>
                  <option value="yes">In stock</option>
                  <option value="no">Out of stock</option>
                </select>
              </label>
              {field("url", "Product link", { type: "url", maxLength: 2000, placeholder: "https://" })}
              {field("imageUrl", "Image link", { type: "url", maxLength: 2000, placeholder: "https://" })}
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-muted-foreground">Description</span>
                <Textarea value={form.description} onChange={set("description")} maxLength={5000} />
              </label>
            </>
          ) : null}
          {PERSON.map(([k, label]) => field(k, label, { maxLength: 1000, disabled: !canVouch }))}
          {canVouch ? null : (
            <p className="text-sm text-muted-foreground">Stock, price and product facts can only be changed by someone who can approve product claims.</p>
          )}
          <p aria-live="polite" className="text-sm text-destructive empty:hidden">{error}</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy || (!manual && !canVouch)}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
