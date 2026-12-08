// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { closeThread, isClosedThread, reopenThread } from "@/lib/chat-undo";

const A = "/api/v1/workspaces/w/brands/a/chat";
const B = "/api/v1/workspaces/w/brands/b/chat";

afterEach(() => localStorage.clear());

describe("a thread closed with New conversation", () => {
  it("stays closed after a reload, for its own business only", () => {
    closeThread(A, "t1");
    expect(isClosedThread(A, "t1")).toBe(true);
    expect(isClosedThread(A, "t2")).toBe(false);
    expect(isClosedThread(B, "t1")).toBe(false);
  });

  it("opens again after Undo", () => {
    closeThread(A, "t1");
    reopenThread(A, "t1");
    expect(isClosedThread(A, "t1")).toBe(false);
  });

  it("Undo of an older close leaves a newer close alone", () => {
    closeThread(A, "t1");
    closeThread(A, "t2");
    reopenThread(A, "t1");
    expect(isClosedThread(A, "t2")).toBe(true);
  });
});
