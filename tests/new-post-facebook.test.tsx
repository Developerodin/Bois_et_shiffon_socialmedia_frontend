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
    const channel = screen.getByLabelText("Channel");
    for (const [c, max] of [["X_POST", 4], ["LINKEDIN_POST", 10], ["THREADS_POST", 10], ["PINTEREST_PIN", 5]] as const) {
      fireEvent.change(channel, { target: { value: c } });
      expect(screen.getByText(new RegExp(`0 of ${max}`)), c).toBeTruthy();
    }
  });

  it("X past 280: a note and Create still on; past 5,000 it stops. A link counts 23, and Threads has no such note", () => {
    open();
    fireEvent.change(screen.getByLabelText("Channel"), { target: { value: "X_POST" } });
    const type = (value: string) => fireEvent.change(screen.getByLabelText("Text"), { target: { value } });
    const off = () => (screen.getByRole("button", { name: "Create post" }) as HTMLButtonElement).disabled;
    const premium = () => screen.queryByText("Over 280 characters needs X Premium.");
    type(`${"a".repeat(256)} https://example.com/${"b".repeat(60)}`);
    expect([screen.getByText("280/280").className.includes("text-destructive"), premium(), off()]).toEqual([false, null, false]);
    const live = document.getElementById("text-premium")!; // there before the note is, so it is announced
    expect(live.getAttribute("aria-live")).toBe("polite");
    for (const n of [281, 5000]) {
      type("a".repeat(n));
      expect(screen.getByText(`${n}/280`).className).not.toContain("text-destructive");
      expect([premium(), off()]).toEqual([live, false]);
      expect(screen.getByLabelText("Text").getAttribute("aria-describedby")).toBe("text-count text-premium");
    }
    type("a".repeat(5001));
    expect(screen.getByText("5001/5000").className).toContain("text-destructive");
    expect([premium(), off()]).toEqual([null, true]);
    type("a".repeat(501));
    fireEvent.change(screen.getByLabelText("Channel"), { target: { value: "THREADS_POST" } });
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
    fireEvent.change(channel, { target: { value: "FACEBOOK_POST" } });
    write();
    for (let i = 0; i < 5; i++) add();
    fireEvent.change(channel, { target: { value: "X_POST" } });
    expect(screen.getByText("This channel takes 4 images at most.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Create post" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a product draft starts from the first of them", () => {
    open();
    const channel = screen.getByLabelText("Channel");
    fireEvent.change(channel, { target: { value: "FACEBOOK_POST" } });
    add(); add();
    fireEvent.change(channel, { target: { value: "INSTAGRAM_POST" } });
    expect(screen.getByText("Only the first of your 2 pictures is used here.")).toBeTruthy();
  });
});

describe("New post: Instagram and Facebook together", () => {
  const both = () => {
    open();
    fireEvent.change(screen.getByLabelText("Channel"), { target: { value: "INSTAGRAM_AND_FACEBOOK" } });
    write();
  };
  const button = () => screen.getByRole("button", { name: "Create posts" }) as HTMLButtonElement;

  it("needs a picture, then makes a post on each with the same text and picture", async () => {
    both();
    expect(button().disabled).toBe(true);
    expect(screen.getByText("Instagram needs a picture.")).toBeTruthy();
    add();
    fireEvent.click(button());
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[0]).toMatchObject({ channel: "INSTAGRAM_POST", text: "Oak.", photoKeys: ["w/b/1.jpg"] });
    expect(bodies[1]).toEqual({ action: "addChannel" });
  });

  it("two pictures: a carousel on Instagram", async () => {
    both();
    add(); add();
    fireEvent.click(button());
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[0]!.channel).toBe("INSTAGRAM_CAROUSEL");
  });

  it("the second one fails: the saved Instagram post opens, so a retry can't double it", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      if (body) bodies.push(body);
      const refuse = body?.action === "addChannel";
      return new Response(JSON.stringify(refuse ? { title: "Busy" } : { id: "p" }), { status: refuse ? 500 : 201, headers: { "content-type": "application/json" } });
    }));
    const opened = vi.fn();
    const closed = vi.fn();
    render(<NewPostDialog base="/api/v1/workspaces/w/brands/b" canCreate open onOpenChange={closed} onCreated={opened} />);
    fireEvent.change(screen.getByLabelText("Channel"), { target: { value: "INSTAGRAM_AND_FACEBOOK" } });
    write();
    add();
    fireEvent.click(button());
    await waitFor(() => expect(opened).toHaveBeenCalledWith("p"));
    expect(closed).toHaveBeenCalledWith(false);
    expect(bodies).toHaveLength(2);
  });
});
