// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** A fresh module each time: its in-memory copy is empty, as on a reload, so the read comes from sessionStorage. */
const reload = async () => {
  vi.resetModules();
  return import("@/lib/ideas-filter");
};
const key = "scout-ideas-filter:/b";

beforeEach(() => sessionStorage.clear());

describe("the drawer's saved sort before Best first (owner, Phase 3 answer 1)", () => {
  it("moves a sort saved before Best first existed from Scout's ranking to Best first, keeping the rest", async () => {
    sessionStorage.setItem(key, JSON.stringify({ status: "history", platforms: ["instagram"], sort: "best", q: "oak" }));
    const { readIdeasFilter } = await reload();
    expect(readIdeasFilter("/b", "drawer")).toEqual({ status: "history", platforms: ["instagram"], sort: "fit", q: "oak" });
  });

  it("keeps the old sorts that were a choice (Recently found, Previously overlooked)", async () => {
    sessionStorage.setItem(key, JSON.stringify({ status: "review", platforms: [], sort: "recent" }));
    const { readIdeasFilter } = await reload();
    expect(readIdeasFilter("/b", "drawer").sort).toBe("recent");
  });

  it("keeps Scout's ranking once chosen after the change, across reloads", async () => {
    const first = await reload();
    first.writeIdeasFilter("/b", { status: "review", platforms: [], sort: "best" }, "drawer");
    const { readIdeasFilter } = await reload();
    expect(readIdeasFilter("/b", "drawer").sort).toBe("best");
    // The reset happened once: the saved value says it is from after the change.
    expect(JSON.parse(sessionStorage.getItem(key)!)).toMatchObject({ sort: "best", v: 2 });
  });

  it("leaves the Ideas panel's saved filter alone", async () => {
    sessionStorage.setItem("ideas-filter:/b", JSON.stringify({ status: "all", platforms: [] }));
    const { readIdeasFilter } = await reload();
    expect(readIdeasFilter("/b")).toEqual({ status: "all", platforms: [] });
  });
});
