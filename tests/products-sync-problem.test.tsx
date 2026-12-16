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

it("without a known cause, the server's sentence, and nothing while it syncs, as before", async () => {
  board({ ...failed, cause: undefined });
  expect(await screen.findByText(/^Shopify refused the sync\./)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "How to fix it" })).toBeNull();
  cleanup();
  board({ ...failed, cause: undefined }, { running: true });
  expect(await screen.findByRole("button", { name: "Syncing…" })).toBeTruthy();
  expect(screen.queryByText(/^Shopify refused the sync\./)).toBeNull();
});

it("someone who can't manage connections is told who to ask", async () => {
  board(failed, { canManage: false });
  expect(await screen.findByText(/Ask someone who manages connections\.$/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "How to fix it" })).toBeNull();
});
