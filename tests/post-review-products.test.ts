import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProductCards, type ProductCardData } from "@/components/workspace/post-review/product-cards";
import { BriefSection } from "@/components/workspace/post-review/brief-section";

const p = (over: Partial<ProductCardData> = {}): ProductCardData => ({ id: "p1", name: "Oslo TV unit", gone: false, imageUrl: "https://cdn.example/oslo.jpg", url: "https://shop.example/oslo", sku: "OSLO-1", price: "499", currency: "EUR", inStock: true, ...over });
const html = (products: ProductCardData[], issues?: { productId?: string; message: string; refuses: boolean }[]) => renderToStaticMarkup(createElement(ProductCards, { products, issues }));

describe("product cards", () => {
  it("show the picture, name, SKU, price, stock and a checked link out without a referrer", () => {
    const out = html([p()]);
    expect(out).toContain('src="https://cdn.example/oslo.jpg"');
    expect(out).toContain('referrerPolicy="no-referrer"');
    expect(out).toContain("Oslo TV unit");
    expect(out).toContain("SKU OSLO-1");
    expect(out).toContain("499");
    expect(out).toContain("In stock");
    expect(out).toContain('href="https://shop.example/oslo"');
    expect(out).toContain('rel="noopener noreferrer"');
  });
  it("never links a javascript: URL or shows a non-https picture", () => {
    const out = html([p({ url: "javascript:alert(1)", imageUrl: "http://cdn.example/x.jpg" })]);
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain("http://cdn.example");
  });
  it("names a product gone from the catalogue, and puts a gate issue on its own card", () => {
    const out = html([p(), p({ id: "p2", name: "Old chair", gone: true })], [{ productId: "p2", message: "Old chair is no longer sold", refuses: true }]);
    expect(out).toContain("No longer in the catalogue");
    expect(out.indexOf("Old chair is no longer sold")).toBeGreaterThan(out.indexOf("Old chair<"));
  });
  it("shows two, the rest behind Show all", () => {
    const out = html([p(), p({ id: "p2", name: "B" }), p({ id: "p3", name: "C" })]);
    expect(out).toContain("Show all 3");
    expect(out).not.toContain(">C<");
  });
  it("sit at the top of the brief section, which then reads Product and brief", () => {
    const out = renderToStaticMarkup(createElement(BriefSection, { brief: { keyMessage: "M" }, products: [p()] }));
    expect(out).toContain("Product and brief");
    expect(out.indexOf("Oslo TV unit")).toBeLessThan(out.indexOf(">M<"));
  });
});
