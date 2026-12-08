// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStoredChoice } from "@/components/shell/use-stored-choice";

const view = (raw: string | null) => (raw === "month" ? "month" : "list");

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useStoredChoice", () => {
  it("renders the initial value on the server, then reads the saved one after mount", () => {
    localStorage.setItem("k", "month");
    const Probe = () => createElement("i", null, useStoredChoice("k", view, "list").value);
    expect(renderToStaticMarkup(createElement(Probe))).toBe("<i>list</i>");
    const { result } = renderHook(() => useStoredChoice("k", view, "list"));
    expect(result.current.value).toBe("month");
    expect(result.current.loaded).toBe(true);
  });

  it("pick sets and saves through serialize; set changes it for this visit only", () => {
    const { result } = renderHook(() => useStoredChoice<{ n: number }>("k", (r) => (r ? JSON.parse(r) : { n: 0 }), { n: 0 }, { serialize: JSON.stringify }));
    act(() => result.current.pick({ n: 2 }));
    expect(result.current.value).toEqual({ n: 2 });
    expect(localStorage.getItem("k")).toBe('{"n":2}');
    act(() => result.current.set((v) => ({ n: v.n + 1 })));
    expect(result.current.value).toEqual({ n: 3 });
    expect(localStorage.getItem("k")).toBe('{"n":2}');
  });

  it("keeps the initial value when storage is blocked or the saved value can't be parsed, and still picks", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useStoredChoice("k", view, "list"));
    expect(result.current.value).toBe("list");
    expect(result.current.loaded).toBe(true);
    act(() => result.current.pick("month"));
    expect(result.current.value).toBe("month");
    vi.restoreAllMocks();
    localStorage.setItem("j", "{bad");
    const bad = renderHook(() => useStoredChoice("j", (r) => JSON.parse(r ?? "1") as number, 7));
    expect(bad.result.current.value).toBe(7);
  });

  it("reads again when the key changes", () => {
    localStorage.setItem("a", "month");
    const { result, rerender } = renderHook(({ k }) => useStoredChoice(k, view, "list"), { initialProps: { k: "a" } });
    expect(result.current.value).toBe("month");
    rerender({ k: "b" });
    expect(result.current.value).toBe("list");
  });

  it("with sync, another instance's pick and the storage event make each instance read again", () => {
    const one = renderHook(() => useStoredChoice("k", view, "list", { sync: "k-changed" }));
    const two = renderHook(() => useStoredChoice("k", view, "list", { sync: "k-changed" }));
    act(() => one.result.current.pick("month"));
    expect(two.result.current.value).toBe("month");
    localStorage.setItem("k", "list"); // as another tab would
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "k" })));
    expect(one.result.current.value).toBe("list");
    expect(two.result.current.value).toBe("list");
  });

  it("without sync, another instance's pick doesn't reach it", () => {
    const one = renderHook(() => useStoredChoice("k", view, "list"));
    const two = renderHook(() => useStoredChoice("k", view, "list"));
    act(() => one.result.current.pick("month"));
    expect(two.result.current.value).toBe("list");
  });
});
