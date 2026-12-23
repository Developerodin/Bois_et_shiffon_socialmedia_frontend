// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AdsTab } from "@/components/performance/ads-tab";
import type { DataSourceDto } from "@/shared";

/** When the Ads tab asks for the month's budget, and which month it says it shows. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const source: DataSourceDto = { id: "s1", kind: "GOOGLE_ADS", status: "ACTIVE", lastResult: null, sync: null, syncedThrough: "2026-12-10", reportsInZone: "UTC" };
const AMOUNT: Record<string, string> = { "2026-11": "1100.00", "2026-12": "1200.00" };
/** Answers wait while their part of the address is in `held`; `release` lets them go. */
const server = (...hold: string[]) => {
  const asked: string[] = [];
  const held = new Set(hold);
  const waiting: { part: string; go: () => void }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input);
    asked.push(`${init?.method ?? "GET"} ${url}`);
    const part = [...held].find((h) => url.includes(h));
    if (part) await new Promise<void>((go) => waiting.push({ part, go }));
    const month = new URL(url, "http://x").searchParams.get("month")!;
    const body = url.includes("/ads/budgets") ? { month, budgets: [{ platform: "GOOGLE", amount: AMOUNT[month], currency: "EUR" }], pacing: [], defaultCurrency: "EUR", platforms: ["META", "GOOGLE"] }
      : url.includes("/ads/summary") ? { totals: [], previous: [], previousRange: { from: "2026-10-01", to: "2026-10-02" }, byPlatform: [], previousCovered: true }
      : url.includes("/ads/campaigns") ? { campaigns: [] }
      : url.includes("/ads/days") ? { currencies: [], synced: { GOOGLE: { from: "2026-06-01", through: "2026-12-10" } } }
      : { connections: [], providers: [] };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }));
  return {
    budgets: () => asked.filter((u) => u.startsWith("GET") && u.includes("/ads/budgets")),
    hold: (part: string) => void held.add(part),
    release: (part: string) => { held.delete(part); for (const w of waiting) if (w.part === part) w.go(); },
  };
};
const tab = (from: string, to: string, sources = [source]) => <AdsTab workspaceId="w" brandId="b" platform="GOOGLE" range={{ from, to }} sources={sources} canManage={false} canSetBudgets onSourceChanged={() => {}} />;
const settle = () => act(() => new Promise((r) => setTimeout(r, 40)));
const box = () => document.getElementById("ads-budgets-h")?.closest("section")?.textContent ?? "";

it("asks for the budget with the figures, once", async () => {
  const s = server("/ads/summary", "/ads/days", "/ads/campaigns");
  render(tab("2026-12-01", "2026-12-10"));
  await settle();
  expect(s.budgets()).toHaveLength(1);
  expect(s.budgets()[0]).toContain("month=2026-12");
  for (const part of ["/ads/summary", "/ads/days", "/ads/campaigns"]) s.release(part);
  await waitFor(() => expect(box()).toContain("1,200.00"));
  await settle();
  expect(s.budgets()).toHaveLength(1);
});

it("another range of the same month doesn't ask again", async () => {
  const s = server();
  const view = render(tab("2026-12-01", "2026-12-10"));
  await waitFor(() => expect(box()).toContain("1,200.00"));
  view.rerender(tab("2026-12-04", "2026-12-10"));
  await settle();
  expect(s.budgets()).toHaveLength(1);
});

it.each([["the budget", "/ads/budgets"], ["the figures", "/ads/summary"]])("a new month names the month its amount is for while %s is on its way", async (_, late) => {
  const s = server();
  const view = render(tab("2026-11-01", "2026-11-28"));
  await waitFor(() => expect(box()).toContain("1,100.00"));
  s.hold(late);
  view.rerender(tab("2026-12-01", "2026-12-10"));
  await settle();
  expect(box()).toMatch(late === "/ads/budgets" ? /November 2026.*1,100\.00/ : /December 2026.*1,200\.00/);
  expect(box()).not.toMatch(late === "/ads/budgets" ? /December|1,200/ : /November|1,100/);
  s.release(late);
  await waitFor(() => expect(box()).toMatch(/December 2026.*1,200\.00/));
  expect(s.budgets()).toHaveLength(2);
});

it("saving reads it again", async () => {
  const s = server();
  render(tab("2026-12-01", "2026-12-10"));
  fireEvent.change(await screen.findByLabelText("Amount"), { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
  await waitFor(() => expect(s.budgets()).toHaveLength(2));
});

it("without an ad account the budget still shows, from one request", async () => {
  const s = server();
  render(tab("2026-12-01", "2026-12-10", []));
  await waitFor(() => expect(box()).toMatch(/December 2026.*1,200\.00/));
  await settle();
  expect(s.budgets()).toHaveLength(1);
});
