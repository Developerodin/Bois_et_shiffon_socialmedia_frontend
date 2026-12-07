// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement, StrictMode, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/components/settings/api";
import { LoadCacheContext, useLoad } from "@/components/settings/shared";

const KEY = "languages:w1:b1";
function setup(cache: Map<string, unknown>, fetcher: () => Promise<string>, strict = false) {
  const wrapper = ({ children }: { children: ReactNode }) => {
    const inner = createElement(LoadCacheContext.Provider, { value: cache }, children);
    return strict ? createElement(StrictMode, null, inner) : inner;
  };
  return renderHook(() => useLoad(fetcher, { cacheKey: KEY }), { wrapper });
}
function deferred() {
  let resolve!: (v: string) => void;
  const promise = new Promise<string>((r) => (resolve = r));
  return { promise, resolve };
}

describe("useLoad with the tab cache (effects running)", () => {
  it("caches a ready answer", async () => {
    const cache = new Map<string, unknown>();
    const { result } = setup(cache, () => Promise.resolve("fresh"));
    expect(result.current.state).toEqual({ kind: "loading" });
    await waitFor(() => expect(result.current.state).toEqual({ kind: "ready", data: "fresh" }));
    expect(cache.get(KEY)).toBe("fresh");
  });

  it("a cache hit shows at once, and a failed refresh keeps it (also under StrictMode's double effect)", async () => {
    for (const strict of [false, true]) {
      const cache = new Map<string, unknown>([[KEY, "cached"]]);
      let calls = 0;
      const { result } = setup(cache, () => (calls++, Promise.reject(new ApiError(500, "Server down"))), strict);
      expect(result.current.state).toEqual({ kind: "ready", data: "cached" });
      await waitFor(() => expect(calls).toBeGreaterThan(0));
      await act(async () => {});
      expect(result.current.state).toEqual({ kind: "ready", data: "cached" });
    }
  });

  it("a 403 replaces the cached data and drops the entry", async () => {
    const cache = new Map<string, unknown>([[KEY, "cached"]]);
    const { result } = setup(cache, () => Promise.reject(new ApiError(403, "Forbidden")));
    await waitFor(() => expect(result.current.state).toEqual({ kind: "forbidden" }));
    expect(cache.has(KEY)).toBe(false);
  });

  it("a save's answer set while an older read is in flight wins, and is what the next visit shows", async () => {
    const cache = new Map<string, unknown>([[KEY, "before save"]]);
    const read = deferred();
    const first = setup(cache, () => read.promise);
    act(() => first.result.current.set("saved"));
    expect(first.result.current.state).toEqual({ kind: "ready", data: "saved" });
    expect(cache.get(KEY)).toBe("saved");
    // A quick tab switch: the old view goes; its read, started before the save, answers late with the old data.
    first.unmount();
    await act(async () => read.resolve("before save"));
    expect(cache.get(KEY)).toBe("saved");
    const again = setup(cache, () => new Promise<string>(() => {}));
    expect(again.result.current.state).toEqual({ kind: "ready", data: "saved" });
  });

  it("an older read finishing after set() doesn't overwrite it while mounted", async () => {
    const cache = new Map<string, unknown>();
    const read = deferred();
    const { result } = setup(cache, () => read.promise);
    act(() => result.current.set("saved"));
    await act(async () => read.resolve("older"));
    expect(result.current.state).toEqual({ kind: "ready", data: "saved" });
    expect(cache.get(KEY)).toBe("saved");
  });
});
