import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Totals } from "@/components/performance/search-tab";
import { Search } from "@/components/performance/url-history";
import type { SearchMetrics, UrlHistoryDto } from "@/shared";

const m = (clicks: number): SearchMetrics => ({ clicks, impressions: clicks * 10, ctr: 0.1, position: 3 });

describe("Search: no 'was' figures when the previous period starts before the site's data (owner)", () => {
  it("the tab's totals show 'was' only with a previous period to compare", () => {
    expect(renderToStaticMarkup(createElement(Totals, { now: m(40), before: m(20) }))).toContain("was 20");
    expect(renderToStaticMarkup(createElement(Totals, { now: m(40), before: undefined }))).not.toContain("was ");
  });

  it("the URL history says where the data starts and drops 'was' when it can't compare", () => {
    const search: NonNullable<UrlHistoryDto["search"]> = {
      totals: m(40), previous: m(0), previousRange: { from: "2025-11-01", to: "2026-10-31" }, days: [], topQueries: [],
      dataFrom: "2026-09-09", previousCovered: false,
    };
    const hidden = renderToStaticMarkup(createElement(Search, { search }));
    expect(hidden).toContain("Search Console data from 9 Sept 2026");
    expect(hidden).not.toContain("was ");
    const shown = renderToStaticMarkup(createElement(Search, { search: { ...search, previous: m(20), previousCovered: true } }));
    expect(shown).toContain("was 20");
    expect(shown).not.toContain("Search Console data from");
  });
});
