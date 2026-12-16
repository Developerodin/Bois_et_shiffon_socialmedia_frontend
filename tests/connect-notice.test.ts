import { describe, expect, it } from "vitest";
import { connectNotice } from "@/lib/connect-return";
import { CONNECT_PROBLEMS } from "@/shared";

describe("the banner after coming back from a provider", () => {
  it("says what was connected", () => {
    expect(connectNotice({ connected: "@shop, Page" })).toEqual({ kind: "ok", text: "Connected @shop, Page.", names: ["@shop", "Page"] });
  });
  it("a known connectProblem is said in our words, whatever connectError holds", () => {
    expect(connectNotice({ connectProblem: "connect-expired", connectError: "From the address bar" })).toEqual({ kind: "error", text: CONNECT_PROBLEMS["connect-expired"].text });
    expect(connectNotice({ connectProblem: "provider-down" })?.text).toBe("The platform didn't answer. We try again by ourselves.");
  });
  it("connectError without one, or with an id this version doesn't know; else nothing", () => {
    expect(connectNotice({ connectError: "Old words" })).toEqual({ kind: "error", text: "Old words" });
    expect(connectNotice({ connectProblem: "constructor", connectError: "Old words" })?.text).toBe("Old words");
    expect(connectNotice({ connectProblem: "new-one" })).toBeNull();
    expect(connectNotice({})).toBeNull();
  });
});
