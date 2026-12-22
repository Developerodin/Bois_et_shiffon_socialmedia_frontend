// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/performance", useSearchParams: () => new URLSearchParams("") }));

const api = vi.hoisted(() => ({ asked: [] as string[], answer: null as unknown, fail: null as unknown }));
vi.mock("@/components/settings/api", async (orig) => {
  const real = await orig<typeof import("@/components/settings/api")>();
  return { ...real, request: vi.fn(async (url: string) => { api.asked.push(url); if (api.fail) throw api.fail; return api.answer; }) };
});

import { BusinessProfileTab, BusinessReport, reviewDays } from "@/components/performance/business-profile-tab";
import { ApiError } from "@/components/settings/api";
import type { BusinessMetrics, BusinessSummaryDto } from "@/lib/google-business";

type Shown = Extract<BusinessSummaryDto, { hasLocation: true }>;
const m = (n: number): BusinessMetrics => ({ calls: n, directions: n * 2, websiteClicks: n * 3, searchViews: n * 10, mapsViews: n * 5 });
const report: Shown = {
  hasLocation: true,
  locationName: "Bois Paris",
  range: { from: "2026-12-01", to: "2026-12-03" },
  previousRange: { from: "2026-11-28", to: "2026-11-30" },
  totals: m(10),
  previous: m(5),
  days: [{ day: "2026-12-01", ...m(4) }, { day: "2026-12-03", ...m(6) }],
  dataFrom: "2026-12-01",
  previousCovered: true,
  earliest: "2025-06-01",
  newReviews: { days: [{ day: "2026-12-20", count: 2 }], total: 2, zone: "Europe/Paris", copySyncedAt: "2026-12-21T03:00:00Z" },
};
const now = new Date("2026-12-21T12:00:00Z");
const text = (r: Shown, asked = r.range) => render(<BusinessReport r={r} asked={asked} now={now} />).container.textContent ?? "";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
beforeEach(() => { api.asked = []; api.answer = null; api.fail = null; });
afterEach(cleanup);

describe("the Business Profile report", () => {
  it("shows the 5 numbers with the period before and the location's name", () => {
    const t = text(report);
    for (const s of ["Calls", "Direction requests", "Website clicks", "Views on Search", "Views on Maps", "+100%", "was 5", "was 25", "Bois Paris, from Google", "compared with"]) expect(t).toContain(s);
  });
  it("makes no comparison when Google doesn't have the days before", () => {
    const t = text({ ...report, previousCovered: false });
    expect(t).not.toContain("was 5");
    expect(t).toContain("no comparison");
  });
  it("says when the range was clamped to what Google keeps", () => {
    expect(text(report)).not.toContain("Google keeps about");
    cleanup();
    expect(text(report, { from: "2024-01-01", to: "2026-12-03" })).toMatch(/Google keeps about 19 months of these numbers, so they start on/);
  });
  it("draws 28 days of new reviews, a day without any as 0, or says it is still counting", () => {
    const days = reviewDays(report.newReviews, now);
    expect(days).toHaveLength(28);
    expect(days.at(-1)).toEqual({ day: "2026-12-21", value: 0 });
    expect(days.find((d) => d.day === "2026-12-20")?.value).toBe(2);
    expect(days[0].day).toBe("2026-11-24");
    expect(text(report)).toContain("2 in all");
    cleanup();
    expect(text({ ...report, newReviews: { ...report.newReviews, copySyncedAt: null } })).toContain("Counting reviews…");
  });
});

describe("the Business Profile tab", () => {
  const tab = (canManage = true) => render(<BusinessProfileTab workspaceId="w" brandId="b" range={{ from: "2026-12-01", to: "2026-12-03" }} canManage={canManage} />);
  it("asks for the page's range and shows the report", async () => {
    api.answer = report;
    const view = tab();
    await view.findAllByText("Views on Maps");
    expect(api.asked[0]).toBe("/api/v1/workspaces/w/brands/b/google/business/summary?from=2026-12-01&to=2026-12-03");
  });
  it("says the numbers aren't switched on while the server answers 404", async () => {
    api.fail = new ApiError(404, "Not found");
    expect((await tab().findByText(/aren't switched on yet/)).textContent).toContain("once Google gives us access");
  });
  it("says no profile is connected, with the way to connect it only for those who manage connections", async () => {
    api.answer = { hasLocation: false };
    expect((await tab().findByText(/No Google Business Profile is connected/)).textContent).toContain("Connect it in Connections");
    cleanup();
    expect((await tab(false).findByText(/No Google Business Profile is connected/)).textContent).toContain("Ask someone who manages connections");
  });
  it("shows the server's error with Try again, and a 403 as no access", async () => {
    api.fail = new ApiError(502, "Google didn't answer. Try again in a moment.");
    const view = tab();
    await view.findByText("Google didn't answer. Try again in a moment.");
    expect(view.getByRole("button", { name: "Try again" })).toBeTruthy();
    cleanup();
    api.fail = new ApiError(403, "Forbidden");
    await tab().findByText("You can't see Business Profile numbers.");
  });
});
