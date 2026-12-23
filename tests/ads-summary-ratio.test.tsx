// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AdsTab } from "@/components/performance/ads-tab";
import { PerformanceSummary } from "@/components/workspace/performance-summary";
import type { DataSourceDto } from "@/shared";

/** The Overview doesn't show shop revenue per ad spend, so it asks the server to leave it out; the Ads tab doesn't. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const source: DataSourceDto = { id: "s1", kind: "META_ADS", status: "ACTIVE", lastResult: { at: "2026-12-11T04:00:00Z", okAt: "2026-12-11T04:00:00Z", reason: null, count: 1, error: null }, sync: null, syncedThrough: "2026-12-10", reportsInZone: "UTC" };
const server = () => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    const body = url.endsWith("/data-sources") ? { sources: [source], timeZone: "UTC" } : { totals: [], previous: [], previousRange: { from: "2026-11-01", to: "2026-11-02" }, byPlatform: [], previousCovered: true, campaigns: [], currencies: [], synced: {}, breakdown: null, connections: [], providers: [], budgets: [], pacing: [] };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }));
  return () => asked.filter((u) => u.includes("/ads/summary")).map((u) => new URL(u, "http://x").searchParams.get("ratio"));
};

it("the Overview sends ratio=0", async () => {
  const summaries = server();
  render(<PerformanceSummary base="/b" ads sales={false} />);
  await waitFor(() => expect(summaries()).toEqual(["0"]));
});

it("the Ads tab doesn't", async () => {
  const summaries = server();
  render(<AdsTab workspaceId="w" brandId="b" platform="META" range={{ from: "2026-12-01", to: "2026-12-10" }} sources={[source]} canManage={false} canSetBudgets={false} onSourceChanged={() => {}} />);
  await waitFor(() => expect(summaries()).toEqual([null]));
});
