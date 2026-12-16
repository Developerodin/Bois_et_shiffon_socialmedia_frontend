// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProblemNoticesItem } from "@/components/digest/digest-email-item";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const menu = () => {
  render(<DropdownMenu open><DropdownMenuTrigger>Menu</DropdownMenuTrigger><DropdownMenuContent><ProblemNoticesItem /></DropdownMenuContent></DropdownMenu>);
  return screen.getByRole("menuitemcheckbox", { name: "Tell me when a connection or sync fails" });
};

it("shows the person's setting, turns it off, and puts the tick back when that fails", async () => {
  let status = 200;
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => (init?.method === "PUT" ? answer(JSON.parse(String(init.body)), status) : answer({ on: true })));
  vi.stubGlobal("fetch", fetch);
  const item = menu();
  await waitFor(() => expect(item.getAttribute("aria-checked")).toBe("true"));
  fireEvent.click(item);
  await waitFor(() => expect(fetch.mock.calls.at(-1)).toMatchObject(["/api/v1/me/problem-notices", { method: "PUT", body: '{"on":false}' }]));
  expect(item.getAttribute("aria-checked")).toBe("false");
  status = 500;
  fireEvent.click(item);
  expect(item.getAttribute("aria-checked")).toBe("true");
  await waitFor(() => expect(item.getAttribute("aria-checked")).toBe("false"));
});
