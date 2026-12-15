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
const open = (subscription: AdminSubscription | null, unlimited?: boolean) => {
  render(<ChangePlan workspace={{ id: "w/1", name: "Lisbon" }} subscription={subscription} unlimited={unlimited} plans={plans} />);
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

/** The plan's own sentence, whole: the wording was agreed with the server's rules. */
const says = (d: HTMLElement) => within(d).getAllByRole("listitem").map((li) => li.textContent);

it("starts a new period with all the credits when none is running", () => {
  for (const last of [null, sub({ status: "CANCELED", periodEnd: "2020-12-31T00:00:00Z" }), sub({ plan: "professional", granted: 200, periodEnd: "2020-12-31T00:00:00Z", status: "CANCELED" })]) {
    const d = open(last);
    pick(d, /Starter/);
    expect(says(d)).toContain("Starts a new 30-day period today and adds 60 credits.");
    expect(d.textContent).toContain("can make videos, reels and photoshoots, clone a voice, and plan posts and its calendar");
    expect(d.textContent).toContain("No payment is taken");
    cleanup();
  }
});

it.each([
  ["moving up adds the difference", sub({}), /Professional/, "Adds 140 credits now. The period still ends on 4 Jan 2100."],
  ["moving up from a canceled plan too", sub({ status: "CANCELED" }), /Professional/, "Adds 140 credits now. The period still ends on 4 Jan 2100."],
  ["moving up a second time adds nothing", sub({ granted: 200 }), /Professional/, "No credits are added: this period already had them."],
  ["moving down", sub({ plan: "professional", granted: 200 }), /Starter/, "No credits are added or taken away. The period still ends on 4 Jan 2100, and the next one adds 60 credits."],
  ["the same plan after a cancel", sub({ status: "CANCELED" }), /Starter/, "The plan continues until 4 Jan 2100. No credits are added."],
])("says what happens to the credits inside the period: %s", (_, last, to, sentence) => {
  const d = open(last);
  pick(d, to);
  expect(says(d)).toContain(sentence);
  expect(d.textContent).not.toContain("new 30-day period");
});

it("has nothing to confirm for the plan already active, even when its renewal is due", () => {
  const d = open(sub({ periodEnd: "2020-12-31T00:00:00Z" }));
  pick(d, /Professional/);
  expect(says(d)).toContain("Starts a new 30-day period today and adds 200 credits.");
  pick(d, /Starter/);
  expect(d.textContent).toContain("This is what Lisbon has now.");
  expect((within(d).getByRole("button", { name: "Change plan" }) as HTMLButtonElement).disabled).toBe(true);
});

it("says what canceling takes away at once and what stays", () => {
  const d = open(sub({ plan: "professional", granted: 200 }));
  pick(d, /No plan/);
  expect(says(d)).toContain("The plan stops now. The workspace keeps its credits, and no more are added.");
  for (const t of ["can’t make videos, reels or photoshoots, clone a voice, or plan posts and its calendar", "automatic monthly calendar stops too", "what doesn’t need a plan, such as site audits"]) expect(d.textContent).toContain(t);
  expect(d.textContent).not.toContain("unlimited");
  expect(within(d).getByRole("button", { name: "Cancel the plan" }).className).toContain("bg-destructive");
});

it("tells the truth for a workspace with unlimited credits", () => {
  let d = open(sub({}), true);
  pick(d, /No plan/);
  expect(d.textContent).toContain("Nothing stops working: this workspace has unlimited credits and needs no plan.");
  expect(d.textContent).not.toContain("can’t make");
  cleanup();
  d = open(null, true);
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
  done(answer(200, { subscription: sub({ plan: "professional", granted: 200 }), credits: 1364 }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(currentToasts().map((t) => [t.title, t.detail])).toEqual([["Lisbon is on Professional", "It has 1,364 credits now. The plan’s credits for the period that ends on 4 Jan 2100: 200."]]);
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

it("follows the plan when newer data arrives, unless something was picked", () => {
  const page = (subscription: AdminSubscription) => <ChangePlan workspace={{ id: "w/1", name: "Lisbon" }} subscription={subscription} plans={plans} />;
  const { rerender } = render(page(sub({})));
  fireEvent.click(screen.getByRole("button", { name: "Change plan of Lisbon" }));
  const d = screen.getByRole("dialog");
  rerender(page(sub({ plan: "professional", granted: 200 })));
  expect(d.textContent).toContain("This is what Lisbon has now.");
  pick(d, /No plan/);
  rerender(page(sub({})));
  expect((within(d).getByRole("radio", { name: /No plan/ }) as HTMLInputElement).checked).toBe(true);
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
