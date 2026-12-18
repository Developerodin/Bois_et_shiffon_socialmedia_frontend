import { renderToReadableStream } from "react-dom/server.edge";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminPlans } from "@/shared";

const sf = vi.hoisted(() => ({ serverFetch: vi.fn() }));
vi.mock("@/lib/server-fetch", () => ({ serverFetch: sf.serverFetch }));
// What each link is told about loading ahead, which the real one doesn't leave in the page.
vi.mock("next/link", () => ({ default: ({ prefetch, ...rest }: { prefetch?: boolean; href: string }) => <a data-prefetch={String(prefetch)} {...rest} /> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/admin/plans" }));

import AdminPlansPage from "@/app/(console)/admin/plans/page";

const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const row = { plan: "professional", status: "ACTIVE" as const, periodStart: "2020-12-05T00:00:00Z", periodEnd: "2021-01-04T00:00:00Z", granted: 200, spent: 36, workspaceId: "w1", workspace: "Lisbon Ceramics", credits: 164, unlimited: false, xAllowed: true };
const plans: AdminPlans = {
  page: 1, total: 60, pages: 2, next: "2", withoutPlan: 5,
  plans: [{ id: "starter", credits: 60, workspaces: 3 }, { id: "professional", credits: 200, workspaces: 1 }],
  rows: [row, { ...row, workspaceId: "w2", workspace: "Nordlicht", plan: "starter", status: "CANCELED", granted: 60, spent: 0, credits: 1260, xAllowed: false }],
};
async function page(data: AdminPlans, query: { page?: string } = {}) {
  sf.serverFetch.mockResolvedValue(data);
  const stream = await renderToReadableStream(await AdminPlansPage({ searchParams: Promise.resolve(query) }));
  await stream.allReady;
  return new Response(stream).text();
}
beforeEach(() => vi.clearAllMocks());

describe("Plans & Billing", () => {
  it("counts the workspaces on each plan, and those on none", async () => {
    const text = words(await page(plans));
    expect(text).toContain("Starter 3 60 credits every 30 days");
    expect(text).toContain("Professional 1 200 credits every 30 days");
    expect(text).toContain("No plan 5");
  });

  it("lists each plan with its dates and credits, and links to its workspace without opening it ahead", async () => {
    const html = await page(plans);
    const text = words(html);
    expect(text).toMatch(/Lisbon Ceramics Professional Active Renews 4 Jan 2021 200 36 164 Allowed Change plan Stop X/);
    expect(text).toMatch(/Nordlicht Starter Canceled Started 5 Dec 2020 60 - 1,260 Not allowed Change plan Allow X/);
    expect(html).toContain('<a data-prefetch="false" href="/admin/workspaces/w1"');
    expect(html).toContain('aria-label="Change plan of Lisbon Ceramics"');
  });

  it("says where to allow X for a workspace that isn't listed", async () => {
    expect(words(await page(plans))).toContain("or to allow X posting for one that isn’t listed here, open it from Workspaces");
  });

  it("shows Unlimited for a workspace that needs no plan", async () => {
    const text = words(await page({ ...plans, rows: [{ ...plans.rows[1], unlimited: true }] }));
    expect(text).toMatch(/Nordlicht Unlimited /);
    expect(text).not.toMatch(/Nordlicht.*Canceled Started/);
  });

  it("invents no payment figure", async () => {
    const text = words(await page(plans));
    expect(text).toContain("Not available yet: no payments are recorded.");
    expect(text).not.toMatch(/[$€₹]/);
  });

  it("passes the page on, and leads back from one past the end", async () => {
    const html = await page({ ...plans, page: 3, rows: [] }, { page: "3" });
    expect(sf.serverFetch.mock.calls).toEqual([["/api/v1/admin/plans?page=3"]]);
    expect(html).toMatch(/href="\/admin\/plans"[^>]*>Go to page 1</);
    expect(words(await page({ ...plans, total: 0, pages: 1, rows: [] }))).toContain("No workspace has had a plan yet.");
  });
});
