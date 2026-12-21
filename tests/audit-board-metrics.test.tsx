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
  it("leaves bots that open pages for a person out of the count, in older reports too, and names a blocked one apart", async () => {
    await show({ geo: report("GEO", { ...GEO, scoringVersion: undefined, crawlers: [crawler("OAI-SearchBot", "search"), crawler("ChatGPT-User", "search", false), crawler("Claude-User", "user", false)] }) });
    expect(tile("AI search crawlers allowed").textContent).toBe("1 of 1");
    expect(tile("AI search crawlers allowed").className).toContain("text-success");
    expect(page()).toContain("Blocked, but not counted here (opens pages only when a person asks): ChatGPT-User, Claude-User.");
    expect(page()).not.toContain("Blocked AI search crawlers");
  });
  it("shows a dash when the report has no crawler list", async () => {
    await show({ geo: report("GEO", { ...GEO, crawlers: undefined }) });
    expect(tile("AI search crawlers allowed").textContent).toBe("—");
    expect(page()).toContain("AI search crawlers weren't checked.");
  });
});

describe("values that weren't measured", () => {
  it("shows dashes and the reason when PageSpeed is missing, and says the score leaves it out", async () => {
    await show({ seo: report("SEO", { scoringVersion: 2, pageSpeed: null, pageSpeedError: "Google didn't answer in time." }) });
    for (const label of ["Performance (mobile)", "SEO", "Accessibility", "Best practices"]) expect(tile(label).textContent).toBe("—");
    expect(page()).toContain("PageSpeed wasn't measured this time. Google didn't answer in time.");
    expect(page()).toContain("/ 100, doesn't include PageSpeed");
  });
  it.each(["Google PageSpeed couldn't score the page", "Google PageSpeed couldn't score the page."])("ends the PageSpeed reason with one full stop: %s", async (pageSpeedError) => {
    await show({ seo: report("SEO", { scoringVersion: 2, pageSpeed: null, pageSpeedError }) });
    expect(screen.getByText(/PageSpeed wasn't measured/).textContent).toBe("PageSpeed wasn't measured this time. Google PageSpeed couldn't score the page.");
  });
  it("keeps an older report's technical PageSpeed error to itself", async () => {
    await show({ seo: report("SEO", { pageSpeed: null, pageSpeedError: "GOOGLE_PAGESPEED_API_KEY not set" }) });
    expect(page()).toContain("PageSpeed wasn't measured this time.");
    expect(page()).not.toContain("API_KEY");
  });
  it("names a single PageSpeed score that is missing", async () => {
    await show({ seo: report("SEO", { scoringVersion: 2, pageSpeed: { ...SPEED, accessibility: null }, pageSpeedError: null }) });
    expect(tile("Accessibility").textContent).toBe("—");
    expect(tile("Performance (mobile)").textContent).toBe("60");
    expect(page()).toContain("PageSpeed gave no score for: Accessibility.");
    expect(page()).not.toContain("doesn't include PageSpeed");
  });
  it("says the score leaves PageSpeed out only when both numbers it uses are missing", async () => {
    await show({ seo: report("SEO", { scoringVersion: 2, pageSpeed: { ...SPEED, performance: null } }) });
    expect(page()).not.toContain("doesn't include PageSpeed");
    cleanup();
    await show({ seo: report("SEO", { scoringVersion: 2, pageSpeed: { ...SPEED, performance: null, seo: null } }) });
    expect(page()).toContain("/ 100, doesn't include PageSpeed");
  });
  it("shows dashes and reasons for visibility and citability", async () => {
    await show({ geo: report("GEO", { ...GEO, visibility: null, citability: null }) });
    expect(tile("Recommended unprompted").textContent).toBe("—");
    expect(tile("Recommended unprompted").className).not.toContain("text-destructive");
    expect(tile("Citability").textContent).toBe("—");
    expect(page()).toContain("Recommended unprompted wasn't measured: no question without the brand's name was answered.");
    expect(page()).toContain("Citability wasn't measured this time.");
  });
  it("reads an older report's 0 as not measured when every question named the brand", async () => {
    await show({ geo: report("GEO", { ...GEO, visibility: 0, questions: [question(1, { branded: true })] }) });
    expect(tile("Recommended unprompted").textContent).toBe("—");
  });
  it("keeps a measured 0", async () => {
    await show({ geo: report("GEO", { ...GEO, visibility: 0, questions: [question(1)] }) });
    expect(tile("Recommended unprompted").textContent).toBe("0");
  });
});

describe("questions the AI didn't answer", () => {
  it("says how many were answered and leaves the failed one out of the total", async () => {
    await show({ geo: report("GEO", { ...GEO, answered: 4, questions: [question(1, { mentioned: true }), question(2, { mentioned: true }), question(3), question(4), question(5, { failed: true })] }) });
    expect(page()).toContain("Questions asked: 4 of 5 answered, mentioned in 2 of 4");
    expect(screen.getByText("Question 5?").parentElement!.textContent).toBe("No answerQuestion 5?");
    expect(screen.getAllByText("Not yet")).toHaveLength(2);
  });
  it("keeps the short line when all were answered", async () => {
    await show({ geo: report("GEO", GEO) });
    expect(page()).toContain("Questions asked: mentioned in 1 of 2");
  });
});

describe("notes on what a report covers", () => {
  const notes = ["robots.txt file keeps this audit off the site", "robots.txt file blocks product pages", "plain summary of the findings"];
  it("says when robots.txt or a failed summary limited the report", async () => {
    await show({ seo: report("SEO", { scoringVersion: 2, pageSpeed: SPEED, robotsBlocked: true, productPagesBlocked: true, summaryFallback: true }) });
    for (const n of notes) expect(page()).toContain(n);
  });
  it("says beside the score when scoring changed since the report before", async () => {
    await show({ geo: report("GEO", { ...GEO, scoringChanged: true }) });
    expect(screen.getByText(/^\/ 100/).textContent).toContain("Scoring changed, so don't compare with earlier scores.");
  });
  it("shows no score for a report robots.txt blocked", async () => {
    await show({ seo: report("SEO", { scoringVersion: 2, pageSpeed: null, robotsBlocked: true, scoringChanged: true }) });
    expect(screen.getByText(/^No score · Last run/).previousElementSibling!.textContent).toBe("—");
    for (const s of ["85", "/ 100", "Scoring changed", "doesn't include PageSpeed"]) expect(page()).not.toContain(s);
  });
  it("says nothing on an ordinary report", async () => {
    await show({ seo: report("SEO", { pageSpeed: SPEED }), geo: report("GEO", GEO) });
    for (const n of [...notes, "Scoring changed"]) expect(page()).not.toContain(n);
  });
});

describe("the task for robots.txt blocking the site", () => {
  const blocked = finding({ id: "robots-blocks-all", title: "robots.txt blocks search engines" });
  const auditOnly = finding({ id: "robots-blocks-audit", title: "robots.txt blocks this audit" });
  const stored = finding({ id: "robots-blocks-all", title: "robots.txt blocks this audit" });
  const seoWith = (...findings: object[]) => report("SEO", { pageSpeed: SPEED }, findings);
  const onSeo = () => page().includes("Its task is on the SEO report.");
  const metrics = { ...GEO, robotsBlocked: true, questions: [], visibility: null };
  it.each([
    ["the same finding", blocked, blocked],
    ["both only this audit", auditOnly, auditOnly],
    ["search engines on SEO, only this audit on GEO", blocked, auditOnly],
    ["a GEO report stored before the ids were split", auditOnly, stored],
  ])("is on the SEO report when that lists it: %s", async (_, seo, geo) => {
    await show({ seo: seoWith(seo), geo: report("GEO", metrics, [geo]) }, true);
    expect(onSeo()).toBe(true);
    expect(screen.getAllByRole("button", { name: "Make a task" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Make all tasks" })).toHaveLength(1);
  });
  it.each<[string, object | undefined]>([
    ["there is no SEO report", undefined],
    ["the SEO report doesn't list it", seoWith()],
    ["the SEO report only says this audit is blocked", seoWith(auditOnly)],
    ["the SEO report says so under the old id", seoWith(stored)],
  ])("is made on the GEO report when %s", async (_, seo) => {
    await show({ ...(seo && { seo }), geo: report("GEO", metrics, [blocked]) }, true);
    expect(onSeo()).toBe(false);
    const other = seo && (seo as { findings: object[] }).findings.length ? 1 : 0;
    expect(screen.getAllByRole("button", { name: "Make a task" })).toHaveLength(1 + other);
    expect(screen.getAllByRole("button", { name: "Make all tasks" })).toHaveLength(1 + other);
  });
  it("can be made on the SEO report", async () => {
    await show({ seo: report("SEO", { pageSpeed: SPEED, robotsBlocked: true }, [blocked]) }, true);
    expect(screen.getByRole("button", { name: "Make a task" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Make all tasks" })).toBeTruthy();
  });
  it("still opens an older GEO task that is open", async () => {
    await show({ seo: seoWith(), geo: { ...report("GEO", metrics, [blocked]), openTasks: { "robots-blocks-all": "t1" } } }, true);
    expect(screen.getByRole("link", { name: "Open task" }).getAttribute("href")).toBe("/tasks?task=t1");
  });
});

describe("a report with fewer than five questions", () => {
  it("counts the ones it has", async () => {
    await show({ geo: report("GEO", { ...GEO, questions: [question(1, { mentioned: true }), question(2), question(3, { failed: true })], answered: 2 }) });
    expect(page()).toContain("Questions asked: 2 of 3 answered, mentioned in 1 of 2");
  });
});

describe("findings", () => {
  it("keeps the line breaks of a link finding's detail", async () => {
    await show({ seo: report("SEO", { pageSpeed: SPEED }, [finding()]) });
    expect(screen.getByText(/a → b/).className).toContain("whitespace-pre-line");
  });
  it("offers Make a task on an AI-written finding without one, only to people who may", async () => {
    const geo = report("GEO", GEO, [finding({ id: "content-1", category: "Content (AI review)" })]);
    await show({ geo }, true);
    expect(screen.getByRole("button", { name: "Make a task" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Make all tasks" })).toBeTruthy();
    cleanup();
    await show({ geo });
    expect(screen.queryByRole("button", { name: "Make a task" })).toBeNull();
  });
});
