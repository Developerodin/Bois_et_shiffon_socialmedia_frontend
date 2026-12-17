// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const started = vi.hoisted(() => ({ id: "wf1" }));
vi.mock("@/components/workflow/api", () => ({ wasJustStarted: (id: string) => id === started.id }));

import { PushOffer } from "@/components/workflow/push-offer";
import { keepPush } from "@/lib/push";
import { noPushBrowser, pushBrowser } from "./push-fake";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  noPushBrowser();
});
const offer = () => screen.queryByRole("button", { name: "Turn on" });
const show = async (id = "wf1") => {
  await keepPush("u1");
  render(<PushOffer workflowId={id} />);
  await act(() => new Promise((r) => setTimeout(r, 20)));
};

it("asks once per browser, without opening the browser's own prompt or taking the focus", async () => {
  const b = pushBrowser();
  await show();
  expect(offer()).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe(""); // the question isn't announced over the workflow's own status
  expect(b.ask).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(document.body);
  fireEvent.click(screen.getByRole("button", { name: "Not now" }));
  expect(offer()).toBeNull();
  cleanup();
  await show();
  expect(offer()).toBeNull();
});

it("turns it on, or says why not", async () => {
  pushBrowser();
  await show();
  await act(async () => fireEvent.click(offer()!));
  expect((await screen.findByText("On for this browser.")).getAttribute("role")).toBe("status");
  cleanup();
  localStorage.clear();
  pushBrowser({ answer: "denied" });
  await show();
  await act(async () => fireEvent.click(offer()!));
  expect(await screen.findByText(/Notifications are blocked for this site/)).toBeTruthy();
});

it.each([
  ["the browser is blocked", { permission: "denied" }],
  ["it is allowed already", { permission: "granted" }],
  ["the server has no keys", { publicKey: null }],
] as const)("never when %s", async (_why, browser) => {
  pushBrowser(browser as Parameters<typeof pushBrowser>[0]);
  await show();
  expect(offer()).toBeNull();
});

it("never for a workflow opened without starting it, without push, or when the browser can't remember it asked", async () => {
  pushBrowser();
  await show("another");
  expect(offer()).toBeNull();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  await show();
  expect(offer()).toBeNull();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, "PushManager");
  await show();
  expect(offer()).toBeNull();
});
