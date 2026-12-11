// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { AdsTab } from "@/components/performance/ads-tab";
import type { DataSourceDto } from "@/shared";

/** How often the Meta tab asks Meta: its breakdown is a live read, so a needless one costs the ad account's allowance. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const source = (id: string, over: Partial<DataSourceDto> = {}): DataSourceDto => ({ id, kind: "META_ADS", status: "ACTIVE", lastResult: null, sync: null, syncedThrough: "2026-12-10", reportsInZone: "Asia/Kolkata", ...over });
const answer = (refuse: boolean) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (url.includes("/ads/breakdown")) return refuse ? json({ detail: "Meta is busy." }, 503) : json({ breakdown: null });
    if (url.includes("/ads/summary")) return json({ totals: [], previous: [], previousRange: { from: "2026-11-01", to: "2026-11-02" }, byPlatform: [], previousCovered: true });
    if (url.includes("/ads/campaigns")) return json({ campaigns: [] });
    if (url.includes("/ads/days")) return json({ currencies: [], synced: { META: { from: "2026-06-01", through: "2026-12-10" } } });
    return json({ connections: [], providers: [], budgets: [], pacing: [] });
  }));
  return () => asked.filter((u) => u.includes("/ads/breakdown"));
};
const tab = (from: string, sources: DataSourceDto[]) =>
  createElement(AdsTab, { workspaceId: "w", brandId: "b", platform: "META", range: { from, to: "2026-12-10" }, sources, canManage: false, canSetBudgets: false, onSourceChanged: () => {} });

it("a new range asks once, for that range; a new account asks again", async () => {
  const breakdowns = answer(false);
  const view = render(tab("2026-12-01", [source("s1")]));
  await waitFor(() => expect(breakdowns()).toHaveLength(1));
  view.rerender(tab("2026-12-04", [source("s1")]));
  await waitFor(() => expect(breakdowns()).toHaveLength(2));
  await act(() => new Promise((r) => setTimeout(r, 50)));
  expect(breakdowns().map((u) => new URL(u, "http://x").searchParams.get("from"))).toEqual(["2026-12-01", "2026-12-04"]);
  view.rerender(tab("2026-12-04", [source("s1", { status: "OFF" }), source("s2")]));
  await waitFor(() => expect(breakdowns()).toHaveLength(3));
});

it("after Meta refused, coming back to the window doesn't ask again at once", async () => {
  const breakdowns = answer(true);
  render(tab("2026-12-01", [source("s1")]));
  await screen.findByText("Meta is busy.");
  // The message is drawn a moment before the effect that notes when the load ended.
  await act(() => new Promise((r) => setTimeout(r, 50)));
  for (let i = 0; i < 3; i++) await act(async () => void window.dispatchEvent(new Event("focus")));
  expect(breakdowns()).toHaveLength(1);
});

it("says when the account was disconnected", async () => {
  answer(false);
  render(tab("2026-12-01", [source("s1", { disconnected: true })]));
  expect(await screen.findByText(/was disconnected, so nothing new arrives/)).toBeTruthy();
});

const refused = source("s1", { label: "Shop", lastResult: { at: "2026-12-11T08:27:57Z", okAt: "2026-12-11T08:27:50Z", reason: "permission", count: 0, error: "The account didn't grant access to these numbers. Reconnect it and allow access." } });
const fixTab = (canManage: boolean) => createElement(AdsTab, { workspaceId: "w", brandId: "b", platform: "META", range: { from: "2026-12-01", to: "2026-12-10" }, sources: [refused], canManage, canSetBudgets: false, onSourceChanged: () => {} });

it.each([
  ["payment due", [{ id: "act_1", note: "Payment due in Meta" }], /Payment is due on this ad account/, "https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=1"],
  ["not seen", [], /can't see this ad account as active/, "https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=1"],
  ["readable again", [{ id: "act_1" }], /lets us read this account now/, null],
])("a refused sync's popup asks Meta and gives the steps: %s", async (_, accounts, found, manager) => {
  answer(false);
  const inner = fetch;
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? "GET"} ${url}`);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    if (url.includes("/meta-ads/accounts")) return json({ accounts, connectionAccountId: "act_1" });
    if (url.endsWith("/sync")) return json({ queued: true });
    if (url.endsWith("/connections")) return json({ providers: [], connections: [{ id: "c1", provider: "META_ADS", status: "ACTIVE", displayName: "Shop" }, { id: "c2", provider: "META_ADS", status: "ACTIVE", displayName: "Other" }] });
    return inner(url, init);
  }));
  render(fixTab(true));
  const open = await screen.findByRole("button", { name: "How to fix it" });
  expect(asked.some((u) => u.includes("/meta-ads/accounts"))).toBe(false); // only when it opens
  fireEvent.click(open);
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText(found);
  expect(asked.filter((u) => u.includes("/meta-ads/accounts"))).toEqual([expect.stringContaining("connectionId=c1")]);
  expect(within(dialog).queryByRole("link", { name: /Open Ads Manager/ })?.getAttribute("href") ?? null).toBe(manager);
  fireEvent.click(within(dialog).getByRole("button", { name: "Sync now" }));
  await waitFor(() => expect(asked.some((u) => u.startsWith("POST") && u.endsWith("/data-sources/meta-ads/sync"))).toBe(true));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("someone who can't manage connections is told who to ask, and Meta isn't asked", async () => {
  answer(false);
  render(fixTab(false));
  fireEvent.click(await screen.findByRole("button", { name: "How to fix it" }));
  expect(await screen.findByText(/Ask a workspace owner/)).toBeTruthy();
  expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes("/meta-ads/accounts"))).toBe(false);
});
