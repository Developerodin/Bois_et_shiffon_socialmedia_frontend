import { describe, expect, it } from "vitest";
import { connectNotice } from "@/lib/connect-return";
import { CONNECT_PROBLEMS } from "@/shared";

describe("the banner after coming back from a provider", () => {
  it("says what was connected", () => {
    expect(connectNotice({ connected: "@shop, Page" })).toEqual({ kind: "ok", text: "Connected @shop, Page.", names: ["@shop", "Page"] });
  });
  it("a known connectProblem is said in our words, whatever connectError holds", () => {
    expect(connectNotice({ connectProblem: "connect-expired", connectError: "From the address bar" })).toEqual({ kind: "error", text: CONNECT_PROBLEMS["connect-expired"].text });
    expect(connectNotice({ connectProblem: "connect-no-answer" })?.text).toBe(CONNECT_PROBLEMS["connect-no-answer"].text);
  });
  it("a LinkedIn login that manages no Page says so, and who can connect one", () => {
    expect(connectNotice({ connectProblem: "connect-no-linkedin-page" })?.text).toMatch(/can't post to any company Page\. Sign in with someone who is an admin/);
  });
  it("X: cancelled, refused, not every permission, a second account and too many tries in a day each say what to do", () => {
    for (const id of ["connect-cancelled", "connect-refused", "connect-permission-missing", "connect-x-one-account", "connect-x-daily-limit"] as const)
      expect(connectNotice({ connectProblem: id }), id).toEqual({ kind: "error", text: CONNECT_PROBLEMS[id].text });
    expect(connectNotice({ connectProblem: "connect-x-one-account" })?.text).toMatch(/already has an X account connected\. Disconnect it first/);
  });
  it("connectError without one, or with an id this version doesn't know; alone, that one gives the general sentence", () => {
    expect(connectNotice({ connectError: "Old words" })).toEqual({ kind: "error", text: "Old words" });
    expect(connectNotice({ connectProblem: "constructor", connectError: "Old words" })?.text).toBe("Old words");
    expect(connectNotice({ connectProblem: "new-one" })).toEqual({ kind: "error", text: "Nothing was connected. Press Connect to try again." });
    expect(connectNotice({})).toBeNull();
  });
});
