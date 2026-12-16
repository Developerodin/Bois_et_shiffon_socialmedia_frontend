import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/components/settings/api";
import { LoadCacheContext, settleLoad, useLoad, type Load } from "@/components/settings/shared";

const never = () => new Promise<string>(() => {});
function Probe({ cacheKey }: { cacheKey?: string }) {
  const { state } = useLoad(never, { cacheKey });
  return createElement("p", null, state.kind === "ready" ? `ready:${state.data}` : state.kind);
}
const render = (cache: Map<string, unknown> | null, cacheKey?: string) =>
  renderToStaticMarkup(createElement(LoadCacheContext.Provider, { value: cache }, createElement(Probe, { cacheKey })));

describe("useLoad's tab cache", () => {
  it("a cached answer shows at once, ready", () => {
    expect(render(new Map([["invitations:w1:-", "cached rows"]]), "invitations:w1:-")).toBe("<p>ready:cached rows</p>");
  });
  it("another key (another workspace or business) gets the skeleton, not the cached data", () => {
    expect(render(new Map([["invitations:w1:-", "cached rows"]]), "invitations:w2:-")).toBe("<p>loading</p>");
  });
  it("no provider, or no key: no cache, today's behaviour", () => {
    expect(render(null, "invitations:w1:-")).toBe("<p>loading</p>");
    expect(render(new Map([["invitations:w1:-", "cached rows"]]))).toBe("<p>loading</p>");
  });
});

describe("settleLoad", () => {
  const ready: Load<string> = { kind: "ready", data: "old" };
  it("an answer replaces what was there", () => {
    expect(settleLoad(ready, { ok: true, data: "new" }, true)).toEqual({ kind: "ready", data: "new" });
    expect(settleLoad({ kind: "loading" }, { ok: true, data: "new" }, false)).toEqual({ kind: "ready", data: "new" });
  });
  it("a quiet refresh that fails keeps the data on screen", () => {
    expect(settleLoad(ready, { ok: false, error: new Error("offline") }, true)).toBe(ready);
  });
  it("a 403 replaces the data even on a quiet refresh", () => {
    expect(settleLoad(ready, { ok: false, error: new ApiError(403, "Forbidden") }, true)).toEqual({ kind: "forbidden" });
  });
  it("a failure that isn't quiet shows the error", () => {
    expect(settleLoad(ready, { ok: false, error: new ApiError(500, "Server down") }, false)).toEqual({ kind: "error", message: "Server down" });
    expect(settleLoad({ kind: "loading" }, { ok: false, error: new ApiError(500, "Server down") }, true)).toEqual({ kind: "error", message: "Server down" });
    expect(settleLoad({ kind: "loading" }, { ok: false, error: new ApiError(409, "No", undefined, { cause: "meta-payment-due" }) }, false)).toEqual({ kind: "error", message: "No", cause: "meta-payment-due" });
  });
});
