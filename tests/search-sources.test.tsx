import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BrandedRevenueTable, SearchSourceCards } from "@/components/performance/search-sources";
import type { SearchSourcesDto } from "@/shared";

const text = (d: Partial<SearchSourcesDto>, from = "2026-11-01") =>
  renderToStaticMarkup(<SearchSourceCards from={from} d={{ hasSite: true, branded: { branded: 25, nonBranded: 75, from: "2026-11-01" }, sources: [{ type: "image", clicks: 2210 }, { type: "webMultimodal", clicks: 361 }], ...d }} />).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the Search Console cards", () => {
  it("shows the branded split and the other sources", () => {
    const t = text({});
    expect(t).toContain("Branded 25 25%");
    expect(t).toContain("Non-branded 75 75%");
    expect(t).toMatch(/Image search 2.210/);
    expect(t).toContain("Multimodal (Lens, Circle to Search) 361");
    expect(t).not.toContain("the first day Google splits them");
  });
  it("says from which day the other sources are counted when Google has nothing older", () => {
    expect(text({ from: "2025-08-21" }, "2025-03-27")).toMatch(/Counted from .*2025.*\. Google has nothing older\./);
    expect(text({})).not.toContain("nothing older");
  });
  it("says when the split starts later than the range, and when there is none", () => {
    expect(text({ branded: { branded: 1, nonBranded: 1, from: "2026-02-21" } }, "2026-01-01")).toContain("the first day Google splits them");
    expect(text({ branded: null, sources: [] })).toMatch(/doesn.+t split.+No clicks from other sources/);
  });
});

describe("revenue by who finds the page", () => {
  const part = (revenue: number, purchases: number) => ({ revenue, purchases, pages: 1 });
  it("shows the three real amounts, or why there are none", () => {
    const t = renderToStaticMarkup(<BrandedRevenueTable d={{ why: null, report: { from: "2026-11-16", to: "2026-12-13", currency: "EUR", total: { revenue: 1000, purchases: 7 }, branded: part(300, 1), nonBranded: part(200, 2), unknown: part(500, 4) } }} />).replace(/<[^>]+>/g, " ");
    for (const s of ["300", "200", "500", "Can&#x27;t tell"]) expect(t).toContain(s);
    expect(renderToStaticMarkup(<BrandedRevenueTable d={{ why: "different-sites", report: null }} />)).toContain("same pages");
  });
});
