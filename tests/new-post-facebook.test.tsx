// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC", viewer: "UTC", set: true, known: true, failed: false, retry: () => {} }) }));
// Each opening of the picker hands over the next photo.
let n = 0;
vi.mock("@/components/library/library-picker", () => ({
  LibraryPicker: ({ open, onOpenChange, onUse }: { open: boolean; onOpenChange: (o: boolean) => void; onUse: (p: object) => void }) =>
    open ? <button onClick={() => { n += 1; onUse({ key: `w/b/${n}.jpg`, url: `https://s.example/${n}`, title: `Photo ${n}`, kind: null }); onOpenChange(false); }}>use next</button> : null,
}));

import { NewPostDialog } from "@/components/workspace/new-post-dialog";

/** New post on Facebook: up to 10 pictures, posted in the order the form shows. */
let bodies: Record<string, unknown>[];
beforeEach(() => {
  n = 0;
  bodies = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (typeof init?.body === "string") bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ id: "post1" }), { status: 201, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const open = (filter?: string) => render(<NewPostDialog base="/api/v1/workspaces/w/brands/b" canCreate open onOpenChange={() => {}} onCreated={() => {}} filter={filter} />);
const add = () => {
  fireEvent.click(screen.getByRole("button", { name: "Add from library" }));
  fireEvent.click(screen.getByText("use next"));
};
const write = () => fireEvent.change(screen.getByLabelText("Text"), { target: { value: "Oak." } });
/** The person's own words, for these channels only. */
const own = (...names: string[]) => {
  const select = screen.queryByLabelText("Channel");
  if (select) fireEvent.change(select, { target: { value: "WRITTEN" } });
  for (const box of screen.getAllByRole("checkbox") as HTMLInputElement[]) {
    const wanted = names.includes(box.parentElement!.textContent!.trim());
    if (box.checked !== wanted) fireEvent.click(box);
  }
};
const create = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Create post" }));
  await waitFor(() => expect(bodies).toHaveLength(1));
  return bodies[0]!;
};

describe("New post: several pictures on Facebook", () => {
  it("sends them in the order shown, after a move", async () => {
    open("FACEBOOK_POST");
    write();
    add(); add(); add();
    fireEvent.click(screen.getByRole("button", { name: "Move picture 3 earlier" }));
    expect(await create()).toMatchObject({ channel: "FACEBOOK_POST", photoKeys: ["w/b/1.jpg", "w/b/3.jpg", "w/b/2.jpg"] });
  });

  it("stays optional, and stops at 10", async () => {
    open("FACEBOOK_POST");
    write();
    expect((screen.getByRole("button", { name: "Create post" }) as HTMLButtonElement).disabled).toBe(false);
    for (let i = 0; i < 10; i++) add();
    expect((screen.getByRole("button", { name: "Add from library" }) as HTMLButtonElement).disabled).toBe(true);
    expect((await create()).photoKeys).toHaveLength(10);
  });

  it("X takes 4, LinkedIn and Threads 10, a pin 5", () => {
    open();
    for (const [c, max] of [["X", 4], ["LinkedIn", 10], ["Threads", 10], ["Pinterest", 5]] as const) {
      own(c);
      expect(screen.getByText(new RegExp(`0 of ${max}`)), c).toBeTruthy();
    }
  });

  it("X past 280: a note and Create still on; past 5,000 it stops. A link counts 23, and Threads has no such note", () => {
    open();
    own("X");
    const type = (value: string) => fireEvent.change(screen.getByLabelText("Text"), { target: { value } });
    const off = () => (screen.getByRole("button", { name: "Create post" }) as HTMLButtonElement).disabled;
    const premium = () => screen.queryByText("Over 280 characters needs X Premium.");
    type(`${"a".repeat(256)} https://example.com/${"b".repeat(60)}`);
    expect([screen.getByText("280/280").className.includes("text-destructive"), premium(), off()]).toEqual([false, null, false]);
    const live = document.getElementById("new-post-text-premium")!; // there before the note is, so it is announced
    expect(live.getAttribute("aria-live")).toBe("polite");
    for (const n of [281, 5000]) {
      type("a".repeat(n));
      expect(screen.getByText(`${n}/280`).className).not.toContain("text-destructive");
      expect([premium(), off()]).toEqual([live, false]);
      expect(screen.getByLabelText("Text").getAttribute("aria-describedby")).toBe("new-post-text-count new-post-text-premium");
    }
    type("a".repeat(5001));
    expect(screen.getByText("5001/5000").className).toContain("text-destructive");
    expect([premium(), off()]).toEqual([null, true]);
    type("a".repeat(501));
    own("Threads");
    expect(screen.getByText("501/500").className).toContain("text-destructive");
    expect([premium(), off()]).toEqual([null, true]);
  });

  it("LinkedIn says by hand only when the server does, or is too old to say; X always", async () => {
    const line = /Published by hand/;
    const opened = async (channel: object) => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ channels: [channel] }), { headers: { "content-type": "application/json" } })));
      open("LINKEDIN_POST");
      expect(screen.queryByText(line)).toBeNull();
      await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
      const said = !!screen.queryByText(line);
      cleanup();
      return said;
    };
    expect(await opened({ channel: "LINKEDIN_POST", byHand: true })).toBe(true);
    expect(await opened({ channel: "LINKEDIN_POST" })).toBe(true);
    expect(await opened({ channel: "LINKEDIN_POST", byHand: false })).toBe(false);
    open("X_POST");
    expect(screen.getByText(line)).toBeTruthy();
  });

  it("too many for the next channel: says so, and nothing is sent", () => {
    open();
    const channel = screen.getByLabelText("Channel");
    own("Facebook");
    write();
    for (let i = 0; i < 5; i++) add();
    own("X");
    expect(screen.getByText("This channel takes 4 images at most.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Create post" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a product draft starts from the first of them", () => {
    open();
    const channel = screen.getByLabelText("Channel");
    own("Facebook");
    add(); add();
    fireEvent.change(channel, { target: { value: "INSTAGRAM_POST" } });
    expect(screen.getByText("Only the first of your 2 pictures is used here.")).toBeTruthy();
  });
});
