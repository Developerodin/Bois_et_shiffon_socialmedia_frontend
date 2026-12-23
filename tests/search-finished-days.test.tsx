// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiReport } from "@/components/performance/ai-tab";
import { SearchSourceCards } from "@/components/performance/search-sources";
import { SearchTab } from "@/components/performance/search-tab";
import type { DataSourceDto, SearchAiDto, SearchSourcesDto } from "@/shared";

/** The pages say up to which day Google's figures go, and never call a day it is still counting empty. */
vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
afterEach(cleanup);
const NOT_YET = "Google hasn't finished counting these days yet";
const m = { clicks: 0, impressions: 0, ctr: null, position: null };

async function tab(reportedThrough: string | null, from = "2026-12-14") {
  const range = { from, to: "2026-12-20" };
  const summary = { range, previousRange: range, days: [], totals: m, previous: m, previousCovered: false, dataFrom: "2026-01-01", historyRead: true };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.includes("/summary") ? summary : url.includes("/pages") ? { pages: [], nextCursor: null } : url.includes("/queries") ? { queries: [], nextCursor: null, coverage: { clicks: null }, since: null } : { alerts: [] })));
  const source = { id: "s", kind: "SEARCH_CONSOLE", status: "ACTIVE", sync: null, syncedThrough: "2026-12-22", reportedThrough, lastResult: null } as unknown as DataSourceDto;
  const { container } = render(<SearchTab workspaceId="w" brandId="b" range={range} source={source} canManage={false} canMakeTasks={false} canWriteArticles={false} onSourceChanged={() => {}} />);
  await screen.findByText(/No numbers for these days|hasn't finished/);
  return container.textContent!;
}

describe("Search", () => {
  it("says up to which day its numbers go, and nothing before the first sync", async () => {
    const text = await tab("2026-12-20");
    expect(text).toContain("Numbers up to 20 Dec 2026. Google takes 2 to 3 days to finish counting a day.");
    expect(text).not.toContain("still settling");
    cleanup();
    expect(await tab(null)).not.toContain("Numbers up to");
  });
  it("says when Google has finished none of the days", async () => {
    expect(await tab("2026-12-19", "2026-12-20")).toContain(NOT_YET);
  });
});

describe("AI results", () => {
  const f = { clicks: 0, impressions: 0, ctr: null };
  const r: NonNullable<SearchAiDto["report"]> = { from: "2026-12-21", to: "2026-12-22", totals: f, previous: null, previousRange: { from: "2026-12-19", to: "2026-12-20" }, allClicks: 0, days: [], pages: [], countries: [], devices: [], places: [] };
  it("says when Google has finished none of the days, instead of that there are no AI results", () => {
    const { container } = render(<AiReport r={r} to={r.to} />);
    expect(container.textContent).toContain(NOT_YET);
    expect(container.textContent).not.toContain("no AI results");
  });
});

describe("the Search Console cards beside Google Analytics", () => {
  const text = (d: Partial<SearchSourcesDto>, from: string) =>
    render(<SearchSourceCards from={from} d={{ hasSite: true, branded: { branded: 1, nonBranded: 1, from }, sources: [{ type: "image", clicks: 5 }], ...d }} />).container.textContent!;
  it("say up to which day they count when that is before the last one asked", () => {
    expect(text({ to: "2026-12-20" }, "2026-12-01").split("Counted up to")).toHaveLength(3);
    cleanup();
    expect(text({}, "2026-12-01")).not.toContain("Counted up to");
  });
  it("say when Google has finished none of the days", () => {
    const t = text({ branded: null, sources: [], to: "2026-12-20" }, "2026-12-21");
    expect(t.split(NOT_YET)).toHaveLength(3);
    expect(t).not.toMatch(/Counted up to|No clicks from other sources|doesn't split/);
  });
});
