// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Connection } from "@/components/settings/api";

const start = vi.hoisted(() => vi.fn(async (..._: unknown[]) => ({ id: "wf1" })));
vi.mock("@/components/workflow/api", async (original) => ({ ...(await original<object>()), startWorkflow: start }));
vi.mock("@/components/workflow/workflow-panel", () => ({ WorkflowPanel: () => null }));
vi.mock("@/components/languages/languages", async (original) => ({ ...(await original<object>()), ensureWorkLanguage: async () => {} }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandTimes: () => ({ zone: "UTC", zones: { brand: "UTC", viewer: "UTC" } }) }));
vi.mock("@/components/shell/use-plan-credits", async (original) => ({ ...(await original<object>()), useRunPrice: () => null }));
vi.mock("@/components/workspace/use-job", async (original) => ({ ...(await original<object>()), useBrandData: () => ({ data: undefined, failed: false }) }));

import { PlanWithAgents } from "@/components/agents/plan-with-agents";
import { FeaturesProvider } from "@/components/shell/features";

const page = (id: string, status: Connection["status"] = "ACTIVE") => ({ id, provider: "META", status, displayName: `Page ${id}` }) as Connection;
const open = (features: string[], list: Connection[]) =>
  render(<FeaturesProvider features={features}><PlanWithAgents base="/b" perms={["agents.run"]} filter="FACEBOOK_POST" conns={{ list } as never} open onOpenChange={() => {}} /></FeaturesProvider>);
const box = (name: string) => screen.getByRole("checkbox", { name: new RegExp(name) }) as HTMLInputElement;
const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));

afterEach(() => { cleanup(); start.mockClear(); });

it("flag off: one account per network, and nothing about copies", () => {
  open([], [page("A"), page("B")]);
  expect(screen.getByText("Where should the posts go? One account per network.")).toBeTruthy();
  fireEvent.click(box("Page B"));
  expect([box("Page A").checked, box("Page B").checked]).toEqual([false, true]);
  expect(screen.queryByText(/its own copy/)).toBeNull();
});

it("flag on: both Pages stay, the posts are counted for each, and both are sent", async () => {
  open(["multi-account"], [page("A"), page("B")]);
  fireEvent.click(box("Page B"));
  expect([box("Page A").checked, box("Page B").checked]).toEqual([true, true]);
  expect(screen.getByText(/Each copy is written, checked and approved separately/)).toBeTruthy();
  for (let i = 0; i < 4; i++) next();
  expect(screen.getByText(/Up to 4 posts/)).toBeTruthy();
  expect(screen.getByText(/Page A.*Page B/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Start/ }));
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  expect(start.mock.calls[0]![1]).toMatchObject({ targets: [{ channel: "FACEBOOK_POST", connectionId: "A" }, { channel: "FACEBOOK_POST", connectionId: "B" }], schedule: { postsPerDestination: 2 } });
});

it("flag on: at 9 the rest can't be ticked and it says why", () => {
  open(["multi-account"], Array.from({ length: 10 }, (_, i) => page(`n${i}`)));
  for (let i = 1; i < 9; i++) fireEvent.click(box(`Page n${i}`));
  expect(box("Page n9").disabled).toBe(true);
  expect(box("Page n8").disabled).toBe(false);
  expect(screen.getByText(/the most one workflow posts to: 9 accounts and networks/)).toBeTruthy();
});
