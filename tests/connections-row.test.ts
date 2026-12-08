// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

/** An account row says when the connection last changed (A25) and, for Shopify, how the last product sync went. */
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("tab=connections"),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/shell/brand-zone", () => ({
  useBrandTimes: () => ({ zones: { brand: "UTC", viewer: "UTC" }, fmt: () => "", yours: () => "", hint: () => "" }),
}));
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const shopify = vi.hoisted(() => ({ lastSyncOk: true as boolean, lastSyncAt: "" }));
vi.mock("@/components/settings/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/settings/api")>();
  const base = { lastError: null, tokenExpiresAt: null, connectedAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-03T09:00:00Z" };
  return {
    ...real,
    settingsApi: {
      connections: async () => ({
        providers: [
          { provider: "INSTAGRAM", label: "Instagram", configured: true, kind: "oauth" },
          { provider: "SHOPIFY", label: "Shopify", configured: true, kind: "token", askCart: null, mcp: false },
        ],
        connections: [
          { id: "c1", provider: "INSTAGRAM", displayName: "@shop", status: "ACTIVE", ...base },
          { id: "c2", provider: "SHOPIFY", displayName: "shop.myshopify.com", status: "ACTIVE", ...base, ...shopify },
        ],
      }),
    },
  };
});

const { ConnectionsTab } = await import("@/components/settings/connections-tab");
const tab = (canManage = true) => createElement(ConnectionsTab, { workspaceId: "w1", brandId: "b1", canManage, notice: null });

afterEach(cleanup);

describe("Connections account row", () => {
  it("shows Last updated on every account and Shopify's last product sync", async () => {
    shopify.lastSyncOk = true;
    shopify.lastSyncAt = hoursAgo(2);
    render(tab());
    expect(await screen.findAllByText(/^Last updated /)).toHaveLength(2);
    expect(screen.getByText("Products synced 2 h ago")).toBeTruthy();
  });

  it("a failed sync says so", async () => {
    shopify.lastSyncOk = false;
    shopify.lastSyncAt = hoursAgo(2);
    render(tab());
    expect(await screen.findByText("Last product sync failed 2 h ago")).toBeTruthy();
  });

  it("read-only: no actions, and who to ask", async () => {
    render(tab(false));
    expect(await screen.findByText("Ask an owner or admin to connect or disconnect accounts.")).toBeTruthy();
    await screen.findAllByText(/^Last updated /);
    expect(screen.queryByRole("button", { name: /Disconnect|Connect|Reconnect/ })).toBeNull();
  });

  it("a manager doesn't see the ask line", async () => {
    render(tab());
    await screen.findAllByText(/^Last updated /);
    expect(screen.queryByText(/Ask an owner or admin/)).toBeNull();
  });
});
