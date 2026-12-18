// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Choosing the accounts after a login that can return several: the dialog, and Connections opening it from `?connectLogin=`. */
const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => nav,
}));
vi.mock("@/components/shell/brand-zone", () => ({
  useBrandTimes: () => ({ zones: { brand: "UTC", viewer: "UTC" }, fmt: () => "", yours: () => "", hint: () => "" }),
}));
const api = vi.hoisted(() => ({ connections: vi.fn(), login: vi.fn(), saveLogin: vi.fn(), cancelLogin: vi.fn(), startConnect: vi.fn(), connectMetaSystemToken: vi.fn() }));
vi.mock("@/components/settings/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/settings/api")>()), settingsApi: api }));

const { ApiError } = await import("@/components/settings/api");
const { ConnectionsTab } = await import("@/components/settings/connections-tab");
const { byCompany, savedText } = await import("@/components/settings/choose-accounts-dialog");

const at = "2026-12-10T10:00:00.000Z";
const acc = (id: string, name = "Shop", connected = false) => ({ id, name, detail: "EUR", group: null as string | null, note: id === "act_3" ? "Payment due in Meta" : null, selected: connected, connection: connected ? { updatedAt: at, scheduled: 0 } : null });
const base = { status: "ACTIVE", lastError: null, tokenExpiresAt: null, connectedAt: at, updatedAt: at };
const open = (path = "/connections?connectLogin=s1&provider=META_ADS", canManage = true) => {
  window.history.replaceState(null, "", path);
  return render(createElement(ConnectionsTab, { workspaceId: "w1", brandId: "b1", canManage, notice: null, showAds: true }));
};
const box = (id: string) => screen.getByRole("checkbox", { name: new RegExp(`${id} `) }) as HTMLInputElement;
const button = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
  window.sessionStorage.clear();
  for (const f of [...Object.values(api), nav.replace]) f.mockReset();
  api.connections.mockResolvedValue({ providers: [{ provider: "META_ADS", label: "Meta Ads", configured: true, kind: "oauth" }], connections: [{ id: "c1", provider: "META_ADS", displayName: "Shop", accountId: "act_1", ...base }] });
  api.login.mockResolvedValue({ max: 50, others: [], accounts: [acc("act_1", "Shop", true), acc("act_2", "Shop", true), acc("act_3")] });
  api.cancelLogin.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("choosing LinkedIn Pages", () => {
  it("lists the company Pages to tick, and says what was connected", async () => {
    api.connections.mockResolvedValue({ providers: [{ provider: "LINKEDIN", label: "LinkedIn", configured: true, kind: "oauth" }], connections: [] });
    api.login.mockResolvedValue({ max: 50, others: [], accounts: [{ ...acc("123", "Oak"), detail: "oak" }, { ...acc("456", "Oak Outlet"), detail: "oak-outlet" }] });
    api.saveLogin.mockResolvedValue({ connected: 1, kept: 0, disconnected: 0, cancelledPosts: 0 });
    open("/connections?connectLogin=s1&provider=LINKEDIN");
    expect(await screen.findByRole("dialog", { name: "Choose your LinkedIn Pages" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("checkbox", { name: /^Oak\s*123/ }));
    fireEvent.click(button("Save"));
    expect(await screen.findByText("Connected 1 LinkedIn Page.")).toBeTruthy();
    expect(savedText("LINKEDIN", { connected: 0, kept: 0, disconnected: 1, cancelledPosts: 2 })).toMatch(/schedule them again from the calendar, or post them by hand\.$/);
    expect(savedText("META", { connected: 0, kept: 0, disconnected: 1, cancelledPosts: 2 })).toMatch(/from the calendar\.$/);
  });
});

describe("choosing ad accounts", () => {
  it("shows name, id and currency, the connected ones ticked", async () => {
    open();
    await screen.findByText("act_3 · EUR");
    expect([box("act_1"), box("act_2"), box("act_3")].map((b) => b.checked)).toEqual([true, true, false]);
    expect(screen.getByText("2 of 3 ticked.")).toBeTruthy();
    expect(screen.getAllByText("Payment due in Meta")).toHaveLength(1);
    expect(screen.queryByText(/will be disconnected/)).toBeNull();
    expect(api.login).toHaveBeenCalledWith("w1", "b1", "s1");
  });

  it("names what will be disconnected before saving, then saves and says what it did", async () => {
    api.saveLogin.mockResolvedValue({ connected: 2, kept: 0, disconnected: 1, cancelledPosts: 0 });
    open();
    await screen.findByText("act_3 · EUR");
    fireEvent.click(box("act_2"));
    fireEvent.click(box("act_3"));
    expect(screen.getByText("1 connected account will be disconnected when you save")).toBeTruthy();
    expect(screen.getByText("Shop (act_2 · EUR)")).toBeTruthy();
    fireEvent.click(button("Save"));
    expect(await screen.findByText("Connected 2 Meta Ads accounts. Disconnected 1 Meta Ads account.")).toBeTruthy();
    expect(api.saveLogin).toHaveBeenCalledWith("w1", "b1", { state: "s1", accountIds: ["act_1", "act_3"], disconnect: [{ id: "act_2", updatedAt: at }] });
    expect(window.location.search).toBe("");
    expect(api.connections).toHaveBeenCalledTimes(2);
    expect(api.cancelLogin).not.toHaveBeenCalled();
  });

  it("nothing ticked, or more than the limit: Save is off and says why", async () => {
    api.login.mockResolvedValue({ max: 2, others: [], accounts: [acc("act_1"), acc("act_2"), acc("act_4")] });
    open();
    await screen.findByText("act_1 · EUR");
    expect(button("Save").disabled).toBe(true);
    expect(screen.getByText(/Tick at least one to save/)).toBeTruthy();
    fireEvent.click(box("act_1"));
    expect(button("Save").disabled).toBe(false);
    fireEvent.click(box("act_2"));
    fireEvent.click(box("act_4"));
    expect(button("Save").disabled).toBe(true);
    expect(screen.getByText(/At most 2 can be connected/)).toBeTruthy();
  });

  it("Cancel and Escape cancel the login and save nothing", async () => {
    for (const close of [() => fireEvent.click(button("Cancel")), () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })]) {
      open();
      await screen.findByText("act_3 · EUR");
      close();
      await waitFor(() => expect(window.location.search).toBe(""));
      expect(api.cancelLogin).toHaveBeenCalledWith("w1", "b1", "s1");
      expect(api.saveLogin).not.toHaveBeenCalled();
      cleanup();
      api.cancelLogin.mockClear();
    }
  });

  it("an expired login offers to connect again", async () => {
    api.login.mockRejectedValue(new ApiError(410, "expired"));
    api.startConnect.mockRejectedValue(new ApiError(409, "Meta Ads isn't set up yet"));
    open();
    await screen.findByText(/It expired or was already used/);
    fireEvent.click(button("Connect again"));
    await screen.findByText("Meta Ads isn't set up yet");
    expect(api.startConnect).toHaveBeenCalledWith("w1", "b1", "META_ADS");
    expect(api.cancelLogin).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it("a failed read can be tried again", async () => {
    api.login.mockRejectedValueOnce(new ApiError(0, "You're offline."));
    open();
    await screen.findByText("You're offline.");
    fireEvent.click(button("Try again"));
    await screen.findByText("act_3 · EUR");
  });

  it("a save that fails keeps the list and the ticks", async () => {
    api.saveLogin.mockRejectedValueOnce(new ApiError(500, "Internal Server Error"));
    open();
    await screen.findByText("act_3 · EUR");
    fireEvent.click(box("act_3"));
    fireEvent.click(button("Save"));
    await screen.findByText("Couldn't save your choice. Try again.");
    expect(box("act_3").checked).toBe(true);
    expect(button("Save").disabled).toBe(false);
  });

  it("connections changed meanwhile: reads the list again and ticks the connected ones back", async () => {
    api.saveLogin.mockRejectedValueOnce(new ApiError(409, "Your connected accounts changed."));
    open();
    await screen.findByText("act_3 · EUR");
    fireEvent.click(box("act_2"));
    fireEvent.click(box("act_3"));
    fireEvent.click(button("Save"));
    await screen.findByText("Your connected accounts changed.");
    await waitFor(() => expect(api.login).toHaveBeenCalledTimes(2));
    expect([box("act_1"), box("act_2"), box("act_3")].map((b) => b.checked)).toEqual([true, true, true]);
  });

  it("an expired login found on Save offers to connect again", async () => {
    api.saveLogin.mockRejectedValueOnce(new ApiError(410, "expired"));
    open();
    await screen.findByText("act_3 · EUR");
    fireEvent.click(button("Save"));
    await screen.findByText(/It expired or was already used/);
  });
});

describe("the account Analytics shows", () => {
  const marked = () => screen.queryByRole("combobox", { name: "Show in Analytics" }) as HTMLSelectElement | null;
  const three = (analytics: string | null | undefined) => api.login.mockResolvedValue({ max: 50, others: [], analytics, accounts: [acc("act_1", "Shop", true), acc("act_2", "Shop", true), acc("act_3")] });
  const sent = () => api.saveLogin.mock.calls[0][2].analytics;

  it("opens on the one it shows now; another one can be marked", async () => {
    three("act_2");
    api.saveLogin.mockResolvedValue({ connected: 2, kept: 0, disconnected: 0, cancelledPosts: 0, analytics: true });
    open();
    await screen.findByText("act_3 · EUR");
    expect(marked()!.value).toBe("act_2");
    expect([...marked()!.options].map((o) => o.value)).toEqual(["act_1", "act_2"]); // only ticked ones
    fireEvent.change(marked()!, { target: { value: "act_1" } });
    fireEvent.click(button("Save"));
    await screen.findByText("Connected 2 Meta Ads accounts.");
    expect(sent()).toBe("act_1");
  });

  it("several ticked and none shown yet, or the marked one unticked: Save waits for the choice", async () => {
    three(null);
    open();
    await screen.findByText("act_3 · EUR");
    expect(button("Save").disabled).toBe(true);
    expect(screen.getByText(/Choose the account Analytics shows\./)).toBeTruthy();
    fireEvent.change(marked()!, { target: { value: "act_2" } });
    expect(button("Save").disabled).toBe(false);
    fireEvent.click(box("act_3"));
    fireEvent.click(box("act_2"));
    expect(button("Save").disabled).toBe(true);
  });

  it("one ticked: it is that one, without asking", async () => {
    three(null);
    api.saveLogin.mockResolvedValue({ connected: 1, kept: 0, disconnected: 1, cancelledPosts: 0, analytics: false });
    open();
    await screen.findByText("act_3 · EUR");
    fireEvent.click(box("act_2"));
    expect(marked()).toBeNull();
    expect(screen.getByText("Analytics will show Shop.")).toBeTruthy();
    fireEvent.click(button("Save"));
    // The connections were saved and this part failed: said as a problem, with what to press.
    const said = await screen.findByText("Connected 1 Meta Ads account. Disconnected 1 Meta Ads account. Analytics couldn't be set to show the chosen account. Press Change ad account below to choose it.");
    expect(said.closest('[role="alert"]')).toBeTruthy();
    expect(sent()).toBe("act_1");
  });

  it("one this login can't see is kept unless another is picked: nothing is sent, also with one ticked", async () => {
    const answer = { connected: 1, kept: 0, disconnected: 0, cancelledPosts: 0 };
    api.login.mockResolvedValue({ max: 50, others: ["Old shop"], analytics: "act_9", keep: { id: "act_9", name: "Old shop" }, accounts: [acc("act_1"), acc("act_2")] });
    api.saveLogin.mockResolvedValue(answer);
    open();
    await screen.findByText("act_1 · EUR");
    expect(marked()).toBeNull();
    fireEvent.click(box("act_1"));
    expect([...marked()!.options].map((o) => o.textContent)).toEqual(["Keep Old shop (act_9)", "Shop (act_1 · EUR)"]);
    expect(marked()!.value).toBe("");
    expect(screen.queryByText(/Analytics will show/)).toBeNull();
    fireEvent.click(button("Save"));
    await screen.findByText("Connected 1 Meta Ads account.");
    expect(Object.keys(api.saveLogin.mock.calls[0][2])).not.toContain("analytics");
    cleanup();
    api.saveLogin.mockClear();
    open();
    await screen.findByText("act_1 · EUR");
    fireEvent.click(box("act_1"));
    fireEvent.click(box("act_2"));
    expect(button("Save").disabled).toBe(false);
    fireEvent.change(marked()!, { target: { value: "act_2" } });
    fireEvent.click(button("Save"));
    await waitFor(() => expect(sent()).toBe("act_2"));
  });

  it("an older server, or another provider, isn't asked or sent it", async () => {
    three(undefined);
    api.saveLogin.mockResolvedValue({ connected: 2, kept: 0, disconnected: 0, cancelledPosts: 0 });
    open();
    await screen.findByText("act_3 · EUR");
    expect(marked()).toBeNull();
    fireEvent.click(button("Save"));
    await screen.findByText("Connected 2 Meta Ads accounts.");
    expect(Object.keys(api.saveLogin.mock.calls[0][2])).not.toContain("analytics");
  });
});

describe("where it opens", () => {
  it("goes back to /connections first when Connect started there, with the login", async () => {
    window.sessionStorage.setItem("connect-return", "/connections");
    open("/settings?tab=connections&connectLogin=s1&provider=META_ADS");
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/connections?connectLogin=s1&provider=META_ADS"));
    expect(api.login).not.toHaveBeenCalled();
  });

  it("stays on Settings when it started there, and keeps the login in the URL for a refresh", async () => {
    window.sessionStorage.setItem("connect-return", "/settings");
    open("/settings?tab=connections&connectLogin=s1&provider=META_ADS");
    await screen.findByText("act_3 · EUR");
    expect(nav.replace).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?tab=connections&connectLogin=s1&provider=META_ADS");
  });

  it("not for someone who can't manage connections", async () => {
    open(undefined, false);
    await screen.findByText("act_1");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.login).not.toHaveBeenCalled();
  });
});

it("the Connections list and its disconnect question show the ad account's id", async () => {
  open("/connections");
  expect(await screen.findByText("act_1")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Disconnect Shop (act_1)" }));
  expect(screen.getByText("Disconnect Shop (act_1)?")).toBeTruthy();
});

it("says what a save did", () => {
  const none = { connected: 0, kept: 0, disconnected: 0, cancelledPosts: 0 };
  expect(savedText("META_ADS", { ...none, kept: 1 })).toBe("1 Meta Ads account kept the system user token.");
  expect(savedText("META", { connected: 1, kept: 0, disconnected: 2, cancelledPosts: 3 })).toBe("Connected 1 Facebook Page. Disconnected 2 Facebook Pages. 3 scheduled posts were cancelled; schedule them again from the calendar.");
  expect(savedText("YOUTUBE", { ...none, connected: 1, cancelledPosts: 1 })).toBe("Connected 1 YouTube channel. 1 scheduled post was cancelled; schedule it again from the calendar.");
});

describe("by company", () => {
  const list = [{ ...acc("act_1", "One", true), group: "Zeta" }, acc("act_2", "Two"), { ...acc("act_4", "Four"), group: "Alpha" }, { ...acc("act_5", "Five"), group: "Zeta" }];

  it("A to Z, the ones without a company last; no headings when Meta names none", () => {
    expect(byCompany(list).map((g) => [g.company, g.accounts.map((a) => a.id)])).toEqual([["Alpha", ["act_4"]], ["Zeta", ["act_1", "act_5"]], ["No company shown by Meta", ["act_2"]]]);
    expect(byCompany([acc("act_1"), acc("act_2")]).map((g) => g.company)).toEqual([null]);
  });

  it("the heading ticks and unticks all its accounts, and is half ticked in between", async () => {
    api.login.mockResolvedValue({ max: 50, others: [], accounts: list });
    open();
    const zeta = await screen.findByRole("checkbox", { name: "Zeta: all accounts" }) as HTMLInputElement;
    expect([zeta.checked, zeta.indeterminate]).toEqual([false, true]);
    fireEvent.click(zeta);
    expect([box("act_1").checked, box("act_5").checked, box("act_4").checked, zeta.checked, zeta.indeterminate]).toEqual([true, true, false, true, false]);
    fireEvent.click(zeta);
    expect([box("act_1").checked, box("act_5").checked]).toEqual([false, false]);
    expect(screen.getByText("1 connected account will be disconnected when you save")).toBeTruthy();
  });
});

describe("the other logins", () => {
  it("Facebook Pages: says how many scheduled posts a disconnect cancels, before saving", async () => {
    api.login.mockResolvedValue({ max: 50, others: [], accounts: [
      { ...acc("p1", "Shop", true), detail: null }, { ...acc("p2", "Old shop", true), detail: null, connection: { updatedAt: at, scheduled: 2 } },
    ] });
    open("/connections?connectLogin=s1&provider=META");
    expect(screen.getByRole("dialog", { name: "Choose your Facebook Pages" })).toBeTruthy();
    await screen.findByText("p2");
    expect(screen.queryByText(/scheduled post/)).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /Old shop/ }));
    expect(screen.getByText("2 scheduled posts will be cancelled. They stay approved, ready to schedule again.")).toBeTruthy();
  });

  it("Google Business: one location, its address shown; picking another disconnects the connected one", async () => {
    const a = { ...acc("accounts/1/locations/1", "Shop", true), detail: "1 rue A, 75001 Paris" };
    const b = { ...acc("accounts/1/locations/2", "Shop"), detail: "2 rue B, 69001 Lyon" };
    api.login.mockResolvedValue({ max: 1, others: ["Far shop"], accounts: [a, b] });
    api.saveLogin.mockResolvedValue({ connected: 1, kept: 0, disconnected: 1, cancelledPosts: 0 });
    open("/connections?connectLogin=s1&provider=GOOGLE_BUSINESS");
    const lyon = await screen.findByRole("radio", { name: /Lyon/ }) as HTMLInputElement;
    expect((screen.getByRole("radio", { name: /Paris/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/Far shop stays connected/)).toBeTruthy();
    fireEvent.click(lyon);
    expect((screen.getByRole("radio", { name: /Paris/ }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText("1 connected location will be disconnected when you save")).toBeTruthy();
    fireEvent.click(button("Save"));
    await screen.findByText("Connected 1 Google Business location. Disconnected 1 Google Business location.");
    expect(api.saveLogin).toHaveBeenCalledWith("w1", "b1", { state: "s1", accountIds: [b.id], disconnect: [{ id: a.id, updatedAt: at }] });
  });

  it("focus goes to the first group's heading when it closes, also right after a tick", async () => {
    open();
    await screen.findByText("act_3 · EUR");
    box("act_2").focus();
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(document.activeElement?.id).toBe("connections-group-0"));
  });

  it("nothing opens for a provider without a list", async () => {
    open("/connections?connectLogin=s1&provider=PINTEREST");
    await screen.findByText("act_1");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("after a Google Ads or Google login", () => {
  const google = (provider: string, label: string) => {
    api.connections.mockResolvedValue({ providers: [{ provider, label, configured: true, kind: "oauth" }], connections: [{ id: "g1", provider, displayName: "ads@shop.test", ...base }] });
    window.history.replaceState(null, "", `/connections?connected=x&pick=${provider}`);
    return (over: object = {}) => render(createElement(ConnectionsTab, { workspaceId: "w1", brandId: "b1", canManage: true, notice: { kind: "ok", text: `Connected ${label}.`, names: [label] }, showAds: true, showSearch: true, ...over }));
  };

  it("opens the Google Ads picker once, with the new login to pick", async () => {
    google("GOOGLE_ADS", "Google Ads")();
    const dialog = await screen.findByRole("dialog", { name: "Choose your Google Ads account" });
    await within(dialog).findByRole("option", { name: "ads@shop.test" }, { timeout: 5000 });
    expect(window.location.search).toBe("");
    expect(screen.queryByText(/did not show up/)).toBeNull();
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(/Connected Google Ads\./)).toBeTruthy();
  });

  it("with two Google logins, lists the new one's sites, not the older one's", async () => {
    const mount = google("GOOGLE", "Google");
    const connections = [{ id: "old", provider: "GOOGLE", displayName: "old@shop.test", ...base, updatedAt: "2026-12-01T10:00:00.000Z" }, { id: "new", provider: "GOOGLE", displayName: "ads@shop.test", ...base }];
    api.connections.mockResolvedValue({ providers: [], connections });
    const fetched = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes("/google/sites") ? { sites: [{ siteUrl: "https://shop.test/" }], chosen: null } : { properties: [], chosen: null, chosenName: null }), { headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetched);
    mount();
    await screen.findByRole("option", { name: "https://shop.test/" }, { timeout: 5000 });
    vi.unstubAllGlobals();
    expect(fetched.mock.calls.map(([url]) => String(url)).filter((u) => u.includes("/google/sites"))).toEqual([expect.stringContaining("connectionId=new")]);
  });

  it("not when Analytics doesn't show those views", async () => {
    google("GOOGLE", "Google")({ showSearch: false });
    await screen.findByText(/Connected Google\./);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("choosing again, in Connections", () => {
  const rows = (provider: string, over: object = {}) => ({ providers: [{ provider, label: provider === "GOOGLE" ? "Google" : "Meta Ads", configured: true, kind: "oauth" }], connections: [{ id: "g1", provider, displayName: "Shop", ...base, ...over }] });
  const show = (path: string, over: object = {}) => {
    window.history.replaceState(null, "", path);
    return render(createElement(ConnectionsTab, { workspaceId: "w1", brandId: "b1", canManage: true, notice: null, showAds: true, showSearch: true, ...over }));
  };
  /** Google's two lists and the two saves; `fail` answers 502 to paths that include one of them. */
  const google = (fail: string[] = [], chosen: { website?: string; name?: string; site?: string } = {}, gate?: Promise<void>) => {
    const calls: { path: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        calls.push({ path: String(url).split("/brands/b1/")[1], body: JSON.parse(String(init.body)) });
        await gate;
      }
      if (fail.some((f) => `${init?.method ?? "GET"} ${url}`.includes(f))) return new Response(JSON.stringify({ detail: "Google didn't answer." }), { status: 502, headers: { "content-type": "application/problem+json" } });
      const body = url.includes("/properties") ? { properties: [{ id: "properties/1", name: "Shop", account: "Acme" }, { id: "properties/2", name: "Other", account: "Other Co" }], chosen: chosen.website ?? null, chosenName: chosen.name ?? null }
        : url.includes("/google/sites") ? { sites: [{ siteUrl: "https://shop.test/" }, { siteUrl: "https://other.test/" }], chosen: chosen.site ?? null } : {};
      return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    }));
    return calls;
  };
  const select = (name: RegExp) => screen.findByRole("combobox", { name }) as Promise<HTMLSelectElement>;
  afterEach(() => vi.unstubAllGlobals());

  it("Google: both lists in one step, nothing suggested, each saved only when picked", async () => {
    api.connections.mockResolvedValue(rows("GOOGLE"));
    const calls = google();
    show("/connections?pick=GOOGLE");
    const website = await select(/Website/);
    const site = await select(/Search site/);
    expect([website.value, site.value, window.location.search]).toEqual(["", "", ""]);
    expect(button("Save").disabled).toBe(true);
    fireEvent.change(website, { target: { value: "properties/1" } });
    fireEvent.click(button("Save"));
    await screen.findByText("Website chosen.");
    expect(calls).toEqual([{ path: "google/analytics", body: { connectionId: "g1", propertyId: "properties/1" } }]);
  });

  it("Google: one save fails: says which, and Save then sends only that one", async () => {
    api.connections.mockResolvedValue(rows("GOOGLE"));
    const calls = google(["PUT /api/v1/workspaces/w1/brands/b1/data-sources"]);
    show("/connections?pick=GOOGLE");
    fireEvent.change(await select(/Website/), { target: { value: "properties/1" } });
    fireEvent.change(await select(/Search site/), { target: { value: "https://shop.test/" } });
    fireEvent.click(button("Save"));
    fireEvent.click(button("Saving…")); // a second press while it saves does nothing
    await screen.findByText("Website chosen. The search site wasn't saved. Google didn't answer.");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(calls.map((c) => c.path)).toEqual(["google/analytics", "data-sources/search-console", "data-sources/search-console"]));
    await waitFor(() => expect(button("Cancel").disabled).toBe(false));
    fireEvent.click(button("Cancel"));
    expect(await screen.findByText("Website chosen.")).toBeTruthy(); // what was saved is still said
  });

  it("Google: a website this login doesn't list is named as it is, and any listed one can be picked", async () => {
    api.connections.mockResolvedValue(rows("GOOGLE"));
    const calls = google([], { website: "properties/9", name: "Old site" });
    show("/connections?pick=GOOGLE");
    const website = await select(/Website/);
    expect([website.value, website.selectedOptions[0].textContent]).toEqual(["properties/9", "Old site (not in this login's list)"]);
    fireEvent.change(website, { target: { value: "properties/1" } });
    fireEvent.click(button("Save"));
    await screen.findByText("Website chosen.");
    expect(calls).toHaveLength(1);
  });

  it("Google: both are saved side by side, and the dialog can't be closed meanwhile", async () => {
    api.connections.mockResolvedValue(rows("GOOGLE"));
    let answer!: () => void;
    const calls = google([], {}, new Promise<void>((r) => (answer = r)));
    show("/connections?pick=GOOGLE");
    fireEvent.change(await select(/Website/), { target: { value: "properties/1" } });
    fireEvent.change(await select(/Search site/), { target: { value: "https://shop.test/" } });
    fireEvent.click(button("Save"));
    await waitFor(() => expect(calls).toHaveLength(2)); // neither has answered yet
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    answer();
    await screen.findByText("Website chosen. Search site chosen; its numbers arrive after the first sync.");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Google: a half-saved choice changed and saved again is said once", async () => {
    api.connections.mockResolvedValue(rows("GOOGLE"));
    const fail = ["data-sources"];
    google(fail);
    show("/connections?pick=GOOGLE");
    fireEvent.change(await select(/Website/), { target: { value: "properties/1" } });
    fireEvent.change(await select(/Search site/), { target: { value: "https://shop.test/" } });
    fireEvent.click(button("Save"));
    await screen.findByText(/The search site wasn't saved/);
    fail.length = 0;
    fireEvent.change(await select(/Website/), { target: { value: "properties/2" } });
    fireEvent.click(button("Save"));
    expect(await screen.findByText("Website chosen. Search site chosen; its numbers arrive after the first sync.")).toBeTruthy();
  });

  it("Google: a list that can't be read leaves the other usable", async () => {
    api.connections.mockResolvedValue(rows("GOOGLE"));
    google(["/google/analytics/properties"]);
    show("/connections?pick=GOOGLE");
    await screen.findByText("Google didn't answer.");
    fireEvent.change(await select(/Search site/), { target: { value: "https://shop.test/" } });
    expect(button("Save").disabled).toBe(false);
  });

  it("the Change button opens it on what is chosen, and takes the focus back", async () => {
    api.connections.mockResolvedValue(rows("GOOGLE"));
    google([], { website: "properties/2", site: "https://gone.test/" });
    show("/connections");
    const change = await screen.findByRole("button", { name: "Change website" });
    change.focus();
    fireEvent.click(change);
    expect((await select(/Website/)).value).toBe("properties/2");
    expect((await select(/Search site/)).selectedOptions[0].textContent).toBe("https://gone.test/ (not in this login's list)");
    expect(button("Save").disabled).toBe(true);
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Change website"));
  });

  it("Meta Ads: opens on the account Analytics shows, which the list marks", async () => {
    const two = rows("META_ADS", { accountId: "act_1", inAnalytics: true });
    api.connections.mockResolvedValue({ ...two, connections: [...two.connections, { id: "g2", provider: "META_ADS", displayName: "Shop", accountId: "act_2", ...base }] });
    show("/connections?pick=META_ADS");
    const pick = await select(/Ad account/);
    expect([pick.value, pick.selectedOptions[0].textContent, button("Use this account").disabled]).toEqual(["g1", "Shop (act_1)", false]); // again: for a currency changed at Meta
    expect(screen.getAllByText("Shown in Analytics")).toHaveLength(1);
    expect(screen.getAllByText("Change ad account")).toHaveLength(1); // one per provider, not one per account
  });

  it.each([[true, 0], [false, 1]])("after a system user token, asks which account only when Analytics shows none (shows one: %s)", async (inAnalytics, dialogs) => {
    const list = rows("META_ADS", { accountId: "act_1", ...(inAnalytics && { inAnalytics: true }) });
    api.connections.mockResolvedValue(list);
    api.connectMetaSystemToken.mockResolvedValue({ connections: [{ displayName: "Shop" }] });
    show("/connections");
    fireEvent.click(await screen.findByRole("button", { name: "Use a system user token" }));
    fireEvent.change(screen.getByLabelText("System user token"), { target: { value: "EAAB0123456789012345678901234567890123456789" } });
    fireEvent.click(button("Use this token"));
    await screen.findByText(/with the system user token/);
    expect(screen.queryAllByRole("dialog", { name: "Choose your Meta ad account" })).toHaveLength(dialogs);
  });

  it("a login that expired: says to reconnect it, not to connect one", async () => {
    api.connections.mockResolvedValue(rows("GOOGLE", { status: "ERROR" }));
    show("/connections?pick=GOOGLE");
    await screen.findByText("Reconnect Google first. Then you choose what Analytics shows.");
  });

  it("nothing connected yet: says to connect first; without the right to manage, nothing is offered", async () => {
    api.connections.mockResolvedValue({ ...rows("GOOGLE"), connections: [] });
    show("/connections?pick=GOOGLE");
    await screen.findByText("Connect Google first. Then you choose what Analytics shows.");
    cleanup();
    api.connections.mockResolvedValue(rows("GOOGLE"));
    show("/connections?pick=GOOGLE", { canManage: false });
    await screen.findByText("Shop");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Change website" })).toBeNull();
  });
});
