// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

/** When the calendar asks for the workflow card's count of ideas to review. */
const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/calendar", useSearchParams: () => new URLSearchParams() }));

import { ContentPanel } from "@/components/workspace/content-panels";
import { ideasFacetsUrl } from "@/lib/ideas-filter";

let n = 0;
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 30)))); };
const asked = (url: string) => m.request.mock.calls.filter(([u]) => u === url).length;
const facets = { platforms: [], unassigned: 0, shortlisted: 0, shortlistedFree: 0, ideas: 7, tabs: {}, stale: 0 };
let letContentGo = () => {};
const show = (base: string, perms: string[]) => render(<ContentPanel base={base} perms={perms} me={null} filter={{}} onFilter={() => {}} onOpen={() => {}} />);

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
});
beforeEach(() => {
  n++;
  localStorage.clear();
  m.request.mockReset();
  const content = new Promise<void>((r) => { letContentGo = r; });
  m.request.mockImplementation(async (u: string) => {
    if (u.endsWith("/content")) { await content; return { items: [] }; }
    return u.includes("time-zone") ? { timeZone: "UTC", timeZoneSet: true } : { items: [], campaigns: [], agents: [], opportunities: [], facets, workflows: [], connections: [] };
  });
});
afterEach(cleanup);

it.each(["list", "month"])("%s: with the posts, not after them, and once", async (view) => {
  localStorage.setItem("cal.view.v1", view);
  const base = `/cal${n}`;
  show(base, ["agents.read"]);
  await settle();
  expect(screen.queryByLabelText("Content workflow")).toBeNull();
  expect(asked(ideasFacetsUrl(base, "review"))).toBe(1);
  letContentGo();
  await settle();
  expect(screen.getByLabelText("Content workflow")).toBeTruthy();
  expect(asked(ideasFacetsUrl(base, "review"))).toBe(1);
});

it("a failed early read is asked again by the card", async () => {
  const base = `/cal${n}`;
  const url = ideasFacetsUrl(base, "review");
  const answer = m.request.getMockImplementation()!;
  m.request.mockImplementation(async (u: string) => { if (u === url && asked(url) === 1) throw new Error("offline"); return answer(u); });
  show(base, ["agents.read"]);
  await settle();
  letContentGo();
  await settle();
  expect(asked(url)).toBe(2);
});

it("never for a role that can't read agents", async () => {
  const base = `/cal${n}`;
  show(base, ["content.create"]);
  letContentGo();
  await settle();
  expect(asked(ideasFacetsUrl(base, "review"))).toBe(0);
});
