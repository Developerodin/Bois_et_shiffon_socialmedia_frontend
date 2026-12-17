// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountTab } from "@/components/settings/account-tab";
import { keepPush } from "@/lib/push";
import { noPushBrowser, pushBrowser } from "./push-fake";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

it("shows the person's setting, turns it off, and puts the tick back and says so when that fails", async () => {
  let status = 200;
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => (init?.method === "PUT" ? answer(JSON.parse(String(init.body)), status) : answer({ on: true })));
  vi.stubGlobal("fetch", fetch);
  render(<AccountTab workspaceId="w1" digest={false} problemNotices />);
  const box = (await screen.findByRole("checkbox", { name: "Tell me when a connection or sync fails" })) as HTMLInputElement;
  expect(box.checked).toBe(true);
  fireEvent.click(box);
  expect(box.checked).toBe(false);
  await waitFor(() => expect(box.getAttribute("aria-busy")).toBe("false"));
  expect(fetch.mock.calls.at(-1)).toMatchObject(["/api/v1/me/problem-notices", { method: "PUT", body: '{"on":false}' }]);
  status = 500;
  fireEvent.click(box);
  expect(box.checked).toBe(true);
  expect((await screen.findByRole("alert")).textContent).toContain("couldn’t save");
  expect(box.checked).toBe(false);
});

it("offers Report a problem to someone with no notifications to set", () => {
  render(<AccountTab workspaceId="w1" digest={false} problemNotices={false} />);
  expect(screen.queryByText("Notifications")).toBeNull();
  expect(screen.getByRole("button", { name: "Report a problem" })).toBeTruthy();
});

describe("notifications in this browser", () => {
  afterEach(noPushBrowser);
  const NAME = "Notify me in this browser when a workflow needs me or finishes";
  const tab = async () => {
    await keepPush("u1");
    render(<AccountTab workspaceId="w1" digest={false} problemNotices={false} push />);
  };

  it("turns on and off", async () => {
    const b = pushBrowser();
    await tab();
    const box = (await screen.findByRole("checkbox", { name: NAME })) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    await waitFor(() => expect(b.sent.map(([method]) => method)).toEqual(["POST"]));
    await waitFor(() => expect(box.getAttribute("aria-busy")).toBe("false"));
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    await waitFor(() => expect(box.getAttribute("aria-busy")).toBe("false"));
    expect(box.checked).toBe(false);
    expect(b.sent.at(-1)![0]).toBe("DELETE");
  });

  it("says so when it couldn't be saved, and stays off", async () => {
    pushBrowser().post = 500;
    await tab();
    const box = (await screen.findByRole("checkbox", { name: NAME })) as HTMLInputElement;
    fireEvent.click(box);
    expect((await screen.findByRole("alert")).textContent).toContain("couldn’t save");
    expect(box.checked).toBe(false);
  });

  it("is disabled, with the way out, when the browser blocks this site", async () => {
    pushBrowser({ permission: "denied" });
    await tab();
    const box = (await screen.findByRole("checkbox", { name: NAME })) as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("blocked for this site");
  });

  it.each([{ publicKey: null }, { get: 404 }])("shows nothing on a server without push", async (browser) => {
    pushBrowser(browser);
    await tab();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Browser notifications")).toBeNull();
  });
});
