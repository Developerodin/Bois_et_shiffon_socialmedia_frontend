import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SearchSourceCards } from "@/components/performance/search-sources";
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
  it("says when the split starts later than the range, and when there is none", () => {
    expect(text({ branded: { branded: 1, nonBranded: 1, from: "2026-02-21" } }, "2026-01-01")).toContain("the first day Google splits them");
    expect(text({ branded: null, sources: [] })).toMatch(/doesn.+t split.+No clicks from other sources/);
  });
});
