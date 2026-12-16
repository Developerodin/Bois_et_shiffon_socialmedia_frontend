// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sortRows } from "@/components/performance/ads-days";
import { AdsDaysSection, DaysTable } from "@/components/performance/ads-days-view";
import type { AdsDaysCurrency, AdsDaysDto, AdsFigures, AdsGridDay } from "@/shared";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const fig = (purchases: number, clicks: number, impressions: number, cpc: string | null, spend = "10.00"): AdsFigures => ({
  currency: "EUR", spend, purchases, purchaseValue: "40.00", roas: 4, costPerPurchase: purchases ? "10.00" : null, impressions, clicks, ctr: impressions ? clicks / impressions : null, cpc, cpm: "5.00",
});
const day = (d: string, f: AdsFigures | null, state: AdsGridDay["state"] = "full"): AdsGridDay => ({ day: d, state, missing: state === "unsynced" ? ["META"] : [], figures: f });
// Totals as the server sends them: ratios from the sums (CTR = 60 ÷ 3,000 = 2.00 %), never a sum or mean of the days'.
const totals: AdsFigures = { ...fig(6, 60, 3000, "0.50", "30.00"), purchaseValue: "120.00" };
const c: AdsDaysCurrency = {
  currency: "EUR",
  totals,
  days: [day("2026-11-01", fig(1, 10, 2000, "1.00")), day("2026-11-02", fig(3, 40, 500, null)), day("2026-11-03", fig(2, 10, 500, "2.00")), day("2026-11-04", null, "unsynced")],
};
const rowDays = (el: HTMLElement) => [...el.querySelectorAll("tbody th")].map((th) => th.textContent!.match(/\d+ Nov/)![0]);
const heads = (el: HTMLElement) => [...el.querySelectorAll("thead th")].map((th) => th.textContent!.replace(/[▾▴]/g, "").trim());

describe("the Days table: order, sort and Grand total (R1)", () => {
  it("columns in the screen order with the Q2 words", () => {
    const { container } = render(h(DaysTable, { c }));
    expect(heads(container)).toEqual(["Day", "Orders", "Cost", "Impressions", "Order value", "Average CPC", "Clicks", "ROAS", "CTR", "CPM", "Cost per order"]);
  });

  it("draws the pinned column's edge inside the cell, once something is under it (a cell's shadow isn't painted here)", () => {
    const { container } = render(h(DaysTable, { c }));
    const pinned = () => container.querySelector("tbody th")!.className;
    expect(pinned()).not.toMatch(/shadow|after:bg-border/);
    const box = container.querySelector("table")!.closest<HTMLElement>("[tabindex]")!;
    box.scrollLeft = 40;
    fireEvent.scroll(box);
    expect(pinned()).toContain("after:bg-border");
  });

  it("sorts by day newest first by default; a number column highest first, then reversed; dashes last both ways", () => {
    const { container, getByRole } = render(h(DaysTable, { c }));
    expect(rowDays(container)).toEqual(["3 Nov", "2 Nov", "1 Nov"]);
    const sorted = () => [...container.querySelectorAll("thead th[aria-sort]")];
    expect(sorted().map((th) => [th.textContent!.replace(/[▾▴]/g, "").trim(), th.getAttribute("aria-sort")])).toEqual([["Day", "descending"]]);
    expect(container.querySelector("caption")!.textContent).toBe("Days, sorted by day, newest first");

    fireEvent.click(getByRole("button", { name: "Orders" }));
    expect(rowDays(container)).toEqual(["2 Nov", "3 Nov", "1 Nov"]);
    expect(sorted().map((th) => th.getAttribute("aria-sort"))).toEqual(["descending"]);
    expect(sorted()[0].textContent).toContain("Orders");
    expect(container.querySelector("caption")!.textContent).toBe("Days, sorted by Orders, highest first");
    fireEvent.click(getByRole("button", { name: "Orders" }));
    expect(rowDays(container)).toEqual(["1 Nov", "3 Nov", "2 Nov"]);
    expect(sorted()[0].getAttribute("aria-sort")).toBe("ascending");

    fireEvent.click(getByRole("button", { name: "Average CPC" }));
    expect(rowDays(container)).toEqual(["3 Nov", "1 Nov", "2 Nov"]); // 2 Nov has no CPC: last
    fireEvent.click(getByRole("button", { name: "Average CPC" }));
    expect(rowDays(container)).toEqual(["1 Nov", "3 Nov", "2 Nov"]); // still last

    fireEvent.click(getByRole("button", { name: "Day" }));
    expect(rowDays(container)).toEqual(["3 Nov", "2 Nov", "1 Nov"]);
    fireEvent.click(getByRole("button", { name: "Day" }));
    expect(rowDays(container)).toEqual(["1 Nov", "2 Nov", "3 Nov"]);
  });

  it("sorting is a pure function of the rows", () => {
    const rows = c.days.filter((d) => d.figures);
    expect(sortRows(rows, { key: "clicks", dir: "desc" }).map((r) => r.day)).toEqual(["2026-11-02", "2026-11-03", "2026-11-01"]); // a tie keeps newest first
    expect(sortRows(rows, { key: "day", dir: "asc" }).map((r) => r.day)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
    expect(rows.map((r) => r.day)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]); // not mutated
  });

  it("the Grand total row is the server's totals (CTR = Σclicks ÷ Σimpressions), sticky at the bottom", () => {
    const { container } = render(h(DaysTable, { c }));
    const foot = container.querySelector("tfoot")!;
    expect(foot.className).toContain("sticky");
    expect(foot.className).toContain("bottom-0");
    const th = foot.querySelector('th[scope="row"]')!;
    expect(th.textContent).toBe("Grand total");
    const cells = [...foot.querySelectorAll("td")].map((td) => td.textContent);
    expect(cells[0]).toBe("6"); // orders
    expect(cells[1]).toBe("€30.00");
    expect(cells[7]).toBe("2.00%"); // not the mean of 0.50 %, 8.00 % and 2.00 %
    const weekly = render(h(DaysTable, { c: { ...c, weeks: [{ ...day("2026-10-26", fig(6, 60, 3000, "0.50")), days: 7 }] } }));
    expect(within(weekly.container).getByText("Grand total (all days)")).toBeTruthy();
  });

  it("sort buttons are 44 px tall on a phone", () => {
    const { getByRole } = render(h(DaysTable, { c }));
    expect(getByRole("button", { name: "Orders" }).className).toContain("max-sm:min-h-11");
  });
});

describe("the campaign panel (smoke)", () => {
  it("opens with the stacked cost and ROAS chart and the same sortable Days table with its Grand total", async () => {
    const { CampaignPeek } = await import("@/components/performance/ads-days-view");
    const dto: AdsDaysDto = { currencies: [c], synced: { META: { from: "2026-06-01", through: "2026-11-30" } } };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes("/ads/days") ? dto : { targeting: null }), { status: 200, headers: { "content-type": "application/json" } })));
    const view = render(h(CampaignPeek, { base: "/b", range: { from: "2026-11-01", to: "2026-11-04" }, campaigns: null, open: { platform: "META", accountId: "act_1", campaignId: "9" }, onClose: () => {}, canManage: true }));
    await waitFor(() => expect(view.container.ownerDocument.body.textContent).toContain("Grand total"));
    const body = view.container.ownerDocument.body;
    expect(body.querySelector('[role="group"][aria-label^="Cost and ROAS per day"]')).toBeTruthy();
    expect(within(body).getByRole("button", { name: "Orders" })).toBeTruthy();
    await act(() => new Promise((r) => setTimeout(r, 10)));
  });
});

describe("the Days table's Meta funnel (R4 fix M1)", () => {
  const fun = (f: AdsFigures, adds: number | null, pay: number | null, missing = 0): AdsFigures => ({ ...f, addsToCart: adds, paymentInfo: pay, funnelMissing: missing });
  const meta: AdsDaysCurrency = {
    ...c,
    totals: fun(totals, null, null, 1),
    days: [day("2026-11-01", fun(fig(1, 10, 2000, "1.00"), 12, 4)), day("2026-11-02", fun(fig(3, 40, 500, null), null, null, 1)), day("2026-11-03", fun(fig(2, 10, 500, "2.00"), 30, 9))],
  };
  const cellsOf = (tr: Element) => [...tr.querySelectorAll("td")].map((td) => td.textContent);

  it("Meta: Add to carts and Payment info after Cost per order (the export's order); — for a day not read and in the total when funnelMissing", () => {
    const { container } = render(h(DaysTable, { c: meta, funnel: true }));
    expect(heads(container).slice(-3)).toEqual(["Cost per order", "Add to carts", "Payment info"]);
    const rows = [...container.querySelectorAll("tbody tr")];
    expect(rows.map((r) => cellsOf(r).slice(-2))).toEqual([["30", "9"], ["—", "—"], ["12", "4"]]);
    expect(cellsOf(container.querySelector("tfoot tr")!).slice(-2)).toEqual(["—", "—"]);
  });

  it("Meta: the total reads the sums once every day is read", () => {
    const { container } = render(h(DaysTable, { c: { ...meta, totals: fun(totals, 42, 13) }, funnel: true }));
    expect(cellsOf(container.querySelector("tfoot tr")!).slice(-2)).toEqual(["42", "13"]);
  });

  it("sorting by Add to carts puts a day not read last, both ways", () => {
    const { container, getByRole } = render(h(DaysTable, { c: meta, funnel: true }));
    fireEvent.click(getByRole("button", { name: /Add to carts/ }));
    expect(rowDays(container)).toEqual(["3 Nov", "1 Nov", "2 Nov"]);
    fireEvent.click(getByRole("button", { name: /Add to carts/ }));
    expect(rowDays(container)).toEqual(["1 Nov", "3 Nov", "2 Nov"]);
  });

  it("the tab's Days section: the funnel columns on Meta, not on Google", () => {
    const dto = (platform: "META" | "GOOGLE"): AdsDaysDto => ({ currencies: [meta], synced: { [platform]: { from: "2026-10-01", through: "2026-11-30" } } });
    const section = (platform: "META" | "GOOGLE") => render(h(AdsDaysSection, { days: dto(platform), base: "/b", range: { from: "2026-11-01", to: "2026-11-03" }, platform }));
    const m = section("META");
    expect(heads(m.container.querySelector("table")!)).toContain("Add to carts");
    cleanup();
    const g = section("GOOGLE");
    expect(heads(g.container.querySelector("table")!)).not.toContain("Add to carts");
  });

  it("Google (no funnel): no Add to carts or Payment info columns", () => {
    const { container } = render(h(DaysTable, { c: meta }));
    expect(heads(container)).not.toContain("Add to carts");
    expect(heads(container)).not.toContain("Payment info");
  });
});

