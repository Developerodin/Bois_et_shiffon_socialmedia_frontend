"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { PAGE_SIZES, type PageQuery, type Paged } from "@/components/products/api";
import { errorMessage } from "@/components/settings/api";
import { useReveal } from "@/components/ui/skeleton";

/**
 * The table's place, read from the URL so refresh, Back/Forward and a shared link keep it. Anything unexpected falls
 * back to the default (page 1, 50 rows, no search, all stock and categories) rather than an error.
 */
function readQuery(sp: URLSearchParams): Required<PageQuery> {
  return {
    page: Math.min(100_000, Math.max(1, Math.floor(Number(sp.get("page"))) || 1)),
    limit: PAGE_SIZES.find((n) => n === Number(sp.get("limit"))) ?? 50,
    q: (sp.get("q") ?? "").trim().slice(0, 200),
    stock: (["in", "out"] as const).find((v) => v === sp.get("stock")) ?? "",
    category: (sp.get("category") ?? "").trim().slice(0, 120),
    similar: sp.get("similar") === "1" ? "1" : "",
  };
}

/**
 * A paged product table's state (ProductTable draws it): the page, size, search and filters in the URL, and the pages
 * read with `load` (stable). `scope` names whose products they are.
 */
export function useProductTable<T extends Paged<unknown>>(scope: string, load: (at: PageQuery) => Promise<T>) {
  const pathname = usePathname();
  const query = readQuery(useSearchParams());
  const { page, limit, q, stock, category, similar } = query;
  const key = `${page}|${limit}|${q}|${stock}|${category}|${similar}`;
  const [table, setTable] = useState<{ key: string; data: T } | null>(null);
  const [tableError, setTableError] = useState<{ key: string; message: string } | null>(null);
  const [tableNonce, setTableNonce] = useState(0);
  const [search, setSearch] = useState(q);

  /** Moves the table: page, size and filter changes push (Back undoes them); typing replaces. Defaults leave the URL. */
  const go = useCallback(
    (next: Partial<PageQuery>, how: "push" | "replace" = "push") => {
      const sp = new URLSearchParams(window.location.search);
      const to = { ...readQuery(sp), ...next };
      const set = (name: string, value: string, fallback: string) => (value === fallback ? sp.delete(name) : sp.set(name, value));
      set("page", String(to.page), "1");
      set("limit", String(to.limit), "50");
      set("q", to.q.trim(), "");
      set("stock", to.stock, "");
      set("category", to.category, "");
      set("similar", to.similar, "");
      // Native history, not router.push: Next syncs useSearchParams from it without re-rendering the page on the
      // server, which cost ~3 s a click (the page reloads the shell). The board fetches its own data.
      window.history[how === "push" ? "pushState" : "replaceState"](null, "", sp.size ? `${pathname}?${sp}` : pathname);
    },
    [pathname],
  );

  // Pages already asked for, by query: turning back is instant, and a click on a page being prefetched reuses that
  // request. Cleared whenever the catalogue changes (reload). ponytail: unbounded, fine for the few dozen pages a
  // session visits; cap it if catalogues reach thousands of pages.
  const pages = useRef(new Map<string, Promise<T>>());
  const fetchPage = useCallback(
    (at: PageQuery) => {
      const k = `${scope}|${at.page}|${at.limit}|${at.q}|${at.stock}|${at.category}|${at.similar}`;
      let p = pages.current.get(k);
      if (!p) {
        p = load(at);
        pages.current.set(k, p);
        p.catch(() => pages.current.delete(k)); // a failed page is asked again, not remembered
      }
      return p;
    },
    [scope, load],
  );

  // A newer page, size or filter cancels the reply still on its way, so a slow page can't land over a newer one.
  useEffect(() => {
    let cancelled = false;
    fetchPage({ page, limit, q, stock, category, similar }).then(
      (data) => {
        if (cancelled) return;
        setTable({ key, data });
        setTableError(null);
        // Past the end (a shared link, or the last row on the last page deleted): show the last page there is.
        if (data.pagination.page !== page) return go({ page: data.pagination.page }, "replace");
        // The pages either side load in the background, so Next and Previous show at once.
        for (const n of [page + 1, page - 1])
          if (n >= 1 && n <= data.pagination.totalPages) fetchPage({ page: n, limit, q, stock, category, similar }).catch(() => {});
      },
      (err: unknown) => !cancelled && setTableError({ key, message: errorMessage(err, "Couldn't load this page. Try again.") }),
    );
    return () => {
      cancelled = true;
    };
  }, [fetchPage, page, limit, q, stock, category, similar, key, tableNonce, go]);

  // Typing settles for 300 ms before the search goes to the URL, back to page 1.
  useEffect(() => {
    if (search.trim() === q) return;
    const t = setTimeout(() => go({ q: search, page: 1 }, "replace"), 300);
    return () => clearTimeout(t);
  }, [search, q, go]);
  // Back/Forward changed the search: show it in the box.
  useEffect(() => {
    setSearch((s) => (s.trim() === q ? s : q));
  }, [q]);

  const retry = useCallback(() => setTableNonce((n) => n + 1), []);
  /** Reads the page again after the products changed. */
  const reload = useCallback(() => {
    pages.current.clear();
    retry();
  }, [retry]);

  const revealRows = useReveal(!table);
  const shown = table?.key === key ? table.data : null;
  return {
    query,
    go,
    search,
    setSearch,
    /** The page the URL asks for, once it is here. */
    shown,
    /** While the next page loads, the last one stays in place, dimmed, so the table doesn't jump. */
    data: shown ?? table?.data ?? null,
    failed: tableError?.key === key ? tableError.message : null,
    /** Fades the first page in. */
    revealRows,
    filtered: !!(q || stock || category || similar),
    retry,
    reload,
    /** Goes up with each reload or retry. */
    version: tableNonce,
  };
}
export type ProductTableState<T extends Paged<unknown>> = ReturnType<typeof useProductTable<T>>;
