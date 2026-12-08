// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A business switch keeps the Settings board mounted (it is keyed by workspace) and hands the open tab a new brandId.
 * Project access and Connections must start afresh then: no status line (with a share link) and no OAuth banner from
 * the last business.
 */
const search = { tab: "connections" };
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(`tab=${search.tab}`),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/shell/brand-zone", () => ({
  useBrandTimes: () => ({ zones: { brand: "UTC", viewer: "UTC" }, fmt: () => "", yours: () => "", hint: () => "" }),
}));
vi.mock("@/components/settings/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/settings/api")>();
  const role = { id: "r-creator", name: "Creator", description: null };
  return {
    ...real,
    settingsApi: {
      myPermissions: async () => ({ permissions: ["brand.read", "integrations.manage", "project.members.manage"] }),
      permissions: async () => ({ permissions: [] }),
      roles: async () => ({ roles: [] }),
      connections: async (_w: string, b: string) => ({
        providers: [{ provider: "INSTAGRAM", label: "Instagram", configured: true, kind: "oauth" }],
        connections:
          b === "b1"
            ? [{ id: "c1", provider: "INSTAGRAM", displayName: "@first", status: "ACTIVE", lastError: null, tokenExpiresAt: null, connectedAt: "2026-12-01T00:00:00Z" }]
            : [],
      }),
      projectPeople: async () => ({ viaWorkspace: [], people: [], invitations: [], roles: [role] }),
      addToProject: async () => ({ invited: true, emailDelivery: "not_configured", inviteUrl: "https://x/invite/SECRET-B1" }),
    },
  };
});

const { SettingsBoard } = await import("@/components/settings/settings-board");
const board = (brandId: string, notice: Parameters<typeof SettingsBoard>[0]["notice"] = null) =>
  createElement(SettingsBoard, { workspaceId: "w1", brandId, notice });

beforeEach(() => {
  window.history.replaceState(null, "", `/settings?tab=${search.tab}`);
});
afterEach(cleanup);

describe("Settings board: a business switch", () => {
  it("drops the Connections OAuth banner of the last business", async () => {
    search.tab = "connections";
    const notice = { kind: "ok" as const, text: "Connected @first.", names: ["@first"] };
    const view = render(board("b1", notice));
    await waitFor(() => expect(screen.getByText(/Connected @first\./)).toBeTruthy());
    // The switch refreshes the page, whose URL no longer carries ?connected= (the tab dropped it): no notice now. The
    // banner state must not outlive the first business and come back as "did not show up as connected".
    view.rerender(board("b2"));
    await waitFor(() => expect(screen.getByText("Instagram")).toBeTruthy());
    expect(screen.queryByText(/Connected @first/)).toBeNull();
    expect(screen.queryByText(/did not show up as connected/)).toBeNull();
  });

  it("drops Project access's status line and share link of the last business", async () => {
    search.tab = "project";
    window.history.replaceState(null, "", "/settings?tab=project");
    const view = render(board("b1"));
    const email = await screen.findByLabelText(/Colleague's email/);
    fireEvent.change(email, { target: { value: "new@example.com" } });
    await act(async () => {
      fireEvent.submit(email.closest("form")!);
    });
    await waitFor(() => expect(screen.getByDisplayValue("https://x/invite/SECRET-B1")).toBeTruthy());
    view.rerender(board("b2"));
    await screen.findByLabelText(/Colleague's email/);
    expect(screen.queryByDisplayValue("https://x/invite/SECRET-B1")).toBeNull();
    expect(screen.queryByText(/Invitation created/)).toBeNull();
  });
});
