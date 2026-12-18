// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Connections list: groups, each provider's row with its accounts beneath, and on an account row when the
 * connection last changed (A25) and, for the Shopify store products are read from, how the last product sync went.
 */
const nav = vi.hoisted(() => ({ query: "tab=connections" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/shell/brand-zone", () => ({
  useBrandTimes: () => ({ zones: { brand: "UTC", viewer: "UTC" }, fmt: () => "", yours: () => "", hint: () => "" }),
}));
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const base = { status: "ACTIVE", lastError: null, tokenExpiresAt: null, connectedAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-03T09:00:00Z" };
const PROVIDERS = [
  { provider: "META", label: "Facebook Pages", configured: true, kind: "oauth" },
  { provider: "INSTAGRAM", label: "Instagram", configured: true, kind: "oauth" },
  { provider: "THREADS", label: "Threads", configured: false, kind: "oauth" },
  { provider: "GOOGLE", label: "Google", configured: false, kind: "oauth" },
  { provider: "GOOGLE_BUSINESS", label: "Google Business Profile", configured: false, kind: "oauth" },
  { provider: "YOUTUBE", label: "YouTube", configured: false, kind: "oauth" },
  { provider: "META_ADS", label: "Meta Ads", configured: true, kind: "oauth" },
  { provider: "SHOPIFY", label: "Shopify", configured: true, kind: "token", askCart: null, mcp: false },
];
const api = vi.hoisted(() => ({ shopify: {} as Record<string, unknown>, extra: [] as object[], connections: vi.fn<() => Promise<unknown>>(), startConnect: vi.fn(), disconnect: vi.fn() }));
vi.mock("@/components/settings/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/settings/api")>();
  return { ...real, settingsApi: { connections: () => api.connections(), startConnect: api.startConnect, disconnect: api.disconnect } };
});
const answer = () => ({
  providers: PROVIDERS,
  connections: [
    { id: "c1", provider: "INSTAGRAM", displayName: "@shop", ...base },
    { id: "c2", provider: "SHOPIFY", displayName: "shop.myshopify.com", ...base, ...api.shopify },
    ...api.extra,
  ],
});

const { ApiError } = await import("@/components/settings/api");
const { ConnectionsTab, groupOf, groupProviders } = await import("@/components/settings/connections-tab");
const tab = (canManage = true, showAds = false, showSearch = false) => createElement(ConnectionsTab, { workspaceId: "w1", brandId: "b1", canManage, notice: null, showAds, showSearch });

beforeEach(() => {
  api.shopify = {};
  api.extra = [];
  api.connections = vi.fn(async () => answer());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Connections account row", () => {
  it("a notice's link goes to its provider's row once, and leaves the address", async () => {
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    nav.query = "problem=INSTAGRAM";
    window.history.replaceState(null, "", "/connections?problem=INSTAGRAM");
    render(tab());
    await waitFor(() => expect(document.activeElement?.id).toBe("connection-INSTAGRAM"));
    expect(scroll).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(api.connections).toHaveBeenCalledTimes(2)); // the list may be older than the notice
    expect(window.location.search).toBe("");
    nav.query = "tab=connections";
  });

  it("shows Last updated on every account and Shopify's last product sync", async () => {
    api.shopify = { lastSyncState: "ok", lastSyncAt: hoursAgo(2) };
    render(tab());
    expect(await screen.findAllByText(/^Last updated /)).toHaveLength(2);
    expect(screen.getByText("Products synced 2 h ago")).toBeTruthy();
  });

  it.each([
    ["incomplete", "Product sync incomplete 2 h ago"],
    ["failed", "Last product sync failed 2 h ago"],
  ])("a sync that ended %s says so", async (lastSyncState, line) => {
    api.shopify = { lastSyncState, lastSyncAt: hoursAgo(2) };
    render(tab());
    expect(await screen.findByText(line)).toBeTruthy();
  });

  it("a running sync says so instead of the last one", async () => {
    api.shopify = { lastSyncState: "failed", lastSyncAt: hoursAgo(2), syncRunning: true };
    render(tab());
    expect(await screen.findByText("Product sync running")).toBeTruthy();
    expect(screen.queryByText(/sync failed/)).toBeNull();
  });

  it("no sync line for a state this build doesn't know, or the old yes/no", async () => {
    api.shopify = { lastSyncState: "paused", lastSyncAt: hoursAgo(2), lastSyncOk: false };
    render(tab());
    await screen.findAllByText(/^Last updated /);
    expect(screen.queryByText(/Products synced|sync incomplete|sync failed|sync running/)).toBeNull();
  });

  it("no Last updated line when the server doesn't send the date", async () => {
    api.shopify = { updatedAt: undefined };
    render(tab());
    expect(await screen.findAllByText(/^Last updated /)).toHaveLength(1);
  });

  it("read-only: no actions, and who to ask", async () => {
    render(tab(false));
    expect(await screen.findByText("Ask someone who manages connections to connect or disconnect accounts.")).toBeTruthy();
    await screen.findAllByText(/^Last updated /);
    expect(screen.queryByRole("button", { name: /Disconnect|Connect|Reconnect/ })).toBeNull();
  });

  it("a manager doesn't see the ask line", async () => {
    render(tab());
    await screen.findAllByText(/^Last updated /);
    expect(screen.queryByText(/Ask someone who manages connections/)).toBeNull();
  });
});

describe("Connections: LinkedIn", () => {
  const offered = (configured = true) => void (api.connections = vi.fn(async () => ({ ...answer(), providers: [...PROVIDERS, { provider: "LINKEDIN", label: "LinkedIn", configured, kind: "oauth" }] })));
  it("is always a Social row: it says when connecting isn't available yet, with no Connect, and what it does once it is", async () => {
    offered(false);
    for (const canManage of [true, false]) {
      render(tab(canManage));
      expect(await screen.findByText("Connecting isn't available yet. You can still write and approve LinkedIn posts, and post them by hand.")).toBeTruthy();
      expect(screen.getByText("Not available yet")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Connect LinkedIn" })).toBeNull();
      expect(screen.getAllByText(/^Not set up on this server: /).map((l) => l.textContent).join()).not.toContain("LinkedIn");
      cleanup();
    }
    expect(groupOf("LINKEDIN")).toBe("Social");
    offered();
    render(tab());
    expect(await screen.findByRole("button", { name: "Connect LinkedIn" })).toBeTruthy();
    expect(screen.getByText(/^Publish approved posts to your LinkedIn company Pages\./)).toBeTruthy();
  });

  it.each([["LINKEDIN", "2 scheduled posts were cancelled; schedule them again from the calendar, or post them by hand."], ["META", "2 scheduled posts were cancelled; schedule them again from the calendar."]])("disconnecting %s with posts scheduled says what to do with them", async (provider, says) => {
    api.extra = [{ id: "c3", provider, displayName: "Oak Page", ...base }];
    offered();
    api.disconnect.mockResolvedValueOnce({ cancelled: 2 });
    render(tab());
    fireEvent.click(await screen.findByRole("button", { name: /^Disconnect.*Oak Page/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Disconnect" }));
    expect((await screen.findByText(/^Disconnected Oak Page/)).textContent!.endsWith(says)).toBe(true);
  });

  it("while it can't be connected, a Page that is there keeps its row and Disconnect, without Reconnect", async () => {
    api.extra = [{ id: "c3", provider: "LINKEDIN", displayName: "Oak Page", ...base, status: "ERROR", lastError: "Stored words." }];
    offered(false);
    render(tab());
    expect(await screen.findByRole("button", { name: "Disconnect Oak Page" })).toBeTruthy();
    expect(screen.getByText("This account's access stopped working.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Reconnect.*(Oak Page|LinkedIn)/ })).toBeNull();
    expect(screen.getByText(/^Connecting isn't available right now\. Connected Pages keep working/)).toBeTruthy();
    expect(screen.queryByText(/post them by hand/)).toBeNull();
  });

  it("isn't counted among the providers that need app keys", async () => {
    api.connections = vi.fn(async () => ({ ...answer(), providers: [{ provider: "LINKEDIN", label: "LinkedIn", configured: false, kind: "oauth" as const }], connections: [] }));
    render(tab());
    await screen.findByText("Not available yet");
    expect(screen.queryByText(/need app keys on the server/)).toBeNull();
  });

  it("says when a Page's access ends, with Reconnect", async () => {
    api.extra = [{ id: "c3", provider: "LINKEDIN", displayName: "Oak Page", ...base, problem: { cause: "access-ending", until: "2026-12-20T09:00:00Z" } }];
    offered();
    render(tab());
    expect(await screen.findByText(/^This account's access ends /)).toBeTruthy();
    expect(screen.getByRole("button", { name: "How to fix it: Oak Page" })).toBeTruthy();
  });
});

describe("Connections: why an account doesn't work", () => {
  const broken = { status: "ERROR", lastError: "Stored words.", problem: { cause: "shopify-token-refused" } };

  it("says the cause, with the steps and Reconnect in the window; closing what it opens gives the focus back", async () => {
    api.shopify = broken;
    render(tab());
    expect((await screen.findByText(/^Shopify no longer accepts this access token/)).textContent).not.toContain("Posts to it");
    expect(screen.queryByText(/Stored words/)).toBeNull();
    const trigger = screen.getByRole("button", { name: "How to fix it: shop.myshopify.com" });
    fireEvent.click(trigger);
    const w = within(await screen.findByRole("dialog", { name: "How to fix it" }));
    expect(w.getByText("shop.myshopify.com")).toBeTruthy();
    expect(w.getByRole("link", { name: /Open Shopify admin/ })).toBeTruthy();
    fireEvent.click(w.getByRole("button", { name: "Reconnect" }));
    // One dialog takes over from the other: the focus stays in it, and the page works again once it closes.
    const shopify = await screen.findByRole("dialog", { name: "Connect Shopify" });
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(shopify.contains(document.activeElement)).toBe(true);
    fireEvent.click(within(shopify).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body.style.pointerEvents).toBe("");
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("Reconnect in the window waits while a connect is under way", async () => {
    api.startConnect.mockReturnValueOnce(new Promise(() => {}));
    api.shopify = broken;
    render(tab());
    fireEvent.click(await screen.findByRole("button", { name: "Connect Facebook Pages" }));
    fireEvent.click(screen.getByRole("button", { name: "How to fix it: shop.myshopify.com" }));
    expect(within(await screen.findByRole("dialog")).getByRole("button", { name: "Reconnect" })).toHaveProperty("disabled", true);
  });

  it("a social account also says its posts fail", async () => {
    api.extra = [{ id: "c3", provider: "META", displayName: "Page", ...base, status: "ERROR", problem: { cause: "meta-page-role-lost" } }];
    render(tab());
    expect(await screen.findByText(/no longer has a role on it\. Posts to it fail until it.s reconnected\.$/)).toBeTruthy();
  });

  it("a working account whose access ends soon says when, in the brand's time", async () => {
    api.extra = [{ id: "c3", provider: "META_ADS", displayName: "Ads account", ...base, problem: { cause: "meta-access-ending", until: "2026-12-20T09:00:00Z" } }];
    render(tab(true, true));
    const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date("2026-12-20T09:00:00Z"));
    expect(await screen.findByText(`Meta's access to this ad account ends on ${day}.`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "How to fix it: Ads account" })).toBeTruthy();
  });

  it("the stored words for a cause this version doesn't know", async () => {
    api.shopify = { ...broken, problem: { cause: "new-one" } };
    render(tab());
    expect(await screen.findByText("Stored words.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /How to fix it/ })).toBeNull();
  });

  it("someone who can't manage connections: the sentence and who to ask", async () => {
    api.shopify = broken;
    render(tab(false));
    expect(await screen.findByText(/its token changed\. Ask someone who manages connections\.$/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /How to fix it/ })).toBeNull();
  });
});

describe("Connections: X", () => {
  const offered = (configured = true) => void (api.connections = vi.fn(async () => ({ ...answer(), providers: [...PROVIDERS, { provider: "X", label: "X", configured, kind: "oauth" }] })));
  const account = (over: object = {}) => void (api.extra = [{ id: "x1", provider: "X", displayName: "@oak", ...base, xTier: "None", premium: false, ...over }]);
  const advice = /Just upgraded\? Reconnect X in Connections\./;

  it("off: its row stays, says it isn't available yet, and has nothing to press", async () => {
    offered(false);
    render(tab());
    expect(await screen.findByText("Connecting isn't available yet. You can still write and approve X posts, and post them by hand.")).toBeTruthy();
    expect(screen.getByText("Not available yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /X$/ })).toBeNull();
    expect(groupOf("X")).toBe("Social");
  });

  it("not connected: Connect starts X's sign-in, and a refusal is said", async () => {
    offered();
    api.startConnect.mockRejectedValueOnce(new ApiError(409, "X said no."));
    render(tab());
    fireEvent.click(await screen.findByRole("button", { name: "Connect X" }));
    expect(api.startConnect).toHaveBeenLastCalledWith("w1", "b1", "X");
    expect(await screen.findByText("X said no.")).toBeTruthy();
    expect(screen.queryByText(/No X Premium/)).toBeNull();
  });

  it("connected: the handle, with or without Premium, and the advice only without", async () => {
    offered();
    account();
    render(tab());
    expect(await screen.findByText("@oak")).toBeTruthy();
    expect(screen.getByText("No X Premium")).toBeTruthy();
    expect(screen.getByText(advice)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reconnect X" })).toBeTruthy();
    cleanup();
    account({ xTier: "Premium", premium: true });
    render(tab());
    expect(await screen.findByText("X Premium")).toBeTruthy();
    expect(screen.queryByText(advice)).toBeNull();
  });

  it("disconnecting with posts scheduled says they can also go by hand", async () => {
    offered();
    account();
    api.disconnect.mockResolvedValueOnce({ cancelled: 1 });
    render(tab());
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect @oak" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Disconnect" }));
    expect((await screen.findByText(/^Disconnected @oak/)).textContent).toMatch(/schedule it again from the calendar, or post it by hand\.$/);
  });

  it("needs reconnecting: says so once, with the account's own Reconnect", async () => {
    offered();
    account({ status: "ERROR", lastError: "X's access expired or was withdrawn." });
    render(tab());
    expect(await screen.findByRole("button", { name: "Reconnect @oak" })).toBeTruthy();
    expect(screen.queryByText(advice)).toBeNull();
  });
});

describe("Connections groups", () => {
  it("an unknown provider goes under Other", () => {
    expect(groupOf("REDDIT")).toBe("Social");
    expect(groupOf("GOOGLE_BUSINESS")).toBe("Search");
    expect(groupOf("SOMETHING_NEW")).toBe("Other");
  });

  it("in a group: providers with accounts, then set-up ones without, and the rest only named", () => {
    const p = (provider: string, configured: boolean) => ({ provider, configured });
    const groups = groupProviders(
      [p("META", true), p("INSTAGRAM", true), p("THREADS", false), p("PINTEREST", false), p("GOOGLE", false), p("SHOPIFY", true), p("NEW_ONE", true)],
      (x) => x.provider === "INSTAGRAM" || x.provider === "PINTEREST",
    );
    expect(groups.map((g) => [g.group, g.rows.map((r) => r.provider), g.notSetUp.map((r) => r.provider)])).toEqual([
      // Pinterest isn't set up but still has an account: it keeps its row.
      ["Social", ["INSTAGRAM", "PINTEREST", "META"], ["THREADS"]],
      ["Commerce", ["SHOPIFY"], []],
      ["Search", [], ["GOOGLE"]],
      ["Other", ["NEW_ONE"], []],
    ]);
  });

  it("shows the groups in order, each provider with its buttons and its accounts beneath", async () => {
    api.extra = [{ id: "c3", provider: "META_ADS", displayName: "Ads account", ...base }];
    render(tab(true, true));
    await screen.findAllByText(/^Last updated /);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Social", "Commerce", "Insights & ads", "Search"]);

    const social = within(screen.getByRole("region", { name: "Social" }));
    const rows = social.getAllByRole("listitem");
    expect(rows.map((r) => r.querySelector("p")?.textContent)).toEqual(["Instagram", "Facebook Pages"]);
    expect(within(rows[0]).getByText("@shop")).toBeTruthy();
    expect(within(rows[0]).getByRole("button", { name: "Reconnect Instagram" })).toBeTruthy();
    expect(within(rows[1]).getByRole("button", { name: "Connect Facebook Pages" })).toBeTruthy();
    expect(within(rows[0]).queryByText("Not connected")).toBeNull();
    expect(within(rows[1]).getByText("Not connected")).toBeTruthy();
    expect(social.getByText("Not set up on this server: Threads, YouTube")).toBeTruthy();

    const ads = within(screen.getByRole("region", { name: "Insights & ads" }));
    expect(ads.getByRole("button", { name: "Use a system user token" })).toBeTruthy();
    expect(ads.getByText("Ads account")).toBeTruthy();

    const search = within(screen.getByRole("region", { name: "Search" }));
    expect(search.queryAllByRole("listitem")).toHaveLength(0);
    expect(search.getByText("Not set up on this server: Google, Google Business Profile")).toBeTruthy();
    expect(screen.getAllByText(/need app keys on the server/)).toHaveLength(1);
  });
});

describe("Connections: the agents that use a provider", () => {
  const line = (label: string) => screen.getByText(label, { selector: "p" }).parentElement!.textContent;
  it("both reports on: Surge for Meta's channels, Pace for the store", async () => {
    render(tab(true, true, true));
    await screen.findAllByText(/^Last updated /);
    expect(line("Instagram")).toMatch(/Used by Wave and Surge\.$/);
    expect(line("Shopify")).toMatch(/Used by Wave and Pace\.$/);
    expect(line("Meta Ads")).toMatch(/Used by Pace\.$/);
  });
  it("without them, only Wave", async () => {
    render(tab());
    await screen.findAllByText(/^Last updated /);
    expect(line("Instagram")).toMatch(/Used by Wave\.$/);
    expect(line("Shopify")).toMatch(/Used by Wave\.$/);
  });
  it("an account's buttons name the account", async () => {
    render(tab());
    expect(await screen.findByRole("button", { name: "Disconnect @shop" })).toBeTruthy();
  });
});

describe("Connections: polling while a product sync runs", () => {
  const hidden = (value: boolean) => Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
  const start = async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T10:00:00Z")); // well inside one UTC day: the rule also stops at the day change
    api.shopify = { syncRunning: true };
    const view = render(tab());
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("Product sync running")).toBeTruthy();
    expect(api.connections).toHaveBeenCalledTimes(1);
    return view;
  };
  afterEach(() => hidden(false));

  it("reads again every 4 s, shows the new line when the sync ends, and then stops", async () => {
    await start();
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(api.connections).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Product sync running")).toBeTruthy();

    api.shopify = { lastSyncState: "ok", lastSyncAt: new Date().toISOString() };
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(api.connections).toHaveBeenCalledTimes(3);
    expect(screen.queryByText("Product sync running")).toBeNull();
    expect(screen.getByText("Products synced just now")).toBeTruthy();

    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(api.connections).toHaveBeenCalledTimes(3);
  });

  it("no polling without a running sync", async () => {
    vi.useFakeTimers();
    api.shopify = { lastSyncState: "ok", lastSyncAt: hoursAgo(2) };
    render(tab());
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(api.connections).toHaveBeenCalledTimes(1);
  });

  it("waits while the browser tab is hidden, and carries on when it is back", async () => {
    await start();
    hidden(true);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(api.connections).toHaveBeenCalledTimes(1);
    hidden(false);
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(api.connections).toHaveBeenCalledTimes(2);
  });

  it("doesn't start a read on top of a slow one", async () => {
    await start();
    let finish: (v: unknown) => void = () => {};
    api.connections.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(api.connections).toHaveBeenCalledTimes(2);
    api.shopify = { lastSyncState: "incomplete", lastSyncAt: new Date().toISOString() };
    await act(async () => {
      finish(answer());
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText("Product sync incomplete just now")).toBeTruthy();
  });

  it("a failed read keeps the list and the next one tries again", async () => {
    await start();
    api.connections.mockImplementationOnce(async () => {
      throw new Error("offline");
    });
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(screen.getByText("Product sync running")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(api.connections).toHaveBeenCalledTimes(3);
  });

  it("slows to every 30 s after 3 minutes and stops after an hour, until the tab is shown again", async () => {
    const view = await start();
    // In steps, so each read is sent and answered before the next is due, as in a browser.
    const pass = async (ms: number, step: number) => {
      for (let t = 0; t < ms; t += step) await act(() => vi.advanceTimersByTimeAsync(step));
    };
    await pass(180_000, 2000);
    expect(api.connections).toHaveBeenCalledTimes(1 + 45);
    await pass(60_000, 2000);
    expect(api.connections).toHaveBeenCalledTimes(1 + 45 + 2);
    await pass(3_600_000, 10_000);
    const atStop = api.connections.mock.calls.length;
    expect(atStop).toBeLessThan(1 + 45 + 120);
    await pass(600_000, 10_000);
    expect(api.connections).toHaveBeenCalledTimes(atStop);
    expect(screen.getByText("Product sync running")).toBeTruthy();

    // Shown again (the tab is mounted anew): it reads, and follows the sync from the start of the rule.
    view.unmount();
    render(tab());
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(api.connections).toHaveBeenCalledTimes(atStop + 2);
  });

  it("a reload on top of a poll: the first answer doesn't let the next poll start over the read still out", async () => {
    await start();
    const out: ((v: unknown) => void)[] = [];
    api.connections.mockImplementation(() => new Promise((resolve) => out.push(resolve)));
    await act(() => vi.advanceTimersByTimeAsync(4000)); // the poll's read, still out
    expect(out).toHaveLength(1);
    await act(async () => {
      out[0](answer()); // it answers while...
      api.connections.mockImplementation(() => new Promise((resolve) => out.push(resolve)));
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(() => vi.advanceTimersByTimeAsync(4000)); // ...the next read goes out and stays out
    expect(out).toHaveLength(2);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(out).toHaveLength(2);
  });

  it("stops when the tab is left", async () => {
    const view = await start();
    view.unmount();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(api.connections).toHaveBeenCalledTimes(1);
  });
});
