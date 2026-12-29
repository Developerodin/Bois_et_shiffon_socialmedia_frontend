// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC", viewer: "UTC", set: true, known: true, failed: false, retry: () => {} }) }));
// Each opening of the picker hands over the next photo; `ext` is its type.
let n = 0;
let ext = "jpg";
/** More of the photo, like an upload's file name. */
let extra: object = {};
vi.mock("@/components/library/library-picker", () => ({
  LibraryPicker: ({ open, onOpenChange, onUse }: { open: boolean; onOpenChange: (o: boolean) => void; onUse: (p: object) => void }) =>
    open ? <button onClick={() => { n += 1; onUse({ key: `w/b/${n}.${ext}`, url: `https://s.example/${n}`, title: `Photo ${n}`, kind: null, ...extra }); onOpenChange(false); }}>use next</button> : null,
}));

import { NewPostDialog } from "@/components/workspace/new-post-dialog";
import { clearToasts, currentToasts } from "@/components/ui/toast";

/** New post for several channels: one text, a tab for each channel, and a save per channel. */
type Body = Record<string, unknown>;
type Call = { path: string; body: Body | null };
type Reply = { status: number; body: object };
let calls: Call[];
/** The server's answer to a call; undefined: the usual one. Throws: no answer. */
let answer: (c: Call) => Reply | undefined | Promise<Reply>;
const BASE = "/api/v1/workspaces/w/brands/b";
const created = vi.fn();
const changed = vi.fn();
const BOARDS = { accounts: [{ id: "a1", name: "Shop", boards: [{ id: "b1", name: "Oak" }] }] };
const problem = (status: number, detail: string, code?: string): Reply => ({ status, body: { title: "x", detail, code } });

beforeEach(() => {
  n = 0;
  extra = {};
  ext = "jpg";
  calls = [];
  answer = () => undefined;
  created.mockClear();
  changed.mockClear();
  clearToasts();
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const call = { path: String(input).replace(BASE, ""), body: typeof init?.body === "string" ? (JSON.parse(init.body) as Body) : null };
    calls.push(call);
    const usual: Reply = call.path === "/content/pinterest-boards" ? { status: 200, body: BOARDS }
      : call.path === "/content/summary" ? { status: 200, body: { channels: [] } }
      : { status: 201, body: call.body?.action ? { id: `${call.body.tick}-post`, repeated: false } : { id: "first" } };
    const r = (await answer(call)) ?? usual;
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const tick = (name: string) => fireEvent.click(screen.getByRole("checkbox", { name }));
const open = (...ticks: string[]) => {
  render(<NewPostDialog base={BASE} canCreate open onOpenChange={changed} onCreated={created} />);
  fireEvent.change(screen.getByLabelText("Channel"), { target: { value: "WRITTEN" } });
  for (const t of ticks) tick(t);
};
const add = (type = "jpg") => {
  ext = type;
  fireEvent.click(screen.getByRole("button", { name: "Add from library" }));
  fireEvent.click(screen.getByText("use next"));
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const shared = (value: string) => type("Text for every channel", value);
const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name: new RegExp(`^${name}`) }));
const value = (label: string) => (screen.getByLabelText(label) as HTMLTextAreaElement).value;
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const saves = () => calls.filter((c) => c.body && !c.path.endsWith("/shorten"));
const why = () => document.getElementById("new-post-problem")?.textContent ?? null;

describe("ticks", () => {
  it("none: asks for a channel; one: no tabs, and the post is sent as it always was", async () => {
    open();
    expect(why()).toBe("Choose at least one channel.");
    tick("Threads");
    expect(screen.queryByRole("tablist")).toBeNull();
    type("Text", " Oak. ");
    fireEvent.click(button("Create post"));
    await waitFor(() => expect(created).toHaveBeenCalledWith("first"));
    expect(saves()).toEqual([{ path: "/content", body: { channel: "THREADS_POST", text: "Oak.", photoKeys: [], requestId: expect.any(String) } }]);
    expect(currentToasts()).toEqual([]);
  });

  it("Instagram alone, two pictures: a carousel in the person's words", async () => {
    open("Instagram");
    type("Text", "Oak.");
    expect(button("Create post").disabled).toBe(true); // it needs a picture
    add(); add();
    fireEvent.click(button("Create post"));
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]!.body).toMatchObject({ channel: "INSTAGRAM_CAROUSEL", text: "Oak.", photoKeys: ["w/b/1.jpg", "w/b/2.jpg"] });
  });

  it("several: the first post with the group, then one addChannel each, in order; a double click saves once", async () => {
    open("X", "Facebook", "Instagram");
    shared("Oak.");
    add(); add();
    const go = button("Create 3 posts");
    fireEvent.click(go);
    fireEvent.click(go);
    await waitFor(() => expect(created).toHaveBeenCalledWith("first"));
    expect(saves().map((c) => c.path)).toEqual(["/content", "/content/first", "/content/first"]);
    const [first, ...rest] = saves().map((c) => c.body!);
    expect(first).toMatchObject({ channel: "INSTAGRAM_CAROUSEL", text: "Oak.", group: expect.any(String), requestId: expect.any(String) });
    expect(rest).toEqual(["facebook", "x"].map((t) => ({ action: "addChannel", tick: t, text: "Oak.", photoKeys: ["w/b/1.jpg", "w/b/2.jpg"] })));
    expect(currentToasts()[0]!.title).toBe("Created 3 posts: Instagram, Facebook and X");
  });
});

describe("the Instagram calendar", () => {
  it("starts on the AI post as before; Write it yourself has Instagram ticked and the others to add", async () => {
    render(<NewPostDialog base={BASE} canCreate open onOpenChange={changed} onCreated={created} filter="instagram" />);
    expect((screen.getByLabelText("Channel") as HTMLSelectElement).value).toBe("INSTAGRAM_POST");
    expect(button("Draft post")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Channel"), { target: { value: "WRITTEN" } });
    expect((screen.getAllByRole("checkbox") as HTMLInputElement[]).map((b) => b.checked)).toEqual([true, false, false, false, false, false]);
    tick("Threads");
    shared("Oak.");
    add();
    fireEvent.click(button("Create 2 posts"));
    await waitFor(() => expect(created).toHaveBeenCalledWith("first"));
    expect(saves().map((c) => c.body!.tick ?? c.body!.channel)).toEqual(["INSTAGRAM_POST", "threads"]);
  });
});

describe("a channel's tab", () => {
  it("follows the shared text until it is changed there, and can go back", async () => {
    open("Facebook", "Threads");
    shared("Oak.");
    tab("Threads");
    expect(value("Text on Threads")).toBe("Oak.");
    type("Text on Threads", "Oak, for Threads.");
    shared("Beech.");
    expect(value("Text on Threads")).toBe("Oak, for Threads.");
    tab("Facebook");
    expect(value("Text on Facebook")).toBe("Beech.");
    tab("Threads");
    fireEvent.click(button("Use the shared text"));
    expect(value("Text on Threads")).toBe("Beech.");
    expect(document.activeElement).toBe(screen.getByLabelText("Text on Threads"));
    type("Text on Threads", "Own again.");
    fireEvent.click(button("Create 2 posts"));
    await waitFor(() => expect(saves()).toHaveLength(2));
    expect(saves().map((c) => c.body!.text)).toEqual(["Beech.", "Own again."]);
  });

  it("counts and names its own problem; the form says which channel stops it", () => {
    open("Facebook", "Threads");
    shared("a".repeat(501));
    tab("Threads");
    expect(document.getElementById("new-post-text-threads-count")!.textContent).toContain("501");
    expect(screen.getByRole("tab", { name: /^Threads.*needs a change/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Facebook" })).toBeTruthy();
    expect(why()).toMatch(/^Threads: .*500/);
    expect(button("Create 2 posts").disabled).toBe(true);
  });

  it("asks which pictures to keep past its limit, and sends those in the post's order", async () => {
    open("Facebook", "X");
    shared("Oak.");
    for (let i = 0; i < 5; i++) add();
    expect(why()).toMatch(/^X: .*4/);
    tab("X");
    const boxes = () => within(screen.getByRole("tabpanel")).getAllByRole("checkbox");
    expect(boxes()).toHaveLength(5);
    fireEvent.click(boxes()[1]!);
    expect(why()).toBeNull();
    fireEvent.click(button("Create 2 posts"));
    await waitFor(() => expect(saves()).toHaveLength(2));
    expect(saves().map((c) => (c.body!.photoKeys as string[]).map((k) => k.at(-5)))).toEqual([["1", "2", "3", "4", "5"], ["1", "3", "4", "5"]]);
  });

  it("Instagram: its hashtags are counted, and a PNG has to be taken off there", () => {
    open("Instagram", "Facebook");
    shared("Oak #a #b #c #d #e #f");
    add(); add("png");
    tab("Instagram");
    expect(screen.getByText("6 of 5 hashtags.").className).toContain("text-destructive");
    expect(why()).toMatch(/^Instagram: .*hashtag/);
    shared("Oak #a");
    expect(why()).toMatch(/^Instagram: .*JPEG/);
    fireEvent.click(within(screen.getByRole("tabpanel")).getAllByRole("checkbox")[1]!);
    expect(why()).toBeNull();
  });
});

describe("pictures after a choice", () => {
  it("one added later reaches the channel; all taken off is said on the form, whatever tab is open", async () => {
    open("Facebook", "X");
    shared("Oak.");
    for (let i = 0; i < 5; i++) add();
    tab("X");
    const boxes = () => within(screen.getByRole("tabpanel")).getAllByRole("checkbox");
    for (const n of [1, 2, 3, 4]) fireEvent.click(boxes()[n]!);
    fireEvent.click(button("Remove picture 1"));
    tab("Facebook");
    expect(screen.getByText("No picture goes to X: the ones left were taken off there.")).toBeTruthy();
    add();
    expect(screen.queryByText(/No picture goes to X/)).toBeNull();
    fireEvent.click(button("Create 2 posts"));
    await waitFor(() => expect(saves()).toHaveLength(2));
    expect(saves()[1]!.body!.photoKeys).toEqual(["w/b/6.jpg"]);
  });

  it("Use all the pictures brings them back, and focus stays in the form", () => {
    open("Facebook", "Instagram");
    add(); add("png");
    tab("Instagram");
    const png = () => within(screen.getByRole("tabpanel")).getAllByRole("checkbox")[1] as HTMLInputElement;
    fireEvent.click(png());
    expect([png().checked, png().disabled]).toEqual([false, true]); // refused: it can't be ticked again
    fireEvent.click(button("Use all the pictures"));
    expect(png().checked).toBe(true);
    expect(document.activeElement).toBe(screen.getByLabelText("Text on Instagram"));
  });
});

it("a picture taken off a channel, removed from the post and added again reaches it", async () => {
  open("Facebook", "X");
  shared("Oak.");
  for (let i = 0; i < 5; i++) add();
  tab("X");
  fireEvent.click(within(screen.getByRole("tabpanel")).getAllByRole("checkbox")[4]!);
  fireEvent.click(button("Remove picture 5"));
  n = 4; // the picker hands over the same one
  add();
  expect(why()).toMatch(/^X: .*4/);
  fireEvent.click(button("Remove picture 1"));
  fireEvent.click(button("Create 2 posts"));
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[1]!.body!.photoKeys).toEqual([2, 3, 4, 5].map((i) => `w/b/${i}.jpg`));
});

describe("a second post", () => {
  it("opened again after one was made: new ids, nothing left of the first", async () => {
    const dialog = (o: boolean) => <NewPostDialog base={BASE} canCreate open={o} onOpenChange={changed} onCreated={created} filter="FACEBOOK_POST" />;
    const { rerender } = render(dialog(true));
    // A failed try first, so there is something left to forget.
    answer = () => { throw new TypeError("no answer"); };
    type("Text", "Oak.");
    fireEvent.click(button("Create post"));
    await screen.findByRole("alert");
    expect(document.activeElement).toBe(button("Try again"));
    answer = () => undefined;
    fireEvent.click(button("Try again"));
    await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
    rerender(dialog(false));
    rerender(dialog(true));
    expect(value("Text")).toBe("");
    type("Text", "Beech.");
    fireEvent.click(button("Create post"));
    await waitFor(() => expect(created).toHaveBeenCalledTimes(2));
    const [first, retry, second] = saves().map((c) => c.body!);
    expect(retry!.requestId).toBe(first!.requestId);
    expect(second!.text).toBe("Beech.");
    expect(second!.requestId).not.toBe(first!.requestId);
  });
});

describe("a post after one that was partly saved", () => {
  it("has no channel locked, and starts a group of its own", async () => {
    answer = (c) => (c.body?.tick === "threads" ? problem(409, "Busy.") : undefined);
    const dialog = (o: boolean) => <NewPostDialog base={BASE} canCreate open={o} onOpenChange={changed} onCreated={created} filter="FACEBOOK_POST" />;
    const { rerender } = render(dialog(true));
    tick("Threads");
    shared("Oak.");
    fireEvent.click(button("Create 2 posts"));
    await screen.findByRole("alert");
    rerender(dialog(false));
    rerender(dialog(true));
    expect(screen.getByRole("checkbox", { name: "Facebook" }).matches(":disabled")).toBe(false);
    tick("Threads");
    shared("Beech.");
    fireEvent.click(button("Create 2 posts"));
    await screen.findByRole("alert");
    const firsts = saves().filter((c) => c.path === "/content").map((c) => c.body!);
    expect(firsts.map((b) => b.text)).toEqual(["Oak.", "Beech."]);
    expect(firsts[0]!.group).not.toBe(firsts[1]!.group);
  });

  it("one that kept failing then is held again at its first unclear answer", async () => {
    answer = (c) => (c.body ? problem(500, "Broken.") : undefined);
    const dialog = (o: boolean) => <NewPostDialog base={BASE} canCreate open={o} onOpenChange={changed} onCreated={created} filter="FACEBOOK_POST" />;
    const { rerender } = render(dialog(true));
    const facebook = () => screen.getByRole("checkbox", { name: "Facebook" });
    type("Text", "Oak.");
    fireEvent.click(button("Create post"));
    await screen.findByRole("alert");
    fireEvent.click(button("Try again"));
    await waitFor(() => expect(facebook().matches(":disabled")).toBe(false));
    rerender(dialog(false));
    rerender(dialog(true));
    type("Text", "Beech.");
    fireEvent.click(button("Create post"));
    await screen.findByRole("alert");
    expect(facebook().matches(":disabled")).toBe(true);
  });

  it("its pictures can't be dragged while it is being saved", async () => {
    let finish!: (r: Reply) => void;
    answer = (c) => (c.path === "/content" ? new Promise<Reply>((r) => (finish = r)) : undefined);
    open("Facebook");
    type("Text", "Oak.");
    add(); add();
    const card = () => screen.getByRole("list", { name: "Pictures, in posting order" }).children[0]!.getAttribute("draggable");
    expect(card()).toBe("true");
    fireEvent.click(button("Create post"));
    expect(card()).toBe("false");
    await act(async () => finish({ status: 201, body: { id: "first" } }));
    expect(created).toHaveBeenCalledWith("first");
  });
});

describe("Pinterest", () => {
  it("Load again asks for the boards once more", async () => {
    let up = false;
    answer = (c) => (c.path.endsWith("pinterest-boards") && !up ? problem(502, "Down.") : undefined);
    open("Pinterest");
    up = true;
    fireEvent.click(await screen.findByRole("button", { name: "Load again" }));
    expect(await screen.findByLabelText(/^Board/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Link (where the pin leads)"));
  });

  it("asks for the boards only once it is ticked, and sends the one chosen with the title", async () => {
    open("Facebook");
    expect(calls.some((c) => c.path.endsWith("pinterest-boards"))).toBe(false);
    tick("Pinterest");
    shared("Oak.");
    add();
    expect(why()).toMatch(/^Pinterest: .*title/);
    type("Pin title", "Oak table");
    fireEvent.change(await screen.findByLabelText(/^Board/), { target: { value: "b1" } });
    fireEvent.click(button("Create 2 posts"));
    await waitFor(() => expect(saves()).toHaveLength(2));
    expect(saves()[1]!.body).toEqual({ action: "addChannel", tick: "pinterest", text: "Oak.", pinTitle: "Oak table", board: { id: "b1", name: "Oak" }, photoKeys: ["w/b/1.jpg"] });
    expect(calls.filter((c) => c.path.endsWith("pinterest-boards"))).toHaveLength(1);
  });

  it.each([
    ["not connected", { status: 200, body: { accounts: [] } }, /No Pinterest account is connected\. Choose the board when scheduling\./],
    ["not loaded", { status: 200, body: { accounts: [{ id: "a", name: "S", boards: null }] } }, /couldn’t be loaded\. Choose the board when scheduling\./],
    ["an older server", problem(404, "Not found"), /couldn’t be loaded\. Choose the board when scheduling\./],
  ])("%s: says why there is no board, and saves without one", async (_what, reply, text) => {
    answer = (c) => (c.path.endsWith("pinterest-boards") ? reply : undefined);
    open("Facebook", "Pinterest");
    expect(await screen.findByText(text)).toBeTruthy();
    shared("Oak.");
    add();
    type("Pin title", "Oak table");
    fireEvent.click(button("Create 2 posts"));
    await waitFor(() => expect(saves()).toHaveLength(2));
    expect(saves()[1]!.body).not.toHaveProperty("board");
    expect(saves()[1]!.body).not.toHaveProperty("pinLink");
  });

  it("several accounts: the boards are grouped by account", async () => {
    answer = (c) => (c.path.endsWith("pinterest-boards") ? { status: 200, body: { accounts: [...BOARDS.accounts, { id: "a2", name: "Atelier", boards: [{ id: "b2", name: "Beech" }] }] } } : undefined);
    open("Pinterest");
    const board = await screen.findByLabelText(/^Board/);
    expect([...board.querySelectorAll("optgroup")].map((g) => g.label)).toEqual(["Shop", "Atelier"]);
  });

  it("a pin alone on the Pinterest calendar: as before, no boards asked", async () => {
    render(<NewPostDialog base={BASE} canCreate open onOpenChange={changed} onCreated={created} filter="PINTEREST_PIN" />);
    type("Pin title", "Oak table");
    type("Description", "Oak.");
    add();
    fireEvent.click(button("Create post"));
    await waitFor(() => expect(created).toHaveBeenCalledWith("first"));
    expect(calls).toEqual([{ path: "/content", body: { channel: "PINTEREST_PIN", text: "Oak.", pinTitle: "Oak table", photoKeys: ["w/b/1.jpg"], requestId: expect.any(String) } }]);
  });
});

describe("Shorten", () => {
  it("for X past 280 shows the shorter text, which can be undone", async () => {
    answer = (c) => (c.path.endsWith("/shorten") ? { status: 200, body: { text: "Short oak.", length: 10, max: 280 } } : undefined);
    open("Facebook", "X");
    const long = "a".repeat(300);
    shared(long);
    tab("X");
    expect(why()).toBeNull(); // X takes it, with Premium
    fireEvent.click(button(/^Shorten/));
    await waitFor(() => expect(value("Text on X")).toBe("Short oak."));
    expect(calls.find((c) => c.path.endsWith("/shorten"))).toEqual({ path: "/content/shorten", body: { channel: "X_POST", text: long } });
    expect(value("Text for every channel")).toBe(long);
    fireEvent.click(button(/^Undo/));
    expect(value("Text on X")).toBe(long);
    expect(screen.queryByRole("button", { name: "Use the shared text" })).toBeNull(); // it follows again
  });

  it("holds the form still while it is asked, and is not offered for a text that fits or is past 5,000", async () => {
    let finish!: (r: Reply) => void;
    answer = (c) => (c.path.endsWith("/shorten") ? new Promise<Reply>((r) => (finish = r)) : undefined);
    open("X");
    type("Text", "a".repeat(280));
    expect(screen.queryByRole("button", { name: /Shorten/ })).toBeNull();
    type("Text", "a".repeat(5001));
    expect(screen.queryByRole("button", { name: /Shorten/ })).toBeNull();
    type("Text", "a".repeat(281));
    fireEvent.click(button(/^Shorten/));
    expect(button("Create post").disabled).toBe(true);
    expect(screen.getByLabelText("Text").matches(":disabled")).toBe(true);
    await act(async () => finish({ status: 200, body: { text: "Short.", length: 6, max: 280 } }));
    await waitFor(() => expect(button("Create post").disabled).toBe(false));
    expect(document.activeElement).toBe(screen.getByLabelText("Text"));
  });

  it("an answer after closing goes nowhere", async () => {
    let finish!: (r: Reply) => void;
    answer = (c) => (c.path.endsWith("/shorten") ? new Promise<Reply>((r) => (finish = r)) : undefined);
    const dialog = (o: boolean) => <NewPostDialog base={BASE} canCreate open={o} onOpenChange={changed} onCreated={created} filter="X_POST" />;
    const { rerender } = render(dialog(true));
    type("Text", "a".repeat(281));
    fireEvent.click(button(/^Shorten/));
    rerender(dialog(false));
    rerender(dialog(true));
    type("Text", "Another post.");
    await act(async () => finish({ status: 200, body: { text: "Short.", length: 6, max: 280 } }));
    expect(value("Text")).toBe("Another post.");
    expect(button("Create post").disabled).toBe(false);
  });

  it.each([
    [400, "shorten.keptTooLong", "The links and hashtags alone are over 500 characters. Remove some by hand first."],
    [422, "shorten.refused", "The AI couldn't shorten this text without changing its links."],
    [429, "shorten.personLimit", "You can shorten 20 texts an hour."],
    [429, "shorten.dailyLimit", "Your team has used today's AI requests."],
    [502, "shorten.unavailable", "The AI couldn't shorten this text."],
  ])("%i %s: the server's sentence, and the text stays", async (status, code, detail) => {
    answer = (c) => (c.path.endsWith("/shorten") ? problem(status, detail, code) : undefined);
    open("Threads");
    type("Text", "a".repeat(600));
    fireEvent.click(button(/^Shorten/));
    expect((await screen.findByRole("alert")).textContent).toBe(detail);
    expect(value("Text")).toBe("a".repeat(600));
  });
});

describe("some can't be saved", () => {
  /** Threads is refused until `ok`. */
  let ok: boolean;
  const refuse = () => {
    ok = false;
    answer = (c) => (c.body?.tick === "threads" && !ok ? problem(409, "Busy.") : undefined);
  };
  /** Threads is saved, but its first answer never comes; then the server says it was there. */
  let lost: boolean;
  const lose = () => {
    lost = true;
    answer = (c) => {
      if (c.body?.tick !== "threads") return undefined;
      if (lost) throw new TypeError("no answer");
      return { status: 200, body: { id: "threads-post", repeated: true } };
    };
  };

  it("stays open, locks the saved ones, and tries only the failed one again", async () => {
    refuse();
    open("Facebook", "Threads", "X");
    shared("Oak.");
    fireEvent.click(button("Create 3 posts"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/^Threads: /);
    expect(saves().map((c) => c.body!.tick ?? c.body!.channel)).toEqual(["FACEBOOK_POST", "threads", "x"]);
    expect([created.mock.calls.length, changed.mock.calls.length]).toEqual([0, 0]);
    expect(screen.getByText(/^Saved: Facebook and X\. Not saved yet: Threads\. Closing keeps the saved posts\./)).toBeTruthy();
    expect(screen.getByRole("tab", { name: /^Threads/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("checkbox", { name: "X" }).matches(":disabled")).toBe(true);
    tab("X");
    expect(screen.queryByLabelText("Text on X")).toBeNull();
    expect(screen.getByRole("link", { name: /Open it/ }).getAttribute("href")).toBe("/calendar?post=x-post");
    tab("Threads");
    type("Text on Threads", "Oak, again.");
    ok = true;
    fireEvent.click(button("Try again"));
    await waitFor(() => expect(created).toHaveBeenCalledWith("first"));
    expect(saves()).toHaveLength(4);
    expect(saves()[3]).toEqual({ path: "/content/first", body: { action: "addChannel", tick: "threads", text: "Oak, again.", photoKeys: [] } });
  });

  it("the first one fails: nothing else is sent, and trying again uses the same ids", async () => {
    let down = true;
    answer = () => (down ? problem(429, "Down.") : undefined);
    open("Facebook", "Threads");
    shared("Oak.");
    fireEvent.click(button("Create 2 posts"));
    await screen.findByRole("alert");
    expect(saves()).toHaveLength(1);
    down = false;
    fireEvent.click(button("Create 2 posts"));
    await waitFor(() => expect(created).toHaveBeenCalled());
    expect(saves()[1]).toEqual(saves()[0]);
  });

  it("one that may have been saved can't be unticked, and nothing says it wasn't", async () => {
    lose();
    open("Facebook", "Threads", "X");
    shared("Oak.");
    fireEvent.click(button("Create 3 posts"));
    await screen.findByRole("alert");
    expect(screen.getByRole("checkbox", { name: "Threads" }).matches(":disabled")).toBe(true);
    expect(screen.getByRole("checkbox", { name: "X" }).matches(":disabled")).toBe(false);
    const line = screen.getByText(/Threads may have been saved: press Try again, or check the calendar\./).textContent!;
    expect(line).toContain("Saved: Facebook. Not saved yet: X.");
    expect(within(screen.getByRole("tabpanel")).getByText(/^It may have been saved: /)).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" })[0]!);
    expect(currentToasts()[0]!.title).toBe("Threads may have been saved. Saved on Facebook, not on X");
  });

  it("a first one that always fails: after the second try it can be unticked, and it is still said that it may be there", async () => {
    answer = (c) => (c.body?.channel === "INSTAGRAM_POST" ? problem(500, "Broken.") : undefined);
    open("Instagram", "Facebook", "Threads");
    shared("Oak.");
    add();
    const instagram = () => screen.getByRole("checkbox", { name: "Instagram" });
    fireEvent.click(button("Create 3 posts"));
    await screen.findByRole("alert");
    expect(instagram().matches(":disabled")).toBe(true);
    fireEvent.click(button("Try again"));
    expect(await screen.findByText(/Instagram may have been saved: press Try again, untick Instagram to save the others, or check the calendar\./)).toBeTruthy();
    expect(instagram().matches(":disabled")).toBe(false);
    tick("Instagram");
    expect(screen.getByText(/Instagram may have been saved: check the calendar\./)).toBeTruthy();
    fireEvent.click(button("Create 2 posts"));
    await waitFor(() => expect(created).toHaveBeenCalledWith("first"));
    expect(saves().map((c) => c.body!.tick ?? c.body!.channel)).toEqual(["INSTAGRAM_POST", "INSTAGRAM_POST", "FACEBOOK_POST", "threads"]);
    expect(currentToasts()[0]).toMatchObject({ title: "Instagram may have been saved. Saved on Facebook and Threads", detail: "Check the calendar for Instagram before you write it again.", href: "/calendar", tone: "warning" });
  });

  it("the one left after unticking keeps the group, and closing instead says the other may be there", async () => {
    answer = (c) => (c.body?.channel === "FACEBOOK_POST" ? problem(500, "Broken.") : c.body ? problem(409, "Busy.") : undefined);
    open("Facebook", "Threads");
    shared("Oak.");
    fireEvent.click(button("Create 2 posts"));
    await screen.findByRole("alert");
    fireEvent.click(button("Try again"));
    await screen.findByText(/untick Facebook to save the others/);
    tick("Facebook");
    fireEvent.click(button("Create post"));
    await screen.findByText("Busy.");
    expect(saves()[2]!.body).toMatchObject({ channel: "THREADS_POST", group: saves()[0]!.body!.group });
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" })[0]!);
    expect(currentToasts()[0]!.title).toBe("Facebook may have been saved. Not on Threads");
  });

  it("the first one's answer is lost: it stays ticked, with the kind of post locked, and closing says so", async () => {
    answer = () => { throw new TypeError("no answer"); };
    open("Facebook", "Threads");
    shared("Oak.");
    fireEvent.click(button("Create 2 posts"));
    await screen.findByRole("alert");
    expect(screen.getByRole("checkbox", { name: "Facebook" }).matches(":disabled")).toBe(true);
    expect((screen.getByLabelText("Channel") as HTMLSelectElement).disabled).toBe(true);
    answer = () => undefined;
    fireEvent.click(button("Try again"));
    await waitFor(() => expect(created).toHaveBeenCalledWith("first"));
    expect(saves()[1]).toEqual(saves()[0]);
  });

  it("after a failure focus is on that channel's tab, and its message goes once its text changes", async () => {
    refuse();
    open("Facebook", "Threads");
    shared("Oak.");
    fireEvent.click(button("Create 2 posts"));
    await screen.findByRole("alert");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: /^Threads/ }));
    expect(screen.getByText("Not saved: Busy.")).toBeTruthy();
    type("Text on Threads", "Oak, again.");
    expect([screen.queryByRole("alert"), screen.queryByText(/^Not saved: /)]).toEqual([null, null]);
    expect(screen.getByRole("tab", { name: "Threads" })).toBeTruthy();
  });

  it("once one is saved the date and the kind of post are locked; a date that has passed is said to be dropped", async () => {
    refuse();
    open("Facebook", "Threads");
    shared("Oak.");
    const soon = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 16);
    const date = screen.getByLabelText("Date") as HTMLInputElement;
    fireEvent.change(date, { target: { value: soon.slice(0, 10) } });
    fireEvent.change(screen.getByLabelText("Time (24-hour)"), { target: { value: soon.slice(11) } });
    fireEvent.blur(screen.getByLabelText("Time (24-hour)"));
    fireEvent.click(button("Create 2 posts"));
    await screen.findByRole("alert");
    expect([date.matches(":disabled"), (screen.getByLabelText("Channel") as HTMLSelectElement).disabled]).toEqual([true, true]);
    expect(saves()[0]!.body!.scheduledFor).toBe(`${soon}:00.000Z`);
    expect(screen.getByText("The posts still to save get the date of the saved ones.")).toBeTruthy();
    expect(screen.getByText("Changes here no longer reach the saved posts.")).toBeTruthy();
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 4 * 3600_000);
    type("Text on Threads", "Oak, again.");
    expect(screen.getByText(/^This time has passed, so the posts still to save go to No date\./)).toBeTruthy();
    expect(button("Try again").disabled).toBe(false);
    now.mockRestore();
  });

  it("closing half way says what was saved and what wasn't", async () => {
    refuse();
    open("Facebook", "Threads");
    shared("Oak.");
    fireEvent.click(button("Create 2 posts"));
    await screen.findByRole("alert");
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" })[0]!);
    expect(changed).toHaveBeenCalledWith(false);
    expect(currentToasts()[0]).toMatchObject({ title: "Saved on Facebook, not on Threads", href: "/calendar?post=first", tone: "warning" });
  });

  it("there already, with other text: says so and waits, instead of closing as if it were saved", async () => {
    lose();
    open("Facebook", "Threads");
    shared("Oak.");
    fireEvent.click(button("Create 2 posts"));
    await screen.findByRole("alert");
    lost = false;
    type("Text on Threads", "Changed.");
    fireEvent.click(button("Try again"));
    expect(await screen.findByText(/Threads already had its post, so what you changed since may not be in it/)).toBeTruthy();
    expect(created).not.toHaveBeenCalled();
    // Closing is the same as Done: everything is saved.
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" })[0]!);
    expect(created).toHaveBeenCalledWith("first");
    expect(currentToasts()[0]!.title).toBe("Created 2 posts: Facebook and Threads");
    fireEvent.click(button("Done"));
    expect(created).toHaveBeenCalledTimes(2);
  });

  it("there already, with the same text: that is simply saved", async () => {
    lose();
    open("Facebook", "Threads");
    shared("Oak.");
    fireEvent.click(button("Create 2 posts"));
    await screen.findByRole("alert");
    lost = false;
    fireEvent.click(button("Try again"));
    await waitFor(() => expect(created).toHaveBeenCalledWith("first"));
  });
});

describe("under the calendar's product filter", () => {
  const OAK = { id: "p1", title: "Oak table — 120 cm", imageUrl: null, sku: null };
  const dialog = (product?: object) => <NewPostDialog base={BASE} canCreate open onOpenChange={changed} onCreated={created} product={product as typeof OAK} />;
  const pick = (channel: string) => fireEvent.change(screen.getByLabelText("Channel"), { target: { value: channel } });

  it("links the post to the product, and a new object for it on a later render keeps what was typed", async () => {
    const { rerender } = render(dialog({ ...OAK }));
    pick("WRITTEN");
    tick("Facebook");
    tick("Threads");
    shared("Oak.");
    rerender(dialog({ ...OAK }));
    expect(value("Text for every channel")).toBe("Oak.");
    expect(screen.getByText("Oak table")).toBeTruthy();
    fireEvent.click(button("Create 2 posts"));
    await waitFor(() => expect(created).toHaveBeenCalled());
    expect(saves().map((c) => c.body!.productId)).toEqual(["p1", undefined]);
  });

  it("an AI post with another product's photo keeps the filter's product too", async () => {
    render(dialog(OAK));
    fireEvent.click(button("Choose photo"));
    fireEvent.click(screen.getByText("use next"));
    expect(button("Remove Oak table").disabled).toBe(false);
    fireEvent.click(button("Draft post"));
    await waitFor(() => expect(created).toHaveBeenCalled());
    expect(saves()[0]!.body).toMatchObject({ product: { title: "Photo 1" }, productId: "p1" });
  });

  it("an AI post is never told an upload's file name", async () => {
    extra = { name: "IMG_4431" };
    render(dialog(OAK));
    fireEvent.click(button("Choose photo"));
    fireEvent.click(screen.getByText("use next"));
    fireEvent.click(button("Draft post"));
    await waitFor(() => expect(created).toHaveBeenCalled());
    expect(saves()[0]!.body).toMatchObject({ product: { title: "Photo 1" } });
    expect(JSON.stringify(saves())).not.toContain("IMG_4431");
  });

  it("can be taken off, and is back at the next opening", async () => {
    const { rerender } = render(dialog(OAK));
    fireEvent.click(button("Remove Oak table"));
    fireEvent.click(button("Choose photo"));
    fireEvent.click(screen.getByText("use next"));
    fireEvent.click(button("Draft post"));
    await waitFor(() => expect(created).toHaveBeenCalled());
    expect(saves()[0]!.body).not.toHaveProperty("productId");
    rerender(<NewPostDialog base={BASE} canCreate open={false} onOpenChange={changed} onCreated={created} product={OAK} />);
    rerender(dialog(OAK));
    expect(button("Remove Oak table")).toBeTruthy();
  });

  it("isn't shown for a story, which makes nothing here", () => {
    render(dialog(OAK));
    pick("INSTAGRAM_STORY");
    expect(screen.queryByText("Oak table")).toBeNull();
  });
});
