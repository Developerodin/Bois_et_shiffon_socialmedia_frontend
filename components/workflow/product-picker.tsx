"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LoaderCircle, Plus, X } from "lucide-react";
import { Thumb } from "@/components/products/thumb";
import { stockLabel, type Product, type ProductPage } from "@/components/products/api";
import { price } from "@/components/products/products-board";
import { errorMessage, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { productName } from "@/shared";

const PAGE = 20;
const DEBOUNCE_MS = 300;

/**
 * Chooses catalogue products for a workflow: searched and paged on the server (GET products?page&q&limit, title and
 * SKU), 20 at a time with Load more, so a large catalogue never loads whole. The chosen ones stay as chips above the
 * list whatever the search shows. One row per variant as the catalogue lists them; the server stores a product once
 * whichever variant was picked. `max`: the most a workflow takes (`fullNote` says so when reached). `value` needs only
 * what the chips show, so the calendar's filter can name products it knows by id and name only. `collapsible`: only the
 * chips, with "Add products" to open the search and the list (nothing is read before) and "Done" to close them.
 */
export type PickedProduct = Pick<Product, "id" | "title" | "imageUrl" | "sku">;
export function ProductPicker<P extends PickedProduct>({ base, value, onChange, max, fullNote = "the most a workflow takes", collapsible = false }: { base: string; value: P[]; onChange: (next: (P | Product)[]) => void; max: number; fullNote?: string; collapsible?: boolean }) {
  const [open, setOpen] = useState(!collapsible);
  const searchRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [q, setQ] = useState("");
  // One state, so a new search never fetches the old search's next page.
  const [{ query, page }, setView] = useState({ query: "", page: 1 });
  const [rows, setRows] = useState<Product[]>([]);
  const [pages, setPages] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // A new search starts again at page 1.
    const t = setTimeout(() => setView((v) => (v.query === q.trim() ? v : { query: q.trim(), page: 1 })), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE), ...(query ? { q: query } : {}) });
    request<ProductPage>(`${base}/products?${params}`).then(
      (r) => {
        if (!live) return;
        setRows((prev) => (page === 1 ? r.products : [...prev, ...r.products.filter((p) => !prev.some((x) => x.id === p.id))]));
        setPages(r.pagination.totalPages);
        setTotal(r.pagination.total);
        setLoading(false);
      },
      (e) => {
        if (!live) return;
        setError(errorMessage(e, "Couldn't load your products."));
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
  }, [base, open, query, page, attempt]);

  const chosen = new Set(value.map((p) => p.id));
  const full = value.length >= max;
  const toggle = (p: P | Product) => onChange(chosen.has(p.id) ? value.filter((x) => x.id !== p.id) : full ? value : [...value, p]);

  // Opening goes to the search, closing back to the button; the next opening starts a new search.
  const show = (next: boolean) => {
    flushSync(() => {
      setOpen(next);
      if (!next) {
        setQ("");
        setView({ query: "", page: 1 });
      }
    });
    (next ? searchRef : toggleRef).current?.focus();
  };
  const count = `${value.length}/${max} chosen${full ? ` (${fullNote})` : ""}`;

  // On touch (pointer-coarse) the chips' Remove and the search box are 44px targets; the chip wraps and its name
  // truncates, so a phone at 320px never scrolls sideways. A mouse keeps the compact look.
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {value.length > 0 && (
        <ul aria-label="Chosen products" className="flex flex-wrap gap-1.5">
          {value.map((p) => (
            <li key={p.id} className="flex max-w-full items-center gap-1.5 rounded-full border border-control/50 bg-accent py-0.5 pr-1 pl-0.5 text-xs font-medium">
              <Thumb url={p.imageUrl} />
              <span className="min-w-0 truncate">{productName(p.title)}</span>
              {p.sku && <span className="shrink-0 text-muted-foreground">{p.sku}</span>}
              <button type="button" onClick={() => toggle(p)} aria-label={`Remove ${productName(p.title)}`} className="flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11">
                <X aria-hidden className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!open ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button ref={toggleRef} type="button" variant="outline" className="w-fit" onClick={() => show(true)}>
            <Plus aria-hidden /> Add products
          </Button>
          <p className="text-xs text-muted-foreground" aria-live="polite">{count}</p>
        </div>
      ) : (
      <>
      <Input ref={searchRef} type="search" className="pointer-coarse:min-h-11" aria-label="Search products by name or SKU" placeholder="Search by name or SKU" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={collapsible ? (e) => e.key === "Enter" && e.preventDefault() : undefined} />
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {count}
        {total !== null && !loading ? ` · ${total} ${query ? (total === 1 ? "match" : "matches") : "in your catalogue"}` : ""}
      </p>
      <div className="max-h-64 overflow-y-auto rounded-lg border border-border bg-card">
        {error ? (
          <div role="alert" className="flex items-center justify-between gap-3 p-3 text-sm">
            <span className="text-destructive">{error}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
          </div>
        ) : loading && page === 1 ? (
          <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground"><LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />Loading products…</p>
        ) : !rows.length ? (
          <p className="p-3 text-sm text-muted-foreground">{query ? "No product matches. Try another name or SKU." : "Your catalogue is empty. Add products on the Products page first."}</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((p) => (
              <li key={p.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 border-l-2 border-transparent px-3 py-1.5 text-sm hover:bg-muted/60 has-[:checked]:border-primary has-[:checked]:bg-accent/70 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
                  <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={chosen.has(p.id)} disabled={!chosen.has(p.id) && full} onChange={() => toggle(p)} />
                  <Thumb url={p.imageUrl} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{p.title}</span>
                    <span className="truncate text-xs text-muted-foreground">{[p.sku, price(p) === "—" ? null : price(p), stockLabel(p)].filter(Boolean).join(" · ")}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {!error && rows.length > 0 && page < pages && (
          <div className="border-t border-border p-2">
            <Button type="button" size="sm" variant="ghost" className="w-full" onClick={() => setView((v) => ({ ...v, page: v.page + 1 }))} disabled={loading}>
              {loading && <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
              Load more
            </Button>
          </div>
        )}
      </div>
      {collapsible && <Button type="button" variant="outline" className="w-fit" onClick={() => show(false)}>Done</Button>}
      </>
      )}
    </div>
  );
}
