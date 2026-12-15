// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChangePlan } from "@/components/admin/change-plan";
import { clearToasts, currentToasts } from "@/components/ui/toast";
import type { AdminSubscription } from "@/shared";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/admin/plans" }));
beforeEach(() => { router.refresh.mockClear(); clearToasts(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const plans = [{ id: "starter", credits: 60 }, { id: "professional", credits: 200 }];
/** A Starter plan inside its period (it ends far ahead), unless said otherwise. */
const sub = (over: Partial<AdminSubscription>): AdminSubscription => ({ plan: "starter", status: "ACTIVE", periodStart: "2026-12-05T00:00:00Z", periodEnd: "2100-01-04T00:00:00Z", granted: 60, spent: 0, ...over });
const open = (subscription: AdminSubscription | null, credits = 164, unlimited?: boolean) => {
  render(<ChangePlan workspace={{ id: "w/1", name: "Lisbon" }} subscription={subscription} credits={credits} unlimited={unlimited} plans={plans} />);
  fireEvent.click(screen.getByRole("button", { name: "Change plan of Lisbon" }));
  return screen.getByRole("dialog");
};
const pick = (d: HTMLElement, name: RegExp) => fireEvent.click(within(d).getByRole("radio", { name }));
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const stub = (reply: () => Response | Promise<Response>) => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => reply());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

it("starts on the plan it has, with nothing to confirm", () => {
  const d = open(sub({}));
  expect((within(d).getByRole("radio", { name: /Starter/ }) as HTMLInputElement).checked).toBe(true);
  expect(d.textContent).toContain("This is what Lisbon has now.");
  expect((within(d).getByRole("button", { name: "Change plan" }) as HTMLButtonElement).disabled).toBe(true);
});

it("starts a new period with all the credits when none is running", () => {
  for (const last of [null, sub({ status: "CANCELED", periodEnd: "2020-12-31T00:00:00Z" })]) {
    const d = open(last, 0);
    pick(d, /Starter/);
    for (const t of ["can make videos, reels and photoshoots, clone a voice, and plan posts and its calendar", "Starter starts a new 30-day period today", "60 credits are added now, on top of the 0 it has", "60 more at each renewal", "No payment is taken"]) expect(d.textContent).toContain(t);
    expect(d.textContent).not.toContain("ends now");
    cleanup();
  }
});

it("adds only the difference when moving up inside the period", () => {
  const d = open(sub({}));
  pick(d, /Professional/);
  for (const t of ["The Starter plan ends now", "Professional continues the 30-day period that runs until 4 Jan 2100", "140 credits are added now, on top of the 164 it has: the difference from the 60 already added this period", "From the next renewal it gets 200 each time"]) expect(d.textContent).toContain(t);
  expect(d.textContent).not.toContain("new 30-day period");
  expect(within(d).getByRole("button", { name: "Change to Professional" })).toBeTruthy();
});

it.each([
  ["moving down", sub({ plan: "professional", granted: 200 }), /Starter/],
  ["moving up a second time", sub({ granted: 200 }), /Professional/],
  ["setting a canceled plan again", sub({ status: "CANCELED" }), /Starter/],
])("adds nothing and takes nothing away inside the period: %s", (_, last, to) => {
  const d = open(last);
  pick(d, to);
  expect(d.textContent).toContain("No credits are added or taken away now");
  expect(d.textContent).toContain("continues the 30-day period that runs until 4 Jan 2100");
  expect(d.textContent).not.toContain("are added now, on top of");
});

it("says what canceling takes away at once and what stays", () => {
  const d = open(sub({ plan: "professional", granted: 200 }), 1);
  pick(d, /No plan/);
  for (const t of ["The Professional plan ends now, not at the end of its period", "can’t make videos, reels or photoshoots, clone a voice, or plan posts and its calendar", "automatic monthly calendar stops too", "The 1 credit it has stays and can still be used for what doesn’t need a plan", "Setting the same plan again before 4 Jan 2100 continues its period and adds no new credits"]) expect(d.textContent).toContain(t);
  expect(d.textContent).not.toContain("unlimited");
  expect(within(d).getByRole("button", { name: "Cancel the plan" }).className).toContain("bg-destructive");
});

it("tells the truth for a workspace with unlimited credits", () => {
  let d = open(sub({}), 5, true);
  pick(d, /No plan/);
  expect(d.textContent).toContain("Nothing stops working: this workspace has unlimited credits and needs no plan.");
  expect(d.textContent).not.toContain("can’t make");
  cleanup();
  d = open(null, 5, true);
  pick(d, /Starter/);
  expect(d.textContent).toContain("This workspace has unlimited credits, so it can already do everything a plan allows.");
  expect(d.textContent).not.toContain("The workspace can make");
});

it("sends one change however fast it is pressed, then shows the balance the server answered with", async () => {
  let done: (r: Response) => void = () => {};
  const fetch = stub(() => new Promise<Response>((r) => (done = r)));
  const d = open(sub({}));
  pick(d, /Professional/);
  const confirm = within(d).getByRole("button", { name: "Change to Professional" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe("/api/v1/admin/workspaces/w%2F1/plan");
  expect([fetch.mock.calls[0][1]?.method, fetch.mock.calls[0][1]?.body]).toEqual(["POST", '{"planId":"professional"}']);
  done(answer(200, { subscription: null, credits: 1364 }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(currentToasts().map((t) => [t.title, t.detail])).toEqual([["Lisbon is on Professional", "It has 1,364 credits now."]]);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("cancels with a null plan, and keeps the choice and the reason when that is refused", async () => {
  const fetch = stub(() => answer(429, { detail: "You've made 30 changes in the last hour. Try again later." }));
  const d = open(sub({}));
  pick(d, /No plan/);
  const confirm = within(d).getByRole("button", { name: "Cancel the plan" });
  fireEvent.click(confirm);
  await within(d).findByText("You've made 30 changes in the last hour. Try again later.");
  expect(fetch.mock.calls[0][1]?.body).toBe('{"planId":null}');
  expect((within(d).getByRole("radio", { name: /No plan/ }) as HTMLInputElement).checked).toBe(true);
  expect((confirm as HTMLButtonElement).disabled).toBe(false);
  expect(currentToasts()).toEqual([]);
});

it("opens clean after a refusal, and stays open while a change is under way", async () => {
  let done: (r: Response) => void = () => {};
  stub(() => new Promise<Response>((r) => (done = r)));
  let d = open(sub({}));
  pick(d, /No plan/);
  fireEvent.click(within(d).getByRole("button", { name: "Cancel the plan" }));
  fireEvent.keyDown(d, { key: "Escape" });
  expect(screen.getByRole("dialog")).toBe(d);
  done(answer(503, { detail: "Couldn't change the plan. Try again." }));
  await within(d).findByText("Couldn't change the plan. Try again.");
  fireEvent.click(within(d).getAllByRole("button", { name: "Close" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Change plan of Lisbon" }));
  d = screen.getByRole("dialog");
  expect(d.textContent).not.toContain("Couldn't change the plan");
  expect((within(d).getByRole("radio", { name: /Starter/ }) as HTMLInputElement).checked).toBe(true);
});

it("reads the page again once closed after a failure, as the change may have been saved", async () => {
  stub(() => answer(503, { detail: "Can't reach the server right now." }));
  const d = open(sub({}));
  pick(d, /Professional/);
  fireEvent.click(within(d).getByRole("button", { name: "Change to Professional" }));
  await within(d).findByText("Can't reach the server right now.");
  expect(router.refresh).not.toHaveBeenCalled(); // not yet: a changed row can move and take the message with it
  fireEvent.keyDown(d, { key: "Escape" });
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("doesn't read it again when it is closed without a try", () => {
  fireEvent.keyDown(open(sub({})), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(router.refresh).not.toHaveBeenCalled();
});

it("keeps the choice that was sent while it is under way", async () => {
  let done: (r: Response) => void = () => {};
  stub(() => new Promise<Response>((r) => (done = r)));
  const d = open(sub({}));
  pick(d, /Professional/);
  fireEvent.click(within(d).getByRole("button", { name: "Change to Professional" }));
  pick(d, /No plan/);
  done(answer(503, { detail: "Try again." }));
  await within(d).findByText("Try again.");
  expect((within(d).getByRole("radio", { name: /Professional/ }) as HTMLInputElement).checked).toBe(true);
});

it("says when someone else is changing the plan, and can be tried again from the same dialog", async () => {
  const replies = [answer(409, { detail: "Someone else is changing this plan right now. Try again in a moment.", code: "plan.busy" }), answer(200, { subscription: null, credits: 304 })];
  const fetch = stub(() => replies.shift()!);
  const d = open(sub({}));
  pick(d, /Professional/);
  const confirm = within(d).getByRole("button", { name: "Change to Professional" });
  fireEvent.click(confirm);
  await within(d).findByText("Someone else is changing this plan right now. Try again in a moment.");
  fireEvent.click(confirm);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(currentToasts().map((t) => t.title)).toEqual(["Lisbon is on Professional"]);
});
