// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/performance", useSearchParams: () => new URLSearchParams("") }));

const api = vi.hoisted(() => ({ asked: [] as string[], answer: null as unknown }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: vi.fn(async (url: string) => { api.asked.push(url); return api.answer; }) }));

import { AiReport, AiTab, pageNames } from "@/components/performance/ai-tab";
import { rangeLabel } from "@/components/data/date-range";
import type { SearchAiDto } from "@/shared";

const f = (clicks: number, impressions: number) => ({ clicks, impressions, ctr: impressions ? clicks / impressions : null });
const report: NonNullable<SearchAiDto["report"]> = {
  from: "2026-12-01", to: "2026-12-03", totals: f(10, 500), previous: f(5, 250), previousRange: { from: "2026-11-28", to: "2026-11-30" }, allClicks: 100,
  days: [{ day: "2026-12-01", ...f(4, 200) }, { day: "2026-12-02", ...f(6, 300) }, { day: "2026-12-03", ...f(0, 0) }],
  pages: [{ name: "https://x.fr/b", ...f(0, 400) }], countries: [{ name: "FR", ...f(9, 450) }, { name: "ZZZ", ...f(1, 50) }],
  devices: [{ name: "MOBILE", ...f(10, 500) }], places: [{ name: "web", ...f(10, 500) }],
};
const text = (r: SearchAiDto["report"]) => render(<AiReport r={r} to="2026-12-05" />).container.textContent ?? "";
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
afterEach(cleanup);

describe("the AI tab's report", () => {
  it("shows totals with the period before, the share of search clicks, and each split by name", () => {
    const t = text(report);
    for (const s of ["+100%", "was 5", "10.0%", "/b", "France", "Unknown", "Phone", "AI Overviews, AI Mode", `Google hasn't reported the days after ${rangeLabel({ from: report.to, to: report.to })} yet`, `Compared with ${rangeLabel(report.previousRange)}.`]) expect(t).toContain(s);
    expect(t).not.toContain("Average position");
    expect(t).not.toContain("Counted from");
  });
  it("a range Google has reported to its end says nothing about late days", () => {
    expect(render(<AiReport r={report} to={report.to} />).container.textContent).not.toContain("hasn't reported");
  });
  it("says why there is nothing to show", () => {
    expect(text(null)).toContain("Pick later days");
    cleanup();
    expect(text({ ...report, totals: f(0, 0), places: [], pages: [] })).toContain("Google has no AI results for this site");
  });
  it("shows six countries, and the rest on asking", () => {
    const many = ["FR", "CA", "BE", "US", "CH", "MA", "IN"].map((name) => ({ name, ...f(1, 10) }));
    const { getByRole, queryByText } = render(<AiReport r={{ ...report, countries: many }} to={report.to} />);
    expect(queryByText("India")).toBeNull();
    fireEvent.click(getByRole("button", { name: "Show all 7" }));
    expect(queryByText("India")).not.toBeNull();
  });
  it("says that saved numbers are saved ones, why, and nothing untrue about Google's late days", async () => {
    const tab = async (stored: SearchAiDto["stored"], canManage = true) => {
      cleanup();
      api.answer = { hasSite: true, report: { ...report, previous: null }, stored } satisfies SearchAiDto;
      const view = render(<AiTab workspaceId="w" brandId="b" range={{ from: "2026-12-01", to: "2026-12-05" }} canManage={canManage} />);
      await view.findAllByText("Countries");
      return view.container.textContent ?? "";
    };
    const saved = `these are the numbers we saved for ${rangeLabel({ from: report.from, to: report.to })}.`;
    const down = await tab({ why: "no-answer" });
    expect(api.asked[0]).toContain("saved=1");
    expect(down).toContain(`Google isn't answering, so ${saved}`);
    expect(down).not.toContain("hasn't reported");
    expect(down).not.toContain("Compared with");
    expect(await tab({ why: "login" })).toContain(`Google is disconnected, so ${saved}Reconnect in Connections`);
    expect(await tab({ why: "login" }, false)).toContain("Ask someone who manages connections");
    expect(await tab({ why: "login", cause: "google-access-ended" })).toContain("How to fix it");
    expect(await tab({ why: "permission" })).toContain(`This Google login can't read the site any more, so ${saved}`);
    expect(await tab({ why: "other" })).toContain(`We can't read this from Google just now, so ${saved}`);
    expect(await tab(undefined)).not.toContain("saved");
  });
  it("names pages by path, with the host only when there are several", () => {
    expect(pageNames(["https://x.fr/a"])("https://x.fr/a?b=1")).toBe("/a?b=1");
    expect(pageNames(["https://x.fr/a", "https://blog.x.fr/a"])("https://x.fr/a")).toBe("x.fr/a");
  });
});
