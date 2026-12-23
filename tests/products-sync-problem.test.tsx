// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { CatalogSync } from "@/shared";

/** Products: why the last sync of the store failed, also while it waits to be tried again. */
vi.mock("next/navigation", () => ({ usePathname: () => "/products", useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ fmt: () => "12:04" }) }));
const { ProductsBoard } = await import("@/components/products/products-board");
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const failed: CatalogSync = { at: new Date(Date.now() - 2 * 3600_000).toISOString(), source: "SHOPIFY", count: 0, reason: "shopify-refused", error: "Shopify refused the sync.", cause: "shopify-frozen" };
const board = (catalogSync: CatalogSync, { running = false, canManage = true, canEdit = true } = {}) => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    return new Response(JSON.stringify(init?.method === "POST" ? { queued: true } : { source: "SHOPIFY", catalogSync, running, products: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
  }));
  render(<ProductsBoard workspaceId="w" brandId="b" canEdit={canEdit} canVouch={false} canManageCommercial={false} canManage={canManage} />);
  return calls;
};

it("says why, with the window and its Sync now", async () => {
  const calls = board(failed);
  expect((await screen.findByText(/^This Shopify store is frozen/)).textContent).toBe("This Shopify store is frozen because of an unpaid bill. (2 h ago)");
  fireEvent.click(screen.getByRole("button", { name: "How to fix it" }));
  const w = within(await screen.findByRole("dialog"));
  expect(w.getByText(/^As of the last sync, 12:04\./)).toBeTruthy();
  fireEvent.click(w.getByRole("button", { name: "Sync now" }));
  await waitFor(() => expect(calls.some((c) => c.startsWith("POST") && c.endsWith("/products/sync"))).toBe(true));
});

it("keeps saying why while the failed sync waits to be tried again", async () => {
  board(failed, { running: true });
  expect(await screen.findByRole("button", { name: "Syncing…" })).toBeTruthy();
  expect(screen.getByText(/^This Shopify store is frozen/)).toBeTruthy();
});

it("a good sync takes the failure away at once, before the status is read again", async () => {
  const good: CatalogSync = { at: new Date().toISOString(), source: "SHOPIFY", count: 3, reason: null, error: null };
  let statuses = 0;
  board(failed, { running: true });
  const first = fetch;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("?status=1")) {
      if (++statuses > 1) return new Promise<Response>(() => {}); // the board's own read after the sync, still on its way
      return new Response(JSON.stringify({ source: "SHOPIFY", catalogSync: good, running: false }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return first(url, init);
  }));
  fireEvent.click(await screen.findByRole("button", { name: "How to fix it" }));
  await waitFor(() => expect(statuses).toBe(2), { timeout: 8000 });
  expect(screen.queryByText(/^This Shopify store is frozen/)).toBeNull();
  expect(screen.getByText("Synced just now")).toBeTruthy();
  // The window went with it: the focus stays on the page.
  await waitFor(() => expect(document.activeElement).not.toBe(document.body));
}, 10_000);

it("the minutes passing aren't read out: only the sentence is", async () => {
  board(failed);
  expect((await screen.findByText("(2 h ago)")).getAttribute("aria-live")).toBe("off");
});

it("no step for a Sync now the person doesn't have", async () => {
  board(failed, { canEdit: false });
  fireEvent.click(await screen.findByRole("button", { name: "How to fix it" }));
  const w = within(await screen.findByRole("dialog"));
  expect(w.getAllByRole("listitem").map((l) => l.textContent)).toEqual(["The store owner pays the bill in Shopify."]);
});

it("someone who can't manage connections is told who to ask", async () => {
  board(failed, { canManage: false });
  expect(await screen.findByText(/Ask someone who manages connections\.$/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "How to fix it" })).toBeNull();
});
