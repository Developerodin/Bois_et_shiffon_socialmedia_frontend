// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The "Made with AI" label of an X post against the real shared reads: what is on screen is what the server has, and what is sent. */
const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandTimes: () => ({ zone: "UTC", zones: { brand: "UTC", viewer: "UTC" }, viewer: "UTC", fmt: () => "" }) }));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: m.request }));

import { ApiError } from "@/components/settings/api";
import { ReleasePanel } from "@/components/workspace/release-panel";
import { putShared } from "@/components/workspace/use-job";

const view = (value: boolean, over: object = {}) => ({
  latestVersion: 2, approvalValid: true, approveRefusal: null, approvalBlockers: null, date: { timeZone: "UTC" },
  requirements: { provider: "X", needsImage: false, minImages: 0, maxImages: 4, needsVideo: false, needsBoard: false },
  accounts: [{ id: "a", displayName: "@oak" }], decisions: [], attempts: [], productIssues: [], campaign: null, posted: { text: "Oak." },
  x: { premium: false, needsPremium: false, madeWithAi: { value, isDefault: false, canChange: true }, spend: null, paused: false }, ...over,
});
let n = 0;
let id = "";
/** The server: what a read answers, and each POST in turn. */
let read: () => Promise<unknown>;
let posts: ((body: Record<string, unknown>) => Promise<unknown>)[] = [];
const sent = () => m.request.mock.calls.filter(([, o]) => o?.method === "POST").map(([, o]) => JSON.parse(o.body));
const reads = () => m.request.mock.calls.filter(([, o]) => !o?.method).length;
const box = () => screen.getByRole("checkbox", { name: "Made with AI" }) as HTMLInputElement;
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const panel = ({ status = "APPROVED", version = 2 } = {}) => (
  <ReleasePanel base="/b" id={id} channel="X_POST" status={status} version={version} packageHash="h" qualityBlocked={false} perms={["publish.execute", "content.approve"]} onChanged={() => {}} />
);
/** Opens the post with `first` as the answer kept from before. */
const open = async (first: object, over?: Parameters<typeof panel>[0]) => {
  putShared(`/b/content/${id}`, first);
  let r!: ReturnType<typeof render>;
  await act(async () => void (r = render(panel(over))));
  return r;
};

beforeEach(() => {
  id = `p${++n}`;
  posts = [];
  m.request.mockImplementation((_url: string, o?: { method?: string; body: string }) => (o?.method === "POST" ? posts.shift()!(JSON.parse(o.body)) : read()));
});
afterEach(() => {
  cleanup();
  m.request.mockReset();
});

describe("the label on screen", () => {
  it("a post opened again is read once, so a label changed meanwhile shows", async () => {
    read = async () => view(false);
    await open(view(true));
    expect(reads()).toBe(1);
    expect(box().checked).toBe(false);
  });

  it("other channels aren't read again", async () => {
    read = async () => view(false);
    await open(view(true, { x: undefined, requirements: { ...view(true).requirements, provider: "LINKEDIN" } }));
    expect(reads()).toBe(0);
  });

  it("a saved label stays when the next read fails", async () => {
    read = async () => view(true);
    await open(view(true));
    read = async () => { throw new ApiError(500, "down"); };
    posts = [async () => view(false)];
    await act(async () => fireEvent.click(box()));
    expect(box().checked).toBe(false);
    expect(screen.queryByText("Saving…")).toBeNull();
  });

  it.each([["APPROVED", "Publish now"], ["AWAITING_APPROVAL", /^Approve v2/]])("%s: nothing goes ahead while it saves", async (status, name) => {
    read = async () => view(true, { approvalValid: status === "APPROVED" });
    await open(await read() as object, { status });
    expect(button(name).disabled).toBe(false);
    let done: (v: unknown) => void = () => {};
    posts = [() => new Promise((r) => (done = r))];
    await act(async () => fireEvent.click(box()));
    expect(button(name).disabled).toBe(true);
    await act(async () => done(view(false, { approvalValid: status === "APPROVED" })));
    expect(button(name).disabled).toBe(false);
  });
});

describe("the label the person saw goes with it", () => {
  const changed = new ApiError(409, "The label was changed meanwhile. Check it and try again.", "x.labelChanged");

  it("a booking refused for another label says so, shows the label as it is now and asks for Confirm again", async () => {
    read = async () => view(true);
    await open(view(true));
    read = async () => view(false);
    posts = [async () => { throw changed; }, async () => view(false)];
    fireEvent.click(button("Publish now"));
    await act(async () => fireEvent.click(button("Confirm: post to @oak now")));
    expect(sent()[0]).toMatchObject({ action: "publish", shownMadeWithAi: true });
    expect(screen.getByRole("alert").textContent).toBe(changed.message);
    expect(box().checked).toBe(false);
    fireEvent.click(button("Publish now"));
    await act(async () => fireEvent.click(button("Confirm: post to @oak now")));
    expect(sent()[1]).toMatchObject({ action: "publish", shownMadeWithAi: false });
  });

  it("an approval sends it too, and a refused one shows the label as it is now; a request for changes doesn't", async () => {
    const waiting = (value: boolean) => view(value, { approvalValid: false });
    read = async () => waiting(true);
    await open(waiting(true), { status: "AWAITING_APPROVAL" });
    read = async () => waiting(false);
    posts = [async () => { throw changed; }, async () => waiting(false)];
    await act(async () => fireEvent.click(button(/^Approve v2/)));
    expect(sent()[0]).toMatchObject({ action: "decide", verdict: "APPROVED", shownMadeWithAi: true });
    expect(screen.getByRole("alert").textContent).toBe(changed.message);
    expect(box().checked).toBe(false);
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Shorter." } });
    await act(async () => fireEvent.click(button("Request changes")));
    expect(sent()[1]).not.toHaveProperty("shownMadeWithAi");
  });

  it("without pictures, and on other channels, nothing more is sent", async () => {
    const plain = view(true, { x: { ...view(true).x, madeWithAi: null } });
    read = async () => plain;
    await open(plain);
    posts = [async () => plain];
    fireEvent.click(button("Publish now"));
    await act(async () => fireEvent.click(button("Confirm: post to @oak now")));
    expect(sent()[0]).not.toHaveProperty("shownMadeWithAi");
  });

  it("a newer version, or another label, arriving after the first press asks for Confirm again", async () => {
    read = async () => view(true);
    const r = await open(view(true));
    fireEvent.click(button("Publish now"));
    await act(async () => putShared(`/b/content/${id}`, view(false)));
    expect(button("Publish now")).toBeTruthy();
    fireEvent.click(button("Publish now"));
    read = async () => view(false, { latestVersion: 3 });
    await act(async () => r.rerender(panel({ version: 3 })));
    expect(button("Publish now")).toBeTruthy();
    expect(sent()).toEqual([]);
  });
});

it("a shorter text refused because someone saved first stays after its box goes, until it is removed", async () => {
  const long = view(true, { x: { ...view(true).x, needsPremium: true }, posted: { text: "Oak. ".repeat(80).trim() } });
  const draftBody = { hook: "", caption: long.posted.text, hashtags: [], slides: [], script: [], pinTitle: "", altText: "" };
  const editor = (status: string, version: number) => (
    <ReleasePanel base="/b" id={id} channel="X_POST" status={status} version={version} packageHash="h" qualityBlocked={false} perms={["publish.execute", "content.create"]} draftBody={draftBody} onChanged={() => {}} />
  );
  read = async () => long;
  putShared(`/b/content/${id}`, long);
  const r = render(editor("APPROVED", 2));
  await act(async () => {});
  fireEvent.change(screen.getByLabelText("Shorter text"), { target: { value: "Oak, short." } });
  posts = [async () => { throw new ApiError(409, "Someone saved a newer draft.", "draft.changed"); }];
  await act(async () => fireEvent.click(button("Save as draft v3")));
  expect(screen.getByRole("alert").textContent).toBe("Someone saved a newer draft.");
  expect(screen.queryByLabelText(/Your shorter text/)).toBeNull();
  read = async () => view(true, { latestVersion: 3, approvalValid: false });
  await act(async () => r.rerender(editor("AWAITING_APPROVAL", 3)));
  expect(screen.queryByLabelText("Shorter text")).toBeNull();
  expect((screen.getByLabelText("Your shorter text, not saved") as HTMLTextAreaElement).value).toBe("Oak, short.");
  fireEvent.click(button("Remove"));
  expect(screen.queryByLabelText(/Your shorter text/)).toBeNull();
});
