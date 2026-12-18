// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AllowX } from "@/components/admin/allow-x";
import { clearToasts, currentToasts } from "@/components/ui/toast";

/** The platform admin's switch that lets a workspace post to X. */
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/admin/plans" }));
beforeEach(() => { router.refresh.mockClear(); clearToasts(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const stub = (status: number, body: unknown) => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
const open = (allowed: boolean) => {
  render(<AllowX workspace={{ id: "w/1", name: "Lisbon" }} allowed={allowed} />);
  fireEvent.click(screen.getByRole("button", { name: `${allowed ? "Stop X" : "Allow X"} for Lisbon` }));
  return screen.getByRole("dialog");
};
const says = (d: HTMLElement) => within(d).getAllByRole("listitem").map((li) => li.textContent);

it("allows X once, however fast it is pressed, after saying who can connect and who pays", async () => {
  const fetch = stub(200, { allowed: true });
  const d = open(false);
  expect(says(d)).toEqual(["People there who manage connections can connect one X account for each business.", "Its X posts are paid by us, up to $10 a month for the whole workspace."]);
  expect(fetch).not.toHaveBeenCalled();
  const confirm = within(d).getByRole("button", { name: "Allow X posting" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fetch.mock.calls.map(([url, init]) => [url, init?.method, init?.body])).toEqual([["/api/v1/admin/workspaces/w%2F1/x", "PUT", '{"allowed":true}']]);
  expect(currentToasts().map((t) => t.title)).toEqual(["Lisbon can post to X"]);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("stops it, after saying what happens to booked posts and the account", async () => {
  const fetch = stub(200, { allowed: false });
  const d = open(true);
  expect(says(d)).toEqual(["Nothing more is sent to X from this workspace, starting now.", "Booked X posts don’t go out: each goes back to Approved at its time, and can be posted by hand.", "The X account stays connected."]);
  const confirm = within(d).getByRole("button", { name: "Stop X posting" });
  expect(confirm.className).toContain("bg-destructive");
  fireEvent.click(confirm);
  await waitFor(() => expect(currentToasts().map((t) => t.title)).toEqual(["Lisbon can’t post to X any more"]));
  expect(fetch.mock.calls[0]![1]?.body).toBe('{"allowed":false}');
});

it("a refusal is said in the dialog, with no toast, and the page is read again on closing", async () => {
  stub(503, { detail: "Couldn't change it. Try again." });
  const d = open(false);
  fireEvent.click(within(d).getByRole("button", { name: "Allow X posting" }));
  expect(await within(d).findByText("Couldn't change it. Try again.")).toBeTruthy();
  expect(currentToasts()).toEqual([]);
  expect(router.refresh).not.toHaveBeenCalled();
  fireEvent.keyDown(d, { key: "Escape" });
  expect(router.refresh).toHaveBeenCalledTimes(1);
});
