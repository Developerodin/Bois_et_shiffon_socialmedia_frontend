// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdsCampaignTable, REACH_ERROR, REACH_RECONNECT } from "@/components/performance/ads-campaign-table";
import { DAY_YEAR } from "@/components/data/day-axis";
import { AdsTab } from "@/components/performance/ads-tab";
import type { AdBudgetPlatform, AdCampaignFilter, AdsAdSetDto, AdsCampaignDto, AdsReachDto, DataSourceDto } from "@/shared";

/** R4 (Task 14b): ad sets inside Meta campaigns, reach and frequency from their own read, the Grand total. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const set = (adSetId: string, adSetName: string, spend: string): AdsAdSetDto => ({
  platform: "META", accountId: "act_1", campaignId: "c1", adSetId, adSetName, currency: "EUR", spend, purchases: 1, purchaseValue: "50.00", roas: 2, costPerPurchase: spend,
  impressions: 1000, clicks: 10, ctr: 0.01, cpc: "1.00",
});
const campaign = (campaignId: string, campaignName: string, spend: string, over: Partial<AdsCampaignDto> = {}): AdsCampaignDto => ({
  platform: "META", accountId: "act_1", campaignId, campaignName, currency: "EUR", spend, purchases: 4, purchaseValue: "400.00", roas: 4, costPerPurchase: "25.00",
  impressions: 2000, clicks: 40, ctr: 0.02, cpc: "2.50", status: "ACTIVE", deliveryStatus: null, budget: null, ...over,
});
const CAMPAIGNS = [
  campaign("c1", "TOF | Catalogue | Sale", "100.00", { adSets: [set("s1", "Women 25–44 FR", "60.00"), set("s2", "Men 25–44 FR", "40.00")] }),
  campaign("c2", "Open | Catalogue", "50.00", { purchases: 1, purchaseValue: "100.00", impressions: 1000, clicks: 10, adSets: [] }),
];
const REACH: AdsReachDto = {
  reach: {
    range: { from: "2026-11-01", to: "2026-11-28" }, readAt: "2026-11-29T10:00:00Z",
    account: { reach: 250, frequency: 2.9 },
    campaigns: { c1: { reach: 200, frequency: 2.4 }, c2: { reach: 100, frequency: 1.5 } },
    adSets: { s1: { reach: 143, frequency: 2.1 }, s2: { reach: null, frequency: null } },
  },
};

type Reply = { status: number; body: unknown } | "never";
const answer = (reach: Reply) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    if (String(url).includes("/ads/reach")) {
      if (reach === "never") return new Promise<Response>(() => {});
      return new Response(JSON.stringify(reach.body), { status: reach.status, headers: { "content-type": "application/json" } });
    }
    return new Response("{}", { status: 404 });
  }));
  return () => asked.filter((u) => u.includes("/ads/reach"));
};
const table = (over: { platform?: AdBudgetPlatform; campaigns?: AdsCampaignDto[]; filter?: AdCampaignFilter; from?: string; syncedThrough?: string | null } = {}) =>
  h(AdsCampaignTable, {
    base: "/api/v1/workspaces/w/brands/b", platform: over.platform ?? "META", range: { from: over.from ?? "2026-11-01", to: "2026-11-28" }, syncedThrough: over.syncedThrough ?? "2026-11-28",
    campaigns: over.campaigns ?? CAMPAIGNS, filter: over.filter ?? "active", onFilter: () => {}, onOpenCampaign: () => {},
  });
const row = (name: string) => screen.getByText(name).closest("tr")!;
const cells = (tr: HTMLElement) => [...tr.querySelectorAll("td")].map((td) => td.textContent);
const heads = () => [...document.querySelectorAll("thead th")].map((th) => th.textContent);

describe("ad sets inside Meta campaigns", () => {
  it("a disclosure button per campaign with ad sets: aria-expanded, aria-controls naming its rows, 44 px on touch", () => {
    answer({ status: 200, body: REACH });
    render(table());
    const toggle = screen.getByRole("button", { name: "Ad sets of TOF | Catalogue | Sale" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.className).toContain("pointer-coarse:size-11");
    const ids = toggle.getAttribute("aria-controls")!.split(" ");
    expect(ids).toHaveLength(2);
    const rows = ids.map((id) => document.getElementById(id)!);
    expect(rows.every((r) => r.tagName === "TR" && r.hidden)).toBe(true);
    // A campaign without ad sets has no button.
    expect(screen.queryByRole("button", { name: "Ad sets of Open | Catalogue" })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(rows.every((r) => !r.hidden)).toBe(true);
    fireEvent.click(toggle);
    expect(rows.every((r) => r.hidden)).toBe(true);
  });

  it("ad set rows: indented, a hidden \"Ad set:\" before the name, Status and Budget empty, their own figures", () => {
    answer({ status: 200, body: REACH });
    render(table());
    const tr = row("Women 25–44 FR");
    const name = tr.querySelector("th, td")!;
    expect(name.textContent).toBe("Ad set: Women 25–44 FR");
    expect(name.querySelector(".sr-only")!.textContent).toBe("Ad set: ");
    expect(name.className).toContain("pl-12");
    const [, status, budget, cost] = cells(tr);
    expect([status, budget]).toEqual(["", ""]);
    expect(cost).toBe("€60.00");
  });

  it("Expand all opens every campaign's ad sets, then reads Collapse all", () => {
    answer({ status: 200, body: REACH });
    render(table({ campaigns: [CAMPAIGNS[0], campaign("c3", "Retarget", "10.00", { adSets: [set("s3", "Visitors 30d", "10.00")] })] }));
    fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
    expect(screen.getAllByRole("button", { name: /^Ad sets of / }).map((b) => b.getAttribute("aria-expanded"))).toEqual(["true", "true"]);
    expect(row("Visitors 30d").hidden).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(row("Visitors 30d").hidden).toBe(true);
  });

  it("Google: no ad set buttons, no Expand all, no Export ad sets, no reach columns and no reach request", () => {
    const reach = answer({ status: 200, body: REACH });
    render(table({ platform: "GOOGLE", campaigns: [campaign("g1", "Search brand", "10.00", { platform: "GOOGLE", accountId: "123" })] }));
    expect(screen.queryByRole("button", { name: /^Ad sets of / })).toBeNull();
    expect(screen.queryByRole("button", { name: "Expand all" })).toBeNull();
    expect(screen.queryByText("Export ad sets to Excel")).toBeNull();
    expect(heads()).not.toContain("Reach");
    expect(reach()).toHaveLength(0);
  });

  it("Meta has an Export ad sets to Excel button, hidden when there are no campaigns", () => {
    answer({ status: 200, body: REACH });
    const view = render(table());
    expect(screen.getByText("Export ad sets to Excel")).toBeTruthy();
    view.rerender(table({ campaigns: [] }));
    expect(screen.queryByText("Export ad sets to Excel")).toBeNull();
  });
});

describe("reach and frequency: their own read, merged by id", () => {
  it("one request for the range; the Ongoing/All switch doesn't ask again; numbers merged by campaign and ad set id", async () => {
    const reach = answer({ status: 200, body: REACH });
    const view = render(table());
    expect(heads()).toEqual(expect.arrayContaining(["Reach", "Frequency"]));
    await waitFor(() => expect(cells(row("TOF | Catalogue | Sale")).slice(-2)).toEqual(["200", "2.4"]));
    expect(cells(row("Women 25–44 FR")).slice(-2)).toEqual(["143", "2.1"]);
    // Absent from Meta's answer: a dash, never 0.
    expect(cells(row("Men 25–44 FR")).slice(-2)).toEqual(["—", "—"]);
    expect(reach()).toHaveLength(1);
    expect(new URL(reach()[0], "http://x").searchParams.get("from")).toBe("2026-11-01");
    view.rerender(table({ filter: "all", campaigns: [...CAMPAIGNS, campaign("c9", "Paused one", "0.00", { status: "PAUSED" })] }));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(reach()).toHaveLength(1);
    // A new range asks again.
    view.rerender(table({ from: "2026-11-05" }));
    await waitFor(() => expect(reach()).toHaveLength(2));
  });

  it("while it loads the cells read …", () => {
    answer("never");
    render(table());
    expect(cells(row("TOF | Catalogue | Sale")).slice(-2)).toEqual(["…", "…"]);
  });

  it("an error: — in the cells and one fixed line, whatever the server said", async () => {
    answer({ status: 503, body: { detail: "Meta is busy, token abc" } });
    render(table());
    expect(await screen.findByText("Reach and frequency couldn't be read from Meta just now, so they show —.")).toBeTruthy();
    expect(cells(row("TOF | Catalogue | Sale")).slice(-2)).toEqual(["—", "—"]);
    expect(screen.queryByText(/token abc/)).toBeNull();
  });

  it("409 (Meta's login needs reconnecting): its own fixed line saying to reconnect", async () => {
    answer({ status: 409, body: { detail: "Meta's access expired" } });
    render(table());
    expect(await screen.findByText(REACH_RECONNECT)).toBeTruthy();
    expect(screen.queryByText(REACH_ERROR)).toBeNull();
    expect(cells(row("TOF | Catalogue | Sale")).slice(-2)).toEqual(["—", "—"]);
  });

  it("409 for an unpaid or disabled account, or a fault of ours, says that instead of reconnecting", async () => {
    for (const [cause, text] of [["meta-payment-due", /Payment is due on this ad account/], ["ours", /on our side/]] as const) {
      answer({ status: 409, body: { detail: "x", cause } });
      render(table());
      expect(await screen.findByText(text)).toBeTruthy();
      expect(screen.queryByText(REACH_RECONNECT)).toBeNull();
      cleanup();
    }
    answer({ status: 409, body: { detail: "x", cause: "meta-password-changed" } });
    render(table());
    expect(await screen.findByText(REACH_RECONNECT)).toBeTruthy();
  });

  it("a newer synced day asks again (the held days may have grown); nothing else does", async () => {
    const reach = answer({ status: 200, body: REACH });
    const view = render(table());
    await waitFor(() => expect(reach()).toHaveLength(1));
    view.rerender(table({ syncedThrough: "2026-11-29" }));
    await waitFor(() => expect(reach()).toHaveLength(2));
  });

  it("held days ending before the range asked: one line naming them; none when they cover it", async () => {
    answer({ status: 200, body: { reach: { ...REACH.reach!, range: { from: "2026-11-01", to: "2026-11-10" } } } });
    render(table());
    const said = `Reach and frequency for ${DAY_YEAR.formatRange(new Date("2026-11-01T00:00:00Z"), new Date("2026-11-10T00:00:00Z"))}, the days synced so far.`;
    expect(await screen.findByText((_, el) => el?.tagName === "P" && el.textContent === said)).toBeTruthy();
    cleanup();
    answer({ status: 200, body: REACH });
    render(table());
    await waitFor(() => expect(cells(row("TOF | Catalogue | Sale")).slice(-2)).toEqual(["200", "2.4"]));
    expect(screen.queryByText(/^Reach and frequency for /)).toBeNull();
  });

  it("403 hides the columns", async () => {
    answer({ status: 403, body: { detail: "Forbidden" } });
    render(table());
    await waitFor(() => expect(heads()).not.toContain("Reach"));
    expect(heads()).not.toContain("Frequency");
    expect(screen.queryByText(/whole account/)).toBeNull();
  });
});

describe("the Grand total", () => {
  it("sums of the shown campaign rows, ratios from the sums; reach and frequency are the whole account's, never a sum", async () => {
    answer({ status: 200, body: REACH });
    render(table());
    const total = screen.getByText("Grand total (shown rows)").closest("tr")!;
    await waitFor(() => expect(within(total).getByText("250")).toBeTruthy());
    // Cost 150, orders 5, value 500, ROAS 500/150, cost per order 30, clicks 50, CTR 50/3000, CPC 3.
    const [status, budget, cost, orders, value, roas, cpo, clicks, ctr, cpc, reach, frequency] = cells(total);
    expect([status, budget]).toEqual(["", ""]);
    expect([cost, orders, value, roas, cpo, clicks, ctr, cpc]).toEqual(["€150.00", "5", "€500.00", "3.33×", "€30.00", "50", "1.67%", "€3.00"]);
    expect(reach).toBe("250whole account");
    expect(frequency).toBe("2.9whole account");
    // 200 + 100 would be a sum of campaign reach: never shown.
    expect(within(total).queryByText("300")).toBeNull();
  });

  it("one total per currency when rows are in several (amounts never added across currencies); the euro one first, with the account's reach", async () => {
    answer({ status: 200, body: REACH });
    // The rupee row first (more spend): its total still comes after the euro one.
    render(table({ campaigns: [campaign("c5", "Rupee days", "900.00", { currency: "INR" }), CAMPAIGNS[1]] }));
    const totals = [...document.querySelectorAll("tfoot tr")];
    expect(totals.map((t) => t.querySelector("th")!.textContent)).toEqual(["Grand total in EUR (shown rows)", "Grand total in INR (shown rows)"]);
    await waitFor(() => expect(within(totals[0] as HTMLElement).getByText("250")).toBeTruthy());
    expect(within(totals[1] as HTMLElement).queryByText(/whole account/)).toBeNull();
  });
});

describe("the Ads tab asks for ad sets on Meta only", () => {
  const source: DataSourceDto = { id: "s1", kind: "META_ADS", status: "ACTIVE", lastResult: null, sync: null, syncedThrough: "2026-11-28", reportsInZone: "Europe/Paris" } as DataSourceDto;
  it("Meta: campaigns with adsets=1; Google: without", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(String(url));
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      if (url.includes("/ads/summary")) return json({ totals: [], previous: [], previousRange: { from: "2026-10-04", to: "2026-10-31" }, byPlatform: [], previousCovered: true });
      if (url.includes("/ads/campaigns")) return json({ campaigns: [] });
      if (url.includes("/ads/days")) return json({ currencies: [], synced: {} });
      return json({ connections: [], providers: [], budgets: [], pacing: [], breakdown: null, reach: null });
    }));
    const tab = (platform: AdBudgetPlatform) => h(AdsTab, { workspaceId: "w", brandId: "b", platform, range: { from: "2026-11-01", to: "2026-11-28" }, sources: [{ ...source, kind: platform === "META" ? "META_ADS" : "GOOGLE_ADS" }], canManage: false, canSetBudgets: false, onSourceChanged: () => {} });
    render(tab("META"));
    await waitFor(() => expect(asked.some((u) => u.includes("/ads/campaigns"))).toBe(true));
    expect(asked.find((u) => u.includes("/ads/campaigns"))).toContain("adsets=1");
    cleanup();
    asked.length = 0;
    render(tab("GOOGLE"));
    await waitFor(() => expect(asked.some((u) => u.includes("/ads/campaigns"))).toBe(true));
    expect(asked.find((u) => u.includes("/ads/campaigns"))).not.toContain("adsets");
  });
});

it("no hex colour in the campaign table", () => {
  expect(readFileSync(path.resolve(__dirname, "../components/performance/ads-campaign-table.tsx"), "utf8")).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
});
