import { renderToReadableStream } from "react-dom/server.edge";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminCredits, AdminSpend } from "@/shared";

const sf = vi.hoisted(() => ({ serverRead: vi.fn() }));
vi.mock("@/lib/server-fetch", () => sf);
vi.mock("next/link", () => ({ default: ({ prefetch, ...rest }: { prefetch?: boolean; href: string }) => <a data-prefetch={String(prefetch)} {...rest} /> }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { reasonWords } from "@/components/admin/credits-report";
import { readRange } from "@/components/admin/overview-range";
import { SpendView, type SpendQuery } from "@/components/admin/spend-view";

const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const range = { from: "2020-12-09", to: "2020-12-15" };
const figure = (value: number, previous: number, changePct: number | "new" | null) => ({ value, previous, changePct });
const spend: AdminSpend = {
  usdInr: 80, aiUsd: 6, apiUsd: 0.5, calls: 40, apiCalls: 2, input: 100, cached: 25, output: 10, unpriced: 0, range,
  change: { usd: figure(6.5, 4, 62.5), calls: figure(40, 80, -50), apiCalls: figure(2, 0, "new") },
  days: [{ day: "2020-12-15", aiUsd: 6, apiUsd: 0.5, calls: 40 }],
  byWorkspace: [{ id: "w1", name: "Lisbon Ceramics", usd: 6, calls: 40 }, { id: "eval", name: "Test runs", usd: 1, calls: 1 }],
  byBrand: [], byModel: [], byTier: [], byTask: [], byApi: [],
};
const credits: AdminCredits = {
  range, change: { added: figure(60, 60, 0), used: figure(15, 10, 50) }, added: 60, used: 15, uses: 3,
  days: [{ day: "2020-12-15", value: 15 }],
  byWorkspace: [{ id: "w1", name: "Lisbon Ceramics", added: 60, used: 15, uses: 2, balance: 1055, unlimited: false }, { id: "w2", name: "Nordlicht", added: 0, used: 0, uses: 1, balance: 20, unlimited: true }],
  byReason: [{ reason: "agent-run:planner", used: 15, uses: 2 }],
  bySource: [{ reason: "plan-credits", added: 60 }],
};
type Answer = { ok: true; data: unknown } | { ok: false; status: number };
async function view(query: SpendQuery, answer: Answer, workspaceId?: string) {
  sf.serverRead.mockResolvedValue(answer);
  const stream = await renderToReadableStream(await SpendView({ path: workspaceId ? `/admin/workspaces/${workspaceId}/spend` : "/admin/spend", query, workspaceId }));
  await stream.allReady;
  return new Response(stream).text();
}
const ok = (data: unknown): Answer => ({ ok: true, data });
const asked = () => sf.serverRead.mock.calls.map(([p]) => p);
beforeEach(() => vi.clearAllMocks());

describe("Usage & Spend's dates", () => {
  it("offers all time, which the Overview doesn't", () => {
    expect(readRange({ days: "all" }, undefined, true)).toMatchObject({ all: true, preset: null, range: { from: "", to: "" }, params: { days: "all" } });
    expect(readRange({ days: "all" })).toMatchObject({ all: false, preset: 30 });
    expect(readRange({ days: "all", from: "2026-12-01", to: "2026-12-02" }, undefined, true).all).toBe(false);
  });

  it("asks for the dates in the URL, and leaves the presets' days to the server", async () => {
    await view({}, ok(spend));
    await view({ days: "7", tests: "1" }, ok(spend));
    await view({ from: "2020-12-09", to: "2020-12-15" }, ok(spend));
    await view({ days: "all", view: "credits", tests: "1" }, ok(credits));
    expect(asked()).toEqual([
      "/api/v1/admin/spend",
      "/api/v1/admin/spend?days=7&tests=1",
      "/api/v1/admin/spend?from=2020-12-09&to=2020-12-15",
      "/api/v1/admin/credits?days=all",
    ]);
  });

  it("keeps the dates when the view changes, and the view when the dates do", async () => {
    const html = await view({ days: "7", view: "credits" }, ok(credits));
    expect(html).toContain('href="/admin/spend?days=7"');
    expect(html).toContain('href="/admin/spend?view=credits&amp;days=all"');
    expect(html).toContain('<input type="hidden" name="view" value="credits"/>');
    expect(html).toContain('action="/admin/spend"');
  });

  it("explains refused dates beside the form, and shows no figures", async () => {
    const html = await view({ from: "2020-12-15", to: "2020-12-09" }, { ok: false, status: 422 });
    expect(html).toContain("These dates can’t be used.");
    expect(html.match(/aria-describedby="range-problem"/g)).toHaveLength(2);
    expect(html).not.toContain("Couldn");
    expect(html).not.toContain("Spend per day");
  });

  it("keeps the filters when the read fails, and is a 404 for someone no longer an admin", async () => {
    expect(words(await view({}, { ok: false, status: 500 }))).toContain("load usage and spend");
    await expect(view({}, { ok: false, status: 404 })).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("the spend report", () => {
  it("compares each figure with the period before, and all time with nothing", async () => {
    const text = words(await view({ days: "7" }, ok(spend)));
    expect(text).toMatch(/Spend \$6\.50 ↑ up 62\.5% vs previous 7 days ₹520/);
    expect(text).toMatch(/AI calls 40 ↓ down 50% vs previous 7 days/);
    expect(text).toContain("Spend per day, last 7 days");
    const all = words(await view({ days: "all" }, ok({ ...spend, range: null, change: null })));
    expect(all).toContain("Spend per day, all time");
    expect(all).not.toContain(" vs ");
  });

  it("links workspaces without opening them ahead, and not the test set", async () => {
    const html = await view({}, ok(spend));
    expect(html).toContain('<a data-prefetch="false" href="/admin/workspaces/w1/spend"');
    expect(html).not.toContain("/admin/workspaces/eval");
  });

  it("says how many calls have no recorded cost, only when there are some", async () => {
    expect(words(await view({}, ok(spend)))).not.toContain("no recorded cost");
    expect(words(await view({ days: "all" }, ok({ ...spend, unpriced: 1204 })))).toContain("1,204 AI calls in this period have no recorded cost: they were made before 29 October 2026");
    const uncompared = { ...spend, change: { ...spend.change!, usd: figure(6.5, 4, null) } };
    expect(words(await view({ days: "30" }, ok(uncompared)))).toContain("No comparison: some AI calls in the previous 30 days have no recorded cost");
  });

  it("splits one workspace by project, with no test run switch", async () => {
    const text = words(await view({}, ok({ ...spend, byWorkspace: [], byBrand: [{ name: "Ceramics shop", usd: 1, calls: 2 }] }), "w1"));
    expect(asked()).toEqual(["/api/v1/admin/spend?workspaceId=w1"]);
    expect(text).toContain("By project");
    expect(text).not.toContain("By workspace");
    expect(text).not.toContain("With test runs");
  });
});

describe("the credits report", () => {
  it("shows what was used and added, in words, with each balance", async () => {
    const html = await view({ from: "2020-12-09", to: "2020-12-15", view: "credits" }, ok(credits));
    const text = words(html);
    expect(text).toMatch(/Credits used 15 ↑ up 50% vs previous period/);
    expect(text).toContain("Credits used per day, 9 Dec 2020 to 15 Dec 2020");
    expect(html).toContain('title="agent-run:planner">Agent run: planner<');
    expect(text).toMatch(/Lisbon Ceramics 15 2 60 1,055/);
    expect(text).toMatch(/Nordlicht - 1 - Unlimited/);
    expect(text).not.toContain("$");
  });

  it("lists no workspaces on one workspace's own page", async () => {
    expect(words(await view({ view: "credits" }, ok({ ...credits, byWorkspace: [] }), "w1"))).not.toContain("By workspace");
  });

  it("spells out a reason it doesn't know", () => {
    expect([reasonWords("site-audit"), reasonWords("template-preview")]).toEqual(["Website audit", "Template preview"]);
  });
});
