// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rangeLabel } from "@/components/data/date-range";
import { SearchTab } from "@/components/performance/search-tab";
import { addDays, daysOf } from "@/lib/data-api";
import type { DataSourceDto } from "@/shared";

/** The totals say which days they cover when the chosen dates start before the stored ones. */
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const TO = "2026-12-20";
const PREVIOUS = { from: "2025-12-01", to: "2025-12-25" };
/** Days from `dataFrom` on; the last `late` ones aren't reported by Google yet, so the server ends before them. */
async function show(from: string, dataFrom: string | null, over: { historyRead?: boolean; previousCovered?: boolean; late?: number; to?: string; since?: string } = {}) {
  const to = over.to ?? TO;
  const range = { from, to };
  const start = dataFrom && dataFrom > from ? dataFrom : from;
  const end = addDays(to, -(over.late ?? 0));
  const held = !dataFrom || start > end ? [] : daysOf({ from: start, to: end });
  const days = held.map((day) => ({ day, clicks: 10, impressions: 10, ctr: 1, position: 3 }));
  const m = { clicks: days.length, impressions: days.length, ctr: 1, position: 3 };
  const summary = { range: { from, to: end }, previousRange: PREVIOUS, days, totals: m, previous: { ...m, clicks: 4321 }, previousCovered: over.previousCovered ?? false, dataFrom, historyRead: over.historyRead ?? false };
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url.includes("/summary") ? summary : url.includes("/pages") ? { pages: [], nextCursor: null } : url.includes("/queries") ? { queries: [], nextCursor: null, coverage: { clicks: null }, since: over.since ?? null } : { alerts: [] }), { status: 200, headers: { "content-type": "application/json" } })));
  const source = { id: "s", kind: "SEARCH_CONSOLE", label: "site", status: "ACTIVE", sync: null, syncedThrough: TO, lastResult: null } as unknown as DataSourceDto;
  const { container } = render(createElement(SearchTab, { workspaceId: "w", brandId: "b", range, source, canManage: false, canMakeTasks: false, canWriteArticles: false, onSourceChanged: () => {} }));
  await screen.findByText(held.length ? /per (week|day)$/ : /No numbers for these days/);
  return container.textContent!;
}

describe("Search totals that don't cover the chosen dates", () => {
  it("says which days they cover, once, and that older days are still to come", async () => {
    const text = await show("2025-12-21", "2026-08-27");
    expect(screen.getByRole("note").textContent).toBe(`Totals cover ${rangeLabel({ from: "2026-08-27", to: TO })} only. Older data isn't here yet.`);
    expect(text).not.toMatch(/data from/i);
    expect(text).not.toContain("4,321");
  });

  it("ends on the last day Google has reported", async () => {
    await show("2025-12-21", "2026-08-27", { late: 2 });
    expect(screen.getByRole("note").textContent).toContain(rangeLabel({ from: "2026-08-27", to: "2026-12-18" }));
  });

  it("once all is read: Google has nothing older", async () => {
    await show("2025-12-21", "2026-08-27", { historyRead: true });
    expect(screen.getByRole("note").textContent).toBe(`Totals cover ${rangeLabel({ from: "2026-08-27", to: TO })} only. Google has nothing older.`);
  });

  it("no label when only the newest days are missing; the missing comparison keeps its own line", async () => {
    expect(await show("2026-11-23", "2026-08-27", { late: 3, previousCovered: true })).toMatch(/4,321.*The last 3 days aren't reported by Google yet/);
    expect(document.body.textContent).toContain(`Compared with ${rangeLabel(PREVIOUS)}.`);
    expect(screen.queryByRole("note")).toBeNull();
    cleanup();
    expect(await show("2026-09-01", "2026-08-27")).toContain("Search Console data from 27 Aug 2026, so there's no comparison with the days before.");
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("search terms that start later than the totals say so; those that start with them don't repeat it", async () => {
    expect(await show("2025-12-21", "2026-08-27", { since: "2026-11-24" })).toContain("They cover the days from 24 Nov 2026 only.");
    cleanup();
    expect(await show("2025-12-21", "2026-08-27", { since: "2026-08-27" })).not.toContain("They cover");
    cleanup();
    expect(await show("2026-11-01", "2026-08-27", { since: "2026-11-24", previousCovered: true })).toContain("They cover the days from 24 Nov 2026 only.");
  });

  it("no days at all: what the first sync reads, or that Google has nothing that old", async () => {
    const old = { to: "2026-03-31" };
    expect(await show("2026-03-01", null, old)).toContain("No numbers for these days yet. The first sync reads the last 90 days in a few minutes; older days, up to 16 months back, follow in the background.");
    cleanup();
    // The first days are in: the first sync isn't what these wait for.
    const waiting = await show("2026-03-01", "2026-08-27", old);
    expect(waiting).toContain("No numbers for these days: older data isn't here yet.");
    expect(waiting).not.toContain("The first sync");
    cleanup();
    expect(await show("2026-03-01", "2026-08-27", { ...old, historyRead: true })).toContain("No numbers for these days: Google has nothing before 27 Aug 2026.");
  });
});
