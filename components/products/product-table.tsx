"use client";

import type { ReactNode } from "react";
import { PAGE_SIZES, type Paged, type PageQuery } from "@/components/products/api";
import type { ProductTableState } from "@/components/products/use-product-table";
import { LoadError, selectClass } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { LoadingArea } from "@/components/ui/skeleton";
import { ToggleChip } from "@/components/ui/toggle-chip";
import { cn } from "@/lib/utils";
import { safeHttpUrl } from "@/shared";

const count = (n: number) => n.toLocaleString();

/**
 * The search, filters, table and pages of a list of products: the brand's own (/products) and a competitor's. Both give
 * their own column heads and rows. `all`: how many there are before any filter (undefined: not known).
 * The category and similar products filters are there only when the server says there are some.
 */
export function ProductTable<P>({ table, all, searchHint, toolsClass, head, loading, row }: {
  table: ProductTableState<Paged<P>>;
  all: number | undefined;
  searchHint: string;
  toolsClass?: string;
  head: (busy: boolean) => ReactNode;
  /** The rows to come, before the first page is here. */
  loading: ReactNode;
  row: (p: P) => ReactNode;
}) {
  const { go, search, setSearch, shown, data: rows, failed, filtered, retry, revealRows } = table;
  const { page, limit, stock, category, similar } = table.query;
  const paging = rows?.pagination ?? null;
  // A link's category the products no longer have stays in the list, so the box says what is filtered.
  const categories = rows?.categories;
  const names = categories?.length && category && !categories.some((c) => c.toLowerCase() === category.toLowerCase()) ? [category, ...categories] : (categories ?? []);
  const turn = (to: number) => {
    go({ page: to });
    document.getElementById("catalogue")?.scrollIntoView({ block: "start" });
  };
  return (
    <div className="flex flex-col gap-3">
    <div className={cn("flex flex-wrap items-center justify-between gap-3", toolsClass)}>
      <Input
        type="search"
        aria-label="Search products"
        placeholder={searchHint}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        // With two filters it gives way, so the count stays on the line where it can.
        className={cn("w-full sm:max-w-xs", names.length && "sm:w-auto sm:min-w-48 sm:flex-1")}
      />
      <select
        aria-label="Filter by stock"
        value={stock}
        onChange={(e) => go({ stock: e.target.value as PageQuery["stock"], page: 1 })}
        className={cn(selectClass, "w-full sm:w-auto")}
      >
        <option value="">All stock</option>
        <option value="in">In stock</option>
        <option value="out">Out of stock or unknown</option>
      </select>
      {names.length ? (
        <select
          aria-label="Filter by category"
          value={names.find((c) => c.toLowerCase() === category.toLowerCase()) ?? category}
          onChange={(e) => go({ category: e.target.value, page: 1 })}
          className={cn(selectClass, "w-full sm:w-auto sm:max-w-40")}
        >
          <option value="">All categories</option>
          {names.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      ) : null}
      {rows?.withSimilar || similar ? (
        <ToggleChip checked={similar === "1"} onChange={() => go({ similar: similar ? "" : "1", page: 1 })} className="min-h-9 pointer-coarse:min-h-11">
          With similar products{rows?.withSimilar ? ` (${count(rows.withSimilar)})` : ""}
        </ToggleChip>
      ) : null}
      <p className="ml-auto text-sm text-muted-foreground" aria-live="polite">
        {filtered && shown ? `${count(shown.pagination.total)}${all === undefined ? "" : ` of ${count(all)}`} products` : all === undefined ? null : `${count(all)} products`}
      </p>
    </div>
    {failed ? (
      <LoadError message={failed} onRetry={retry} />
    ) : !rows ? (
      <LoadingArea label="Loading products">{loading}</LoadingArea>
    ) : rows.products.length === 0 ? (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-muted-foreground">No products match this search and filter.</p>
        <Button variant="outline" size="sm" onClick={() => (setSearch(""), go({ q: "", stock: "", category: "", similar: "", page: 1 }))}>
          Clear search and filter
        </Button>
      </div>
    ) : (
    /* The page scrolls, not this box (a second scrollbar otherwise): from lg up the column heads stick to the top
        edge of <main>, the negative top cancelling its padding. Below lg the table can be wider than its box (636 px at its narrowest), so
        it scrolls sideways there; overflow-x auto makes this box the heads' scroller, so they don't stick below lg. */
    <div aria-busy={!shown} className={cn("-mx-5 overflow-x-auto lg:overflow-x-clip", revealRows)}>
      <table className="w-full text-left text-sm">
        {head(!shown)}
        {/* The old rows fade and stop taking clicks until the new page lands (an Edit there would open a stale row). */}
        <tbody
          className={cn(
            "divide-y divide-border transition-opacity motion-reduce:transition-none",
            !shown && "pointer-events-none opacity-40",
          )}
        >
          {rows.products.map(row)}
        </tbody>
      </table>
    </div>
    )}
    {paging && rows?.products.length ? (
      <Pagination
        label="Product pages"
        page={paging.page}
        loading={shown ? null : page}
        totalPages={paging.totalPages}
        total={paging.total}
        pageSize={shown ? paging.limit : limit}
        shown={rows.products.length}
        onPage={turn}
        sizes={PAGE_SIZES}
        onSize={(n) => go({ limit: n, page: 1 })}
      />
    ) : null}
    </div>
  );
}

/** A product's picture and name, linking to its page on the store, with its facts in a small line under it. */
export function ProductCell({ title, url, picture, facts, children }: { title: string; url: string | null; picture: ReactNode; facts: (string | null | undefined)[]; children?: ReactNode }) {
  const link = safeHttpUrl(url);
  const line = facts.filter(Boolean).join(", ");
  return (
    <div className="flex items-center gap-3">
      {picture}
      <div className="min-w-0">
        {link ? (
          <a href={link.href} target="_blank" rel="noopener noreferrer" className="line-clamp-2 font-medium text-foreground hover:underline">
            {title}
          </a>
        ) : (
          <p className="line-clamp-2 font-medium text-foreground">{title}</p>
        )}
        {line ? <p className="truncate text-xs text-muted-foreground">{line}</p> : null}
        {children}
      </div>
    </div>
  );
}
