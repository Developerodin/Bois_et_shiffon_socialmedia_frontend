import { describe, expect, it } from "vitest";
import { footerLines, hasWindow, productFigures, sortedFor } from "@/components/performance/ads-products-lines";
import type { AdsCampaignProduct, AdsCampaignProductsDto } from "@/shared";

/** The campaign panel's Products section, pure: the window pick and sort, figures, the footer. */
const t = (cost: string, clicks = 1, conversions = "0.00") => ({ cost, clicks, conversions });
const p = (name: string, last30: ReturnType<typeof t>, last7: ReturnType<typeof t>, o: Partial<AdsCampaignProduct> = {}): AdsCampaignProduct => ({
  productId: name, name, imageUrl: null, variants: 1, stock: null, removed: false, last30, last7, ...o,
});
const NONE = t("0.00", 0);
const products = (o: Partial<NonNullable<AdsCampaignProductsDto["products"]>> = {}): NonNullable<AdsCampaignProductsDto["products"]> => ({
  readAt: "2026-12-14T02:10:00.000Z", currency: "EUR", timeZone: "Europe/Paris", source: "SHOPPING", list: [], unmatched: 0, ...o,
});

describe("sortedFor", () => {
  it("30 days keeps the server's order; 7 days sorts by 7-day cost and puts products without 7-day figures last", () => {
    const list = [p("a", t("9.00"), t("1.00")), p("b", t("5.00"), NONE), p("c", t("4.00"), t("3.00")), p("d", t("1.00"), t("1.00"))];
    expect(sortedFor(list, "30").map((x) => x.name)).toEqual(["a", "b", "c", "d"]);
    expect(sortedFor(list, "7").map((x) => x.name)).toEqual(["c", "a", "d", "b"]);
    expect(hasWindow(list[1]!, "7")).toBe(false);
    expect(hasWindow(list[1]!, "30")).toBe(true);
  });
});

describe("productFigures", () => {
  it("money in the account currency, clicks and conversions; a missing window is a dash", () => {
    const x = p("a", t("1234.5", 12, "1.50"), NONE);
    const f = productFigures(x, "30", "EUR");
    expect(f.cost).toBe((1234.5).toLocaleString(undefined, { style: "currency", currency: "EUR" }));
    expect([f.clicks, f.conversions]).toEqual(["12 clicks", "1.5 conversions"]);
    expect(productFigures(x, "7", "EUR")).toEqual({ cost: "—", clicks: null, conversions: null });
    expect(productFigures(p("b", t("1.00", 1, "1.00"), NONE), "30", "USD")).toMatchObject({ clicks: "1 click", conversions: "1 conversion" });
  });
});

describe("footerLines", () => {
  it("the source, the read time in local time with the account zone named, Google's conversions; stock and unmatched only when there", () => {
    const lines = footerLines(products());
    const time = new Date("2026-12-14T02:10:00.000Z");
    expect(lines).toEqual([
      "From Google's Shopping data",
      `Read from Google at ${time.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })} on ${time.toLocaleDateString(undefined, { day: "numeric", month: "short" })} (your time). Figures are Google's, up to the end of the day before the read, in the ad account's time zone (Europe/Paris). Conversions as Google counts them.`,
    ]);
    const more = footerLines(products({ source: "URL", timeZone: null, unmatched: 4, list: [p("a", t("1.00"), NONE, { stock: "out" })] }));
    expect(more[0]).toBe("From the product pages the ads link to");
    expect(more[1]).toContain("in the ad account's time zone. Conversions");
    expect(more.slice(2)).toEqual(["Stock is the shop's today; figures are for past days.", "4 not in your catalogue"]);
  });
});
