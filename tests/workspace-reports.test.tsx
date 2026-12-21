// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams("") }));

import { AnalyticsPanel, feedLine } from "@/components/workspace/workspace";

const report = (metrics: object) => ({ score: 85, summary: "Summary.", findings: [], metrics: metrics as Record<string, unknown>, createdAt: "2026-12-20T10:00:00Z" });
const question = (question: string, over: object = {}) => ({ question, branded: false, mentioned: false, brands: [], ...over });
const page = () => document.body.textContent ?? "";
const show = (seo: object, geo: object = {}) => render(<AnalyticsPanel reports={{ seo: report(seo), geo: report(geo) }} failed={false} onRetry={() => {}} onOpenAgent={() => {}} />);
const SPEED = { performance: 60, seo: 90, accessibility: 80, bestPractices: 70, lcpMs: 3100, cls: null };

beforeEach(() => void vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the workspace's Analytics panel", () => {
  it("states missing PageSpeed, a scoring change and what limited the report", () => {
    show({ scoringVersion: 2, pageSpeed: null, pageSpeedError: "Google didn't answer.", scoringChanged: true, robotsBlocked: true, productPagesBlocked: true, summaryFallback: true });
    for (const s of ["No score", "PageSpeed wasn't measured this time. Google didn't answer.", "robots.txt file keeps this audit off the site", "blocks product pages", "plain summary of the findings"]) expect(page()).toContain(s);
  });
  it("shows no score for a report robots.txt blocked, nor a scoring change beside it", () => {
    show({ scoringVersion: 2, robotsBlocked: true, scoringChanged: true, pageSpeed: SPEED });
    expect(screen.getByText("No score").previousElementSibling!.textContent).toBe("—");
    for (const s of ["85", "out of 100", "Scoring changed"]) expect(page()).not.toContain(s);
  });
  it("says when PageSpeed is out of the score or the scoring changed", () => {
    show({ scoringVersion: 2, pageSpeed: null, scoringChanged: true });
    for (const s of ["out of 100, doesn't include PageSpeed", "Scoring changed, so don't compare"]) expect(page()).toContain(s);
  });
  it("adds nothing to an ordinary report", () => {
    show({ pageSpeed: SPEED });
    expect(page()).toContain("Main image appears after 3.1 s");
    for (const s of ["doesn't include", "wasn't measured", "Scoring changed", "robots.txt"]) expect(page()).not.toContain(s);
  });
  it("shows a question without an answer as that, not as one that missed the brand", () => {
    show({}, { questions: [question("Q1?", { failed: true }), question("Q2?")] });
    fireEvent.click(screen.getByRole("radio", { name: "AI visibility (GEO)" }));
    expect(screen.getByText("Q1?").parentElement!.textContent).toBe("No answerQ1?");
    expect(screen.getByText("Q2?").parentElement!.textContent).toBe("Not yetQ2?");
    expect(page()).not.toContain("PageSpeed");
  });
});

describe("the agents feed's GEO line", () => {
  const line = (metrics: object) => feedLine("geo", undefined, { seo: null, geo: report(metrics) }, null);
  it("says not measured instead of 0%", () => {
    expect(line({ visibility: null, competitors: [{}] })).toBe("Recommended unprompted not measured · 1 competitors named");
    expect(line({ visibility: 0, questions: [question("Q?", { branded: true })] })).toContain("not measured");
    expect(line({ visibility: 0, questions: [question("Q?")] })).toContain("unprompted 0%");
  });
});

describe("the agents feed on a report robots.txt blocked", () => {
  it("shows a dash and the reason, never the stored number", () => {
    const blocked = report({ robotsBlocked: true, visibility: null });
    for (const key of ["seo", "geo"]) expect(feedLine(key, undefined, { seo: blocked, geo: blocked }, null)).toBe("— · robots.txt keeps this audit off the site");
    expect(feedLine("seo", undefined, { seo: report({}), geo: null }, null)).toBe("85/100 · 0 fixes ready");
  });
});
