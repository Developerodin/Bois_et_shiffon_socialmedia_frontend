// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** /competitors/:id (audit and catalogue), the peek's links to it, and the category filter on /products. */
const nav = vi.hoisted(() => ({ path: "/competitors/c1", search: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(nav.search), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ fmt: () => "29 Dec", zones: {} }) }));
const { CompetitorPage } = await import("@/components/workspace/competitor-page");
const { CompetitorPageLoading } = await import("@/components/workspace/competitor-page-loading");
const { CompetitorView } = await import("@/components/workspace/competitors-panel");
const { ProductsBoard } = await import("@/components/products/products-board");
const ShellLoading = (await import("@/app/(shell)/loading")).default;

const competitor = { id: "c1", name: "Camif", domain: "camif.fr", source: "manual", aiMentions: null, auditRunning: false, auditError: null, auditBlocked: false, auditBlockedUntil: null, auditBlockedAt: null, audit: null };
const sofa = { id: "p1", url: "https://camif.fr/p/1", title: "Sofa Aubin", category: "Sofas", price: "95.00", oldPrice: "100.00", currency: "EUR", inStock: null, imageUrl: "javascript:1", versions: 15, firstSeenAt: "2026-12-29T07:00:00Z", lastReadAt: new Date().toISOString() };
const page = (products: object[], o: object = {}) => ({ products, pagination: { page: 1, limit: 50, total: products.length, totalPages: 1 }, total: products.length, categories: ["Lamps", "Sofas"], ...o });
const asked: string[] = [];
let answer: (url: string) => [number, unknown] | null;
let n = 0;
const base = () => `/api/v1/workspaces/w${n}/brands/b`;
const open = (id = "c1") => render(<CompetitorPage workspaceId={`w${n}`} brandId="b" id={id} perms={["brand.read"]} />);

beforeEach(() => {
  n++; // the competitors list is kept per address between renders
  asked.length = 0;
  Object.assign(nav, { path: "/competitors/c1", search: "view=catalogue" });
  answer = (url) => (url.endsWith("/competitors") ? [200, { competitors: [competitor] }] : [200, page([sofa])]);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    asked.push(String(input));
    const a = answer(String(input));
    return a ? new Response(JSON.stringify(a[1]), { status: a[0], headers: { "content-type": "application/json" } }) : new Promise<never>(() => {});
  }));
  window.history.replaceState(null, "", "/competitors/c1?view=catalogue");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("the catalogue: versions, the old price and how much less, stock not given, and the filters", async () => {
  open();
  const link = await screen.findByRole("link", { name: "Sofa Aubin" });
  expect([link.getAttribute("href"), link.getAttribute("rel")]).toEqual(["https://camif.fr/p/1", "noopener noreferrer"]);
  const row = link.closest("tr")!;
  expect(row.textContent).toContain("Sofas, 15 versions");
  expect(row.querySelector("s")!.textContent).toMatch(/100/);
  expect(row.textContent).toContain("-5%");
  expect(row.textContent).toContain("Not given");
  expect(row.textContent).toContain("just now");
  expect(row.querySelector("img")).toBeNull(); // an address that isn't http(s)
  expect(screen.queryByText("SKU")).toBeNull();
  expect(screen.getByText("1 products")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Filter by category"), { target: { value: "Lamps" } });
  expect(window.location.search).toBe("?view=catalogue&category=Lamps");
  fireEvent.click(screen.getByRole("radio", { name: "Overview" }));
  expect(window.location.pathname + window.location.search).toBe("/competitors/c1");
});

it("the price says From when versions cost different amounts, or that isn't known", async () => {
  const p = (title: string, o: object) => ({ ...sofa, id: title, title, oldPrice: null, ...o });
  answer = (url) => (url.endsWith("/competitors") ? [200, { competitors: [competitor] }] : [200, page([p("One", { versions: 1, onePrice: true }), p("Same", { onePrice: true }), p("Differ", { onePrice: false }), p("Unknown", {}), p("No price", { price: null, onePrice: false })])]);
  open();
  await screen.findByRole("link", { name: "One" });
  const from = (name: string) => screen.getByRole("link", { name }).closest("tr")!.textContent!.includes("From");
  expect(["One", "Same", "Differ", "Unknown", "No price"].map(from)).toEqual([false, false, true, true, false]);
});

it("no products, or a server without the route: says none were read, without guessing why", async () => {
  for (const a of [[200, page([], { categories: [] })], [404, { title: "Not found" }]] as [number, unknown][]) {
    n++;
    answer = (url) => (url.endsWith("/competitors") ? [200, { competitors: [competitor] }] : a);
    open();
    expect(await screen.findByText("No products read yet from camif.fr.")).toBeTruthy();
    expect(screen.queryByLabelText("Search products")).toBeNull();
    cleanup();
  }
});

it("a page that can't be read offers to try again", async () => {
  answer = (url) => (url.endsWith("/competitors") ? [200, { competitors: [competitor] }] : [500, { detail: "Boom." }]);
  open();
  const again = await screen.findByRole("button", { name: "Try again" });
  answer = () => [200, page([sofa])];
  fireEvent.click(again);
  expect(await screen.findByText("Sofa Aubin")).toBeTruthy();
});

it("the overview is the peek's audit without its links; a filter with no match can be cleared", async () => {
  nav.search = "";
  open();
  expect(await screen.findByText("No audit for Camif yet.")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1, name: "Camif" })).toBeTruthy();
  expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull(); // the top bar has it (owner, 2026-12-29)
  expect(screen.queryByRole("link", { name: "Full view" })).toBeNull();
  expect(asked.some((u) => u.includes("/products"))).toBe(false);
  cleanup();
  nav.search = "view=catalogue&category=Rugs";
  answer = (url) => (url.endsWith("/competitors") ? [200, { competitors: [competitor] }] : [200, page([], { total: 3 })]);
  open();
  expect(await screen.findByText("No products match this search and filter.")).toBeTruthy();
  expect((screen.getByLabelText("Filter by category") as HTMLSelectElement).value).toBe("Rugs");
});

it("an unknown or removed competitor is not found", async () => {
  open("gone");
  expect(await screen.findByText("Competitor not found")).toBeTruthy();
  expect(screen.queryByRole("radio")).toBeNull();
});

it("an audited competitor's own page has the site, the last check and Fresh audit in the card, once", async () => {
  nav.search = "";
  const audit = { id: "a1", createdAt: "2026-11-30T07:00:00Z", stale: false, partial: true, url: "https://camif.fr", pagesRead: 0, scores: {}, approach: null, socials: [], aiCrawlers: [], findings: [], seo: null };
  answer = (url) => (url.endsWith("/competitors") ? [200, { competitors: [{ ...competitor, audit }], credits: { balance: 50, auditCost: 10, unlimited: false } }] : [200, { audit }]);
  render(<CompetitorPage workspaceId={`w${n}`} brandId="b" id="c1" perms={["brand.read", "agents.run"]} />);
  const button = await screen.findByRole("button", { name: /Fresh audit/ });
  const card = button.closest(".bg-card")!;
  expect(card.textContent!.replace(/\s+/g, " ")).toContain("camif.fr · last checked 29 Dec");
  expect(card.querySelector("h1")).toBeNull();
  expect(screen.getByRole("heading", { level: 1, name: "Camif" }).className).toBe("sr-only");
});

it("the peek links to the page's two views", async () => {
  render(<CompetitorView base={base()} canRun={false} id="c1" />);
  expect((await screen.findByRole("link", { name: "Full view" })).getAttribute("href")).toBe("/competitors/c1");
  expect(screen.getByRole("link", { name: "Products" }).getAttribute("href")).toBe("/competitors/c1?view=catalogue");
});

it.each(["", "view=catalogue"])("one skeleton from the click to the page's own load (%s)", (search) => {
  nav.search = search;
  answer = () => null;
  const html = (el: React.ReactElement) => { const v = render(el); const h = v.container.innerHTML; v.unmount(); return h; };
  const areas = (h: string) => { const d = document.createElement("div"); d.innerHTML = h; return [...d.querySelectorAll('[role="status"][aria-busy="true"]')].map((e) => e.innerHTML); };
  const shell = html(<ShellLoading />);
  expect(html(<CompetitorPageLoading />)).toBe(shell);
  expect(areas(shell)).toHaveLength(1);
  const own = render(<CompetitorPage workspaceId={`w${n}`} brandId="b" id="c1" perms={["brand.read", "agents.run"]} />);
  expect(areas(own.container.innerHTML)).toEqual(areas(shell));
});

it("/products: the category select shows with categories, filters in the URL, and is not there without them", async () => {
  Object.assign(nav, { path: "/products", search: "category=lamps" });
  window.history.replaceState(null, "", "/products?category=lamps");
  let categories: string[] | undefined = ["Lamps", "Rugs"];
  const status = () => ({ source: null, catalogSync: null, running: false, total: 1 });
  const own = { ...sofa, source: "MANUAL", sku: null, materials: null, dimensions: null, compareAtPrice: null, stockQuantity: null, stockCheckedAt: null, imageUrl: null };
  answer = (url) => [200, url.includes("/campaigns") ? { campaigns: [] } : url.includes("status=1") ? status() : { products: [own], pagination: page([own]).pagination, ...(categories && { categories }) }];
  const board = () => render(<ProductsBoard workspaceId={`w${n}`} brandId="b" canEdit={false} canVouch={false} canManageCommercial={false} canManage={false} />);
  board();
  const select = (await screen.findByLabelText("Filter by category")) as HTMLSelectElement;
  expect(select.value).toBe("Lamps");
  await waitFor(() => expect(asked.some((u) => u.includes("page=1&limit=50&category=lamps"))).toBe(true));
  fireEvent.change(select, { target: { value: "" } });
  expect(window.location.search).toBe("");
  for (const none of [undefined, []]) {
    cleanup();
    categories = none;
    board();
    await screen.findByText("Sofa Aubin");
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(screen.getByLabelText("Filter by stock")).toBeTruthy();
    expect(screen.queryByLabelText("Filter by category")).toBeNull();
  }
});

it("the filter for products with similar ones: its number, the address and what it asks; not there when none has any", async () => {
  answer = (url) => (url.endsWith("/competitors") ? [200, { competitors: [competitor] }] : [200, page([sofa], { withSimilar: 1200 })]);
  open();
  fireEvent.click(await screen.findByRole("checkbox", { name: `With similar products (${(1200).toLocaleString()})` }));
  expect(window.location.search).toBe("?view=catalogue&similar=1");
  cleanup();
  nav.search = "view=catalogue&similar=1";
  open();
  await waitFor(() => expect(asked.some((u) => u.includes("/products?") && u.includes("similar=1"))).toBe(true));
  expect(((await screen.findByRole("checkbox")) as HTMLInputElement).checked).toBe(true);
  cleanup();
  n++;
  nav.search = "view=catalogue";
  answer = (url) => (url.endsWith("/competitors") ? [200, { competitors: [competitor] }] : [200, page([sofa], { withSimilar: 0 })]);
  open();
  await screen.findByRole("link", { name: "Sofa Aubin" });
  expect(screen.queryByRole("checkbox")).toBeNull();
});
