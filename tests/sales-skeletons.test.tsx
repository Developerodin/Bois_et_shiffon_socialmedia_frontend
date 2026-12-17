// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const at = { path: "/crm", query: "" };
vi.mock("next/navigation", () => ({
  usePathname: () => at.path,
  useSearchParams: () => new URLSearchParams(at.query),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { BlogBoard } from "@/components/blog/blog-board";
import { CrmTabs } from "@/components/crm/crm-tabs";
import { ProductsBoard } from "@/components/products/products-board";
import { FeaturesProvider } from "@/components/shell/features";
import { CompetitorsBoard } from "@/components/workspace/competitors-board";
import { CompetitorsPanel } from "@/components/workspace/competitors-panel";
import ShellLoading from "@/app/(shell)/loading";
import BlogLoading from "@/app/(shell)/blog/loading";
import CompetitorsLoading from "@/app/(shell)/competitors/loading";
import CrmLoading from "@/app/(shell)/crm/loading";
import ProductsLoading from "@/app/(shell)/products/loading";

const pending = () => new Promise<never>(() => {});
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const areas = () => [...document.querySelectorAll('[role="status"][aria-busy="true"]')];
const drawn = () => areas().map((el) => el.innerHTML);
const said = () => areas().map((el) => el.querySelector(":scope > .sr-only")?.textContent);
const on = (el: ReactElement) => <FeaturesProvider features={["data", "ads", "sales", "blog"]}>{el}</FeaturesProvider>;
const once = (el: ReactElement) => {
  const view = render(on(el));
  const result = { html: view.container.innerHTML, drawn: drawn(), said: said() };
  view.unmount();
  return result;
};
const crm = <CrmTabs w="w" b="b" perms={["crm.manage", "inbox.read", "content.create"]} workspacePerms={[]} />;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(pending));
  Element.prototype.scrollIntoView = () => {}; // jsdom has none
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("one skeleton from the click to the page's own load", () => {
  it.each([
    ["", ["Loading customers"]],
    ["tab=customers&customer=1", ["Loading customers", "Loading the customer"]],
    ["tab=customers&company=1", ["Loading companies", "Loading the company"]],
    ["tab=follow-ups", ["Loading follow-ups"]],
    ["tab=follow-ups&c=1", ["Loading follow-ups", "Loading the conversation"]],
    ["tab=pipeline", ["Loading the pipeline"]],
    ["tab=quotes", ["Loading quotes"]],
    ["tab=quotes&quote=1", ["Loading quotes", "Loading the quote"]],
  ])("/crm?%s", (query, labels) => {
    Object.assign(at, { path: "/crm", query });
    const shell = once(<ShellLoading />);
    expect(once(<CrmLoading />).html).toBe(shell.html);
    expect(shell.said).toEqual(labels);
    const page = once(crm);
    expect(page.said).toEqual(labels);
    expect(page.drawn).toEqual(shell.drawn);
  });

  it("a quote's print page", () => {
    Object.assign(at, { path: "/crm/quotes/1/print", query: "" });
    const shell = once(<ShellLoading />);
    expect(once(<CrmLoading />).html).toBe(shell.html);
    expect(shell.said).toEqual(["Loading the quote"]);
  });

  it("/products", () => {
    Object.assign(at, { path: "/products", query: "" });
    const shell = once(<ShellLoading />);
    expect(once(<ProductsLoading />).html).toBe(shell.html);
    expect(shell.said).toEqual(["Loading campaigns", "Loading products"]);
    expect(once(<ProductsBoard workspaceId="w" brandId="b" canEdit canVouch canManageCommercial canManage />).drawn).toEqual(shell.drawn);
  });

  it("/competitors", () => {
    Object.assign(at, { path: "/competitors", query: "" });
    const shell = once(<ShellLoading />);
    expect(once(<CompetitorsLoading />).html).toBe(shell.html);
    expect(shell.said).toEqual(["Loading competitors"]);
    expect(once(<CompetitorsBoard workspaceId="w" brandId="b" perms={["agents.run"]} userId="u" />).drawn).toEqual(shell.drawn);
  });

  it.each(["", "task=1"])("/blog?%s", (query) => {
    Object.assign(at, { path: "/blog", query });
    const shell = once(<ShellLoading />);
    expect(once(<BlogLoading />).html).toBe(shell.html);
    expect(shell.said).toEqual(["Loading articles"]);
    // Its cards too, not only their rows: the whole board is the skeleton's markup.
    expect(once(<BlogBoard w="w" b="b" perms={["content.create"]} taskId={query ? "1" : null} />).html).toBe(shell.html);
  });
});

const customer = { id: "1", displayName: "Ana Ruiz", role: null, company: null, ownerId: null, nextAction: null, nextActionDue: null, lastActivityAt: "2026-12-01T10:00:00Z" };
const listed = (url: string) =>
  /\/customers(\?|$)/.test(url) ? Promise.resolve(json({ customers: [customer], nextCursor: null })) : /\/companies(\?|$)/.test(url) ? Promise.resolve(json({ companies: [] })) : pending();

describe("the data takes the skeleton's place", () => {
  it("in the same card, and shows at once when the view comes back", async () => {
    Object.assign(at, { path: "/crm", query: "" });
    vi.stubGlobal("fetch", vi.fn(listed));
    render(on(crm));
    const card = document.getElementById("customers-list-h");
    expect(card).not.toBeNull();
    const name = await screen.findByText("Ana Ruiz");
    expect(document.getElementById("customers-list-h")).toBe(card);
    expect(name.closest("ul")!.className).toContain("skeleton-reveal");
    expect(areas()).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Companies" }));
    fireEvent.click(screen.getByRole("button", { name: "Customers" }));
    expect(screen.getByText("Ana Ruiz").closest("ul")!.className).not.toContain("skeleton-reveal");
    expect(areas()).toEqual([]);
  });

  it("a link's customer goes from the list's wait to its own with the same skeleton", async () => {
    Object.assign(at, { path: "/crm", query: "customer=1" });
    vi.stubGlobal("fetch", vi.fn(listed));
    render(on(crm));
    const before = drawn()[1];
    await screen.findAllByText("Ana Ruiz");
    expect(said()).toEqual(["Loading the customer"]);
    expect(drawn()).toEqual([before]);
  });

  it("competitors read before show at once", async () => {
    const asked = vi.fn((url: string) => (url.endsWith("/competitors") ? Promise.resolve(json({ competitors: [{ id: "1", name: "Acme", domain: "acme.com", audit: null, lastFailure: null, mentions: null }], credits: null })) : pending()));
    vi.stubGlobal("fetch", asked);
    const panel = <CompetitorsPanel base="/kept" canRun={false} onOpen={() => {}} onFind={() => {}} />;
    const first = render(on(panel));
    const name = await screen.findByText("Acme");
    expect(name.closest("ul")!.className).toContain("skeleton-reveal");
    first.unmount();
    render(on(panel));
    expect(areas()).toEqual([]);
    expect(screen.getByText("Acme").closest("ul")!.className).not.toContain("skeleton-reveal");
  });

  it("a page of products not read yet keeps the rows on screen", async () => {
    Object.assign(at, { path: "/products", query: "" });
    const product = { id: "1", source: "MANUAL", externalId: null, sku: "S1", title: "Oak chair", url: null, category: null, materials: null, dimensions: null, certifications: null, price: "10", compareAtPrice: null, currency: "EUR", inStock: true, stockQuantity: null, stockCheckedAt: null, imageUrl: null, updatedAt: "2026-12-01T10:00:00Z" };
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url.endsWith("/products")) return Promise.resolve(json({ source: null, catalogSync: null, running: false, products: [product] }));
      if (url.includes("stock=")) return pending();
      if (url.includes("/products?")) return Promise.resolve(json({ products: [product], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 } }));
      return pending();
    }));
    const board = () => on(<ProductsBoard workspaceId="w" brandId="b" canEdit canVouch canManageCommercial canManage />);
    const { rerender } = render(board());
    const row = await screen.findByText("Oak chair");
    expect(said()).toEqual(["Loading campaigns"]);
    at.query = "stock=in";
    rerender(board());
    expect(row.closest("[aria-busy]")!.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("Oak chair")).toBe(row);
    expect(said()).toEqual(["Loading campaigns"]);
  });
});
