// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/social",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { FeaturesProvider } from "@/components/shell/features";
import { SocialLanding } from "@/components/social/social-landing";

/** LinkedIn's row on the Social page, and X's, which follows it. Each case is its own brand: answers are kept per address. */
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
let brand = 0;
const row = async (line: object | null, offered: boolean | "closed", status?: string, manage = true, x = false) => {
  const [channel, provider, label, blurb] = x ? ["X_POST", "X", "X", "Short posts"] : ["LINKEDIN_POST", "LINKEDIN", "LinkedIn", "Company page updates"];
  brand++;
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    if (url.endsWith("/content/summary")) return Promise.resolve(json({ channels: line ? [{ channel, awaiting: 0, next: null, ...line }] : [] }));
    if (url.endsWith("/connections"))
      return Promise.resolve(json({
        providers: offered ? [{ provider, label, configured: offered !== "closed", kind: "oauth" }] : [],
        connections: status ? [{ id: "li", provider, displayName: "Oak Page", status, lastError: null, tokenExpiresAt: null, connectedAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" }] : [],
      }));
    return new Promise<never>(() => {});
  }));
  render(<FeaturesProvider features={[]}><SocialLanding workspaceId="w" brandId={`b${brand}`} canSeeConnections canManageConnections={manage} blogOn={false} perms={[]} /></FeaturesProvider>);
  await screen.findAllByText("Manual publishing"); // the other one's, once the rows are in
  await screen.findAllByText("Not connected"); // and the connections (Pinterest's)
  return within(screen.getByText(blurb).closest("li")!);
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("by hand, and Connect once the server offers LinkedIn", async () => {
  const r = await row({ byHand: true }, true);
  expect(r.getByText("Manual publishing")).toBeTruthy();
  expect(r.getByRole("link", { name: "Connect LinkedIn" })).toBeTruthy();
});

it("while it can't be connected, or on a server too old to list it: by hand, says so, with nothing to press", async () => {
  for (const [line, offered] of [[{ byHand: true }, "closed"], [{ byHand: true }, false], [{}, false]] as const) {
    const r = await row(line, offered);
    expect(r.getByText("Manual publishing")).toBeTruthy();
    expect(r.getByText(/^Connecting isn't available yet\./)).toBeTruthy();
    expect(r.queryByRole("link", { name: /Connect/ })).toBeNull();
    cleanup();
  }
});

it("the note is only for people who can connect", async () => {
  const r = await row({ byHand: true }, "closed", undefined, false);
  expect(r.getByText("Manual publishing")).toBeTruthy();
  expect(r.queryByText(/^Connecting isn't available yet/)).toBeNull();
});

it("X: by hand with Connect once it is offered, the note while it isn't, and the account once connected", async () => {
  const open = await row({ byHand: true }, true, undefined, true, true);
  expect(open.getByText("Manual publishing")).toBeTruthy();
  expect(open.getByRole("link", { name: "Connect X" })).toBeTruthy();
  cleanup();
  const off = await row({ byHand: true }, "closed", undefined, true, true);
  expect(off.getByText("Connecting isn't available yet. You can still write and approve X posts, and post them by hand.")).toBeTruthy();
  expect(off.queryByRole("link", { name: "Connect X" })).toBeNull();
  cleanup();
  const on = await row({ byHand: false }, true, "ACTIVE", true, true);
  expect(on.getByText("Connected")).toBeTruthy();
  expect(on.getByText("Oak Page")).toBeTruthy();
  cleanup();
  expect((await row({ byHand: false }, true, "ERROR", true, true)).getByRole("link", { name: "Reconnect X" })).toBeTruthy();
});

it("with a Page: connected, named, or needing a reconnect", async () => {
  const on = await row({ byHand: false }, true, "ACTIVE");
  expect(on.getByText("Oak Page")).toBeTruthy();
  expect(on.queryByText("Manual publishing")).toBeNull();
  cleanup();
  const broken = await row({ byHand: false }, true, "ERROR");
  expect(broken.getByRole("link", { name: "Reconnect LinkedIn" })).toBeTruthy();
  cleanup();
  const shut = await row({ byHand: false }, "closed", "ERROR");
  expect(shut.getByRole("link", { name: "Manage LinkedIn" })).toBeTruthy();
  expect(shut.queryByRole("link", { name: "Reconnect LinkedIn" })).toBeNull();
});
