// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { AdsTab } from "@/components/performance/ads-tab";
import type { AccountProblemId, DataSourceDto } from "@/shared";

/** How often the Meta tab asks Meta: its breakdown is a live read, so a needless one costs the ad account's allowance. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const source = (id: string, over: Partial<DataSourceDto> = {}): DataSourceDto => ({ id, kind: "META_ADS", status: "ACTIVE", lastResult: null, sync: null, syncedThrough: "2026-12-10", reportsInZone: "Asia/Kolkata", ...over });
const answer = (refuse: boolean, campaigns: object[] = []) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (url.includes("/ads/breakdown")) return refuse ? json({ detail: "Meta is busy." }, 503) : json({ breakdown: null });
    if (url.includes("/ads/summary")) return json({ totals: [], previous: [], previousRange: { from: "2026-11-01", to: "2026-11-02" }, byPlatform: [], previousCovered: true });
    if (url.includes("/ads/campaigns")) return json({ campaigns });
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

it("a live campaign without spend still gets the line saying nothing was spent; Ongoing / All reads the campaigns only", async () => {
  answer(false, [{ platform: "META", accountId: "act_1", campaignId: "c1", campaignName: "Quiet", currency: "EUR", spend: "0.00", purchases: 0, purchaseValue: "0.00", roas: null, costPerPurchase: null, impressions: 0, clicks: 0, ctr: null, cpc: null, status: "ACTIVE", deliveryStatus: null, budget: null }]);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  render(tab("2026-12-01", [source("s1")]));
  expect(await screen.findByText("No ad spend in these dates.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Quiet" })).toBeTruthy();
  const asked = (part: string) => vi.mocked(fetch).mock.calls.filter(([u]) => String(u).includes(part));
  const before = [asked("/ads/summary").length, asked("/ads/days").length];
  fireEvent.click(screen.getByRole("button", { name: "All" }));
  await waitFor(() => expect(asked("status=all")).toHaveLength(1));
  expect([asked("/ads/summary").length, asked("/ads/days").length]).toEqual(before);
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

const refused = (cause?: AccountProblemId, over: Partial<DataSourceDto> = {}) => source("s1", { label: "Shop", lastResult: { at: "2026-12-11T08:27:57Z", okAt: "2026-12-11T08:27:50Z", reason: "permission", ...(cause && { cause }), count: 0, error: "The account didn't grant access to these numbers. Reconnect it and allow access." }, ...over });
const fixTab = (canManage: boolean, s: DataSourceDto) => createElement(AdsTab, { workspaceId: "w", brandId: "b", platform: "META", range: { from: "2026-12-01", to: "2026-12-10" }, sources: [s], canManage, canSetBudgets: false, onSourceChanged: () => {} });

it("a refused sync's window shows the stored cause without asking Meta, and Sync now checks again", async () => {
  answer(false);
  render(fixTab(true, refused("meta-payment-due")));
  fireEvent.click(await screen.findByRole("button", { name: /How to fix it/ }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Payment is due on this ad account, so Meta refuses its numbers.")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Sync now" }));
  const asked = () => vi.mocked(fetch).mock.calls.map(([u, init]) => `${init?.method ?? "GET"} ${u}`);
  await waitFor(() => expect(asked().some((u) => u.startsWith("POST") && u.endsWith("/data-sources/meta-ads/sync"))).toBe(true));
  expect(asked().some((u) => /meta-ads\/accounts/.test(u))).toBe(false);
});

it.each([
  ["its account", [{ displayName: "Shop", accountId: "act_12" }, { displayName: "Other", accountId: "act_34" }], "https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=12"],
  ["an id that isn't a number", [{ displayName: "Shop", accountId: "act_12&x=1" }], "https://adsmanager.facebook.com/"],
  ["two accounts of that name", [{ displayName: "Shop", accountId: "act_12" }, { displayName: "Shop", accountId: "act_34" }], "https://adsmanager.facebook.com/"],
])("Open Ads Manager opens the account when it is known: %s", async (_, accounts, href) => {
  answer(false);
  const inner = fetch;
  const asked = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.endsWith("/connections")) return inner(url, init);
    asked();
    return new Response(JSON.stringify({ providers: [], connections: accounts.map((a, i) => ({ id: `c${i}`, provider: "META_ADS", status: "ACTIVE", ...a })) }), { status: 200, headers: { "content-type": "application/json" } });
  }));
  render(fixTab(true, refused("meta-payment-due")));
  const open = await screen.findByRole("button", { name: /How to fix it/ });
  expect(asked).not.toHaveBeenCalled(); // only when it opens
  fireEvent.click(open);
  const dialog = within(await screen.findByRole("dialog"));
  await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
  await act(() => new Promise((r) => setTimeout(r, 20)));
  expect(dialog.getByRole("link", { name: /Open Ads Manager/ }).getAttribute("href")).toBe(href);
});

it("keeps saying why while the failed sync waits to be tried again", async () => {
  answer(false);
  render(fixTab(true, refused("meta-payment-due", { sync: { state: "queued", since: null, backfill: false } })));
  expect(await screen.findByText(/^Payment is due/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /How to fix it/ }));
  expect(within(await screen.findByRole("dialog")).getByRole("button", { name: "Syncing…" })).toHaveProperty("disabled", true);
});

it("a cause this version doesn't know: the server's sentence and the link to Connections", async () => {
  answer(false);
  render(fixTab(true, refused("new-one" as AccountProblemId)));
  expect(await screen.findByText(/didn't grant access to these numbers/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open Connections" })).toBeTruthy();
});

it("Meta refused without a cause: reconnecting isn't given as the answer", async () => {
  answer(false);
  render(fixTab(true, refused()));
  expect(await screen.findByText(/^Meta refused the last sync/)).toBeTruthy();
  expect(screen.queryByText(/Reconnect it/)).toBeNull();
  expect(screen.getByRole("link", { name: "Open Connections" })).toBeTruthy();
});

it("a disconnected account doesn't show what was wrong before", async () => {
  answer(false);
  const s = refused("meta-payment-due", { disconnected: true });
  render(fixTab(true, { ...s, lastResult: { ...s.lastResult!, error: "Payment is due on this ad account, so Meta refuses its numbers." } }));
  expect(await screen.findByText(/Reconnect it and allow access/)).toBeTruthy();
  expect(screen.queryByText(/Payment is due/)).toBeNull();
  expect(screen.queryByRole("button", { name: /How to fix it/ })).toBeNull();
});

it("keeps the focus on the line when a retry succeeds while the window is open", async () => {
  answer(false);
  const view = render(fixTab(true, refused("meta-payment-due")));
  fireEvent.click(await screen.findByRole("button", { name: /How to fix it/ }));
  await screen.findByRole("dialog");
  view.rerender(fixTab(true, refused(undefined, { lastResult: { at: "2026-12-11T09:00:00Z", okAt: "2026-12-11T09:00:00Z", reason: null, count: 1, error: null } })));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).not.toBe(document.body));
  expect(document.activeElement?.textContent).toMatch(/Sync now/);
});

it("someone who can't manage connections is told who to ask", async () => {
  answer(false);
  render(fixTab(false, refused("meta-payment-due")));
  expect(await screen.findByText(/^Payment is due .* Ask someone who manages connections\.$/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /How to fix it/ })).toBeNull();
});
