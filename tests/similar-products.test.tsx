// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SimilarButton } from "@/components/products/similar";

/** The Similar button's panel: what it asks for, prices without VAT and their difference, links, and nothing found. */
const item = (id: string, o: object = {}) => ({ id, title: `Table ${id}`, url: `https://shop.fr/${id}`, imageUrl: null, price: "100.00", shopPrice: null, currency: "EUR", ...o });
let answer: [number, unknown];
const asked: string[] = [];
const open = (o: object = {}) => {
  vi.stubGlobal("fetch", vi.fn(async (u: string) => (asked.push(String(u)), new Response(JSON.stringify(answer[1]), { status: answer[0], headers: { "content-type": "application/json" } }))));
  render(<SimilarButton href="/api/x/products/p1" title="Table p1" {...o} />);
  expect(asked).toEqual([]); // nothing is read before the click
  fireEvent.click(screen.getByRole("button", { name: "Similar to Table p1" }));
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); asked.length = 0; });

it("lists each shop's products with the price difference and the shop's own price", async () => {
  answer = [200, { product: item("p1"), shops: [{ id: "c", name: "Camif", products: [item("a", { price: "80.00", shopPrice: "96.00" }), item("b", { price: "150.00" }), item("s"), item("n", { price: null, url: "javascript:1" }), item("u", { currency: "USD" }), item("x", { title: "Chaise (lot de 2)", price: "180.00" }), item("y", { title: "Chaise (x2) AUREN", price: "180.00" })] }] }];
  open();
  expect((await screen.findByRole("region", { name: "Camif" })).textContent).toMatch(/80\.00.*20\.00 less.*96\.00 in the shop, incl\. VAT/);
  expect(asked).toEqual(["/api/x/products/p1/similar"]);
  const text = (t: string) => screen.getByText(t).closest("li")!.textContent!;
  expect(text("Table b")).toMatch(/50\.00 more/);
  expect(text("Table s")).toContain("Same price");
  expect(text("Table n")).toBe("Table n—");
  expect(text("Table u")).not.toMatch(/more|less|Same/); // another currency isn't compared
  for (const t of ["Chaise (lot de 2)", "Chaise (x2) AUREN"]) expect(text(t)).not.toMatch(/more|less|Same/); // a set isn't compared with one
  expect(screen.queryByRole("link", { name: "Table n" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Similar at competitors" })).toBeTruthy();
});
it("says when there is nothing, from a competitor's product", async () => {
  answer = [200, { product: item("p1"), shops: [] }];
  open({ theirs: true });
  expect(await screen.findByText("No similar product found.")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Similar in our shop" })).toBeTruthy();
});
