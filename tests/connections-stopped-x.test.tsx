// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ zones: { brand: "UTC", viewer: "UTC" }, fmt: () => "", yours: () => "", hint: () => "" }) }));
const api = vi.hoisted(() => ({ answer: {} as object }));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), settingsApi: { connections: async () => api.answer } }));

import { ConnectionsTab } from "@/components/settings/connections-tab";

const account = (over: object = {}) => ({ id: "x1", provider: "X", displayName: "@oak", status: "ACTIVE", lastError: null, tokenExpiresAt: null, connectedAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-03T09:00:00Z", premium: false, ...over });
const show = (answer: object, canManage = true) => {
  api.answer = answer;
  render(<ConnectionsTab workspaceId="w" brandId="b" canManage={canManage} notice={null} />);
};
const x = (configured: boolean) => [{ provider: "X", label: "X", configured, kind: "oauth" }];
afterEach(cleanup);

describe("Connections: X", () => {
  it.each(["ACTIVE", "ERROR"])("stopped for the workspace: its account (%s) shows and can only be disconnected", async (status) => {
    show({ providers: x(false), connections: [], stopped: [account({ status })] });
    expect(await screen.findByText("@oak")).toBeTruthy();
    expect(screen.getByText("X is stopped for this workspace: nothing is posted to it. You can still disconnect the account.")).toBeTruthy();
    expect(screen.getByText("Stopped")).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Disconnect @oak"]);
    expect(screen.queryByText(/Just upgraded/)).toBeNull();
    cleanup();
    show({ providers: x(false), connections: [], stopped: [account({ status })] }, false);
    expect(await screen.findByText("@oak")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("without Premium it points to the button beside it, not to the page it is on", async () => {
    show({ providers: x(true), connections: [account()] });
    expect(await screen.findByText("Posts over 280 characters need X Premium. Just upgraded? Reconnect X here.")).toBeTruthy();
  });
});
