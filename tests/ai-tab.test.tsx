// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/performance", useSearchParams: () => new URLSearchParams("") }));

import { AiReport, pageNames } from "@/components/performance/ai-tab";
import type { SearchAiDto } from "@/shared";

const f = (clicks: number, impressions: number) => ({ clicks, impressions, ctr: impressions ? clicks / impressions : null });
const report: NonNullable<SearchAiDto["report"]> = {
  from: "2026-12-01", to: "2026-12-03", totals: f(10, 500), previous: f(5, 250), allClicks: 100,
  days: [{ day: "2026-12-01", ...f(4, 200) }, { day: "2026-12-02", ...f(6, 300) }, { day: "2026-12-03", ...f(0, 0) }],
  pages: [{ name: "https://x.fr/b", ...f(0, 400) }], countries: [{ name: "FR", ...f(9, 450) }, { name: "ZZZ", ...f(1, 50) }],
  devices: [{ name: "MOBILE", ...f(10, 500) }], places: [{ name: "web", ...f(10, 500) }],
};
const text = (r: SearchAiDto["report"]) => render(<AiReport r={r} />).container.textContent ?? "";
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-04T20:00:00Z") })); // Google's yesterday: 3 Dec
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the AI tab's report", () => {
  it("shows totals with the period before, the share of search clicks, and each split by name", () => {
    const t = text(report);
    for (const s of ["+100%", "was 5", "10.0%", "/b", "France", "Unknown", "Phone", "AI Overviews, AI Mode", "The last day isn't reported by Google yet"]) expect(t).toContain(s);
    expect(t).not.toContain("Average position");
    expect(t).not.toContain("Counted from");
  });
  it("a past range's quiet last day is a quiet day, not a late one", () => {
    vi.setSystemTime(new Date("2026-12-10T20:00:00Z"));
    expect(text(report)).not.toContain("reported by Google yet");
  });
  it("says why there is nothing to show", () => {
    expect(text(null)).toContain("Pick later days");
    cleanup();
    expect(text({ ...report, totals: f(0, 0), places: [], pages: [] })).toContain("Google has no AI results for this site");
  });
  it("shows six countries, and the rest on asking", () => {
    const many = ["FR", "CA", "BE", "US", "CH", "MA", "IN"].map((name) => ({ name, ...f(1, 10) }));
    const { getByRole, queryByText } = render(<AiReport r={{ ...report, countries: many }} />);
    expect(queryByText("India")).toBeNull();
    fireEvent.click(getByRole("button", { name: "Show all 7" }));
    expect(queryByText("India")).not.toBeNull();
  });
  it("names pages by path, with the host only when there are several", () => {
    expect(pageNames(["https://x.fr/a"])("https://x.fr/a?b=1")).toBe("/a?b=1");
    expect(pageNames(["https://x.fr/a", "https://blog.x.fr/a"])("https://x.fr/a")).toBe("x.fr/a");
  });
});
