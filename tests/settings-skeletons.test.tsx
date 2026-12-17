// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const at = { path: "/settings", query: "", zone: "" };
vi.mock("next/navigation", () => ({
  usePathname: () => at.path,
  useSearchParams: () => new URLSearchParams(at.query),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/components/shell/brand-zone", () => ({
  useBrandTimes: () => ({ zones: { brand: "UTC", viewer: "UTC" } }),
  useBrandZone: () => (at.zone ? { zone: at.zone, stored: at.zone, known: true, failed: false, viewer: "UTC" } : { zone: undefined, failed: false }),
}));

import { AccountTab } from "@/components/settings/account-tab";
import { settingsApi } from "@/components/settings/api";
import { SettingsBoard } from "@/components/settings/settings-board";
import { SettingsSkeleton, TAB_SKELETONS, type TabKey } from "@/components/settings/settings-skeletons";
import { ListSkeleton, LoadCacheContext, LoadedSection, type Load } from "@/components/settings/shared";
import { TimeZoneTab } from "@/components/settings/time-zone-tab";
import { FeaturesProvider } from "@/components/shell/features";
import { Bar } from "@/components/ui/skeleton";
import ShellLoading from "@/app/(shell)/loading";
import SettingsRouteLoading from "@/app/(shell)/settings/loading";

const LABELS: Record<TabKey, string[]> = {
  project: ["Loading project access"],
  members: ["Loading members"],
  roles: ["Loading roles"],
  invitations: ["Loading invitations"],
  connections: ["Loading connections"],
  languages: ["Loading languages"],
  timezone: ["Loading the time zone", "Loading the posting schedule"],
  account: ["Loading your settings"],
};
const KEYS = Object.keys(LABELS) as TabKey[];
const EVERYTHING = [
  "brand.read", "members.read", "members.manage", "roles.read", "roles.manage", "workspace.manage", "invitations.manage",
  "integrations.manage", "project.members.manage", "context.edit",
];
const pending = () => new Promise<never>(() => {});
const areas = () => [...document.querySelectorAll('[aria-busy="true"]')];
/** What each loading area tells a screen reader: its text outside aria-hidden parts. */
const labels = () =>
  areas().map((el) => {
    const heard = el.cloneNode(true) as Element;
    heard.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    return heard.textContent;
  });

beforeEach(() => {
  at.path = "/settings";
  at.query = "";
  at.zone = "";
  for (const load of ["members", "invitations", "connections", "projectPeople", "permissions", "roles"] as const) vi.spyOn(settingsApi, load).mockImplementation(pending);
  vi.stubGlobal("fetch", vi.fn(pending));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("each tab has its own skeleton", () => {
  it("covers every tab", () => expect(Object.keys(TAB_SKELETONS).sort()).toEqual([...KEYS].sort()));

  it.each(KEYS)("%s: its loading words once per area, every bar hidden, no tab named", (tab) => {
    const { container } = render(<SettingsSkeleton tab={tab} />);
    expect(labels()).toEqual(LABELS[tab]);
    expect(areas().every((el) => el.getAttribute("role") === "status")).toBe(true);
    const bars = [...container.querySelectorAll(".skeleton-shimmer")];
    expect(bars.length).toBeGreaterThan(8);
    expect(bars.every((b) => b.closest('[aria-hidden="true"]'))).toBe(true);
    expect(container.firstElementChild!.textContent).toBe("");
  });
});

describe("the same skeleton from the click to the tab's own load", () => {
  it.each(KEYS)("%s: both loading.tsx files and the board draw it", (tab) => {
    at.query = `tab=${tab}`;
    const html = [<ShellLoading key="s" />, <SettingsRouteLoading key="r" />].map((el) => {
      const view = render(el);
      const markup = view.container.firstElementChild!.innerHTML;
      view.unmount();
      return markup;
    });
    vi.spyOn(settingsApi, "myPermissions").mockImplementation(pending);
    const { container } = render(<SettingsBoard workspaceId="w" brandId="b" notice={null} />);
    expect(html[1]).toBe(html[0]);
    // The board adds only its page heading, which takes no room.
    expect(container.firstElementChild!.innerHTML.replace(/^<h1 class="sr-only">Settings<\/h1>/, "")).toBe(html[0]);
  });

  it.each(KEYS.filter((k) => k !== "account"))("%s: the tab's own load keeps it for someone who can edit", async (tab) => {
    at.query = `tab=${tab}`;
    let arrive = (_: { permissions: string[] }) => {};
    vi.spyOn(settingsApi, "myPermissions").mockImplementation(() => new Promise((r) => (arrive = r as typeof arrive)));
    render(<SettingsBoard workspaceId="w" brandId="b" notice={null} />);
    const before = areas().map((el) => el.innerHTML);
    await act(async () => arrive({ permissions: EVERYTHING }));
    expect(screen.getByRole("tabpanel").id).toBe(`settings-panel-${tab}`);
    expect(areas().map((el) => el.innerHTML)).toEqual(before);
  });

  it("an unknown tab, or none, shows the first", () => {
    vi.spyOn(settingsApi, "myPermissions").mockImplementation(pending);
    for (const query of ["", "tab=nope", "tab=constructor"]) {
      at.query = query;
      for (const el of [<SettingsRouteLoading key="r" />, <SettingsBoard key="b" workspaceId="w" brandId="b" notice={null} />]) {
        const view = render(el);
        expect(labels()).toEqual(LABELS.project);
        view.unmount();
      }
    }
  });

  it("with no business open, a business's tab falls back to Members", () => {
    at.query = "tab=languages";
    vi.spyOn(settingsApi, "myPermissions").mockImplementation(pending);
    render(<SettingsBoard workspaceId="w" brandId={null} notice={null} />);
    expect(labels()).toEqual(LABELS.members);
  });

  it("other pages keep the general skeleton", () => {
    at.path = "/a-page-without-its-own";
    render(<ShellLoading />);
    expect(areas()).toEqual([]);
    expect(screen.getByRole("status").textContent).toBe("Loading…");
  });
});

describe("the data arriving", () => {
  const section = (state: Load<string[]>) => (
    <LoadedSection id="x" title="X" state={state} onRetry={() => {}} loadingLabel="Loading" skeleton={null} forbidden={null}>
      {(rows) => <p>{rows[0]}</p>}
    </LoadedSection>
  );
  const revealed = () => document.querySelectorAll(".skeleton-reveal").length;
  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

  it("is revealed after a skeleton, and not when it was there from the start", () => {
    const { rerender, unmount } = render(section({ kind: "loading" }));
    expect(revealed()).toBe(0);
    rerender(section({ kind: "ready", data: ["Row"] }));
    expect(screen.getByText("Row").parentElement!.className).toBe("skeleton-reveal");
    unmount();
    render(section({ kind: "ready", data: ["Row"] }));
    expect(revealed()).toBe(0);
  });

  it.each([
    ["My account", "checkbox", () => <AccountTab workspaceId="w" digest={false} problemNotices />],
    ["Time & scheduling", "combobox", () => <TimeZoneTab workspaceId="w" brandId="b" canEdit />],
  ] as const)("%s: revealed the first time, at once when revisited", async (_, role, tab) => {
    at.zone = "Europe/Paris";
    vi.stubGlobal("fetch", vi.fn(async () => json({ on: true, postingSlots: null })));
    const cache = new Map<string, unknown>();
    const open = async () => {
      const view = render(<LoadCacheContext.Provider value={cache}>{tab()}</LoadCacheContext.Provider>);
      await screen.findByRole(role);
      await waitFor(() => expect(areas()).toEqual([]));
      return view;
    };
    const { unmount } = await open();
    expect(screen.getByRole(role).closest(".skeleton-reveal")).not.toBeNull();
    unmount();
    await open();
    expect(revealed()).toBe(0);
  });
});

describe("My account's switches", () => {
  it.each([[[], 1], [["digest"], 2]] as const)("flags %j: %i", (features, rows) => {
    render(<FeaturesProvider features={features}><SettingsSkeleton tab="account" /></FeaturesProvider>);
    expect(areas()[0]!.firstElementChild!.children.length).toBe(rows);
  });
});

it("a bar joins the sweep under way instead of starting its own", () => {
  const sweep = { startTime: 1234 };
  const proto = HTMLElement.prototype as { getAnimations?: () => unknown[] };
  proto.getAnimations = () => [sweep];
  render(<Bar />);
  delete proto.getAnimations;
  expect(sweep.startTime).toBe(0);
});

it("ListSkeleton keeps its rows, with the shared bar", () => {
  const { container } = render(<ListSkeleton label="Loading" rows={1} />);
  expect(container.innerHTML).toBe(
    '<div role="status" class="flex flex-col gap-3" aria-busy="true"><span aria-hidden="true" class="skeleton-shimmer block max-w-full shrink-0 h-16 rounded-2xl"></span><span class="sr-only">Loading</span></div>',
  );
});
