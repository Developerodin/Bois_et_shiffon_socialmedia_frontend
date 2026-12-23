// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { MoreRows } from "@/components/performance/search-tab";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const some = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ query: `q${from + i}`, clicks: 100 - from - i, impressions: 200, ctr: 0.5, position: 1 }));
async function show(n: number, next: string | null) {
  const host = document.body.appendChild(document.createElement("div"));
  await act(async () => createRoot(host).render(
    <MoreRows base="/b" range={{ from: "2026-12-01", to: "2026-12-20" }} list="queries" first={{ rows: some(n), next }}
      rowsOf={(d) => (d as unknown as { queries: ReturnType<typeof some> }).queries} title="Top queries" note="" empty="None" label={(r) => (r as { query: string }).query} />,
  ));
  const rows = () => host.querySelectorAll("tbody tr").length;
  const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent);
  const press = async (text: string) => {
    const b = [...host.querySelectorAll("button")].find((x) => x.textContent === text)!;
    b.focus();
    await act(async () => b.click());
    return b;
  };
  return { rows, buttons, press };
}

it("shows five, the rest on asking without a read, and five again", async () => {
  const read = vi.fn();
  vi.stubGlobal("fetch", read);
  const t = await show(12, null);
  expect([t.rows(), t.buttons()]).toEqual([5, ["Show more queries"]]);
  const b = await t.press("Show more queries");
  expect([t.rows(), t.buttons()]).toEqual([12, ["Show fewer"]]);
  expect(document.activeElement).toBe(b);
  await t.press("Show fewer");
  expect(t.rows()).toBe(5);
  expect(read).not.toHaveBeenCalled();
});

it("opened, reads the next page on asking", async () => {
  const read = vi.fn<(url: string) => Promise<Response>>(async () => new Response(JSON.stringify({ queries: some(3, 50), nextCursor: null }), { headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", read);
  const t = await show(50, "c1");
  await t.press("Show more queries");
  expect([t.rows(), t.buttons()]).toEqual([50, ["Show more queries", "Show fewer"]]);
  await t.press("Show more queries");
  expect(String(read.mock.calls[0][0])).toContain("cursor=c1");
  expect([t.rows(), t.buttons()]).toEqual([53, ["Show fewer"]]);
});

it("has no button for five or fewer", async () => {
  const t = await show(5, null);
  expect([t.rows(), t.buttons()]).toEqual([5, []]);
});
