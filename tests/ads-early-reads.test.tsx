// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdsTab } from "@/components/performance/ads-tab";
import type { AdBudgetPlatform, DataSourceDto } from "@/shared";

/** When the Meta tab starts its two live reads (reach, breakdown), how often, and what they can do to the figures. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const FIGURES = ["/ads/summary", "/ads/days", "/ads/campaigns"];
const LIVE = ["/ads/reach", "/ads/breakdown"];
const source = (over: Partial<DataSourceDto> = {}): DataSourceDto => ({ id: "s1", kind: "META_ADS", status: "ACTIVE", lastResult: null, sync: null, syncedThrough: "2026-12-10", reportsInZone: "UTC", ...over });
const figure = { currency: "EUR", spend: "100.00", purchases: 4, purchaseValue: "400.00", roas: 4, costPerPurchase: "25.00", impressions: 2000, clicks: 40, ctr: 0.02, cpc: "2.50" };
const REACH: Record<string, number> = { "2026-12-01": 111, "2026-12-04": 444 };

/** Answers wait while their part of the address is in `held`; `release` lets them go. `refuse`: these answer 503. */
const server = ({ hold = [], refuse = [] }: { hold?: string[]; refuse?: string[] } = {}) => {
  const asked: string[] = [];
  const held = new Set(hold);
  const waiting: { part: string; go: () => void }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = String(input);
    asked.push(url);
    const part = [...held].find((h) => url.includes(h));
    if (part) await new Promise<void>((go) => waiting.push({ part, go }));
    const refused = refuse.some((r) => url.includes(r));
    const from = new URL(url, "http://x").searchParams.get("from")!;
    const range = { from, to: "2026-12-10" };
    const body = refused ? { detail: "Meta is busy." }
      : url.includes("/ads/summary") ? { totals: [figure], previous: [], previousRange: { from: "2026-11-01", to: "2026-11-02" }, byPlatform: [], previousCovered: false }
      : url.includes("/ads/campaigns") ? { campaigns: [{ ...figure, platform: "META", accountId: "act_1", campaignId: "c1", campaignName: `Sale from ${from}`, status: "ACTIVE", deliveryStatus: null, budget: null, adSets: [] }] }
      : url.includes("/ads/days") ? { currencies: [], synced: { META: { from: "2026-06-01", through: "2026-12-10" } } }
      : url.includes("/ads/reach") ? { reach: { range, readAt: "2026-12-11T10:00:00Z", account: { reach: REACH[from], frequency: 1.5 }, campaigns: { c1: { reach: REACH[from], frequency: 1.5 } }, adSets: {} } }
      : { breakdown: null, connections: [], providers: [], budgets: [], pacing: [] };
    return new Response(JSON.stringify(body), { status: refused ? 503 : 200, headers: { "content-type": "application/json" } });
  }));
  return {
    asked,
    live: (part: string) => asked.filter((u) => u.includes(part)).map((u) => new URL(u, "http://x").searchParams.get("from")),
    hold: (...parts: string[]) => parts.forEach((p) => held.add(p)),
    release: (...parts: string[]) => { for (const p of parts) { held.delete(p); for (const w of waiting) if (w.part === p) w.go(); } },
  };
};
const tab = (from = "2026-12-01", sources = [source()], platform: AdBudgetPlatform = "META") => <AdsTab workspaceId="w" brandId="b" platform={platform} range={{ from, to: "2026-12-10" }} sources={sources} canManage={false} canSetBudgets={false} onSourceChanged={() => {}} />;
const settle = () => act(() => new Promise((r) => setTimeout(r, 40)));
const reachShown = () => [...document.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].at(-2)?.textContent);

it("both start with the figures, after them in line, and are asked once", async () => {
  const s = server({ hold: FIGURES });
  render(tab());
  await settle();
  for (const part of LIVE) expect(s.live(part)).toEqual(["2026-12-01"]);
  const at = (part: string) => s.asked.findIndex((u) => u.includes(part));
  expect(Math.max(...FIGURES.map(at))).toBeLessThan(Math.min(...LIVE.map(at)));
  s.release(...FIGURES);
  await screen.findByRole("button", { name: "Sale from 2026-12-01" });
  await waitFor(() => expect(reachShown()).toEqual(["111"]));
  await settle();
  for (const part of LIVE) expect(s.live(part)).toHaveLength(1);
});

it.each([["Google", [source({ kind: "GOOGLE_ADS" })], "GOOGLE"], ["no account", [], "META"], ["an account switched off", [source({ status: "OFF" })], "META"]] as const)("neither is asked: %s", async (_, sources, platform) => {
  const s = server();
  render(tab("2026-12-01", [...sources], platform));
  await settle();
  for (const part of LIVE) expect(s.live(part)).toEqual([]);
});

it.each(["refused", "never answered"])("the figures show when both are %s", async (how) => {
  const s = server(how === "refused" ? { refuse: LIVE } : { hold: LIVE });
  render(tab());
  await screen.findByRole("button", { name: "Sale from 2026-12-01" });
  await settle();
  expect(reachShown()).toEqual([how === "refused" ? "—" : "…"]);
  expect(!!screen.queryByText("Meta is busy.")).toBe(how === "refused");
  for (const part of LIVE) expect(s.live(part)).toHaveLength(1);
});

it("a new range asks each once more, with its figures; the old numbers stay under the old figures", async () => {
  const s = server();
  const view = render(tab());
  await waitFor(() => expect(reachShown()).toEqual(["111"]));
  s.hold(...FIGURES);
  view.rerender(tab("2026-12-04"));
  await settle();
  for (const part of LIVE) expect(s.live(part)).toEqual(["2026-12-01", "2026-12-04"]);
  expect(screen.getByRole("button", { name: "Sale from 2026-12-01" })).toBeTruthy();
  expect(reachShown()).toEqual(["111"]);
  s.release(...FIGURES);
  await screen.findByRole("button", { name: "Sale from 2026-12-04" });
  await waitFor(() => expect(reachShown()).toEqual(["444"]));
  for (const part of LIVE) expect(s.live(part)).toHaveLength(2);
});

it("the last range's reach never sits under the new figures while the new one is on its way", async () => {
  const s = server();
  const view = render(tab());
  await waitFor(() => expect(reachShown()).toEqual(["111"]));
  s.hold("/ads/reach");
  view.rerender(tab("2026-12-04"));
  await screen.findByRole("button", { name: "Sale from 2026-12-04" });
  expect(reachShown()).toEqual(["…"]);
});

it("the range moved by the first answer (a short history): each range once", async () => {
  const s = server({ hold: ["/ads/campaigns"] });
  const view = render(tab());
  await settle();
  view.rerender(tab("2026-12-04"));
  await settle();
  s.release("/ads/campaigns");
  await waitFor(() => expect(reachShown()).toEqual(["444"]));
  await settle();
  for (const part of LIVE) expect(s.live(part)).toEqual(["2026-12-01", "2026-12-04"]);
});

it("back to the range on screen before the other's figures came: nothing more is asked", async () => {
  const s = server();
  const view = render(tab());
  await waitFor(() => expect(reachShown()).toEqual(["111"]));
  s.hold(...FIGURES);
  view.rerender(tab("2026-12-04"));
  await settle();
  s.release(...FIGURES);
  view.rerender(tab());
  await settle();
  for (const part of LIVE) expect(s.live(part)).toEqual(["2026-12-01", "2026-12-04"]);
});

it("Ongoing / All asks neither again", async () => {
  const s = server();
  render(tab());
  await waitFor(() => expect(reachShown()).toEqual(["111"]));
  fireEvent.click(screen.getByRole("button", { name: "All" }));
  await waitFor(() => expect(s.asked.some((u) => u.includes("status=all"))).toBe(true));
  await settle();
  for (const part of LIVE) expect(s.live(part)).toHaveLength(1);
});

it("a newer synced day asks for reach again, not the breakdown", async () => {
  const s = server();
  const view = render(tab());
  await waitFor(() => expect(reachShown()).toEqual(["111"]));
  view.rerender(tab("2026-12-01", [source({ syncedThrough: "2026-12-11" })]));
  await waitFor(() => expect(s.live("/ads/reach")).toHaveLength(2));
  await settle();
  expect(s.live("/ads/breakdown")).toHaveLength(1);
});

it("another account before the figures came: the first account's answers aren't used", async () => {
  const s = server({ hold: FIGURES });
  const view = render(tab());
  await settle();
  view.rerender(tab("2026-12-01", [source({ id: "s2" })]));
  s.release(...FIGURES);
  await waitFor(() => expect(reachShown()).toEqual(["111"]));
  for (const part of LIVE) expect(s.live(part)).toHaveLength(2);
});

it("coming back to the window after a minute reads the breakdown again, not the first answer", async () => {
  const s = server();
  render(tab());
  await waitFor(() => expect(reachShown()).toEqual(["111"]));
  await settle();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
  await act(async () => void window.dispatchEvent(new Event("focus")));
  await settle();
  expect(s.live("/ads/breakdown")).toHaveLength(2);
  expect(s.live("/ads/reach")).toHaveLength(1);
});

it("a first load that failed outright: Try again brings the reach and the breakdown too, not their old failure", async () => {
  const refuse = [...FIGURES, ...LIVE];
  const s = server({ refuse });
  render(tab());
  const again = await screen.findByRole("button", { name: /try again|retry/i });
  await settle();
  refuse.length = 0;
  fireEvent.click(again);
  await screen.findByRole("button", { name: "Sale from 2026-12-01" });
  await waitFor(() => expect(reachShown()).toEqual(["111"]));
  expect(screen.queryByText("Meta is busy.")).toBeNull();
  for (const part of LIVE) expect(s.live(part)).toHaveLength(2);
});
