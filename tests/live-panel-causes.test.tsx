// @vitest-environment jsdom
import type { ReactElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CampaignCreatives } from "@/components/performance/ads-creatives";
import { AdsTab } from "@/components/performance/ads-tab";
import { CampaignTargeting } from "@/components/performance/ads-targeting";
import { AiTab } from "@/components/performance/ai-tab";
import { SearchSources } from "@/components/performance/search-sources";
import { WebsiteTab } from "@/components/performance/website-tab";
import type { Connection } from "@/components/settings/api";
import { GoogleAdsPicker, GoogleSourcesPicker, MetaAdAccountPicker } from "@/components/settings/source-pickers";
import { ACCOUNT_PROBLEMS, type AccountProblemId, type DataSourceDto } from "@/shared";

/** The panels that read a provider live: the cause in an error answer is said as the sync lines say it. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DETAIL = "The server's own words.";
/** Every read fails with `cause`, but the paths named in `ok`. */
const refuse = (cause?: string, ok: Record<string, unknown> = {}) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    const hit = Object.keys(ok).find((k) => String(url).includes(k));
    return new Response(JSON.stringify(hit ? ok[hit] : { title: "x", status: 409, detail: DETAIL, ...(cause && { cause }) }), { status: hit ? 200 : 409, headers: { "content-type": "application/json" } });
  }));
  return asked;
};
const brand = { workspaceId: "w", brandId: "b", range: { from: "2026-12-01", to: "2026-12-10" } };
const campaign = { platform: "META" as const, accountId: "act_55", campaignId: "777" };
const PANELS: [string, AccountProblemId, (canManage: boolean) => ReactElement][] = [
  ["Website", "google-analytics-access", (canManage) => <WebsiteTab {...brand} canManage={canManage} />],
  ["AI results", "google-site-access", (canManage) => <AiTab {...brand} canManage={canManage} />],
  ["Search sources", "google-scope-missing", (canManage) => <SearchSources {...brand} canManage={canManage} seesSales />],
  ["Ad pictures", "meta-payment-due", (canManage) => <CampaignCreatives base="/api/v1/x" campaign={campaign} range={brand.range} canManage={canManage} />],
  ["Targeting", "meta-account-disabled", (canManage) => <CampaignTargeting base="/api/v1/x" campaign={campaign} canManage={canManage} />],
];
const openWindow = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "How to fix it" }));
  return within(await screen.findByRole("dialog", { name: "How to fix it" }));
};

describe.each(PANELS)("%s", (_name, cause, panel) => {
  it("says the cause with its steps; nothing in it speaks of a sync", async () => {
    refuse(cause);
    render(panel(true));
    await screen.findByText(ACCOUNT_PROBLEMS[cause].text);
    expect(screen.queryByText(DETAIL)).toBeNull();
    const w = await openWindow();
    expect(w.getAllByRole("listitem")).toHaveLength(ACCOUNT_PROBLEMS[cause].steps.length);
    expect(screen.getByRole("dialog").textContent).not.toMatch(/sync/i);
  });

  it("someone who can't manage connections gets the sentence and who to ask", async () => {
    refuse(cause);
    render(panel(false));
    await screen.findByText(new RegExp(`${ACCOUNT_PROBLEMS[cause].text.replace(/[.?]/g, "\\$&")} Ask someone who manages connections\\.`));
    expect(screen.queryByRole("button", { name: /How to fix it/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("no cause, one it doesn't know, and one that only means waiting: the server's words, as before", async () => {
    for (const c of [undefined, "from-a-newer-server", "constructor", "provider-busy", "provider-down", "google-ads-allowance"]) {
      refuse(c);
      render(panel(true));
      await screen.findByText(DETAIL);
      expect(screen.queryByRole("button", { name: /How to fix it/ })).toBeNull();
      expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
      cleanup();
    }
  });

  it("a fault of ours is said as ours, with nothing to fix", async () => {
    refuse("ours");
    render(panel(true));
    await screen.findByText(ACCOUNT_PROBLEMS.ours.text);
    expect(screen.queryByRole("button", { name: /How to fix it/ })).toBeNull();
  });
});

it("Try again in the window reads again; Open Ads Manager opens the campaign's account", async () => {
  const asked = refuse("meta-payment-due");
  render(PANELS[3][2](true));
  const w = await openWindow();
  await waitFor(() => expect(w.getByRole("link", { name: /Open Ads Manager/ }).getAttribute("href")).toMatch(/act=55$/));
  expect(w.getAllByRole("listitem").at(-1)?.textContent).toBe("Press Try again.");
  fireEvent.click(w.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(asked).toHaveLength(2));
});

it("a Try again that works leaves the focus on the page", async () => {
  refuse("meta-payment-due");
  render(<main id="content" tabIndex={-1}>{PANELS[3][2](true)}</main>);
  const w = await openWindow();
  refuse(undefined, { "/ads/creatives": { ads: [] } });
  fireEvent.click(w.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "How to fix it" })).toBeNull());
  await waitFor(() => expect(document.activeElement?.id).toBe("content"));
});

it("the website's panel names Connections under the server's words only: a window has its own button", async () => {
  refuse();
  render(PANELS[0][2](true));
  await screen.findByText(/The website is chosen in/);
  cleanup();
  refuse("google-analytics-access");
  render(PANELS[0][2](true));
  expect((await openWindow()).getByRole("link", { name: "Choose in Connections" }).getAttribute("href")).toBe("/connections?pick=GOOGLE");
  expect(screen.queryByText(/The website is chosen in/)).toBeNull();
});

it("branded revenue, beside cards that were read, says its own cause", async () => {
  refuse("google-analytics-access", { "/search/sources": { hasSite: true, branded: { branded: 1, nonBranded: 1, from: "2026-12-01" }, sources: [] } });
  render(PANELS[2][2](true));
  await screen.findByText(ACCOUNT_PROBLEMS["google-analytics-access"].text);
});

describe("where the results came from, under the ads' sync line", () => {
  const ads = { "/ads/summary": { totals: [], previous: [], previousRange: { from: "2026-11-01", to: "2026-11-02" }, byPlatform: [], previousCovered: true }, "/ads/campaigns": { campaigns: [] }, "/ads/days": { currencies: [], synced: {} }, "/ad-budgets": { budgets: [], pacing: [] } };
  const source = (cause: AccountProblemId | null): DataSourceDto => ({ id: "s1", kind: "META_ADS", status: "ACTIVE", label: "Shop", sync: null, syncedThrough: "2026-12-10", reportsInZone: null, lastResult: { at: "2026-12-11T08:00:00Z", okAt: null, reason: cause && "permission", ...(cause && { cause }), count: 0, error: null } });
  const tab = (s: DataSourceDto) => <AdsTab {...brand} platform="META" sources={[s]} canManage canSetBudgets={false} onSourceChanged={() => {}} />;

  it("the same cause is said once, with one window", async () => {
    refuse("meta-payment-due", ads);
    render(tab(source("meta-payment-due")));
    await screen.findByText("This can't be read either, for the same reason as the last sync (at the top of this page).");
    expect(screen.getAllByText(ACCOUNT_PROBLEMS["meta-payment-due"].text)).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /How to fix it/ })).toHaveLength(1);
  });

  it("another cause, or a sync without one, leaves it its own window", async () => {
    refuse("meta-access-ended", ads);
    render(tab(source("meta-payment-due")));
    await screen.findByText(ACCOUNT_PROBLEMS["meta-access-ended"].text);
    expect(screen.getAllByRole("button", { name: /How to fix it/ })).toHaveLength(2);
    cleanup();
    render(tab(source(null)));
    await screen.findByText(ACCOUNT_PROBLEMS["meta-access-ended"].text);
  });
});

describe("the pickers in Connections", () => {
  const login = (provider: Connection["provider"]) => ({ id: "c1", provider, displayName: "Login", status: "ACTIVE", accountId: "act_1" }) as Connection;
  const pick = (label: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: "c1" } });

  it("Meta: a disabled account has its window, whose Try again reads again; Reconnect starts here", async () => {
    const onReconnect = vi.fn();
    const asked = refuse("meta-account-disabled");
    render(<MetaAdAccountPicker {...brand} accounts={[login("META_ADS")]} onSaved={() => {}} onReconnect={onReconnect} />);
    pick("Ad account");
    await screen.findByText(ACCOUNT_PROBLEMS["meta-account-disabled"].text);
    fireEvent.click((await openWindow()).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(asked).toHaveLength(2));
    refuse("meta-access-ended");
    fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
    await screen.findByText(ACCOUNT_PROBLEMS["meta-access-ended"].text);
    fireEvent.click((await openWindow()).getByRole("button", { name: "Reconnect" }));
    await waitFor(() => expect(onReconnect).toHaveBeenCalledTimes(1));
  });

  it("Google Ads: no button to the choice it is in; the server's words without a cause", async () => {
    refuse("google-ads-inactive");
    const el = <GoogleAdsPicker {...brand} logins={[login("GOOGLE_ADS")]} onSaved={() => {}} onReconnect={() => {}} />;
    render(el);
    pick("Google login");
    const w = await openWindow();
    expect(w.queryByRole("link", { name: /Choose/ })).toBeNull();
    expect(w.getByRole("link", { name: /Open Google Ads/ })).toBeTruthy();
    cleanup();
    refuse();
    render(el);
    pick("Google login");
    await screen.findByText(DETAIL);
  });

  it("Google Ads: another account picked after a refusal drops it, so Try again can't save the first; a list is asked for afresh", async () => {
    const account = (id: string) => ({ id, name: `Shop ${id}`, currency: "EUR", timeZone: "Europe/Paris", viaManager: null, testAccount: false });
    refuse("google-ads-inactive", { "/google-ads/accounts": { accounts: [account("1111111111"), account("2222222222")] } });
    const el = <GoogleAdsPicker {...brand} logins={[login("GOOGLE_ADS")]} onSaved={() => {}} onReconnect={() => {}} />;
    render(el);
    pick("Google login");
    fireEvent.change(await screen.findByLabelText("Ad account"), { target: { value: "1111111111" } });
    fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
    await screen.findByRole("button", { name: "How to fix it" });
    fireEvent.change(screen.getByLabelText("Ad account"), { target: { value: "2222222222" } });
    expect(screen.queryByRole("button", { name: "How to fix it" })).toBeNull();
    cleanup();
    const asked = refuse("google-two-step");
    render(el);
    pick("Google login");
    fireEvent.click((await openWindow()).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(asked.at(-1)).toMatch(/refresh=1/));
  });

  it("Google: a box left unticked is reconnected from here", async () => {
    const onReconnect = vi.fn();
    refuse("google-scope-missing", { "/google/sites": { sites: [], chosen: null } });
    render(<GoogleSourcesPicker {...brand} logins={[login("GOOGLE")]} saved={{}} onSaved={() => {}} busy={false} onBusy={() => {}} onCancel={() => {}} onReconnect={onReconnect} />);
    fireEvent.click((await openWindow()).getByRole("button", { name: "Reconnect" }));
    await waitFor(() => expect(onReconnect).toHaveBeenCalledTimes(1));
  });
});
