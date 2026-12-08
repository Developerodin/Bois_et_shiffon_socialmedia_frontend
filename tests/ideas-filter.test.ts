import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlatformChips, PlatformFilter } from "@/components/filters/platform-filter";
import { DEFAULT_IDEAS_FILTER, PLAN_IDEAS_PATHS, ideasFacetsUrl, tailAction, planIdeas, ideasAnnouncement, ideasPageUrl, mergeIdeaPages, readIdeasFilter, subscribeIdeasFilter, writeIdeasFilter } from "@/lib/ideas-filter";
import { platformOptions } from "@/lib/platform-filter";

const base = "/api/v1/workspaces/w/brands/b";

describe("Ideas filter state and query", () => {
  it("asks the server for status AND (platforms OR unassigned), a page at a time", () => {
    expect(ideasPageUrl(base, DEFAULT_IDEAS_FILTER)).toBe(`${base}/opportunities?status=open&limit=20&facets=0`);
    expect(ideasFacetsUrl(base, "all")).toBe(`${base}/opportunities?status=all&limit=1`);
    const url = new URL(ideasPageUrl(base, { status: "all", platforms: ["instagram", "pinterest", "unassigned"] }, "CUR"), "http://x");
    expect(Object.fromEntries(url.searchParams)).toEqual({ status: "all", platforms: "instagram,pinterest", unassigned: "1", limit: "20", facets: "0", cursor: "CUR" });
  });

  it("keeps each brand's filter at panel level, cleaned, and tells subscribers (no storage in node)", () => {
    expect(readIdeasFilter(`${base}-fresh`)).toBe(DEFAULT_IDEAS_FILTER);
    let calls = 0;
    const off = subscribeIdeasFilter(() => calls++);
    writeIdeasFilter(base, { status: "all", platforms: ["pinterest", "meta", "instagram"] });
    off();
    expect(calls).toBe(1);
    const saved = readIdeasFilter(base);
    expect(saved).toEqual({ status: "all", platforms: ["instagram", "pinterest"] });
    // The same object until it changes (useSyncExternalStore needs that).
    expect(readIdeasFilter(base)).toBe(saved);
    expect(readIdeasFilter("/other")).toBe(DEFAULT_IDEAS_FILTER);
  });

  it("joins pages with each idea once, page 1's copy first", () => {
    const merged = mergeIdeaPages([{ id: "a", v: 1 }, { id: "b", v: 1 }], [[{ id: "b", v: 0 }, { id: "c", v: 0 }], [{ id: "d", v: 0 }]]);
    expect(merged).toEqual([{ id: "a", v: 1 }, { id: "b", v: 1 }, { id: "c", v: 0 }, { id: "d", v: 0 }]);
  });

  it("announces the server's total and how many are shown", () => {
    expect(ideasAnnouncement(0, 0)).toBe("No ideas match these filters.");
    expect(ideasAnnouncement(1, 1)).toBe("1 idea matches.");
    expect(ideasAnnouncement(124, 30)).toBe("124 ideas match. Showing 30.");
  });
});

describe("Plan posts' ideas", () => {
  it("reads the open ideas and every shortlisted one apart, so a shortlisted idea under 100 others is planned", () => {
    expect(PLAN_IDEAS_PATHS.open).toBe("opportunities?status=open&limit=100&facets=0");
    expect(PLAN_IDEAS_PATHS.shortlisted).toMatch(/^opportunities\?status=shortlisted&limit=\d+&facets=0$/);
    // 100 open ideas above 3 shortlisted ones the open page doesn't reach.
    const open = Array.from({ length: 100 }, (_, i) => ({ id: `n${i}`, status: "NEW" }));
    const short = [1, 2, 3].map((i) => ({ id: `s${i}`, status: "SHORTLISTED" }));
    const all = planIdeas(open, short)!;
    expect(all.filter((o) => o.status === "SHORTLISTED").map((o) => o.id)).toEqual(["s1", "s2", "s3"]);
    // A shortlisted idea in both lists appears once; nothing until both have loaded.
    expect(planIdeas([short[0]], short)!.length).toBe(3);
    expect(planIdeas(open, null)).toBeNull();
  });
});

describe("PlatformFilter and PlatformChips", () => {
  const options = platformOptions({ platforms: [{ key: "instagram", count: 40 }, { key: "facebook", count: 12 }], unassigned: 3 }, []);
  it("names the trigger by what is chosen, closed until pressed", () => {
    const all = renderToStaticMarkup(createElement(PlatformFilter, { options, selected: [], onChange: () => {} }));
    expect(all).toContain('aria-label="Platforms: all"');
    expect(all).toContain('aria-haspopup="dialog"');
    expect(all).toContain('aria-expanded="false"');
    expect(all).not.toContain('role="listbox"');
    const two = renderToStaticMarkup(createElement(PlatformFilter, { options, selected: ["instagram", "unassigned"], onChange: () => {} }));
    expect(two).toContain('aria-label="Platforms: Instagram +1"');
    expect(two).toMatch(/aria-describedby="[^"]+"/);
    expect(two).toContain("Instagram, Unassigned");
    expect(two).toContain("Instagram +1");
  });

  it("shows a removable chip per platform and Clear all, nothing when none is chosen", () => {
    const html = renderToStaticMarkup(createElement(PlatformChips, { selected: ["facebook", "unassigned"], onChange: () => {}, fallback: () => null }));
    expect(html).toContain('aria-label="Remove Facebook filter"');
    expect(html).toContain('aria-label="Remove Unassigned filter"');
    expect(html).toContain("Clear all");
    expect(renderToStaticMarkup(createElement(PlatformChips, { selected: [], onChange: () => {}, fallback: () => null }))).toBe("");
  });
});

describe("Load more pages after page 1 answers again", () => {
  const page = { nextCursor: "c1", total: 90 };
  it("keeps them while nothing moved, and never during a Load more", () => {
    expect(tailAction(null, page, false)).toBe("keep");
    expect(tailAction({ from: "c1", total: 90 }, page, false)).toBe("keep");
    expect(tailAction({ from: "c0", total: 90 }, page, true)).toBe("keep");
  });
  it("fetches them again when the cursor or the total moved, or after a change", () => {
    expect(tailAction({ from: "c0", total: 90 }, page, false)).toBe("refetch");
    expect(tailAction({ from: "c1", total: 91 }, page, false)).toBe("refetch");
    expect(tailAction({ from: "c1", total: 90, stale: true }, page, false)).toBe("refetch");
  });
  it("drops them once page 1 holds every match", () => {
    expect(tailAction({ from: "c1", total: 90 }, { nextCursor: null, total: 20 }, false)).toBe("drop");
  });
});

describe("Scout drawer's filter (flag scout-ideas)", () => {
  it("sends only what is set: sort when not best, search, product, formats, freshness, evergreen", async () => {
    const { DEFAULT_DRAWER_FILTER } = await import("@/lib/ideas-filter");
    // Best first (sort=fit) is the drawer's default; Scout's ranking (best) is the server's, so it is the one left out.
    expect(ideasPageUrl(base, DEFAULT_DRAWER_FILTER)).toBe(`${base}/opportunities?status=review&sort=fit&limit=20&facets=0`);
    expect(ideasPageUrl(base, { status: "review", platforms: [], sort: "best" })).toBe(`${base}/opportunities?status=review&limit=20&facets=0`);
    const url = new URL(ideasPageUrl(base, { status: "review", platforms: [], sort: "overlooked", q: "oak bed", product: "p1", format: ["reel", "pin"], fresh: "stale", timing: "evergreen" }, "C", 60), "http://x");
    expect(Object.fromEntries(url.searchParams)).toEqual({ status: "review", sort: "overlooked", q: "oak bed", product: "p1", format: "reel,pin", fresh: "stale", timing: "evergreen", limit: "60", facets: "0", cursor: "C" });
  });

  it("cleans a kept filter: unknown values dropped, overlooked only on To review, the panel keeps status and platforms", async () => {
    const { cleanIdeasFilter } = await import("@/lib/ideas-filter");
    expect(cleanIdeasFilter({ status: "nope", sort: "worst", format: ["reel", "tv"], fresh: "old", timing: "timely", q: "  x  ", product: "", signal: "viral", kind: "expired" }, "drawer")).toEqual({ status: "review", platforms: [], sort: "fit", q: "x", format: ["reel"] });
    expect(cleanIdeasFilter({ status: "snoozed", sort: "overlooked" }, "drawer").sort).toBe("fit");
    expect(cleanIdeasFilter({ status: "snoozed", sort: "best" }, "drawer").sort).toBe("best");
    expect(cleanIdeasFilter({ status: "review", sort: "overlooked" }, "drawer").sort).toBe("overlooked");
    expect(cleanIdeasFilter({ status: "history", q: "a".repeat(300) }, "drawer").q).toHaveLength(200);
    expect(cleanIdeasFilter({ status: "review", sort: "recent", q: "x", signal: "product_fit" }, "panel")).toEqual({ status: "open", platforms: [] });
  });

  it("keeps Strong product fit on every tab and Window passed on History only (leaving History drops it)", async () => {
    const { cleanIdeasFilter } = await import("@/lib/ideas-filter");
    expect(cleanIdeasFilter({ status: "shortlisted", signal: "product_fit" }, "drawer").signal).toBe("product_fit");
    expect(cleanIdeasFilter({ status: "history", kind: "expired" }, "drawer").kind).toBe("expired");
    expect(cleanIdeasFilter({ status: "review", kind: "expired" }, "drawer")).not.toHaveProperty("kind");
    const url = new URL(ideasPageUrl(base, { status: "history", platforms: [], sort: "fit", signal: "product_fit", kind: "expired" }), "http://x");
    expect(url.searchParams.get("signal")).toBe("product_fit");
    expect(url.searchParams.get("kind")).toBe("expired");
  });

  it("falls back to Scout's ranking only when a server refuses Best first (an older server: sort or cursor)", async () => {
    const { sortRefused } = await import("@/lib/ideas-filter");
    const fit = { status: "review" as const, platforms: [], sort: "fit" as const };
    expect(sortRefused(fit, 400, "sort: best, recent, overlooked")).toBe(true);
    expect(sortRefused(fit, 400, "cursor: invalid")).toBe(true);
    expect(sortRefused(fit, 400, "q: up to 200 characters")).toBe(false);
    expect(sortRefused(fit, 500, "sort: x")).toBe(false);
    expect(sortRefused(fit, null, null)).toBe(false);
    // Once: on Scout's ranking a refusal is a real error, shown as one.
    expect(sortRefused({ ...fit, sort: "best" }, 400, "sort: best, recent, overlooked")).toBe(false);
  });

  it("keeps the drawer's filter apart from the panel's, per brand", () => {
    writeIdeasFilter(`${base}-k`, { status: "all", platforms: [] });
    writeIdeasFilter(`${base}-k`, { status: "snoozed", platforms: [], sort: "recent" }, "drawer");
    expect(readIdeasFilter(`${base}-k`)).toEqual({ status: "all", platforms: [] });
    expect(readIdeasFilter(`${base}-k`, "drawer")).toEqual({ status: "snoozed", platforms: [], sort: "recent" });
  });

  it("counts the Filters popover's values and fetches a loaded tail in as few requests as allowed", async () => {
    const { narrowCount, tailLimits } = await import("@/lib/ideas-filter");
    expect(narrowCount({ status: "review", platforms: ["instagram"], q: "x" })).toBe(0);
    expect(narrowCount({ status: "review", platforms: [], product: "p", format: ["reel", "pin"], fresh: "new", timing: "evergreen" })).toBe(4);
    expect(narrowCount({ status: "history", platforms: [], signal: "product_fit", kind: "expired" })).toBe(2);
    expect(tailLimits(0)).toEqual([]);
    expect(tailLimits(60)).toEqual([60]);
    expect(tailLimits(100)).toEqual([100]);
    expect(tailLimits(230)).toEqual([100, 100, 30]);
  });
});

describe("signing out", () => {
  it("clears only the Ideas filters' keys, the panel's and the drawer's, and the remembered ones", async () => {
    const { clearIdeasFilters, readIdeasFilter, writeIdeasFilter } = await import("@/lib/ideas-filter");
    writeIdeasFilter("/b1", { status: "history", platforms: [] }, "drawer");
    expect(readIdeasFilter("/b1", "drawer").status).toBe("history");
    const m = new Map(Object.entries({ "ideas-filter:/b1": "{}", "scout-ideas-filter:/b1": "{}", "connect-return": "/x", other: "1" }));
    const s = { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, removeItem: (k: string) => void m.delete(k) };
    clearIdeasFilters(s);
    expect([...m.keys()].sort()).toEqual(["connect-return", "other"]);
    expect(readIdeasFilter("/b1", "drawer")).toEqual({ status: "review", platforms: [], sort: "fit" });
  });
});

describe("reading the list after actions", () => {
  it("shares one read among actions in a burst, settling every caller; now() reads at once", async () => {
    const { vi } = await import("vitest");
    const { createBurst } = await import("@/lib/ideas-filter");
    vi.useFakeTimers();
    try {
      let reads = 0;
      const b = createBurst(async () => void reads++, 600);
      const settled: number[] = [];
      void b.call().then(() => settled.push(1));
      await vi.advanceTimersByTimeAsync(400);
      void b.call().then(() => settled.push(2));
      await vi.advanceTimersByTimeAsync(400);
      expect(reads).toBe(0); // the second call pushed the read back
      await vi.advanceTimersByTimeAsync(300);
      expect(reads).toBe(1);
      expect(settled).toEqual([1, 2]);
      void b.call();
      await b.now(); // folds the waiting call in
      expect(reads).toBe(2);
      await vi.advanceTimersByTimeAsync(1000);
      expect(reads).toBe(2);
      await b.flush(); // nothing waits: no read
      expect(reads).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("runs one read at a time, with one more queued behind it for the calls that came meanwhile", async () => {
    const { createBurst } = await import("@/lib/ideas-filter");
    let reads = 0;
    let open = 0;
    let most = 0;
    const gates: (() => void)[] = [];
    const b = createBurst(async () => {
      reads++;
      most = Math.max(most, ++open);
      await new Promise<void>((r) => gates.push(r));
      open--;
    }, 0);
    const first = b.now();
    const second = b.now(); // during the first read: queued
    const third = b.now(); // folds into the queued one
    await Promise.resolve();
    expect(reads).toBe(1);
    gates.shift()!();
    await first;
    await new Promise((r) => setTimeout(r, 0));
    expect(reads).toBe(2);
    gates.shift()!();
    await Promise.all([second, third]);
    expect([reads, most]).toEqual([2, 1]);
  });

  it("resolves every caller even when the read fails (the list shows its own error)", async () => {
    const { createBurst } = await import("@/lib/ideas-filter");
    const b = createBurst(async () => {
      throw new Error("offline");
    }, 0);
    await expect(b.now()).resolves.toBeUndefined();
  });

  it("keeps an acted-on idea hidden until the server's list drops it, and never across a filter change", async () => {
    const { settleHidden } = await import("@/lib/ideas-filter");
    const h = { url: "review", ids: new Set(["a", "b"]) as ReadonlySet<string> };
    expect(settleHidden(h, "review", null)).toBe(h); // no settled answer yet
    expect(settleHidden(h, "review", ["a", "b", "c"])).toBe(h); // still listed: the action's read hasn't landed
    expect([...settleHidden(h, "review", ["b", "c"]).ids]).toEqual(["b"]);
    // Shortlisted in To review, then the Shortlisted tab opened before the read: shown there.
    expect([...settleHidden(h, "shortlisted", ["a"]).ids]).toEqual([]);
  });
});
