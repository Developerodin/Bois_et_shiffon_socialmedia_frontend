import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server.edge";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminHealth, AdminOverview as Overview, AdminTrend } from "@/shared";

const sf = vi.hoisted(() => ({ serverRead: vi.fn(), serverFetch: vi.fn() }));
vi.mock("@/lib/server-fetch", () => sf);
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import AdminOverview from "@/app/(console)/admin/page";
import { LogTable } from "@/components/admin/log-table";
import { readOverview, type OverviewQuery } from "@/components/admin/overview-range";
import { ChangeLine } from "@/components/admin/overview-stat";
import { DayChart, SpendChart } from "@/components/admin/spend-chart";

const NOW = new Date("2026-12-15T23:30:00Z");
/** What a screen reader gets: no tags, no aria-hidden parts. */
const words = (html: string) => html.replace(/<span aria-hidden="true">.*?<\/span>/g, "").replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

describe("the Overview's URL", () => {
  it("opens on the last 30 UTC days, today included", () => {
    const v = readOverview({}, NOW);
    expect(v.range).toEqual({ from: "2026-11-16", to: "2026-12-15" });
    expect([v.preset, v.metric, v.versus]).toEqual([30, "ai", "previous 30 days"]);
    expect(Object.values(v.params).filter(Boolean)).toEqual([]);
  });
  it("takes the presets, and falls back to 30 days and AI usage", () => {
    expect(readOverview({ days: "7" }, NOW).range.from).toBe("2026-12-09");
    expect(readOverview({ days: "90" }, NOW).params.days).toBe("90");
    expect(readOverview({ days: "12", metric: "nope" }, NOW)).toMatchObject({ preset: 30, metric: "ai" });
  });
  it("passes custom dates on as typed, and they win over a preset", () => {
    const v = readOverview({ from: "2026-12-20", to: "2026-02-31", days: "7", metric: ["active", "ai"] }, NOW);
    expect(v).toMatchObject({ range: { from: "2026-12-20", to: "2026-02-31" }, preset: null, versus: "previous period", metric: "active" });
    expect(v.params).toEqual({ days: undefined, from: "2026-12-20", to: "2026-02-31", metric: "active" });
  });
  it("keeps a missing end missing, for the server to refuse", () => {
    expect(readOverview({ from: "2026-12-01" }, NOW).range).toEqual({ from: "2026-12-01", to: "" });
  });
});

describe("the change line", () => {
  const line = (change: number | "new") => words(renderToStaticMarkup(<ChangeLine change={change} versus="previous 30 days" />));
  it("says the direction in words", () => {
    expect(line(12.5)).toBe("up 12.5% vs previous 30 days");
    expect(line(-3)).toBe("down 3% vs previous 30 days");
    expect(line(0)).toBe("No change vs previous 30 days");
    expect(line("new")).toBe("New: nothing to compare with in the previous 30 days");
  });
});

describe("the daily chart", () => {
  it("writes the year on every date when the days run over a new year", () => {
    const points = [{ day: "2025-12-15", value: 1 }, { day: "2026-12-15", value: 2 }];
    const html = renderToStaticMarkup(<DayChart points={points} title="T" unit="AI calls" empty="None" />);
    expect(html).toContain("highest 2 on 15 Dec 2026.");
    expect(html).toContain("15 Dec 2025, AI calls: 1");
    expect(html).toContain(">15 Dec 2025</text>");
    expect(html).not.toMatch(/15 Dec(?! 20)/);
    const spend = points.map((p) => ({ day: p.day, aiUsd: 1, apiUsd: 0, calls: 1 }));
    expect(renderToStaticMarkup(<SpendChart days={spend} fx={null} title="T" />)).not.toMatch(/15 Dec(?! 20)/);
  });
  const days = [{ day: "2026-12-01", aiUsd: 1, apiUsd: 0.5, calls: 12 }, { day: "2026-12-02", aiUsd: 120, apiUsd: 0, calls: 3 }];
  it("still draws spend in dollars with the split per day", () => {
    const html = renderToStaticMarkup(<SpendChart days={days} fx={{ rate: 80 }} title="Spend" />);
    expect(html).toContain("Spend: $122 in all; highest $120 on 2 Dec. The table below has every day.");
    expect(html).toContain("1 Dec: $1.50 (₹120.00) · AI $1.00 · other APIs $0.500 · 12 AI calls");
    expect(html).toContain('viewBox="0 0 1120 200"');
    expect(renderToStaticMarkup(<SpendChart days={[]} fx={null} title="Spend" />)).toContain("No spend in this period.");
  });
  it("counts things in whole numbers and only adds up what can be added up", () => {
    const points = [{ day: "2026-12-01", value: 1 }, { day: "2026-12-02", value: 0 }];
    const html = renderToStaticMarkup(<DayChart points={points} title="Active users per day" unit="active users" empty="None" />);
    expect(html).toContain("Active users per day: highest 1 on 1 Dec.");
    expect(html).toContain("2 Dec, active users: 0");
    expect(html).not.toContain(">0.5<");
    expect(html).not.toContain("$");
  });
});

const figure = { value: 14, previous: 12, changePct: 16.7 };
const overview = {
  usdInr: 80,
  figures: { workspaces: figure, users: { value: 3, previous: 0, changePct: "new" }, aiCalls: { value: 12846, previous: 12846, changePct: 0 }, aiUsd: { value: 86.42, previous: 0, changePct: "new" }, revenue: null },
  topWorkspaces: [{ id: "w1", name: "Demo Ceramics", plan: null, members: 2, aiCalls: 9, usd: 1.5, lastActive: null }],
  recent: [{ id: "a1", at: "2026-12-15T10:00:00Z", workspaceId: null, brandId: null, userId: null, who: null, workspace: null, brand: null, action: "plan.set", entityType: "Subscription", entityId: "abcdef123456" }],
} as unknown as Overview;
const trend: AdminTrend = { metric: "ai", range: { from: "2026-12-01", to: "2026-12-01" }, days: [{ day: "2026-12-01", value: 5 }], note: null };
const health: AdminHealth = {
  rows: [
    { key: "database", status: "ok", detail: "DB 42 ms", checkedAt: "2026-12-15T10:00:00Z" },
    { key: "jobs", status: "unknown", detail: "Worker not reporting yet", checkedAt: "2026-12-15T10:00:00Z" },
  ],
};

type Answer = { ok: true; data: unknown } | { ok: false; status: number };
const ok = (data: unknown): Answer => ({ ok: true, data });
const fail = (status: number): Answer => ({ ok: false, status });

async function page(answers: { overview?: Answer; trend?: Answer; health?: Answer } = {}, query: OverviewQuery = {}) {
  sf.serverRead.mockImplementation(async (path: string) => {
    if (path.startsWith("/api/v1/admin/overview/trend?")) return answers.trend ?? ok(trend);
    if (path.startsWith("/api/v1/admin/overview?")) return answers.overview ?? ok(overview);
    if (path === "/api/v1/admin/health") return answers.health ?? ok(health);
    throw new Error(`unexpected ${path}`);
  });
  const stream = await renderToReadableStream(await AdminOverview({ searchParams: Promise.resolve(query) }));
  await stream.allReady;
  return new Response(stream).text();
}

beforeEach(() => vi.clearAllMocks());

describe("the Overview page", () => {
  it("makes three calls and never asks for the spend breakdown", async () => {
    await page({}, { from: "2026-12-01", to: "2026-12-03", metric: "active" });
    expect(sf.serverRead.mock.calls.map(([p]) => p).sort()).toEqual([
      "/api/v1/admin/health",
      "/api/v1/admin/overview/trend?metric=active&from=2026-12-01&to=2026-12-03",
      "/api/v1/admin/overview?from=2026-12-01&to=2026-12-03",
    ]);
    expect(sf.serverFetch).not.toHaveBeenCalled();
  });

  it("shows revenue as not available, never as a number", async () => {
    const text = words(await page());
    expect(text).toContain("Platform revenueNot available yetNo payments recorded");
    expect(text).toContain("12,846");
    expect(text).toContain("Our cost: $86.42 (₹6914)");
  });

  it.each([
    ["ok", "Healthy", "text-success-ink"],
    ["warn", "Warning", "text-warning-ink"],
    ["down", "Down", "text-destructive"],
    ["unknown", "Unknown", "bg-muted text-muted-foreground"],
  ] as const)("shows the health state %s as %s in its own tone", async (status, label, tone) => {
    const html = await page({ health: ok({ rows: [{ ...health.rows[0], status }] }) });
    expect(words(html)).toContain(`API &amp; database${label}DB 42 ms`);
    expect(html).toMatch(new RegExp(`class="[^"]*${tone}[^"]*">${label}<`));
  });

  it("switches the trend without losing the dates", async () => {
    const html = await page({}, { from: "2026-12-01", to: "2026-12-03", metric: "active" });
    expect(html).toContain('href="/admin?from=2026-12-01&amp;to=2026-12-03#trend-h"');
    expect(html).toContain('href="/admin?from=2026-12-01&amp;to=2026-12-03&amp;metric=workspaces#trend-h"');
    expect(await page({}, { days: "90" })).toContain('href="/admin?days=90&amp;metric=active#trend-h"');
  });

  it("changes the dates without losing the trend", async () => {
    const html = await page({}, { from: "2026-12-01", to: "2026-12-03", metric: "active" });
    for (const href of ["/admin?metric=active&amp;days=7", "/admin?metric=active", "/admin?metric=active&amp;days=90"]) expect(html).toContain(`href="${href}"`);
    expect(html).toContain('<input type="hidden" name="metric" value="active"/>');
  });

  it.each([
    ["ai", "AI usage per day: 5 in all; highest 5"],
    ["active", "Active users per day: highest 5"],
    ["workspaces", "Workspaces at the end of each day: highest 5"],
  ])("names the %s chart for what it measures", async (metric, name) => {
    expect(await page({}, { metric })).toContain(`aria-label="${name}`);
  });

  it("doesn't claim no one came on days that are no longer kept", async () => {
    const html = await page({ trend: ok({ ...trend, metric: "active", days: [], note: "Page views are kept for 180 days." }) }, { metric: "active" });
    expect(html).toContain("Page views are kept for 180 days.");
    expect(html).not.toContain("No one opened a page");
    expect(await page({ trend: ok({ ...trend, days: [{ day: "2026-12-01", value: 0 }] }) }, { metric: "active" })).toContain("No one opened a page");
  });

  it("says recent activity in words, with the codes on hover", async () => {
    const html = await page();
    expect(html).toContain('title="plan.set">Plan changed<');
    expect(html).toContain('title="Subscription">Plan<');
    expect(html).not.toContain(">plan.set<");
  });

  it("leaves the codes in the log table everywhere else", () => {
    const html = renderToStaticMarkup(<LogTable kind="audit" rows={overview.recent} fx={null} platform />);
    expect(html).toContain(">plan.set<");
    expect(html).not.toContain("Plan changed");
  });

  it("shows the server's note with the trend", async () => {
    expect(await page({ trend: ok({ ...trend, note: "Kept for 180 days." }) })).toContain("Kept for 180 days.");
  });

  it.each([
    ["the overview", { overview: fail(500) }, "load the figures", ["AI usage per day", "DB 42 ms"]],
    ["the trend", { trend: fail(0) }, "load the trend", ["12,846", "Demo Ceramics", "DB 42 ms"]],
    ["health", { health: fail(500) }, "load the health checks", ["12,846", "AI usage per day"]],
  ])("keeps the rest when %s fails", async (_, answers, said, kept) => {
    const html = await page(answers);
    for (const part of [said, ...kept]) expect(html).toContain(part);
  });

  it("says what an older server lacks instead of a 404", async () => {
    const html = await page({ overview: ok({ usdInr: 80, users: 3 }), trend: fail(404), health: fail(404) });
    expect(html.match(/server is older than this page/g)).toHaveLength(3);
  });

  it.each([403, 404])("is a 404 for someone who is no longer an admin (%i)", async (status) => {
    await expect(page({ overview: fail(status) })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("explains a refused range in its own words, ties it to the fields and keeps the dates and health", async () => {
    // What the server really sends with its 422 (OVERVIEW_RANGE_DETAIL): written for whoever calls the API.
    const refused = { ...fail(422), detail: "from and to must be YYYY-MM-DD days, from not after to, to not after today (UTC), at most 366 days." };
    const html = await page({ overview: refused, trend: refused }, { from: "2026-12-20", to: "2026-12-01" });
    expect(html).toContain("These dates can’t be used. Pick a first day on or before the last one, up to today, and at most 366 days.");
    expect(html).not.toContain("YYYY-MM-DD");
    expect(html.match(/aria-describedby="range-problem"/g)).toHaveLength(2);
    expect(html).toContain('value="2026-12-20"');
    expect(html).toContain("DB 42 ms");
    expect(html).not.toContain("Couldn");
  });
});
