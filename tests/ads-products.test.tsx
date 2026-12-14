// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CampaignProducts } from "@/components/performance/ads-products";
import type { AdsCampaignProduct, AdsCampaignProductsDto } from "@/shared";

/** The campaign panel's Products section: one read per campaign, every state worded, 403 hidden, the switch and Show all local. */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const answer = (status: number, body: unknown) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }));
  return asked;
};
const GOOGLE = { platform: "GOOGLE" as const, accountId: "1234567890", campaignId: "222" };
const META = { platform: "META" as const, accountId: "act_1", campaignId: "c1" };
const el = (campaign: typeof GOOGLE | typeof META = GOOGLE) => createElement(CampaignProducts, { base: "/api/v1/workspaces/w/brands/b", campaign: { ...campaign } });
const t = (cost: string, clicks = 1, conversions = "0.00") => ({ cost, clicks, conversions });
const item = (i: number, o: Partial<AdsCampaignProduct> = {}): AdsCampaignProduct => ({
  productId: `p${i}`, name: `Product ${i}`, imageUrl: null, variants: 1, stock: null, removed: false, last30: t(String(100 - i)), last7: t(String(i)), ...o,
});
const dto = (list: AdsCampaignProduct[], o: Partial<NonNullable<AdsCampaignProductsDto["products"]>> = {}): AdsCampaignProductsDto => ({
  products: { readAt: "2026-12-14T02:10:00.000Z", currency: "EUR", timeZone: "Europe/Paris", source: "SHOPPING", list, unmatched: list.filter((p) => !p.productId && !p.removed).length, ...o },
});
const names = () => screen.getAllByRole("listitem").map((li) => within(li).getByTestId("product-name").textContent);

describe("CampaignProducts", () => {
  it("asks once for the campaign by its ids and shows 10, then Show all (N); the switch and Show all ask nothing", async () => {
    const asked = answer(200, dto(Array.from({ length: 12 }, (_, i) => item(i))));
    const view = render(el());
    expect(screen.getByRole("status")).toBeTruthy();
    await screen.findByText("Product 0");
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "Show all (12)" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    fireEvent.click(screen.getByLabelText("7 days"));
    expect(names().slice(0, 3)).toEqual(["Product 11", "Product 10", "Product 9"]);
    view.rerender(el());
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(asked).toEqual(["/api/v1/workspaces/w/brands/b/ads/products?platform=GOOGLE&accountId=1234567890&campaignId=222"]);
  });

  it("a product without 7-day figures shows a dash and sorts last in 7 days", async () => {
    answer(200, dto([item(1, { last7: t("0.00", 0) }), item(2)]));
    render(el());
    await screen.findByText("Product 1");
    fireEvent.click(screen.getByLabelText("7 days"));
    expect(names()).toEqual(["Product 2", "Product 1"]);
    expect(within(screen.getAllByRole("listitem")[1]!).getByText("—")).toBeTruthy();
  });

  it("marks out of stock, variants, not in your catalogue and a removed product; money in the account currency", async () => {
    answer(200, dto([
      item(1, { stock: "out", variants: 3, last30: t("12.5", 4, "1.00") }),
      item(2, { productId: null, name: "Mystery Lamp" }),
      item(3, { productId: null, removed: true, name: "a removed product" }),
      item(4),
    ]));
    render(el());
    const first = (await screen.findByText("Product 1")).closest("li")!;
    expect(within(first).getByText("Out of stock")).toBeTruthy();
    expect(within(first).getByText("· 3 variants")).toBeTruthy();
    expect(within(first).getByText((12.5).toLocaleString(undefined, { style: "currency", currency: "EUR" }))).toBeTruthy();
    expect(within(screen.getByText("Mystery Lamp").closest("li")!).getByText("Not in your catalogue")).toBeTruthy();
    expect(within(screen.getByText("a removed product").closest("li")!).queryByText("Not in your catalogue")).toBeNull();
    expect(within(screen.getByText("Product 4").closest("li")!).queryByText("Out of stock")).toBeNull();
    expect(screen.getByText("1 not in your catalogue")).toBeTruthy();
    expect(screen.getByText("Stock is the shop's today; figures are for past days.")).toBeTruthy();
    expect(screen.getByText(/^Read from Google at .+ \(your time\)\. Figures are Google's, up to the end of the day before the read, in the ad account's time zone \(Europe\/Paris\)\. Conversions as Google counts them\.$/)).toBeTruthy();
  });

  it("200 products say Top 200 by cost", async () => {
    answer(200, dto(Array.from({ length: 200 }, (_, i) => item(i))));
    render(el());
    await screen.findByText("Product 0");
    expect(screen.getByText("Top 200 by cost")).toBeTruthy();
  });

  it.each([
    [{ products: null, reason: "removed" }, "This campaign was removed, so its products aren't read."],
    [{ products: null, reason: "not_connected" }, "Its ad account isn't connected any more."],
    [{ products: null, reason: "not_read_yet" }, "Products are read once a day with the Google Ads sync. Check back tomorrow."],
    [{ products: null, reason: "no_products" }, "Google reported no products for this campaign in the last 30 days."],
  ] as const)("%o says so", async (body, text) => {
    answer(200, body);
    render(el());
    await screen.findByText(text);
  });

  it("a 404 is 'not available yet'; a 403 shows nothing", async () => {
    answer(404, { title: "Not found", detail: "Not found" });
    render(el());
    await screen.findByText("Products aren't available for this campaign yet.");
    cleanup();
    answer(403, { detail: "Missing permission" });
    const { container } = render(el());
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });

  it("a Meta campaign renders no section and asks nothing", async () => {
    const asked = answer(200, dto([item(1)]));
    const { container } = render(el(META));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(container.innerHTML).toBe("");
    expect(asked).toEqual([]);
  });
});
