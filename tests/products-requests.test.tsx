// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

/** What /products asks for as it opens, and when it reads the whole catalogue. */
const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/products", useSearchParams: () => new URLSearchParams(nav.search), useRouter: () => ({}) }));
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ fmt: () => "12:04" }) }));
const { ProductsBoard } = await import("@/components/products/products-board");
afterEach(() => { cleanup(); vi.unstubAllGlobals(); nav.search = ""; });

const product = (id: string, title: string) => ({ id, source: "MANUAL", externalId: null, sku: null, title, url: null, category: "Lamps", materials: null, dimensions: null, certifications: null, price: null, compareAtPrice: null, currency: null, inStock: null, stockQuantity: null, stockCheckedAt: null, imageUrl: null, updatedAt: "2026-12-01T00:00:00Z" });
const campaign = { id: "c1", kind: "campaign", name: "Winter", startsAt: "2026-12-01T00:00:00Z", endsAt: null, starts: "2026-12-01 00:00", ends: null, productIds: ["p1", "gone"], categories: [], offer: null, discountPercent: null, code: null, affectedPosts: [] };
const NONE = "No products yet";

function open({ products = [product("p1", "Oak lamp")], total = true, held = [] as string[] } = {}) {
  const s = { products, total, listStatus: 200, pageStatus: 200, held: new Set(held), waiting: [] as { kind: string; go: () => void }[], asked: [] as string[] };
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input);
    const kind = (init?.method ?? "GET") !== "GET" ? init!.method! : url.includes("/campaigns") ? "campaigns" : url.includes("status=1") ? "status" : url.includes("page=") ? "page" : "list";
    s.asked.push(kind);
    if (s.held.has(kind)) await new Promise<void>((go) => s.waiting.push({ kind, go }));
    const status = { source: null, catalogSync: null, running: false, ...(s.total ? { total: s.products.length } : {}) };
    if (kind === "DELETE") { s.products = []; return new Response(null, { status: 204 }); }
    const body = kind === "campaigns" ? { timeZone: "UTC", timeZoneSet: true, campaigns: [campaign] }
      : kind === "status" ? status
      : kind === "page" ? { products: s.products, pagination: { page: 1, limit: 50, total: s.products.length, totalPages: 1 } }
      : s.listStatus === 200 ? { ...status, products: s.products } : { detail: "Boom." };
    return new Response(JSON.stringify(body), { status: kind === "list" ? s.listStatus : kind === "page" ? s.pageStatus : 200, headers: { "content-type": "application/json" } });
  }));
  render(<ProductsBoard workspaceId="w" brandId="b" canEdit canVouch canManageCommercial canManage />);
  return { ...s, set: (p: Partial<typeof s>) => Object.assign(s, p), count: (k: string) => s.asked.filter((x) => x === k).length, release: (k: string) => { s.held.delete(k); s.waiting.filter((w) => w.kind === k).forEach((w) => w.go()); } };
}
const settle = () => act(() => new Promise((r) => setTimeout(r, 40)));
const edit = async () => { fireEvent.click(await screen.findByRole("button", { name: "Edit Winter" })); return within(await screen.findByRole("dialog")); };

it("asks for the campaigns at once and never for the whole list", async () => {
  const s = open({ held: ["status", "page"] });
  await settle();
  expect(s.count("campaigns")).toBe(1);
  expect(screen.queryByText("Winter", { exact: false })).toBeNull();
  s.release("status");
  s.release("page");
  expect(await screen.findByRole("button", { name: "Edit Winter" })).toBeTruthy();
  expect(await screen.findByText("1 products")).toBeTruthy();
  await settle();
  expect([s.count("campaigns"), s.count("status"), s.count("list")]).toEqual([1, 1, 0]);
});

it("an empty catalogue shows its own state and no campaigns", async () => {
  const s = open({ products: [] });
  expect(await screen.findByText(NONE)).toBeTruthy();
  await settle();
  expect(screen.queryByText("Campaigns and offers")).toBeNull();
  expect(s.count("list")).toBe(0);
});

it("a server that doesn't send the total: never empty for that alone; the table's own page tells", async () => {
  const s = open({ total: false, held: ["page"] });
  await settle();
  expect(screen.queryByText(NONE)).toBeNull();
  s.release("page");
  expect(await screen.findByText("1 products")).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Edit Winter" })).toBeTruthy();
  expect(s.count("list")).toBe(0);
  cleanup();
  open({ total: false, products: [] });
  expect(await screen.findByText(NONE)).toBeTruthy();
  expect(screen.queryByText("Campaigns and offers")).toBeNull();
});

it("a search that finds nothing isn't an empty catalogue, with or without the total", async () => {
  nav.search = "q=zzz";
  for (const total of [true, false]) {
    open({ products: [], total });
    if (total) { expect(await screen.findByText(NONE)).toBeTruthy(); }
    else { expect(await screen.findByText("No products match this search and filter.")).toBeTruthy(); expect(screen.queryByText(NONE)).toBeNull(); }
    cleanup();
  }
});

it("the picker reads the list when a campaign opens, saying nothing wrong meanwhile", async () => {
  const s = open({ held: ["list"] });
  const w = await edit();
  await settle();
  expect(s.count("list")).toBe(1);
  expect(w.getByText("Loading products")).toBeTruthy();
  expect(w.queryByText(/No products|removed/i)).toBeNull();
  expect(w.getByText(/2 products ticked/)).toBeTruthy();
  s.release("list");
  expect(((await w.findByLabelText("Oak lamp")) as HTMLInputElement).checked).toBe(true);
  expect(w.getByLabelText("Lamps")).toBeTruthy();
  expect(w.getAllByRole("checkbox", { checked: true })).toHaveLength(2);
});

it("a failed list can be tried again without saving the campaign", async () => {
  const s = open();
  s.set({ listStatus: 500 });
  const w = await edit();
  const again = await w.findByRole("button", { name: "Try again" });
  expect(w.queryByText(/No products/)).toBeNull();
  s.set({ listStatus: 200 });
  fireEvent.click(again);
  expect(await w.findByLabelText("Oak lamp")).toBeTruthy();
  expect(s.count("PATCH")).toBe(0);
});

it("deleting the last product reads the count and the table again", async () => {
  const s = open();
  fireEvent.click(await screen.findByRole("button", { name: "Delete Oak lamp" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  expect(await screen.findByText(NONE)).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("Campaigns and offers")).toBeNull());
  expect([s.count("status"), s.count("page"), s.count("list")]).toEqual([2, 2, 0]);
});

it("products that change while a campaign is open reach its picker", async () => {
  const s = open();
  const failed = { at: "2026-12-01T00:00:00Z", source: "SHOPIFY", count: 0, reason: "shopify-refused", error: "Shopify refused the sync." };
  const good = { at: new Date().toISOString(), source: "SHOPIFY", count: 2, reason: null, error: null };
  cleanup();
  const first = fetch;
  let statuses = 0;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.includes("status=1")) return first(url, init);
    statuses++;
    if (statuses === 1) return json({ source: "SHOPIFY", catalogSync: failed, running: true, total: 1 });
    if (statuses > 2) return new Promise<Response>(() => {}); // the status read again after the sync, still on its way
    s.set({ products: [product("p1", "Oak lamp"), product("p2", "Pine lamp")] });
    return json({ source: "SHOPIFY", catalogSync: good, running: false, total: 2 });
  }));
  render(<ProductsBoard workspaceId="w" brandId="b" canEdit canVouch canManageCommercial canManage />);
  const w = await edit();
  expect(await w.findByLabelText("Oak lamp")).toBeTruthy();
  expect(await w.findByLabelText("Pine lamp", {}, { timeout: 8000 })).toBeTruthy();
  // The poll's answer shows at once, before the status has been read again.
  expect(statuses).toBe(3);
  expect(screen.queryByText(/Shopify refused the sync/)).toBeNull();
  expect(screen.getByText("Synced just now")).toBeTruthy();
}, 10_000);

it("a new campaign can't be saved for the whole catalogue before its products are shown", async () => {
  const s = open({ held: ["list"] });
  s.set({ listStatus: 500 });
  fireEvent.click(await screen.findByRole("button", { name: "New campaign" }));
  const w = within(await screen.findByRole("dialog"));
  const save = () => w.getByRole("button", { name: "Save" }) as HTMLButtonElement;
  await settle();
  expect(save().disabled).toBe(true);
  s.release("list");
  const again = await w.findByRole("button", { name: "Try again" });
  expect(save().disabled).toBe(true);
  s.set({ listStatus: 200 });
  fireEvent.click(again);
  expect(await w.findByLabelText("Oak lamp")).toBeTruthy();
  expect(save().disabled).toBe(false);
});

it("editing a saved campaign doesn't wait for the products: its picks are kept", async () => {
  open({ held: ["list"] });
  const w = await edit();
  expect((w.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false);
});

it("first products whose table page fails: the error shows, not the empty state, and Try again brings the rows", async () => {
  const s = open({ products: [] });
  const first = fetch;
  cleanup();
  const good = { at: new Date().toISOString(), source: "SHOPIFY", count: 1, reason: null, error: null };
  let statuses = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.includes("status=1")) return first(url, init);
    statuses++;
    if (statuses === 2) s.set({ products: [product("p1", "Oak lamp")], pageStatus: 500 });
    return new Response(JSON.stringify({ source: "SHOPIFY", catalogSync: statuses === 1 ? null : good, running: statuses === 1, total: statuses === 1 ? 0 : 1 }), { status: 200, headers: { "content-type": "application/json" } });
  }));
  render(<ProductsBoard workspaceId="w" brandId="b" canEdit canVouch canManageCommercial canManage />);
  expect(await screen.findByText(NONE)).toBeTruthy();
  const again = await screen.findByRole("button", { name: "Try again" }, { timeout: 8000 });
  expect(screen.queryByText(NONE)).toBeNull();
  s.set({ pageStatus: 200 });
  fireEvent.click(again);
  expect(await screen.findByText("Oak lamp")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
}, 10_000);
