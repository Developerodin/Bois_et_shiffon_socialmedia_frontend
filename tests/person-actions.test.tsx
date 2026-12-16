// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PersonActions } from "@/components/admin/person-actions";
import { clearToasts, currentToasts } from "@/components/ui/toast";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/admin/people/u1" }));
beforeEach(() => { router.refresh.mockClear(); clearToasts(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const person = { id: "u/1", name: "Ana", email: "ana@example.com" };
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const stub = (reply: () => Response | Promise<Response>) => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => reply());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
const open = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  return screen.getByRole("dialog");
};

it("says what suspending does, with the workspaces left without an active owner", () => {
  const view = render(<PersonActions person={person} actions={["suspend", "password-reset"]} soleOwnerOf={2} />);
  const dialog = open("Suspend");
  expect(dialog.textContent).toContain("Suspend Ana?");
  expect(dialog.textContent).toContain("signed out everywhere");
  expect(dialog.textContent).toContain("2 workspaces will have no active owner. Their scheduled work keeps running.");
  view.rerender(<PersonActions person={person} actions={["suspend"]} soleOwnerOf={1} />);
  expect(dialog.textContent).toContain("1 workspace will have no active owner. Its scheduled work keeps running.");
  view.rerender(<PersonActions person={person} actions={["suspend"]} soleOwnerOf={0} />);
  expect(dialog.textContent).not.toContain("no active owner");
});

it.each([["suspend", "Suspend"], ["reactivate", "Reactivate"], ["password-reset", "Send password link"]] as const)("names the account by its e-mail too before it is changed: %s", (action, button) => {
  render(<PersonActions person={person} actions={[action]} soleOwnerOf={0} />);
  expect(open(button).textContent).toContain("ana@example.com");
  cleanup();
  render(<PersonActions person={{ ...person, name: null }} actions={[action]} soleOwnerOf={0} />);
  expect(open(button).textContent).not.toContain("("); // the e-mail once, not "ana@example.com (ana@example.com)"
});

it("breaks a long e-mail instead of widening the dialog", () => {
  render(<PersonActions person={person} actions={["suspend"]} soleOwnerOf={0} />);
  expect(within(open("Suspend")).getByRole("heading").parentElement!.className).toContain("[overflow-wrap:anywhere]");
});

it("sends one request however fast the button is pressed, then closes, says so and reads the page again", async () => {
  let done: (r: Response) => void = () => {};
  const fetch = stub(() => new Promise<Response>((r) => (done = r)));
  render(<PersonActions person={person} actions={["suspend"]} soleOwnerOf={0} />);
  const confirm = within(open("Suspend")).getByRole("button", { name: "Suspend" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe("/api/v1/admin/people/u%2F1/suspend");
  expect(fetch.mock.calls[0][1]?.method).toBe("POST");
  done(answer(200, { ok: true }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(currentToasts().map((t) => t.title)).toEqual(["Ana is suspended"]);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it.each([
  ["queued", "success", "Ana can sign in again", "We’re e-mailing ana@example.com to say so."],
  ["not_configured", "warning", "Ana can sign in again, but the e-mail to ana@example.com couldn’t be sent.", "Tell them another way."],
  ["failed", "warning", "Ana can sign in again, but the e-mail to ana@example.com couldn’t be sent.", "Tell them another way."],
  [undefined, "success", "Ana can sign in again", "They sign in the way they did before."], // an older server
])("says what became of the e-mail after reactivating: %s", async (email, tone, title, detail) => {
  stub(() => answer(200, { ok: true, email }));
  render(<PersonActions person={person} actions={["reactivate"]} soleOwnerOf={0} />);
  const dialog = open("Reactivate");
  expect(dialog.textContent).toContain("We e-mail them to say so.");
  fireEvent.click(within(dialog).getByRole("button", { name: "Reactivate" }));
  await waitFor(() => expect(currentToasts()).toMatchObject([{ title, detail, tone }]));
});

it("keeps the dialog open with the server's reason, ready for another try", async () => {
  const fetch = stub(() => answer(409, { detail: "Mail is not configured, so no link was sent.", code: "email.notConfigured" }));
  render(<PersonActions person={person} actions={["password-reset"]} soleOwnerOf={0} />);
  const dialog = open("Send password link");
  expect(dialog.textContent).toContain("ana@example.com");
  const confirm = within(dialog).getByRole("button", { name: "Send link" });
  fireEvent.click(confirm);
  await within(dialog).findByText("Mail is not configured, so no link was sent.");
  expect(currentToasts()).toEqual([]);
  expect((confirm as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(confirm);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
});

it("reads the page again once closed after a refusal: the account may have changed", async () => {
  stub(() => answer(409, { detail: "Not possible for this account.", code: "person.notPossible" }));
  render(<PersonActions person={person} actions={["reactivate"]} soleOwnerOf={0} />);
  fireEvent.click(within(open("Reactivate")).getByRole("button", { name: "Reactivate" }));
  await screen.findByText("Not possible for this account.");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("doesn't carry one action's refusal into the next dialog", async () => {
  stub(() => answer(429, { detail: "This account was sent 3 reset links in the last hour. Try again later." }));
  render(<PersonActions person={person} actions={["suspend", "password-reset"]} soleOwnerOf={0} />);
  const reset = open("Send password link");
  fireEvent.click(within(reset).getByRole("button", { name: "Send link" }));
  await screen.findByText(/3 reset links/);
  fireEvent.click(within(reset).getByRole("button", { name: "Cancel" }));
  expect(open("Suspend").textContent).not.toContain("3 reset links");
});

it("stays open until the server answers, so a late failure is seen", async () => {
  let done: (r: Response) => void = () => {};
  stub(() => new Promise<Response>((r) => (done = r)));
  render(<PersonActions person={person} actions={["suspend"]} soleOwnerOf={0} />);
  const dialog = open("Suspend");
  fireEvent.click(within(dialog).getByRole("button", { name: "Suspend" }));
  fireEvent.keyDown(dialog, { key: "Escape" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(screen.getByRole("dialog")).toBe(dialog);
  done(answer(503, { detail: "Couldn't suspend this account. Try again." }));
  await within(dialog).findByText("Couldn't suspend this account. Try again.");
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
});
