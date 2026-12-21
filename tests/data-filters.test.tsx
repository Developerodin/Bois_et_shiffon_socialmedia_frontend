// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const at = { query: "" };
vi.mock("next/navigation", () => ({
  usePathname: () => "/performance",
  useSearchParams: () => new URLSearchParams(at.query),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { DateRangeFilter, rangeLabel } from "@/components/data/date-range";
import { PerformanceTabs } from "@/components/performance/performance-tabs";
import { UrlHistory } from "@/components/performance/url-history";
import { heldPresets, heldRange, presetRange, type DateRange } from "@/lib/data-api";
import type { ReportView } from "@/lib/report-views";

const END = "2026-12-18";
const AI_FIRST = "2026-05-18";
const YEAR = presetRange(365, END);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const choices = () => within(screen.getByRole("group", { name: "Date range" })).getAllByRole("radio").map((r) => (r as HTMLInputElement).closest("label")!.textContent);
const chosen = () => (within(screen.getByRole("group", { name: "Date range" })).getAllByRole("radio").find((r) => (r as HTMLInputElement).checked) as HTMLInputElement).closest("label")!.textContent;

describe("what a source holds", () => {
  it("keeps the presets whose every day is held, 7 days always, and all of them while the first day isn't known", () => {
    expect(heldPresets(AI_FIRST, END)).toEqual([7, 28, 90]);
    expect(heldPresets(presetRange(90, END).from, END)).toEqual([7, 28, 90]);
    expect(heldPresets("2026-09-21", END)).toEqual([7, 28]);
    expect(heldPresets("2026-12-16", END)).toEqual([7]);
    expect(heldPresets("2025-03-27", END)).toEqual([7, 28, 90, 365]);
    for (const none of [null, undefined]) expect(heldPresets(none, END)).toEqual([7, 28, 90, 365]);
  });

  it("shows its longest preset for one it doesn't hold all of", () => {
    expect(heldRange(YEAR, AI_FIRST, END)).toEqual(presetRange(90, END));
    expect(heldRange({ from: "2025-12-21", to: "2026-12-20" }, AI_FIRST, END)).toEqual(presetRange(90, END));
  });

  it("starts custom days on the first day and ends them on the last day read", () => {
    expect(heldRange({ from: "2025-03-27", to: "2026-12-20" }, AI_FIRST, END)).toEqual({ from: AI_FIRST, to: END });
    expect(heldRange({ from: "2026-04-01", to: "2026-06-30" }, AI_FIRST, END)).toEqual({ from: AI_FIRST, to: "2026-06-30" });
  });

  it("leaves a range it holds, one it holds nothing of, and any range while the first day isn't known", () => {
    for (const r of [presetRange(28, END), { from: "2026-03-01", to: "2026-03-31" }, { from: "2026-12-19", to: "2026-12-20" }]) expect(heldRange(r, AI_FIRST, END)).toEqual(r);
    expect(heldRange(YEAR, null, END)).toEqual(YEAR);
  });

  it("ends a preset from a view with later days on this one's last day, also before the first day is known", () => {
    const link = { from: "2025-12-21", to: "2026-12-20" };
    for (const first of ["2025-08-01", null]) expect(heldRange(link, first, END)).toEqual(YEAR);
    expect(heldRange({ from: "2026-12-01", to: "2026-12-20" }, AI_FIRST, END)).toEqual({ from: "2026-12-01", to: END });
  });

  it("falls to 7 days when it holds nothing yet: its first day is after the last one read", () => {
    expect(heldRange(presetRange(28, END), "2026-12-19", END)).toEqual(presetRange(7, END));
  });

  it("falls to 7 days when it holds less than that", () => {
    expect(heldRange(presetRange(28, END), "2026-12-16", END)).toEqual(presetRange(7, END));
    expect(heldRange(presetRange(7, END), "2026-12-16", END)).toEqual(presetRange(7, END));
  });
});

describe("DateRangeFilter with a first day", () => {
  afterEach(cleanup);
  const show = (range: DateRange, first?: string | null) => {
    const onChange = vi.fn();
    render(<DateRangeFilter range={range} end={END} first={first} onChange={onChange} />);
    return onChange;
  };

  it("offers only the presets held in full, and Custom, which the first day is", () => {
    show({ from: AI_FIRST, to: END }, AI_FIRST);
    expect(choices()).toEqual(["7 days", "28 days", "90 days", "Custom"]);
    expect(chosen()).toBe("Custom");
  });

  it("keeps a preset held to the day, and 7 days always", () => {
    show(presetRange(28, END), presetRange(28, END).from);
    expect(choices()).toEqual(["7 days", "28 days", "Custom"]);
    expect(chosen()).toBe("28 days");
    cleanup();
    show(presetRange(7, END), "2026-12-16");
    expect(choices()).toEqual(["7 days", "Custom"]);
  });

  it("keeps today's choices without a first day, or with all 12 months held", () => {
    const all = ["7 days", "28 days", "90 days", "12 months", "Custom"];
    show(YEAR);
    expect(choices()).toEqual(all);
    cleanup();
    show(YEAR, "2025-03-27");
    expect(choices()).toEqual(all);
    expect(chosen()).toBe("12 months");
  });

  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const openCustom = (range: DateRange, first?: string | null) => {
    const onChange = show(range, first);
    fireEvent.click(screen.getByLabelText("Custom"));
    return onChange;
  };
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const names = (label: string) => [...(screen.getByLabelText(label) as HTMLSelectElement).options].map((o) => o.text);
  const FIRST = "2025-03-27";

  it("says under the field why a day typed has no data, and never applies it", () => {
    const onChange = openCustom(presetRange(28, END), FIRST);
    const starts = `Our data starts on ${day(FIRST)}. Please pick that day or later.`;
    const february = new Date("2025-02-01T00:00:00Z").toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
    for (const [label, value, text] of [
      ["From", "2023-05-01", `We don't have data for 2023. ${starts}`],
      ["From", "2025-02-10", `We don't have data for ${february}. ${starts}`],
      ["From", "2025-03-10", `We don't have data for ${day("2025-03-10")}. ${starts}`],
      ["From", "2026-12-18", null], // applied: the card opens again on the range given
      ["To", "2026-12-19", `We don't have data after ${day(END)}. Please pick that day or earlier.`],
      ["To", "2026-11-01", `To must be ${day(presetRange(28, END).from)} or later, the day in From.`],
      ["From", "2026-11-05", `From must be ${day("2026-11-01")} or earlier, the day in To.`],
    ] as const) {
      type(label, value);
      press("Apply");
      if (text === null) {
        expect(screen.queryByRole("alert")).toBeNull();
        fireEvent.click(screen.getByLabelText("Custom"));
        continue;
      }
      expect(screen.getByRole("alert").textContent).toBe(text);
      const field = screen.getByLabelText(label);
      expect(field.getAttribute("aria-invalid")).toBe("true");
      expect(field.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id);
      expect(document.activeElement).toBe(field);
      expect(document.querySelectorAll("[aria-invalid]")).toHaveLength(1);
    }
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ from: "2026-12-18", to: END });
  });

  it("says nothing while the year is half typed, only on leaving the field or Apply", () => {
    const onChange = openCustom(presetRange(28, END), FIRST);
    for (const half of ["0002-12-01", "0020-12-01", "0202-12-01", ""]) {
      type("From", half);
      expect(screen.queryByRole("alert")).toBeNull();
    }
    fireEvent.blur(screen.getByLabelText("From"));
    expect(screen.getByRole("alert").textContent).toMatch(/whole date/);
    type("From", "0202-12-01");
    expect(screen.queryByRole("alert")).toBeNull();
    press("Apply");
    expect(screen.getByRole("alert").textContent).toMatch(/whole date/);
    expect(onChange).not.toHaveBeenCalled();
    type("From", "2026-12-01");
    expect(screen.queryByRole("alert")).toBeNull();
    press("Apply");
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ from: "2026-12-01", to: END });
  });

  it("doesn't say when the data starts where that isn't known", () => {
    const onChange = openCustom(presetRange(28, END));
    type("From", "2010-01-01");
    expect(screen.getByRole("alert").textContent).toMatch(/^Please pick 3.?660 days or fewer\.$/);
    type("From", "2023-05-01");
    expect(screen.queryByRole("alert")).toBeNull();
    press("Apply");
    expect(onChange).toHaveBeenCalledWith({ from: "2023-05-01", to: END });
  });

  it("the calendar lists only the years and months with data", () => {
    const onChange = openCustom(presetRange(28, END), FIRST);
    press("From: open calendar");
    expect(names("Year")).toEqual(["2025", "2026"]);
    expect(names("Month")).toHaveLength(12);
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2025" } });
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "3" } });
    const months = Array.from({ length: 10 }, (_, i) => new Date(2025, i + 2, 1).toLocaleDateString(undefined, { month: "long" }));
    expect(names("Month")).toEqual(months);
    expect(screen.getByRole("button", { name: "Previous month" }).getAttribute("aria-disabled")).toBe("true");
    const pick = (d: string) => document.querySelector<HTMLButtonElement>(`[data-day="${d}"]`)!;
    expect(pick("2025-03-26").disabled).toBe(true);
    fireEvent.click(pick(FIRST));
    expect(screen.queryByRole("grid")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "From: open calendar" }));
    press("To: open calendar");
    expect(document.activeElement).toBe(pick(END));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(pick(END));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(pick("2026-12-11"));
    fireEvent.click(pick("2026-12-11"));
    press("Apply");
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ from: FIRST, to: "2026-12-11" });
  });

  it("opens over the page, not in it: the row keeps what it holds", () => {
    const onChange = vi.fn();
    const { container } = render(<DateRangeFilter range={{ from: "2026-10-01", to: "2026-10-20" }} end={END} first={FIRST} onChange={onChange} />);
    const before = container.innerHTML;
    fireEvent.click(screen.getByLabelText("Custom"));
    press("From: open calendar");
    type("To", "2027-01-01");
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(container.innerHTML).toBe(before);
    expect(screen.getByRole("dialog").className).toContain("fixed");
  });

  it("Escape closes the calendar, then the card; a click outside closes it; neither applies", async () => {
    const onChange = openCustom(presetRange(28, END), FIRST);
    press("From: open calendar");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("grid")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "From: open calendar" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText("Custom"));
    expect(chosen()).toBe("28 days");
    fireEvent.click(screen.getByLabelText("Custom"));
    type("From", "2026-10-01");
    fireEvent.pointerDown(screen.getByLabelText("From"));
    expect(screen.getByLabelText("From")).toHaveProperty("value", "2026-10-01");
    act(() => { fireEvent.pointerDown(document.body); });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onChange).not.toHaveBeenCalled();
  });

  it("Custom takes every day held at once, more than a year of them", () => {
    const onChange = show(presetRange(28, END), "2025-03-27");
    fireEvent.click(screen.getByLabelText("Custom"));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2025-03-27" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onChange).toHaveBeenCalledWith({ from: "2025-03-27", to: END });
  });

  it("Custom pressed again opens its dates to change them, and doesn't undo what is being typed", () => {
    const onChange = show({ from: "2026-10-01", to: "2026-10-20" }, AI_FIRST);
    expect(screen.queryByLabelText("From")).toBeNull();
    fireEvent.click(screen.getByLabelText("Custom"));
    expect(screen.getByLabelText("From")).toHaveProperty("value", "2026-10-01");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-10-05" } });
    fireEvent.click(screen.getByLabelText("Custom"));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ from: "2026-10-05", to: "2026-10-20" });
  });

  it("keeps the chosen one in view on a phone, also when a label beside it gets longer", () => {
    let left = 300;
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const [l, w] = this.tagName === "LABEL" ? [left, 80] : [0, 340];
      return { left: l, right: l + w, width: w, top: 0, bottom: 0, height: 0, x: l, y: 0, toJSON() {} };
    });
    const days = { from: "2026-11-01", to: "2026-11-20" };
    const { rerender } = render(<DateRangeFilter range={days} end={END} onChange={() => {}} />);
    const row = screen.getByRole("group", { name: "Date range" });
    expect(row.scrollLeft).toBe(170);
    row.scrollLeft = 0;
    left = 320;
    rerender(<DateRangeFilter range={days} end={END} first={AI_FIRST} onChange={() => {}} />);
    expect(row.scrollLeft).toBe(190);
    rect.mockRestore();
  });
});

describe("the pages", () => {
  let asked: string[];
  let summary: (from: string, to: string) => Response | Promise<Response>;
  let synced: unknown;
  let siteFirst: string | null;
  let lastDay: string;
  beforeEach(() => {
    lastDay = END;
    window.history.replaceState(null, "", "/performance");
    asked = [];
    siteFirst = "2025-03-27";
    synced = {};
    summary = () => json({}, 500);
    vi.useFakeTimers({ now: new Date("2026-12-21T10:00:00Z"), toFake: ["Date"] });
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const source = (kind: string) => ({ id: kind, kind, label: null, status: "ACTIVE", sync: null, syncedThrough: lastDay, reportsInZone: null, lastResult: null, ...(kind === "SHOPIFY_ORDERS" && { history: { allOrders: false, visibleSince: "2026-10-22T09:00:00.000Z", through: null, loading: false } }) });
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      const url = new URL(path, "http://x");
      const [from, to] = [url.searchParams.get("from")!, url.searchParams.get("to")!];
      if (from) asked.push(`${url.pathname.split("/").slice(-2).join("/")} ${from} ${to}`);
      if (path.includes("/data-sources")) return json({ sources: ["SEARCH_CONSOLE", "META_ADS", "GOOGLE_ADS", "SHOPIFY_ORDERS"].map(source), timeZone: "UTC" });
      if (path.includes("/search/summary")) return summary(from, to);
      if (path.includes("/search/pages")) return json({ pages: [], nextCursor: null });
      if (path.includes("/search/queries")) return json({ queries: [], nextCursor: null, coverage: { clicks: null }, since: null });
      if (path.includes("/declines")) return json({ alerts: [] });
      if (path.includes("/search/ai")) return json({ hasSite: true, report: null });
      if (path.includes("/google/analytics")) {
        const none = { users: 0, newUsers: 0, sessions: 0, engagementRate: null, purchases: null, revenue: null };
        return json({ property: { name: null }, report: { currency: "EUR", timeZone: "UTC", range: { from, to }, previousRange: { from, to }, firstDay: siteFirst, totals: none, previous: none, days: [], channels: [], pages: [], countries: [], devices: [], steps: null, readAt: "2026-12-21T10:00:00Z" } });
      }
      if (path.includes("/ads/days")) return json({ currencies: [], synced });
      if (path.includes("/ads/summary")) return json({ totals: [], previous: [], previousRange: { from, to }, previousCovered: false });
      if (path.includes("/ads/campaigns")) return json({ campaigns: [] });
      return json({}, 500);
    }));
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  const search = (dataFrom: string | null) => (from: string, to: string) => {
    const m = { clicks: 1, impressions: 1, ctr: 1, position: 1 };
    return json({ range: { from, to }, previousRange: { from, to }, days: [{ day: to, ...m }], totals: m, previous: m, previousCovered: false, dataFrom, historyRead: false });
  };
  const open = (tab: ReportView, range: Partial<DateRange> = {}) => {
    at.query = `tab=${tab}`;
    const tabs: ReportView[] = tab.includes("ads") ? ["google-ads", "ads"] : ["reports", "website", "search", "ai", "sales"];
    const page = () => <PerformanceTabs page={tab.includes("ads") ? "ads" : "growth"} workspaceId="w" brandId="b" brandName={null} tabs={tabs} initialRange={range} canManage={false} canSeeConnections={false} canMakeTasks={false} canWriteArticles={false} />;
    const { rerender } = render(page());
    return (next: ReportView) => { at.query = `tab=${next}`; rerender(page()); };
  };
  const filter = () => screen.findByRole("group", { name: "Date range" });

  it("an old 12-month link on AI shows 90 days while it holds less than a year: choice, label and numbers", async () => {
    open("ai", { from: "2025-12-21", to: "2026-12-20" });
    await filter();
    expect(choices()).toEqual(["7 days", "28 days", "90 days", "Custom"]);
    expect(chosen()).toBe("90 days");
    const days = presetRange(90, END);
    expect(document.body.textContent).toContain(rangeLabel(days));
    expect(asked.filter((a) => a.startsWith("search/ai"))).toEqual([`search/ai ${days.from} ${END}`]);
  });

  it("AI offers 12 months from the day it holds them all", async () => {
    for (const [day, held] of [["2027-05-16", false], ["2027-05-17", true]] as const) {
      lastDay = day;
      vi.setSystemTime(new Date("2027-05-20T10:00:00Z"));
      open("ai", presetRange(365, day));
      await filter();
      expect(choices()).toEqual(["7 days", "28 days", "90 days", ...(held ? ["12 months"] : []), "Custom"]);
      expect(chosen()).toBe(held ? "12 months" : "90 days");
      cleanup();
    }
  });

  it("everything AI holds, picked in Custom, stays those days, also after a reload", async () => {
    open("ai");
    await filter();
    await custom(AI_FIRST);
    expect(chosen()).toBe("Custom");
    expect(asked).toContain(`search/ai ${AI_FIRST} ${END}`);
    const q = new URLSearchParams(window.location.search);
    cleanup();
    open("ai", { from: q.get("from")!, to: q.get("to")! });
    await filter();
    expect(chosen()).toBe("Custom");
    expect(document.body.textContent).toContain(rangeLabel({ from: AI_FIRST, to: END }));
  });

  it("12 months picked on Website is still picked after a look at AI", async () => {
    const go = open("website");
    await filter();
    fireEvent.click(screen.getByLabelText("12 months"));
    go("ai");
    expect(chosen()).toBe("90 days");
    go("website");
    expect(chosen()).toBe("12 months");
  });

  it("everything Search holds, picked in Custom, stays Custom, also after a reload", async () => {
    summary = search("2026-08-27");
    open("search");
    await screen.findByText(/per day$/);
    await custom("2026-08-27");
    expect(chosen()).toBe("Custom");
    const q = new URLSearchParams(window.location.search);
    cleanup();
    open("search", { from: q.get("from")!, to: q.get("to")! });
    await waitFor(() => expect(asked.at(-1)).toContain(`2026-08-27 ${END}`));
    expect(chosen()).toBe("Custom");
    expect(document.body.textContent).toContain(rangeLabel({ from: "2026-08-27", to: END }));
  });

  it("a preset stays picked when the last day moves", async () => {
    summary = search("2026-08-27");
    const go = open("search");
    await screen.findByText(/per day$/);
    fireEvent.click(screen.getByLabelText("90 days"));
    go("ai");
    lastDay = "2026-12-19";
    vi.setSystemTime(new Date("2026-12-21T10:05:00Z"));
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(document.body.textContent).toContain(rangeLabel(presetRange(90, lastDay))));
    go("search");
    await waitFor(() => expect(chosen()).toBe("90 days"));
  });

  const custom = async (from: string, to = END) => {
    fireEvent.click(screen.getByLabelText("Custom"));
    fireEvent.change(screen.getByLabelText("To"), { target: { value: to } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: from } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  };

  it("custom days that start on the first day stay those days", async () => {
    const go = open("ai");
    await filter();
    await custom(AI_FIRST, "2026-06-30");
    go("website");
    expect(chosen()).toBe("Custom");
    expect(document.body.textContent).toContain(rangeLabel({ from: AI_FIRST, to: "2026-06-30" }));
  });

  it("21 months of Website in Custom are asked for in one go, and stay after another tab and a reload", async () => {
    const days = { from: "2025-03-27", to: "2026-12-20" };
    const go = open("website");
    await filter();
    await custom(days.from, days.to);
    const holds = async () => {
      expect(chosen()).toBe("Custom");
      expect(document.body.textContent).toContain(rangeLabel(days));
      await waitFor(() => expect(asked).toContain(`google/analytics ${days.from} ${days.to}`));
    };
    await holds();
    go("ai");
    expect(document.body.textContent).toContain(rangeLabel({ from: AI_FIRST, to: END }));
    go("website");
    await holds();
    const q = new URLSearchParams(window.location.search);
    cleanup();
    asked = [];
    open("website", { from: q.get("from")!, to: q.get("to")! });
    await filter();
    await holds();
  });

  it("so do 366 of them, or fewer than 7", async () => {
    let first = presetRange(366, END).from;
    summary = (from, to) => search(first)(from, to);
    open("search");
    await screen.findByText(/per day$/);
    await custom(first);
    expect(document.body.textContent).toContain(rangeLabel({ from: first, to: END }));
    cleanup();
    first = "2026-12-16";
    open("search");
    await waitFor(() => expect(choices()).toEqual(["7 days", "Custom"]));
    await custom(first);
    expect(chosen()).toBe("Custom");
    expect(document.body.textContent).toContain(rangeLabel({ from: first, to: END }));
  });

  it("Search's first day doesn't shorten Website", async () => {
    siteFirst = null; // Website's own never comes to correct it
    summary = search("2026-08-27");
    const go = open("search", YEAR);
    await waitFor(() => expect(chosen()).toBe("90 days"));
    go("website");
    await screen.findByText("Landing pages", { selector: "h2" });
    expect(choices()).toEqual(["7 days", "28 days", "90 days", "12 months", "Custom"]);
  });

  it("Sales starts on the first day Shopify lets us read", async () => {
    open("sales", presetRange(365, "2026-12-20"));
    await filter();
    expect(choices()).toEqual(["7 days", "28 days", "Custom"]);
    expect(chosen()).toBe("28 days");
  });

  it("Search shortens to the days held once it knows them, and the presets come back as history arrives", async () => {
    let first = "2026-08-27";
    summary = (from, to) => search(first)(from, to);
    const go = open("search", YEAR);
    await waitFor(() => expect(chosen()).toBe("90 days"));
    expect(choices()).toEqual(["7 days", "28 days", "90 days", "Custom"]);
    await waitFor(() => expect(asked).toContain(`search/summary ${presetRange(90, END).from} ${END}`));
    go("website");
    first = "2025-08-01";
    go("search");
    await waitFor(() => expect(chosen()).toBe("12 months"));
    expect(choices()).toContain("12 months");
  });

  it("keeps today's presets when Search's first day can't be read", async () => {
    open("search", YEAR);
    await screen.findByRole("button", { name: /try again|retry/i });
    expect(choices()).toEqual(["7 days", "28 days", "90 days", "12 months", "Custom"]);
    expect(chosen()).toBe("12 months");
  });

  it("the ads tabs each follow their own platform's first day", async () => {
    synced = { META: { from: "2026-06-14", through: END }, GOOGLE: { from: "2026-10-22", through: END } };
    const go = open("ads", YEAR);
    await waitFor(() => expect(chosen()).toBe("90 days"));
    go("google-ads");
    await waitFor(() => expect(chosen()).toBe("28 days"));
  });

  it("Website shortens for a young property, and not while its first day isn't known", async () => {
    siteFirst = null;
    const go = open("website", presetRange(365, "2026-12-20"));
    await screen.findByText("Landing pages", { selector: "h2" });
    expect(chosen()).toBe("12 months");
    siteFirst = "2026-10-01";
    go("ai");
    go("website");
    await waitFor(() => expect(chosen()).toBe("28 days"));
  });

  it("page history follows Search's first day, its opening range included", async () => {
    const m = { clicks: 1, impressions: 1, ctr: 1, position: 1 };
    const ranges: DateRange[] = [];
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      const q = new URL(path, "http://x").searchParams;
      const range = q.get("from") ? { from: q.get("from")!, to: q.get("to")! } : presetRange(28, END);
      ranges.push(range);
      return json({ url: "https://a.test/p", key: "a.test/p", range, search: { totals: m, previous: m, previousRange: range, dataFrom: "2026-12-01", previousCovered: false, days: [], topQueries: [] }, findings: [], tasks: null, articles: [], alerts: [] });
    }));
    render(<UrlHistory workspaceId="w" brandId="b" url="https://a.test/p" canOpenTasks={false} />);
    await filter();
    expect(choices()).toEqual(["7 days", "Custom"]);
    expect(chosen()).toBe("7 days");
    expect(ranges.at(-1)).toEqual(presetRange(7, END));
    await custom("2026-11-05");
    expect(screen.getByRole("alert").textContent).toMatch(/^We don't have data for .*Nov.*Our data starts on .*Dec/);
    await custom("2026-12-01");
    await waitFor(() => expect(ranges.at(-1)).toEqual({ from: "2026-12-01", to: END }));
  });
});
