// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FixProblem } from "@/components/data/fix-problem";
import { knownProblem } from "@/lib/known-problem";
import { ACCOUNT_PROBLEMS, PROBLEM_LINKS, type AccountProblemId } from "@/shared";

afterEach(cleanup);
const base = { provider: "Meta", canManage: true, asOf: "12:04", onGone: () => {} };
const openWindow = async () => {
  fireEvent.click(screen.getByRole("button", { name: /How to fix it/ }));
  return within(await screen.findByRole("dialog"));
};

it("the window has the stored sentence, when it was found, the steps and the cause's buttons", async () => {
  const onSync = vi.fn();
  render(<FixProblem {...base} cause="meta-account-disabled" account="Shop" onSync={onSync} />);
  expect(screen.getByText("Meta disabled this ad account.")).toBeTruthy();
  const w = await openWindow();
  expect(w.getByText("Meta disabled this ad account.")).toBeTruthy();
  expect(w.getByText(/^Shop, as of the last sync, 12:04\./)).toBeTruthy();
  expect(w.getAllByRole("listitem").map((l) => l.textContent)).toEqual([...ACCOUNT_PROBLEMS["meta-account-disabled"].steps]);
  const link = w.getByRole("link", { name: /Open Account Quality/ });
  expect([link.getAttribute("href"), link.getAttribute("target"), link.getAttribute("rel")]).toEqual([PROBLEM_LINKS.accountQuality.url, "_blank", "noopener noreferrer"]);
  fireEvent.click(w.getByRole("button", { name: "Sync now" }));
  await waitFor(() => expect(onSync).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("focus goes into the window and back to the button that opened it", async () => {
  render(<FixProblem {...base} cause="meta-payment-due" onSync={() => {}} />);
  const trigger = screen.getByRole("button", { name: "How to fix it" });
  trigger.focus();
  const w = await openWindow();
  expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
  fireEvent.click(w.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("Sync now waits while a sync is under way, and is left out where there is none to start", async () => {
  const view = render(<FixProblem {...base} cause="meta-payment-due" onSync={() => {}} syncing />);
  expect((await openWindow()).getByRole("button", { name: "Syncing…" })).toHaveProperty("disabled", true);
  view.rerender(<FixProblem {...base} cause="meta-payment-due" />);
  expect(screen.queryByRole("button", { name: /Sync/ })).toBeNull();
});

it("reconnects on the spot where the page can, else links to Connections", async () => {
  const onReconnect = vi.fn();
  render(<FixProblem {...base} cause="google-scope-missing" provider="Google" onReconnect={onReconnect} />);
  fireEvent.click((await openWindow()).getByRole("button", { name: "Reconnect" }));
  await waitFor(() => expect(onReconnect).toHaveBeenCalledTimes(1));
  cleanup();
  render(<FixProblem {...base} cause="google-scope-missing" provider="Google" />);
  expect((await openWindow()).getByRole("link", { name: "Reconnect in Connections" }).getAttribute("href")).toBe("/connections");
});

it("choosing another account opens the choice for that platform", async () => {
  render(<FixProblem {...base} cause="meta-account-closed" pick="META_ADS" />);
  expect((await openWindow()).getByRole("link", { name: "Choose in Connections" }).getAttribute("href")).toBe("/connections?pick=META_ADS");
});

it("someone who can't manage connections sees the sentence and who to ask, no steps or buttons", () => {
  render(<FixProblem {...base} cause="meta-payment-due" canManage={false} onSync={() => {}} />);
  expect(document.body.textContent).toBe("Payment is due on this ad account, so Meta refuses its numbers. Ask someone who manages connections.");
  expect(screen.queryByRole("button")).toBeNull();
});

it.each([true, false])("a cause with no steps is its sentence alone (manages connections: %s)", (canManage) => {
  render(<FixProblem {...base} canManage={canManage} cause="provider-busy" onSync={() => {}} />);
  expect(document.body.textContent).toBe("Meta asked us to slow down. The next sync carries on from here.");
  expect(screen.queryByRole("button")).toBeNull();
});

it("only ids this version knows are problems", () => {
  expect(knownProblem("meta-payment-due")).toBeTruthy();
  for (const id of [undefined, "new-one", "constructor", "__proto__"]) expect(knownProblem(id as AccountProblemId | undefined)).toBeUndefined();
});
