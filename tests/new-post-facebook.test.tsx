// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("a change to a one-image channel sends the first only, and says so", async () => {
    open();
    const channel = screen.getByLabelText("Channel");
    fireEvent.change(channel, { target: { value: "FACEBOOK_POST" } });
    write();
    add(); add();
    fireEvent.change(channel, { target: { value: "THREADS_POST" } });
    expect(screen.getByText("Only the first of your 2 pictures is used here.")).toBeTruthy();
    expect((await create()).photoKeys).toEqual(["w/b/1.jpg"]);
  });

  it("Remove on a one-image channel takes off the picture shown, not the others", async () => {
    open();
    const channel = screen.getByLabelText("Channel");
    fireEvent.change(channel, { target: { value: "FACEBOOK_POST" } });
    write();
    add(); add(); add();
    fireEvent.change(channel, { target: { value: "THREADS_POST" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    fireEvent.change(channel, { target: { value: "FACEBOOK_POST" } });
    expect((await create()).photoKeys).toEqual(["w/b/2.jpg", "w/b/3.jpg"]);
  });
});
