// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/** Out of credits, without a project, inviting a Member: each says what to do next. */
const shell = vi.hoisted(() => ({ data: {} as object }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); }, useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/calendar", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/server-fetch", () => ({ getShell: async () => shell.data }));
vi.mock("@/components/workspace/calendar-board", () => ({ CalendarBoard: () => null }));
vi.mock("@/lib/plan-credits", async (orig) => ({ ...(await orig<object>()), loadPlanCredits: async () => null }));
vi.mock("@/components/shell/brand-zone", async (orig) => ({ ...(await orig<object>()), useBrandTimes: () => ({ zones: { base: null, viewer: "UTC" } }) }));

import CalendarPage from "@/app/(shell)/calendar/page";
import WelcomePage from "@/app/welcome/page";
import { settingsApi, type Role } from "@/components/settings/api";
import { InvitationsTab } from "@/components/settings/invitations-tab";
import { AssistantPanel } from "@/components/shell/assistant-panel";
import { AssistantProvider } from "@/components/shell/assistant-state";
import { PaywallDialog } from "@/components/shell/paywall-dialog";
import { WelcomeFlow } from "@/components/welcome/welcome-flow";
import { closePaywall, openPaywall } from "@/lib/paywall";
import type { ShellResponse } from "@/shared";

afterEach(() => {
  act(() => closePaywall());
  cleanup();
  vi.restoreAllMocks();
});
const page = () => document.body.textContent ?? "";

describe("the credits window", () => {
  it.each([
    ["no credits", { insufficientCredits: true, balance: 3, needed: 10 }],
    ["no plan", { planRequired: true, title: "Reels need a plan" }],
  ] as const)("%s: Tell ProwPlus closes it and opens Report a problem, which stays, and the focus goes back", async (_, refusal) => {
    const sent = vi.spyOn(settingsApi, "reportProblem").mockResolvedValue({ ok: true } as never);
    render(<><button>Write</button><PaywallDialog workspaceId="w1" /></>);
    const write = screen.getByRole("button", { name: "Write" });
    write.focus();
    act(() => openPaywall(refusal));
    fireEvent.click(screen.getByRole("button", { name: "Tell ProwPlus" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog").textContent).toContain("Report a problem");
    await new Promise((r) => setTimeout(r, 20)); // the closed window's focus return runs after it left
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    fireEvent.change(screen.getByLabelText("What happened?"), { target: { value: "We need credits" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Your message was sent.");
    expect(sent).toHaveBeenCalledWith(expect.objectContaining({ message: "We need credits", workspaceId: "w1" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]!);
    await waitFor(() => expect(document.activeElement).toBe(write));
  });
  it.each([
    ["Close", false, "BODY"], ["Tell ProwPlus", false, "BODY"], ["Close", true, "DIV"], ["Tell ProwPlus", true, "DIV"],
  ] as const)("%s: a button switched off while it sends (in a window: %s) has the focus again afterwards", async (press, inWindow, left) => {
    const ui = (busy: boolean) => <><div tabIndex={-1} data-testid="window"><button disabled={busy}>Create post</button></div><PaywallDialog workspaceId="w1" /></>;
    const { rerender } = render(ui(false));
    const create = screen.getByRole("button", { name: "Create post" });
    create.focus();
    rerender(ui(true));
    // A browser drops the focus of a button that is switched off, to the page or to the window around it.
    create.blur();
    if (inWindow) screen.getByTestId("window").focus();
    expect(document.activeElement?.tagName).toBe(left);
    act(() => openPaywall({ insufficientCredits: true, balance: 3, needed: 10 }));
    rerender(ui(false));
    fireEvent.click(screen.getAllByRole("button", { name: press })[0]!);
    if (press === "Tell ProwPlus") fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(create));
  });
  it("Close only closes, and the focus goes back", async () => {
    render(<><button>Write</button><PaywallDialog workspaceId="w1" /></>);
    const write = screen.getByRole("button", { name: "Write" });
    write.focus();
    act(() => openPaywall({ insufficientCredits: true, balance: 3, needed: 10 }));
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]!);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(write));
  });
});

const CASES: [string, ShellResponse["noProject"], string, string][] = [
  ["three names", { exists: true, helpers: ["Dana", "Sam", "Kim"] }, "You’re not in a project yet.", "Someone has to add you to one. You can ask Dana, Sam or Kim. It then appears here."],
  ["one name", { exists: true, helpers: ["Dana"] }, "You’re not in a project yet.", "Someone has to add you to one. You can ask Dana. It then appears here."],
  ["no names", { exists: true, helpers: [] }, "You’re not in a project yet.", "Someone has to add you to one. Ask a workspace owner or admin. It then appears here."],
  ["no project yet", { exists: false, helpers: ["Dana", "Sam"] }, "No brand here yet.", "Someone has to add your brand’s website first. You can ask Dana or Sam. It then appears here."],
];

describe("a person without a project", () => {
  it.each([...CASES, ["an older server", undefined, "No brand here yet.", "Someone has to add your brand’s website first. Ask a workspace owner or admin. It then appears here."] as (typeof CASES)[number]])("/welcome, %s", (_, noProject, title, body) => {
    render(<WelcomeFlow workspaceId="w1" canCreate={false} resume={null} noProject={noProject} />);
    expect(screen.getByRole("heading").textContent).toBe(title);
    expect(page()).toContain(body);
  });
  it.each(CASES)("the calendar, %s", async (_, noProject, title, body) => {
    shell.data = { activeWorkspaceId: "w1", activeBrandId: null, noProject };
    render(await CalendarPage());
    expect(page()).toContain(`${title} ${body}`);
    expect(page()).not.toContain("pick one from the sidebar");
  });
  it.each([...CASES, ["an older server", undefined, "Ask a workspace admin to add a business.", ""] as (typeof CASES)[number]])("the assistant, %s", (_, noProject, title, body) => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    render(<AssistantProvider><AssistantPanel workspaceId="w1" brandId={null} brandName={null} canCreateBrand={false} noProject={noProject} /></AssistantProvider>);
    vi.unstubAllGlobals();
    expect(page()).toContain(`${title} ${body}`.trim());
  });
  it("the calendar keeps its words for people who can create a project", async () => {
    shell.data = { activeWorkspaceId: "w1", activeBrandId: null };
    render(await CalendarPage());
    expect(page()).toContain("Create or pick one from the sidebar");
  });
});

describe("/welcome for somebody who has a project by now", () => {
  const open = (over: object, search: Record<string, string> = {}) => {
    shell.data = { activeWorkspaceId: "w1", activeBrandId: "b1", brands: [{ id: "b1" }], workspaces: [], workspacePermissions: [], ...over };
    return WelcomePage({ searchParams: Promise.resolve(search) });
  };
  it("sends them on to it", () => expect(open({})).rejects.toThrow("redirect /"));
  it.each([
    ["without one", { brands: [], activeBrandId: null }, {}],
    ["who can add another", { workspacePermissions: ["brand.create"] }, {}],
    ["following a reading", {}, { brand: "b1", run: "r1", site: "oak.example" }],
  ])("somebody %s stays", async (_, over, search) => expect(await open(over, search as Record<string, string>)).toBeTruthy());
});

describe("inviting somebody who won't see a project", () => {
  const role = (slug: string, name: string, permissions: string[]): Role => ({ id: slug, slug, name, description: null, isSystem: false, scope: "WORKSPACE", permissions, memberCount: 0 });
  const HINT = "People with this role don’t see any project until you add them to one. After they join, do that under Project access.";
  const NEXT = "Next step: once they’ve joined, add them to a project under Project access.";
  const invite = async (slug: string, adds = true) => {
    vi.spyOn(settingsApi, "invitations").mockResolvedValue({ invitations: [], page: 1, pageSize: 50, total: 0, counts: { ALL: 0, PENDING: 0, ACCEPTED: 0, EXPIRED: 0, REVOKED: 0, REPLACED: 0 } });
    vi.spyOn(settingsApi, "invite").mockResolvedValue({ inviteUrl: "https://x.test/invite/t", emailDelivery: "sent" } as never);
    const keys = ["workspace.members.manage", "brand.read", ...(adds ? ["project.members.manage"] : [])];
    render(<InvitationsTab workspaceId="w" can={new Set(keys) as never} roles={[role("member", "Member", []), role("viewer", "Looker", ["brand.read"]), role("own", "Freelancer", ["workspace.members.manage"])]} />);
    fireEvent.click((await screen.findAllByRole("button", { name: /invite/i }))[0]!);
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: slug } });
  };
  const send = async () => {
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    await screen.findByText("Invitation created");
  };
  it.each(["member", "own"])("says so under Role and after sending (%s)", async (slug) => {
    await invite(slug);
    expect(page()).toContain(HINT);
    expect(document.getElementById(screen.getByLabelText("Role").getAttribute("aria-describedby")!)?.textContent).toBe(HINT);
    await send();
    expect(page()).toContain(NEXT);
  });
  it("doesn't tell somebody to do it who can't", async () => {
    await invite("member", false);
    expect(page()).toContain("People with this role don’t see any project until someone adds them to one.");
    expect(page()).not.toContain("until you add");
    await send();
    expect(page()).toContain("Next step: once they’ve joined, someone who manages Project access adds them to a project.");
  });
  it("says nothing for a role that sees every project", async () => {
    await invite("viewer");
    expect(page()).not.toContain(HINT);
    await send();
    expect(page()).not.toContain(NEXT);
  });
});
