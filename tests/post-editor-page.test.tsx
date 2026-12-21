// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ request: vi.fn(), push: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({ usePathname: () => "/calendar/p1/edit", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: m.push, refresh: vi.fn() }) }));

import { ApiError } from "@/components/settings/api";
import { getUnsaved } from "@/components/context/unsaved";
import { creativeFields } from "@/components/workspace/draft-editor";
import { ownApprovalText } from "@/components/workspace/post-editor/editor-access";
import { PREVIEW_AFTER_MS } from "@/components/workspace/post-editor/live-preview";
import { PostEditorPage } from "@/components/workspace/post-editor/post-editor-page";
import { CHANNEL_SPEC } from "@/shared";

const PERMS = ["brand.read", "content.create", "content.approve", "project.members.manage"];
const item = (over: object = {}, body: object = {}) => ({
  id: "p1", title: "Oak table", channel: "LINKEDIN_POST", status: "AWAITING_APPROVAL", scheduledFor: "2026-12-18T09:00:00.000Z",
  latest: { version: 3, packageHash: "h", body: { hook: "Measure first", caption: "Oak.", hashtags: ["oak"], slides: [], script: [], pinTitle: "", altText: "", photoKeys: [], ...body }, photoUrls: [] }, ...over,
});
type Draft = { channel: string; body: { caption: string; youtube?: object } };
/** What the server answers; `previews` holds the preview reads, answered by each test. */
let post: ReturnType<typeof item>;
let saves: { action: string; body: Record<string, unknown> }[];
let saveAnswer: () => Promise<unknown>;
let byHand: boolean | undefined;
let previews: { draft: Draft; answer: (text?: string) => Promise<void>; fail: () => Promise<void> }[];
const view = (text: string) => ({ text, fields: {}, pictures: [], video: null, frames: [], story: null, readiness: null, timeZone: "UTC" });
const flush = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

let n = 0;
let brand: string;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-17T09:00:00Z") });
  brand = `b${++n}`;
  post = item();
  saves = [];
  previews = [];
  byHand = undefined;
  saveAnswer = async () => ({});
  m.push.mockClear();
  m.request.mockImplementation((url: string, init?: RequestInit) => {
    const sent = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.includes("time-zone")) return Promise.resolve({ timeZone: "UTC", timeZoneSet: true });
    if (url.includes("content?id=")) return Promise.resolve({ items: [post] });
    if (url.endsWith("/preview") && sent)
      return new Promise((ok, no) => {
        const draft = sent as Draft;
        previews.push({
          draft,
          answer: async (text = draft.body.caption) => {
            ok({ item: { ...post, channel: draft.channel, studio: false, connectionId: null, plannedBoardName: null }, brandName: "Bois", accounts: [], versions: [], unsaved: view(text), byHand });
            await flush();
          },
          fail: async () => {
            no(new ApiError(500, "The server had a problem."));
            await flush();
          },
        });
      });
    if (url.endsWith("/content/p1") && sent) {
      saves.push(sent);
      return saveAnswer();
    }
    if (url.endsWith("/content/p1")) return Promise.resolve({ latestVersion: 3, approvalValid: false, decisions: [], scheduledFor: post.scheduledFor });
    return new Promise(() => {});
  });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  m.request.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const open = async (perms = PERMS) => {
  const r = render(<PostEditorPage workspaceId="w" brandId={brand} postId="p1" perms={perms} />);
  await flush();
  return r;
};
const caption = () => screen.getByRole("textbox", { name: /^(Caption|Description)/ }) as HTMLTextAreaElement;
const type = (value: string) => fireEvent.change(caption(), { target: { value } });
const save = () => screen.getByRole("button", { name: /^(Save as v4|Saving)/ }) as HTMLButtonElement;
const previewArea = () => screen.getByRole("region", { name: "Preview" });

describe("the header", () => {
  it("has the way back, the whole title, where the post stands, its date and its version", async () => {
    await open();
    const header = document.querySelector("header")!;
    expect(within(header).getByRole("link", { name: "Back to the post" }).getAttribute("href")).toBe("/calendar?post=p1");
    const title = within(header).getByRole("button", { name: "Edit: Oak table" });
    fireEvent.click(title);
    expect(title.getAttribute("aria-expanded")).toBe("true");
    expect(header.textContent).toContain("Awaiting approval v3");
    expect(within(header).getByRole("button", { name: /Planned for .*18 Dec.* Change date/ })).toBeTruthy();
    expect(within(header).getByRole("button", { name: "Editing v3. Version history" })).toBeTruthy();
    expect(within(header).getByRole("button", { name: "Preview as it will look" })).toBeTruthy();
  });

  it("the date opens beside the draft: closing it asks nothing, and the typed text and its unsaved mark stay", async () => {
    await open();
    type("Oak, typed.");
    fireEvent.click(screen.getByRole("button", { name: /Change date/ }));
    await flush();
    expect(screen.getByRole("dialog").textContent).toContain("saved at once, apart from your draft");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await flush();
    expect(getUnsaved().prompt).toBeNull();
    expect(caption().value).toBe("Oak, typed.");
    expect(save().disabled).toBe(false);
  });

  it("a new date changes the header only: an untouched draft stays untouched", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Change date/ }));
    await flush();
    const dialog = screen.getByRole("dialog");
    saveAnswer = async () => {
      post = item({ scheduledFor: null });
      return {};
    };
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear date" }));
    await flush(50);
    expect(saves.map((s) => s.action)).toEqual(["set-date"]);
    expect(screen.getByRole("button", { name: "No date yet. Set date" })).toBeTruthy();
    expect(save().disabled).toBe(true);
    expect(screen.queryByText("Unsaved changes")).toBeNull();
  });

  it("a person who can't edit gets the reason and no draft preview", async () => {
    await open(["brand.read"]);
    expect(screen.queryByRole("form", { name: "Edit draft" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Preview as it will look" })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to the post" })).toBeTruthy();
  });
});

describe("the post's name", () => {
  const pencil = () => screen.getByRole("button", { name: "Change the name" });
  const dialog = () => screen.getByRole("dialog");
  const field = () => within(dialog()).getByRole("textbox", { name: "Name" }) as HTMLInputElement;
  const rename = async (title: string) => {
    fireEvent.click(pencil());
    fireEvent.change(field(), { target: { value: title } });
    fireEvent.submit(field().form!);
    await flush();
  };

  it("changes in the header, and the typed draft and its unsaved mark stay", async () => {
    await open();
    type("Oak, typed.");
    saveAnswer = async () => ({ title: "Elm table" });
    fireEvent.click(pencil());
    expect(field().value).toBe("Oak table");
    expect(dialog().textContent).toContain("only the post's name inside the app");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    expect(saves).toEqual([]);
    await rename(" Elm  table ");
    expect(saves).toEqual([{ action: "rename", from: "Oak table", title: " Elm  table " }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Edit: Elm table" })).toBeTruthy();
    expect(getUnsaved().prompt).toBeNull();
    expect(caption().value).toBe("Oak, typed.");
    expect(save().disabled).toBe(false);
  });

  it("renamed by someone else meanwhile: says so beside the field, shows that name, and saving again replaces it", async () => {
    await open();
    saveAnswer = async () => {
      throw new ApiError(409, "The name was changed to “Ash table” meanwhile. Save again to replace it.", "name.stale", { name: "Ash table" });
    };
    await rename("Elm table");
    expect(within(dialog()).getByRole("alert").textContent).toContain("Save again to replace it.");
    expect(field().value).toBe("Elm table");
    saveAnswer = async () => ({ title: "Elm table" });
    fireEvent.submit(field().form!);
    await flush();
    expect(saves[1]).toMatchObject({ from: "Ash table", title: "Elm table" });
  });

  it("the preview is read again with the new name, once", async () => {
    await open();
    await previews[0].answer();
    saveAnswer = async () => ({ title: "Elm table" });
    await rename("Elm table");
    await flush(PREVIEW_AFTER_MS);
    expect(previews).toHaveLength(2);
  });

  it("closed during a slow save and opened again: that save changes the name, and what is typed now stays", async () => {
    await open();
    let answer!: (v: unknown) => void;
    saveAnswer = () => new Promise((ok) => (answer = ok));
    await rename("Elm table");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    fireEvent.click(pencil());
    fireEvent.change(field(), { target: { value: "Ash table" } });
    answer({ title: "Elm table" });
    await flush();
    expect(field().value).toBe("Ash table");
    expect(screen.getByText("Edit: Elm table")).toBeTruthy();
    saveAnswer = async () => ({ title: "Ash table" });
    fireEvent.submit(field().form!);
    await flush();
    expect(saves[1]).toMatchObject({ from: "Elm table", title: "Ash table" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a slow save that fails after its dialog was closed says nothing in the next one", async () => {
    await open();
    let refuse!: (e: unknown) => void;
    saveAnswer = () => new Promise((_, no) => (refuse = no));
    await rename("Elm table");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    fireEvent.click(pencil());
    refuse(new ApiError(500, "The server had a problem."));
    await flush();
    expect(within(dialog()).queryByRole("alert")).toBeNull();
    expect(field().value).toBe("Oak table");
  });

  it("a pin that goes out with its name as the title: the reason instead of a field", async () => {
    post = item({ channel: "PINTEREST_PIN" }, { hook: "" });
    await open();
    fireEvent.click(pencil());
    expect(dialog().textContent).toContain("This pin has no title of its own");
    expect(within(dialog()).queryByRole("textbox")).toBeNull();
  });

  it("isn't offered to a person who can't edit", async () => {
    await open(["brand.read", "content.approve"]);
    expect(screen.queryByRole("button", { name: "Change the name" })).toBeNull();
  });
});

describe("the live preview", () => {
  it("reads at once, then once after typing stops, not per key", async () => {
    await open();
    expect(previews).toHaveLength(1);
    await previews[0].answer();
    for (const t of ["O", "Oa", "Oak 2"]) {
      type(t);
      await flush(200);
    }
    expect(previews).toHaveLength(1);
    await flush(600);
    expect(previews.map((p) => p.draft.body.caption)).toEqual(["Oak.", "Oak 2"]);
    // The last good one stays up meanwhile.
    expect(previewArea().textContent).toContain("Oak.");
    await previews[1].answer();
    expect(previewArea().textContent).toContain("Oak 2");
  });

  it("drops an answer to an older draft that arrives last", async () => {
    await open();
    type("Second");
    await flush(600);
    await previews[1].answer();
    await previews[0].answer("First, late");
    expect(previewArea().textContent).toContain("Second");
    expect(previewArea().textContent).not.toContain("First, late");
  });

  it("a failed read says so, keeps the last one and never stops a save; Try again reads the draft as it is now", async () => {
    await open();
    await previews[0].answer("Good one");
    type("Third");
    await flush(600);
    await previews[1].fail();
    expect(within(previewArea()).getByRole("alert").textContent).toContain("it shows an earlier edit");
    expect(previewArea().textContent).toContain("Good one");
    expect(save().disabled).toBe(false);
    fireEvent.click(within(previewArea()).getByRole("button", { name: "Try again" }));
    await flush(600);
    await previews[2].answer();
    expect(previewArea().textContent).toContain("Third");
    expect(within(previewArea()).queryByRole("alert")).toBeNull();
  });

  it("keeps what the post itself doesn't show: the count and that it is posted by hand", async () => {
    await open();
    expect(previewArea().textContent).toMatch(/\d+ \/ 3000 characters/);
    expect(previewArea().textContent).not.toContain("Posted by hand");
    await previews[0].answer();
    expect(previewArea().textContent).toContain("Posted by hand");
  });
  it("LinkedIn with a Page isn't said to be posted by hand", async () => {
    byHand = false;
    await open();
    await previews[0].answer();
    expect(previewArea().textContent).toMatch(/\d+ \/ 3000 characters/);
    expect(previewArea().textContent).not.toContain("Posted by hand");
  });
});

describe("why it needs editing", () => {
  it("shows the approver's note and what the check found, for this version only", async () => {
    post = item({ latest: { ...item().latest, review: { verdict: "CHANGES_REQUESTED", note: "Name the wood." }, check: { overall: "WARN", results: [{ check: "Alt text", status: "warn", note: "Missing.", fix: "Describe it." }, { check: "Length", status: "pass", note: "Fine." }] } } });
    await open();
    const why = screen.getByRole("region", { name: "Why it needs editing" });
    expect(why.textContent).toContain("Name the wood.");
    expect(why.textContent).toContain("Describe it.");
    expect(why.textContent).not.toContain("Fine.");
  });
  it("isn't there without either, or when the version was approved", async () => {
    post = item({ latest: { ...item().latest, review: { verdict: "APPROVED", note: "Nice" } } });
    await open();
    expect(screen.queryByRole("region", { name: "Why it needs editing" })).toBeNull();
  });
});

describe("what is posted and what isn't", () => {
  it.each([
    ["INSTAGRAM_POST", [], ["hook"]],
    ["INSTAGRAM_CAROUSEL", [], ["hook", "slides"]],
    ["INSTAGRAM_REEL", [], ["hook", "script"]],
    ["PINTEREST_PIN", [], []],
    ["YOUTUBE_VIDEO", [], []],
  ])("%s", (channel, posted, notes) => {
    expect(creativeFields(channel)).toEqual({ posted, notes });
  });
  it("follows CHANNEL_SPEC for every channel", () => {
    for (const [ch, spec] of Object.entries(CHANNEL_SPEC)) for (const f of creativeFields(ch).posted) expect(spec.notPosted).not.toContain(f);
  });
  it("groups them under their own heading", async () => {
    await open();
    expect(within(screen.getByRole("group", { name: "Notes for the team, not posted" })).getByLabelText(/^Hook/)).toBeTruthy();
  });
  it("a pin without a title says which one it goes out with", async () => {
    post = item({ channel: "PINTEREST_PIN" });
    await open();
    expect(screen.getByRole("textbox", { name: "Pin title" }).getAttribute("aria-describedby")).toBe("ed-pin-empty");
    expect(document.getElementById("ed-pin-empty")!.textContent).toContain("Measure first");
  });
});

describe("saving", () => {
  it("is off until something changed, and says who approves", async () => {
    await open();
    expect(save().disabled).toBe(true);
    type("New");
    expect(save().disabled).toBe(false);
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
    expect(screen.getByText(/Saving makes v4: it needs a fresh approval\. You can approve it yourself\./)).toBeTruthy();
  });

  it("a missing caption: focus goes to it, with the reason beside it and in the bar, until it is fixed", async () => {
    await open();
    type("");
    expect(caption().getAttribute("aria-invalid")).toBeNull();
    fireEvent.click(save());
    await flush();
    expect(saves).toEqual([]);
    expect(document.activeElement).toBe(caption());
    expect(caption().getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(caption().getAttribute("aria-describedby")!)!.textContent).toBe("Write a caption first.");
    expect(screen.getByRole("alert").textContent).toBe("Write a caption first.");
    type("Back");
    expect(caption().getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("YouTube's own rules point at their field", async () => {
    post = item({ channel: "YOUTUBE_VIDEO" }, { youtube: { title: "Oak", privacy: "public", tags: [] }, videoKey: "v.mp4" });
    await open();
    type("New");
    fireEvent.click(save());
    await flush();
    expect((document.activeElement as HTMLInputElement).name).toBe("yt-kids");
    expect(saves).toEqual([]);
  });

  it("a 409 keeps the typed text", async () => {
    await open();
    type("Mine");
    saveAnswer = () => Promise.reject(new ApiError(409, "A newer version was saved."));
    fireEvent.click(save());
    await flush();
    expect(screen.getByRole("alert").textContent).toBe("A newer version was saved. Your text is still here.");
    expect(caption().value).toBe("Mine");
    expect(m.push).not.toHaveBeenCalled();
  });

  it("the shell's own bar stays away: the page has its own", async () => {
    await open();
    type("Mine");
    expect(getUnsaved().entries).toMatchObject([{ label: "this draft", noBar: true }]);
  });
});

describe("who can approve what they save", () => {
  it.each([
    [["content.create"], "Someone with approval rights approves it."],
    [["content.approve"], "You can approve it yourself only if nobody else can."],
    [["content.approve", "project.members.manage"], "You can approve it yourself."],
    [["project.members.manage"], "Someone with approval rights approves it."],
  ])("%j", (perms, text) => expect(ownApprovalText(perms)).toBe(text));
});

describe("the pictures", () => {
  const keys = ["w/b/1.jpg", "w/b/2.jpg", "w/b/3.jpg"];
  const cards = () => [...screen.getByRole("list", { name: "Pictures, in posting order" }).children] as HTMLElement[];
  const order = () => cards().map((c) => c.dataset.key);
  const notes = () => (screen.getByLabelText(/^Slides/) as HTMLTextAreaElement).value;
  const dataTransfer = { setData: vi.fn(), effectAllowed: "" };
  beforeEach(() => {
    post = item({ channel: "INSTAGRAM_CAROUSEL" }, { photoKeys: keys, slides: ["A", "B", "C"] });
  });

  it("dragging one onto another's place moves it there, its note along, and saves that order", async () => {
    await open();
    fireEvent.dragStart(cards()[2], { dataTransfer });
    fireEvent.dragOver(cards()[0], { dataTransfer });
    fireEvent.drop(cards()[0], { dataTransfer });
    expect(order()).toEqual([keys[2], keys[0], keys[1]]);
    expect(cards().map((c) => c.textContent)).toEqual(["Cover", "2", "3"]);
    expect(notes()).toBe("C\nA\nB");
    fireEvent.click(save());
    await flush();
    expect(saves[0].body).toMatchObject({ photoKeys: [keys[2], keys[0], keys[1]], slides: ["C", "A", "B"] });
  });

  it("dropped where it was, or let go elsewhere, changes nothing", async () => {
    await open();
    fireEvent.dragStart(cards()[1], { dataTransfer });
    fireEvent.drop(cards()[1], { dataTransfer });
    fireEvent.dragStart(cards()[1], { dataTransfer });
    fireEvent.dragEnd(cards()[1], { dataTransfer });
    fireEvent.drop(cards()[0], { dataTransfer });
    expect(order()).toEqual(keys);
    expect(save().disabled).toBe(true);
  });

  it("with the buttons, focus follows the picture; at the end it takes the button that still works", async () => {
    await open();
    const later = screen.getByRole("button", { name: "Move picture 1 later" });
    later.focus();
    fireEvent.click(later);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Move picture 2 later" }));
    fireEvent.click(document.activeElement!);
    expect(order()).toEqual([keys[1], keys[2], keys[0]]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Move picture 3 earlier" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove picture 3" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove picture 2" }));
    expect(notes()).toBe("B\nC");
  });
});

describe("the products", () => {
  it("shows the chosen ones only, and reads the catalogue once Add products is pressed", async () => {
    post = { ...item(), productIds: ["x"], products: [{ id: "x", name: "Oak chair" }] } as never;
    await open();
    const reads = () => m.request.mock.calls.filter(([u]) => String(u).includes("/products?")).length;
    await flush(1000);
    expect(screen.getByText("Oak chair")).toBeTruthy();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(reads()).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Add products" }));
    expect(document.activeElement).toBe(screen.getByRole("searchbox"));
    expect(reads()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add products" }));
    expect(save().disabled).toBe(true);
  });
});

describe("Edit or Preview on a narrow page", () => {
  const show = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: "Show" })).getByRole("radio", { name }));
  const hidden = (el: Element) => !!el.closest(String.raw`.\@max-\[724px\]\/ed\:hidden`);

  it("keeps the typed text and how far each was scrolled", async () => {
    const main = document.createElement("main");
    main.id = "content";
    document.body.append(main);
    render(<PostEditorPage workspaceId="w" brandId={brand} postId="p1" perms={PERMS} />, { container: main });
    await flush();
    expect(hidden(caption())).toBe(false);
    expect(hidden(previewArea())).toBe(true);
    type("Kept");
    main.scrollTop = 400;
    show("Preview");
    expect(hidden(previewArea())).toBe(false);
    expect(main.scrollTop).toBe(0);
    show("Edit");
    expect(main.scrollTop).toBe(400);
    expect(caption().value).toBe("Kept");
    cleanup();
    main.remove();
  });

  it("a problem with a field goes back to Edit, then to the field", async () => {
    await open();
    type("");
    show("Preview");
    fireEvent.click(save());
    await flush();
    expect(hidden(caption())).toBe(false);
    expect(document.activeElement).toBe(caption());
  });
});

describe("Ctrl+S", () => {
  /** False when the browser's own dialog was stopped. */
  const press = (over: object = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key: "s", ctrlKey: true, ...over });
  it("saves when Save would, once, and never opens the browser's dialog", async () => {
    await open();
    expect(press()).toBe(false);
    expect(saves).toEqual([]);
    type("New");
    saveAnswer = () => new Promise(() => {});
    expect(press({ ctrlKey: false, metaKey: true, key: "S" })).toBe(false);
    await flush();
    expect(press()).toBe(false);
    expect(saves).toHaveLength(1);
  });
  it("leaves other keys alone, and waits while a dialog is open", async () => {
    await open();
    type("New");
    expect(press({ ctrlKey: false })).toBe(true);
    expect(press({ shiftKey: true })).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Change date/ }));
    await flush();
    expect(press()).toBe(false);
    expect(saves).toEqual([]);
  });
  it("is gone with the page", async () => {
    const { unmount } = await open();
    unmount();
    expect(press()).toBe(true);
  });
});
