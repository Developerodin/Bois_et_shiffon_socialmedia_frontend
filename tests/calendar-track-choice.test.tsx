// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Which view the calendar shows: the address, this browser's kept choice and the calendar's own filters together. */
const m = vi.hoisted(() => ({ request: vi.fn(), subs: new Set<() => void>() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/calendar",
  useSearchParams: () => new URLSearchParams(useSyncExternalStore((f) => (m.subs.add(f), () => m.subs.delete(f)), () => window.location.search)),
}));

import { FeaturesProvider } from "@/components/shell/features";
import { ContentPanel } from "@/components/workspace/content-panels";
import { filterFromSearch } from "@/lib/calendar-filter";

const replaceState = window.history.replaceState.bind(window.history);
let base = 0;
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 50)))); };
const panel = (features: string[]) => (
  <FeaturesProvider features={features as never}>
    <ContentPanel base={`/b${base}`} perms={["content.create", "brand.read"]} me={null} filter={filterFromSearch(new URLSearchParams(window.location.search))} onFilter={() => {}} onOpen={() => {}} onOpenIdeas={() => {}} />
  </FeaturesProvider>
);
const open = async (search: string, kept: string, features = ["scout-ideas"]) => {
  base++;
  localStorage.setItem("cal.view.v1", kept);
  replaceState(null, "", `/calendar${search}`);
  const r = render(panel(features));
  await settle();
  return { again: async (next: string) => { replaceState(null, "", `/calendar${next}`); r.rerender(panel(features)); await settle(); } };
};
const chosen = () => screen.getAllByRole("tab").find((t) => t.getAttribute("aria-selected") === "true")?.textContent;
const choose = async (name: string) => { fireEvent.click(screen.getByRole("tab", { name })); await settle(); };

beforeAll(() => {
  window.history.replaceState = (...a) => { replaceState(...a); m.subs.forEach((f) => f()); };
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
});
beforeEach(() => {
  localStorage.clear();
  m.request.mockReset();
  m.request.mockImplementation(async (u: string) =>
    u.includes("/track") ? { ideas: [], total: 0, page: 1, rest: null } : u.includes("time-zone") ? { timeZone: "UTC", timeZoneSet: true } : { items: [], campaigns: [], agents: [], opportunities: [], workflows: [], connections: [] });
});
afterEach(cleanup);

describe("the calendar's view", () => {
  it("opens Track for an address that names it without keeping it, and leaves it with its filters", async () => {
    await open("?view=track&tk_step=brief&cf_owner=me", "month");
    expect(chosen()).toBe("Track");
    expect(localStorage.getItem("cal.view.v1")).toBe("month");
    await choose("List");
    expect(chosen()).toBe("List");
    expect(window.location.search).toBe("?cf_owner=me");
  });

  it("shows List over a kept Track when a link carries a calendar filter, and stays there once it is cleared", async () => {
    const r = await open("?cf_status=awaiting", "track");
    expect(chosen()).toBe("List");
    expect(localStorage.getItem("cal.view.v1")).toBe("track");
    await r.again("");
    expect(chosen()).toBe("List");
  });

  it("opens List for an address that names it, over any kept view and without keeping it", async () => {
    for (const kept of ["month", "track"]) {
      await open("?cf_status=awaiting&view=list", kept);
      expect(chosen()).toBe("List");
      expect(localStorage.getItem("cal.view.v1")).toBe(kept);
      if (kept === "track") cleanup();
      else {
        await choose("Month");
        expect(chosen()).toBe("Month");
        expect(window.location.search).toBe("?cf_status=awaiting");
        cleanup();
      }
    }
  });

  it("still opens Track by hand while a calendar filter is on", async () => {
    await open("?cf_status=awaiting", "list");
    await choose("Track");
    expect(chosen()).toBe("Track");
    expect(window.location.search).toBe("?cf_status=awaiting&view=track");
  });

  it("keeps the kept view where Track isn't offered", async () => {
    await open("?view=track", "month", []);
    expect(chosen()).toBe("Month");
  });

  it("doesn't read the posts list behind a Track link", async () => {
    await open("?view=track", "list");
    const asked = m.request.mock.calls.map((c) => String(c[0]));
    expect(asked.some((u) => u.includes("/opportunities/track"))).toBe(true);
    expect(asked.filter((u) => u === `/b${base}/content`)).toEqual([]);
  });

  it("keeps one switch through Track and a wait for the posts, so its pill glides", async () => {
    await open("?view=track", "list");
    const strip = screen.getByRole("tablist", { name: "Calendar view" });
    fireEvent.click(screen.getByRole("tab", { name: "List" }));
    expect(screen.getByText("Loading calendar")).toBeTruthy();
    expect(screen.getByRole("tablist", { name: "Calendar view" })).toBe(strip);
    await settle();
    for (const view of ["Month", "Track", "Month", "Track", "List"]) {
      await choose(view);
      expect(chosen()).toBe(view);
      expect(screen.getByRole("tablist", { name: "Calendar view" })).toBe(strip);
    }
  });
});
