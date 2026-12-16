// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CampaignTargeting } from "@/components/performance/ads-targeting";
import type { AdsTargetingDto } from "@/shared";

/** The campaign panel's targeting section: one read per campaign, every state worded, 403 hidden. */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const answer = (status: number, body: unknown) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }));
  return asked;
};
const META = { platform: "META" as const, accountId: "act_1", campaignId: "c1" };
const GOOGLE = { platform: "GOOGLE" as const, accountId: "1234567890", campaignId: "111" };
const el = (campaign: typeof META | typeof GOOGLE) => createElement(CampaignTargeting, { base: "/api/v1/workspaces/w/brands/b", campaign: { ...campaign }, canManage: true });
const ready: AdsTargetingDto = {
  targeting: {
    readAt: "2026-12-14T09:42:00.000Z", more: 0, setByGoogle: false,
    groups: [{ names: ["Spring FR"], moreNames: 0, paused: true, places: { list: [{ kind: "named", name: "Lyon", country: "FR" }], more: 0, other: 0 }, excluded: { list: [], more: 0, other: 0 }, locationMeaning: null, ages: [[25, 44]], agesExcluded: [], genders: ["women"], suggested: null, suggestedAges: null, signals: null, otherAdGroups: false }],
  },
};

describe("CampaignTargeting", () => {
  it("asks once for the campaign by its ids, shows the lines, and asks nothing more on a re-render", async () => {
    const asked = answer(200, ready);
    const view = render(el(META));
    expect(screen.getByRole("status")).toBeTruthy();
    await screen.findByText("Women 25–44 · Lyon");
    expect(screen.getByText("Spring FR (paused)")).toBeTruthy();
    expect(screen.getByText(/^Read from Meta at .+ \(your time\)$/)).toBeTruthy();
    view.rerender(el(META));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(asked).toEqual(["/api/v1/workspaces/w/brands/b/ads/targeting?platform=META&accountId=act_1&campaignId=c1"]);
  });

  it.each([
    [{ targeting: null, reason: "removed" }, META, "This campaign was removed, so its targeting isn't read."],
    [{ targeting: null, reason: "not_connected" }, META, "Its ad account isn't connected any more."],
    [{ targeting: null, reason: "no_ad_sets" }, META, "Meta has no ad sets for this campaign."],
    [{ targeting: null, reason: "too_large" }, META, "This ad account is too large to read here. See Ads Manager."],
    [{ targeting: null, reason: "too_large" }, GOOGLE, "This ad account is too large to read here. See Google Ads."],
  ] as const)("%o says so", async (body, campaign, text) => {
    answer(200, body);
    render(el(campaign));
    await screen.findByText(text);
  });

  it("a 404 is 'not available yet', worded neutrally", async () => {
    answer(404, { title: "Not found", detail: "Not found" });
    render(el(GOOGLE));
    await screen.findByText("Targeting isn't available for this campaign yet.");
  });

  it("an error shows the server's words with a retry; a 403 shows nothing", async () => {
    answer(502, { detail: "Google didn't answer. Try again in a minute." });
    render(el(GOOGLE));
    await screen.findByText("Google didn't answer. Try again in a minute.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    cleanup();
    answer(403, { detail: "Missing permission" });
    const { container } = render(el(GOOGLE));
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});

describe("CampaignPeek", () => {
  it("a range change reads the campaign's days again, never its targeting", async () => {
    const { CampaignPeek } = await import("@/components/performance/ads-days-view");
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(String(url));
      const body = String(url).includes("/ads/days") ? { currencies: [], synced: {} } : ready;
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    }));
    const peek = (from: string) => createElement(CampaignPeek, { base: "/b", range: { from, to: "2026-12-10" }, campaigns: null, open: { ...META }, onClose: () => {}, canManage: true });
    const view = render(peek("2026-12-01"));
    await waitFor(() => expect(asked.filter((u) => u.includes("/ads/days"))).toHaveLength(1));
    view.rerender(peek("2026-12-04"));
    await waitFor(() => expect(asked.filter((u) => u.includes("/ads/days"))).toHaveLength(2));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(asked.filter((u) => u.includes("/ads/targeting"))).toHaveLength(1);
  });
});
