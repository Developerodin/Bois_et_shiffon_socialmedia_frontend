// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Choosing the ad accounts after a Meta Ads login: the dialog, and Connections opening it from `?metaLogin=`. */
const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => nav,
}));
vi.mock("@/components/shell/brand-zone", () => ({
  useBrandTimes: () => ({ zones: { brand: "UTC", viewer: "UTC" }, fmt: () => "", yours: () => "", hint: () => "" }),
}));
const api = vi.hoisted(() => ({ connections: vi.fn(), metaLogin: vi.fn(), saveMetaLogin: vi.fn(), cancelMetaLogin: vi.fn(), startConnect: vi.fn() }));
vi.mock("@/components/settings/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/settings/api")>()), settingsApi: api }));

const { ApiError } = await import("@/components/settings/api");
const { ConnectionsTab } = await import("@/components/settings/connections-tab");
const { metaSavedText } = await import("@/components/settings/meta-accounts-dialog");

const at = "2026-12-10T10:00:00.000Z";
const acc = (id: string, name = "Shop", connected = false) => ({ id, name, currency: "EUR", note: id === "act_3" ? "Payment due in Meta" : null, connection: connected ? { updatedAt: at } : null });
const base = { status: "ACTIVE", lastError: null, tokenExpiresAt: null, connectedAt: at, updatedAt: at };
const open = (path = "/connections?metaLogin=s1", canManage = true) => {
  window.history.replaceState(null, "", path);
  return render(createElement(ConnectionsTab, { workspaceId: "w1", brandId: "b1", canManage, notice: null, showAds: true }));
};
const box = (id: string) => screen.getByRole("checkbox", { name: new RegExp(`${id} `) }) as HTMLInputElement;
const button = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
  window.sessionStorage.clear();
  for (const f of [...Object.values(api), nav.replace]) f.mockReset();
  api.connections.mockResolvedValue({ providers: [{ provider: "META_ADS", label: "Meta Ads", configured: true, kind: "oauth" }], connections: [{ id: "c1", provider: "META_ADS", displayName: "Shop", accountId: "act_1", ...base }] });
  api.metaLogin.mockResolvedValue({ max: 50, accounts: [acc("act_1", "Shop", true), acc("act_2", "Shop", true), acc("act_3")] });
  api.cancelMetaLogin.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("choosing ad accounts", () => {
  it("shows name, id and currency, the connected ones ticked", async () => {
    open();
    await screen.findByText("act_3 · EUR");
    expect([box("act_1"), box("act_2"), box("act_3")].map((b) => b.checked)).toEqual([true, true, false]);
    expect(screen.getByText("2 of 3 ticked.")).toBeTruthy();
    expect(screen.getAllByText("Payment due in Meta")).toHaveLength(1);
    expect(screen.queryByText(/will be disconnected/)).toBeNull();
    expect(api.metaLogin).toHaveBeenCalledWith("w1", "b1", "s1");
  });

  it("names what will be disconnected before saving, then saves and says what it did", async () => {
    api.saveMetaLogin.mockResolvedValue({ connected: 2, kept: 0, disconnected: 1 });
    open();
    await screen.findByText("act_3 · EUR");
    fireEvent.click(box("act_2"));
    fireEvent.click(box("act_3"));
    expect(screen.getByText("1 connected account will be disconnected when you save")).toBeTruthy();
    expect(screen.getByText("Shop (act_2)")).toBeTruthy();
    fireEvent.click(button("Save"));
    expect(await screen.findByText("Connected 2 Meta Ads accounts. Disconnected 1 Meta Ads account.")).toBeTruthy();
    expect(api.saveMetaLogin).toHaveBeenCalledWith("w1", "b1", { state: "s1", accountIds: ["act_1", "act_3"], disconnect: [{ id: "act_2", updatedAt: at }] });
    expect(window.location.search).toBe("");
    expect(api.connections).toHaveBeenCalledTimes(2);
    expect(api.cancelMetaLogin).not.toHaveBeenCalled();
  });

  it("nothing ticked, or more than the limit: Save is off and says why", async () => {
    api.metaLogin.mockResolvedValue({ max: 1, accounts: [acc("act_1"), acc("act_2")] });
    open();
    await screen.findByText("act_1 · EUR");
    expect(button("Save").disabled).toBe(true);
    expect(screen.getByText(/Tick at least one account to save/)).toBeTruthy();
    fireEvent.click(box("act_1"));
    expect(button("Save").disabled).toBe(false);
    fireEvent.click(box("act_2"));
    expect(button("Save").disabled).toBe(true);
    expect(screen.getByText(/At most 1 accounts can be connected/)).toBeTruthy();
  });

  it("Cancel and Escape cancel the login and save nothing", async () => {
    for (const close of [() => fireEvent.click(button("Cancel")), () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })]) {
      open();
      await screen.findByText("act_3 · EUR");
      close();
      await waitFor(() => expect(window.location.search).toBe(""));
      expect(api.cancelMetaLogin).toHaveBeenCalledWith("w1", "b1", "s1");
      expect(api.saveMetaLogin).not.toHaveBeenCalled();
      cleanup();
      api.cancelMetaLogin.mockClear();
    }
  });

  it("an expired login offers to connect again", async () => {
    api.metaLogin.mockRejectedValue(new ApiError(410, "expired"));
    api.startConnect.mockRejectedValue(new ApiError(409, "Meta Ads isn't set up yet"));
    open();
    await screen.findByText(/It expired or was already used/);
    fireEvent.click(button("Connect again"));
    await screen.findByText("Meta Ads isn't set up yet");
    expect(api.startConnect).toHaveBeenCalledWith("w1", "b1", "META_ADS");
    expect(api.cancelMetaLogin).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it("a failed read can be tried again", async () => {
    api.metaLogin.mockRejectedValueOnce(new ApiError(0, "You're offline."));
    open();
    await screen.findByText("You're offline.");
    fireEvent.click(button("Try again"));
    await screen.findByText("act_3 · EUR");
  });

  it("a save that fails keeps the list and the ticks", async () => {
    api.saveMetaLogin.mockRejectedValueOnce(new ApiError(500, "Internal Server Error"));
    open();
    await screen.findByText("act_3 · EUR");
    fireEvent.click(box("act_3"));
    fireEvent.click(button("Save"));
    await screen.findByText("Couldn't save your choice. Try again.");
    expect(box("act_3").checked).toBe(true);
    expect(button("Save").disabled).toBe(false);
  });

  it("connections changed meanwhile: reads the list again and ticks the connected ones back", async () => {
    api.saveMetaLogin.mockRejectedValueOnce(new ApiError(409, "Your connected accounts changed."));
    open();
    await screen.findByText("act_3 · EUR");
    fireEvent.click(box("act_2"));
    fireEvent.click(box("act_3"));
    fireEvent.click(button("Save"));
    await screen.findByText("Your connected accounts changed.");
    await waitFor(() => expect(api.metaLogin).toHaveBeenCalledTimes(2));
    expect([box("act_1"), box("act_2"), box("act_3")].map((b) => b.checked)).toEqual([true, true, true]);
  });

  it("an expired login found on Save offers to connect again", async () => {
    api.saveMetaLogin.mockRejectedValueOnce(new ApiError(410, "expired"));
    open();
    await screen.findByText("act_3 · EUR");
    fireEvent.click(button("Save"));
    await screen.findByText(/It expired or was already used/);
  });
});

describe("where it opens", () => {
  it("goes back to /connections first when Connect started there, with the login", async () => {
    window.sessionStorage.setItem("connect-return", "/connections");
    open("/settings?tab=connections&metaLogin=s1");
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/connections?metaLogin=s1"));
    expect(api.metaLogin).not.toHaveBeenCalled();
  });

  it("stays on Settings when it started there, and keeps the login in the URL for a refresh", async () => {
    window.sessionStorage.setItem("connect-return", "/settings");
    open("/settings?tab=connections&metaLogin=s1");
    await screen.findByText("act_3 · EUR");
    expect(nav.replace).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?tab=connections&metaLogin=s1");
  });

  it("not for someone who can't manage connections", async () => {
    open(undefined, false);
    await screen.findByText("act_1");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.metaLogin).not.toHaveBeenCalled();
  });
});

it("the Connections list and its disconnect question show the ad account's id", async () => {
  open("/connections");
  expect(await screen.findByText("act_1")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
  expect(screen.getByText("Disconnect Shop (act_1)?")).toBeTruthy();
});

it("says what a save did", () => {
  expect(metaSavedText({ connected: 0, kept: 1, disconnected: 0 })).toBe("1 Meta Ads account kept the system user token.");
  expect(metaSavedText({ connected: 1, kept: 2, disconnected: 3 })).toBe("Connected 1 Meta Ads account. 2 Meta Ads accounts kept the system user token. Disconnected 3 Meta Ads accounts.");
});
