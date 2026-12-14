// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { CurrencyRates } from "@/components/admin/currency-rates";
import type { AdminCurrencyRates } from "@/shared";

/** Admin → Currency rates (owner 2026-12-14): the list, setting a rate, the server's refusal shown. */
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/rates", useRouter: () => ({}) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const list = (extra: AdminCurrencyRates["currencies"] = []): AdminCurrencyRates => ({
  currencies: [
    { currency: "INR", inUse: true, history: [{ perEur: "98", effectiveFrom: "2000-01-01", setBy: null, createdAt: "2026-12-14T00:00:00Z" }] },
    { currency: "USD", inUse: true, history: [] },
    ...extra,
  ],
});
const stub = (post: (body: unknown) => Response) => {
  const calls: { method: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    expect(String(url)).toBe("/api/v1/admin/rates");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method, body });
    if (method === "POST") return post(body);
    return new Response(JSON.stringify(list()), { status: 200, headers: { "content-type": "application/json" } });
  }));
  return calls;
};

it("lists INR with its rate and every currency in use, one without a rate saying so; history with who set it", async () => {
  stub(() => new Response("{}"));
  render(createElement(CurrencyRates));
  const inr = await screen.findByRole("listitem", { name: "INR rates" });
  expect(inr.textContent).toContain("1 EUR = 98 INR since 1 Jan 2000");
  expect(inr.textContent).toContain("Used by an ad account");
  expect(within(inr).getByRole("textbox", { name: "1 EUR in INR" }).getAttribute("placeholder")).toBe("98"); // the current rate as a hint
  expect(inr.textContent).toContain("History (1)");
  expect(inr.textContent).toContain("Set up with the app");
  expect(screen.getByRole("listitem", { name: "USD rates" }).textContent).toContain("No rate in effect today");
  expect(screen.getByRole("listitem", { name: "Another currency" })).toBeTruthy();
});

it("sets a rate from today by default, POSTs it, and shows the fresh list", async () => {
  const calls = stub(() => new Response(JSON.stringify(list([{ currency: "GBP", inUse: false, history: [{ perEur: "0.85", effectiveFrom: "2026-12-14", setBy: "admin@example.com", createdAt: "2026-12-14T00:00:00Z" }] }])), { status: 200, headers: { "content-type": "application/json" } }));
  render(createElement(CurrencyRates));
  const usd = await screen.findByRole("listitem", { name: "USD rates" });
  fireEvent.change(within(usd).getByRole("textbox", { name: /^1 EUR in/ }), { target: { value: "1.05" } });
  const from = (within(usd).getByDisplayValue(/^\d{4}-\d{2}-\d{2}$/) as HTMLInputElement).value;
  fireEvent.click(within(usd).getByRole("button", { name: "Set rate" }));
  await screen.findByRole("listitem", { name: "GBP rates" });
  expect(calls.at(-1)).toEqual({ method: "POST", body: { currency: "USD", perEur: "1.05", effectiveFrom: from } });
  const d = new Date();
  expect(from).toBe(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
});

it("shows the server's refusal under the row", async () => {
  stub(() => new Response(JSON.stringify({ detail: "The rate must be a number from 0.0001 to 1,000,000, with at most 6 decimals." }), { status: 400, headers: { "content-type": "application/problem+json" } }));
  render(createElement(CurrencyRates));
  const other = await screen.findByRole("listitem", { name: "Another currency" });
  const set = within(other).getByRole("button", { name: "Set rate" }) as HTMLButtonElement;
  fireEvent.change(within(other).getByRole("textbox", { name: /^1 EUR in/ }), { target: { value: "0" } });
  expect(set.disabled).toBe(true); // no code yet
  fireEvent.change(within(other).getByPlaceholderText("USD"), { target: { value: "gbp" } });
  fireEvent.click(set);
  await waitFor(() => expect(other.textContent).toContain("The rate must be a number from 0.0001 to 1,000,000, with at most 6 decimals."));
});
