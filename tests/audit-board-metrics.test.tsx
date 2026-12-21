// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuditBoard } from "@/components/performance/audit-board";

const finding = (over: object = {}) => ({ id: "f1", category: "Links", severity: "high", title: "Broken links", detail: "a → b\nc → d", fix: "Fix them", ...over });
const report = (kind: "SEO" | "GEO", metrics: object, findings: object[] = []) => ({ id: kind, kind, score: 85, summary: "Summary.", findings, metrics, createdAt: "2026-12-20T10:00:00Z", openTasks: {} });
const question = (n: number, over: object = {}) => ({ question: `Question ${n}?`, branded: false, mentioned: false, brands: [], sources: [], ...over });
const crawler = (ua: string, purpose: string, allowed = true) => ({ ua, owner: "x", purpose, allowed });
const CRAWLERS = [crawler("OAI-SearchBot", "search"), crawler("PerplexityBot", "search"), crawler("Claude-SearchBot", "search"), crawler("Claude-User", "user"), crawler("ClaudeBot", "training", false)];
const SPEED = { performance: 60, seo: 90, accessibility: 80, bestPractices: 70, lcpMs: null };
const GEO = { scoringVersion: 2, visibility: 50, citability: 60, technical: 93, crawlers: CRAWLERS, questions: [question(1, { mentioned: true }), question(2)], answered: 2 };

async function show(data: { seo?: object; geo?: object }, canMakeTasks = false) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).endsWith("/audit-reports") ? { seo: null, geo: null, ...data } : {}), { headers: { "content-type": "application/json" } })));
  render(<AuditBoard bare workspaceId="w" brandId="b" canReadAgents={false} canMakeTasks={canMakeTasks} />);
  await screen.findAllByText("Summary.");
}
const page = () => document.body.textContent ?? "";
/** A score tile's figure, by its label. */
const tile = (label: string) => screen.getByText(label).previousElementSibling as HTMLElement;

beforeEach(() => void vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AI search crawlers on the GEO report", () => {
  it("counts the search crawlers allowed, not the technical score", async () => {
    await show({ geo: report("GEO", GEO) });
    expect(tile("AI search crawlers allowed").textContent).toBe("3 of 3");
    expect(tile("AI search crawlers allowed").className).toContain("text-success");
    expect(page()).not.toContain("93");
    expect(page()).not.toContain("Blocked AI search crawlers");
  });
  it("is bad and names the blocked ones when any is blocked", async () => {
    await show({ geo: report("GEO", { ...GEO, crawlers: [crawler("OAI-SearchBot", "search", false), ...CRAWLERS.slice(1)] }) });
    expect(tile("AI search crawlers allowed").textContent).toBe("2 of 3");
    expect(tile("AI search crawlers allowed").className).toContain("text-destructive");
    expect(page()).toContain("Blocked AI search crawlers: OAI-SearchBot.");
  });
  it("leaves ClaudeBot out of an older report, which called it a search crawler", async () => {
    await show({ geo: report("GEO", { ...GEO, scoringVersion: undefined, crawlers: [crawler("OAI-SearchBot", "search"), crawler("ClaudeBot", "search", false)] }) });
    expect(tile("AI search crawlers allowed").textContent).toBe("1 of 1");
  });
  it("shows a dash when the report has no crawler list", async () => {
    await show({ geo: report("GEO", { ...GEO, crawlers: undefined }) });
    expect(tile("AI search crawlers allowed").textContent).toBe("—");
    expect(page()).toContain("AI search crawlers weren't checked.");
  });
});
