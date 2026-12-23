// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** How often the Overview reads the SEO and GEO reports. */
const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams("") }));

import { Workspace } from "@/components/workspace/workspace";
import { agentsUrl } from "@/components/agents/api";
import { fetchShared } from "@/components/workspace/use-job";

let n = 0;
let status = "RUNNING";
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 30)))); };
const reads = () => m.request.mock.calls.filter(([u]) => String(u).endsWith("/audit-reports")).length;
const show = (brandId: string) => <Workspace workspaceId="w" brandId={brandId} brandName="Oak" website={null} reelsOn={false} tasksOn={false} soonAgents={[]} user={{ id: "u" }} perms={["agents.read", "analytics.read"]} />;

beforeEach(() => {
  n++;
  status = "RUNNING";
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  m.request.mockReset();
  m.request.mockImplementation(async (u: string) => {
    if (u.endsWith("/agents")) return { agents: [{ key: "seo", name: "SEO", lastRun: { id: "r1", status, startedAt: null, finishedAt: null } }, { key: "geo", name: "GEO", lastRun: null }] };
    if (u.endsWith("/audit-reports")) return { seo: null, geo: null };
    return { items: [], docs: [], events: [], opportunities: [], workflows: [], connections: [], campaigns: [], competitors: [], total: 0 };
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("once on load, and again when an audit run changes", async () => {
  const brand = `b${n}`;
  render(show(brand));
  await settle();
  expect(reads()).toBe(1);
  status = "SUCCEEDED";
  // The Overview polls the list every 5 s and joins a request already on its way.
  await act(async () => void (await fetchShared(agentsUrl(`/api/v1/workspaces/w/brands/${brand}`), true)));
  await act(() => new Promise((r) => setTimeout(r, 5200)));
  expect(reads()).toBe(2);
}, 10_000);

it("reads another brand's reports without a remount", async () => {
  const view = render(show(`b${n}`));
  await settle();
  view.rerender(show(`c${n}`));
  await settle();
  expect(m.request.mock.calls.some(([u]) => String(u).endsWith(`/c${n}/audit-reports`))).toBe(true);
});
