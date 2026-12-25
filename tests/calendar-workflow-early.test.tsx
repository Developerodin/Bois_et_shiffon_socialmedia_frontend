// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

/** When the calendar asks for the workflow card's current workflow. */
const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/calendar", useSearchParams: () => new URLSearchParams() }));

import { ContentPanel } from "@/components/workspace/content-panels";

let n = 0;
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 30)))); };
const asked = (url: string) => m.request.mock.calls.filter(([u]) => u === url).length;
const facets = { platforms: [], unassigned: 0, shortlisted: 0, shortlistedFree: 0, ideas: 7, tabs: {}, stale: 0 };
const workflow = (id: string, status: string, days = 1) => ({ id, status, source: "web", createdAt: new Date(Date.now() - days * 86_400_000).toISOString(), input: { targets: [] }, stages: [], posts: {}, unchecked: 0 });
let list: ReturnType<typeof workflow>[] = [];
let letContentGo = () => {};
const show = (base: string, perms = ["agents.read", "agents.run"]) => render(<ContentPanel base={base} perms={perms} me={null} filter={{}} onFilter={() => {}} onOpen={() => {}} />);

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
});
beforeEach(() => {
  n++;
  localStorage.clear();
  list = [workflow("new", "DONE"), workflow("gate", "REVIEW_PLAN", 2)];
  m.request.mockReset();
  const content = new Promise<void>((r) => { letContentGo = r; });
  m.request.mockImplementation(async (u: string) => {
    if (u.endsWith("/content")) { await content; return { items: [] }; }
    const one = /\/content-workflows\/(.+)$/.exec(u);
    if (one) return { workflow: list.find((w) => w.id === one[1]) };
    return u.includes("time-zone") ? { timeZone: "UTC", timeZoneSet: true } : { items: [], campaigns: [], agents: [], opportunities: [], facets, workflows: list, connections: [] };
  });
});
afterEach(cleanup);

it.each(["list", "month"])("%s: once the list names it, before the posts, and once; the one waiting for review first", async (view) => {
  localStorage.setItem("cal.view.v1", view);
  const base = `/calwf${n}`;
  show(base);
  await settle();
  expect(screen.queryByLabelText("Content workflow")).toBeNull();
  expect(asked(`${base}/content-workflows/gate`)).toBe(1);
  letContentGo();
  await settle();
  expect(screen.getByLabelText("Content workflow").textContent).toContain("The plan is ready for your review");
  expect(asked(`${base}/content-workflows/gate`)).toBe(1);
  expect(asked(`${base}/content-workflows/new`)).toBe(0);
  expect(asked(`${base}/content-workflows`)).toBe(1);
});

it("nothing when no workflow is current", async () => {
  list = [workflow("old", "DONE", 40), workflow("off", "CANCELLED")];
  const base = `/calwf${n}`;
  show(base);
  letContentGo();
  await settle();
  expect(m.request.mock.calls.filter(([u]) => String(u).includes("/content-workflows/"))).toEqual([]);
});

it("a failed early read is asked again by the card", async () => {
  const base = `/calwf${n}`;
  const url = `${base}/content-workflows/gate`;
  const answer = m.request.getMockImplementation()!;
  m.request.mockImplementation(async (u: string) => { if (u === url && asked(url) === 1) throw new Error("offline"); return answer(u); });
  show(base);
  await settle();
  letContentGo();
  await settle();
  expect(asked(url)).toBe(2);
});

it("never for a role that can't read agents", async () => {
  const base = `/calwf${n}`;
  show(base, ["content.create"]);
  letContentGo();
  await settle();
  expect(m.request.mock.calls.filter(([u]) => String(u).includes("/content-workflows"))).toEqual([]);
});
