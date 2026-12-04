import { describe, expect, it } from "vitest";
import { foundAgo } from "@/components/agents/drawer/drawer-lists";

const now = Date.parse("2026-12-04T12:00:00Z");

describe("foundAgo", () => {
  it("says today, then days, then weeks", () => {
    expect(foundAgo("2026-12-04T01:00:00Z", now)).toBe("found today");
    expect(foundAgo("2026-12-01T11:00:00Z", now)).toBe("found 3 d ago");
    expect(foundAgo("2026-10-30T12:00:00Z", now)).toBe("found 5 wk ago");
  });

  it("treats a date in the future as today and a bad date as nothing", () => {
    expect(foundAgo("2026-12-05T12:00:00Z", now)).toBe("found today");
    expect(foundAgo("not a date", now)).toBeNull();
  });
});

describe("IdeaCard", () => {
  it("renders the compact card: signals, product with SKU, platforms and actions; details closed", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { IdeaCard } = await import("@/components/agents/drawer/idea-card");
    const o = {
      id: "i1", title: "Oil an oak bed before winter", summary: "Care steps.", angle: "3 steps", channels: ["INSTAGRAM_CAROUSEL"], decision: "HOLD" as const,
      reason: "Customers ask", score: 80, timing: "Evergreen", sources: [{ url: "javascript:alert(1)", title: "bad" }], status: "NEW" as const,
      createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      products: [{ id: "p1", title: "Oak bed — 160", sku: "OB-160", imageUrl: "javascript:alert(1)", reason: "Solid oak" }],
      signals: [{ key: "product_fit" as const, because: "x" }, { key: "evergreen" as const, because: "y" }, { key: "needs_verification" as const, because: "z" }],
    };
    const noop = () => {};
    const html = renderToStaticMarkup(
      createElement(IdeaCard, { o, canSelect: true, selected: false, onToggle: noop, canDecide: true, canRead: false, deciding: null, onSet: noop, translating: false, onTranslate: noop, onShowOriginal: noop, onOpenPost: noop }),
    );
    expect(html).toContain("Strong product fit");
    expect(html).toContain("Evergreen");
    expect(html).not.toContain("Needs verification"); // two chips collapsed; the rest in Details
    expect(html).toContain("Oak bed");
    expect(html).toContain("SKU OB-160");
    expect(html).toContain("found 3 d ago");
    expect(html).toContain("Shortlist");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("javascript:"); // neither the bad thumbnail nor the bad source is rendered
  });
});
