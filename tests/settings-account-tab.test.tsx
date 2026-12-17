// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountTab } from "@/components/settings/account-tab";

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
