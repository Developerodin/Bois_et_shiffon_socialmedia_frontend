// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConnectionBanner } from "@/components/net/connection-banner";
import { isOffline, send } from "@/lib/net";

/** The banner's countdown to the next check of a lost connection. */
let online = true;
let hidden = false;
let answer: () => Promise<Response>;
const fetchMock = vi.fn<typeof fetch>(() => answer());
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const lose = () => act(async () => { online = false; window.dispatchEvent(new Event("offline")); });
const back = () => act(async () => { online = true; window.dispatchEvent(new Event("online")); });
const status = () => screen.getByRole("status").textContent;

beforeEach(() => {
  vi.useFakeTimers();
  online = true;
  hidden = false;
  answer = async () => { throw new TypeError("Failed to fetch"); };
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (hidden ? "hidden" : "visible"));
});
afterEach(async () => {
  await back();
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("nothing while connected, also after a failed request", async () => {
  render(<ConnectionBanner />);
  await expect(send("/x")).rejects.toThrow();
  await wait(60_000);
  expect(status()).toBe("");
  expect(screen.queryByRole("button")).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("counts down and checks after 3, 5, 10, 20 and then every 30 s", async () => {
  render(<ConnectionBanner />);
  await lose();
  for (const [i, s] of [3, 5, 10, 20, 30, 30].entries()) {
    screen.getByText(`Trying again in ${s} s`);
    await wait(1000);
    screen.getByText(`Trying again in ${s - 1} s`);
    await wait((s - 1) * 1000 - 1);
    expect(fetchMock).toHaveBeenCalledTimes(i);
    await wait(1);
    expect(fetchMock).toHaveBeenCalledTimes(i + 1);
  }
  expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/health");
});

it("Try now checks at once, one check at a time", async () => {
  render(<ConnectionBanner />);
  await lose();
  let fail = () => {};
  answer = () => new Promise((_, no) => { fail = () => no(new TypeError("Failed to fetch")); });
  const button = screen.getByRole("button", { name: "Try now" });
  fireEvent.click(button);
  fireEvent.click(button);
  screen.getByText("Checking…");
  await wait(1000);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await act(async () => fail());
  screen.getByText("Trying again in 5 s");
});

it("a check that gets through: Back online, then nothing; what waited for the connection goes on", async () => {
  render(<ConnectionBanner />);
  await lose();
  const woken = vi.fn();
  window.addEventListener("online", woken);
  const read = send("/x");
  await expect(send("/y", { method: "POST" })).rejects.toThrow(/offline/);
  expect(fetchMock).not.toHaveBeenCalled();
  answer = async () => Response.json({ ok: true });
  await wait(3000);
  expect(status()).toBe("Back online.");
  expect(screen.queryByRole("button")).toBeNull();
  expect(woken).toHaveBeenCalledTimes(1);
  await read;
  // The browser may take longer to notice: requests go out meanwhile, and its own event isn't a second "back".
  expect(isOffline()).toBe(false);
  await wait(3000);
  expect(status()).toBe("");
  await back();
  expect(status()).toBe("");
  // The refused write was never sent.
  expect(fetchMock.mock.calls.map(([u]) => u)).toEqual(["/api/v1/health", "/x"]);
  window.removeEventListener("online", woken);
  await lose();
  expect(isOffline()).toBe(true);
  expect(status()).toMatch(/^You’re offline/);
});

it("an error answer isn't a connection", async () => {
  render(<ConnectionBanner />);
  await lose();
  answer = async () => new Response("Bad gateway", { status: 502 });
  await wait(3000);
  expect(status()).toMatch(/^You’re offline/);
  screen.getByText("Trying again in 5 s");
});

it("the browser's own event still ends it, and a check then on its way changes nothing", async () => {
  render(<ConnectionBanner />);
  await lose();
  let ok = () => {};
  answer = () => new Promise((yes) => { ok = () => yes(Response.json({ ok: true })); });
  await wait(3000);
  await back();
  expect(status()).toBe("Back online.");
  const again = vi.fn();
  window.addEventListener("online", again);
  await act(async () => ok());
  expect(again).not.toHaveBeenCalled();
  window.removeEventListener("online", again);
  await wait(3000);
  expect(status()).toBe("");
});

it("no checks while the tab is hidden; the countdown goes on once it is shown", async () => {
  render(<ConnectionBanner />);
  await lose();
  await wait(1000);
  hidden = true;
  await wait(60_000);
  expect(fetchMock).not.toHaveBeenCalled();
  screen.getByText("Trying again in 2 s");
  hidden = false;
  await wait(2000);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("leaves no timer and no check behind when it goes", async () => {
  const view = render(<ConnectionBanner />);
  await lose();
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
  await wait(60_000);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("is announced once: the countdown and the button are outside the live region", async () => {
  render(<ConnectionBanner />);
  await lose();
  const live = screen.getByRole("status");
  const said: (string | null)[] = [];
  const seen = new MutationObserver(() => said.push(live.textContent));
  seen.observe(live, { childList: true, characterData: true, subtree: true });
  const text = live.textContent;
  await wait(10_000);
  seen.disconnect();
  expect(said).toEqual([]);
  expect(live.textContent).toBe(text);
  expect(screen.getByText(/^Trying again in/).closest("[aria-live], [role=status]")).toBeNull();
  expect(screen.getByRole("button").closest("[aria-live], [role=status]")).toBeNull();
});

it("lost again while the browser kept saying offline: the banner is back, and reads wait again", async () => {
  render(<ConnectionBanner />);
  await lose();
  const down = answer;
  answer = async () => new Response("{}", { status: 200 });
  await wait(3000);
  expect(isOffline()).toBe(false);
  answer = down;
  let got = "";
  const read = send("/x").then(() => (got = "answer"), () => (got = "error"));
  await wait(0);
  expect(isOffline()).toBe(true);
  screen.getByRole("button", { name: "Try now" });
  expect(got).toBe("");
  answer = async () => new Response("{}", { status: 200 });
  await wait(3000);
  await read;
  expect(got).toBe("answer");
});
