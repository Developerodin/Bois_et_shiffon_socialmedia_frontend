// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/calendar" }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandTimes: () => ({ fmt: () => "11:42" }) }));

const left = vi.hoisted(() => vi.fn());
vi.mock("@/lib/recent", () => ({ clearAllRecent: left }));

import { request } from "@/components/settings/api";
import { ReportForm, useReport } from "@/components/support/report-form";
import { PostMessages, TellTeam, usePostMessages } from "@/components/workspace/post-messages";
import { fetchShared, putShared } from "@/components/workspace/use-job";
import type { PostMessageDto, PostMessagesDto } from "@/shared";

let post = 0;
let url = "";
const base = "/api/v1/workspaces/w/brands/b";
const msg = (id: string, over: Partial<PostMessageDto> = {}): PostMessageDto => ({ id, body: `text ${id}`, at: "2026-12-25T10:42:00.000Z", by: "Vera Viewer", mine: false, byClient: false, gone: false, to: null, forClient: false, answerTo: { names: ["Vera Viewer"], client: false }, ...over });
const fromClient = (id: string, over: Partial<PostMessageDto> = {}) => msg(id, { by: "Clara Client", byClient: true, answerTo: { names: ["Clara Client"], client: true }, ...over });
/** A colleague wrote to the client: an answer to it reaches the client, not the colleague. */
const toClient = (id: string) => msg(id, { by: "Max Manager", forClient: true, to: "Clara Client", answerTo: { names: ["Clara Client"], client: true } });
const thread = (over: Partial<PostMessagesDto> = {}): PostMessagesDto => ({ messages: [], more: false, to: ["Cleo Check"], toKind: "owner", clients: [], ...over });
const clara = { id: "c1", name: "Clara Client" };
const carl = { id: "c2", name: "Carl Client" };

let current: PostMessagesDto | number;
let answers: ((body: Record<string, unknown>) => Response | Promise<Response>)[];
let sent: Record<string, unknown>[];
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const refuse = (status: number, detail: string) => () => json({ detail }, status);

function Page({ id }: { id: string }) {
  const t = usePostMessages(base, id, "k");
  return (
    <>
      <PostMessages thread={t} base={base} />
      <TellTeam thread={t} />
    </>
  );
}
/** Twice: React renders at the end of the first, and the closed window gives the focus back after that. */
const settle = async () => {
  for (let i = 0; i < 2; i++) await act(() => new Promise<void>((r) => setTimeout(r, 10)));
};
const show = async (t: PostMessagesDto | number) => {
  current = t;
  const view = render(<Page id={`p${post}`} />);
  await settle();
  return view;
};
/** Another read brings this. */
const arrives = (t: PostMessagesDto) => act(() => putShared(url, t));

beforeEach(() => {
  url = `${base}/content/p${++post}/messages`;
  sent = [];
  answers = [];
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return typeof current === "number" ? json({}, current) : json(current);
    const body = JSON.parse(String(init.body));
    sent.push(body);
    return (answers.shift() ?? (() => json({ ...(current as PostMessagesDto), messages: [...(current as PostMessagesDto).messages, msg("new", { mine: true, by: "Me", body: String(body.text), to: "Cleo Check", answerTo: null })] }, 201)))(body);
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const button = () => screen.getByRole("button", { name: /^(Tell the team|Write another message)$/ });
const openWindow = async () => {
  fireEvent.click(button());
  await settle();
  return within(screen.getByRole("dialog"));
};
const text = () => screen.getByLabelText("Your message") as HTMLTextAreaElement;
const write = (value: string) => fireEvent.change(text(), { target: { value } });
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};
const box = () => screen.queryByRole("textbox", { name: "Your answer" }) as HTMLTextAreaElement | null;
const answer = (value: string) => fireEvent.change(box()!, { target: { value } });
const line = () => document.getElementById(box()!.getAttribute("aria-describedby")!.split(" ")[0]!)!.textContent;
const CHOOSE_ANSWER = "Choose who your answer is for: press Answer beside a message.";

describe("Tell the team", () => {
  it.each<[string, Partial<PostMessagesDto>, string, string]>([
    ["whoever looks after the post", {}, "Cleo Check", "Looks after this post. Gets a notice in the app."],
    ["one admin", { to: ["Asha Rao"], toKind: "admins" }, "Asha Rao", "Runs this project. Gets a notice in the app."],
    ["several admins", { to: ["Asha Rao", "Ben Fox", "Mia Lund", "Tom Ek"], toKind: "admins" }, "Asha Rao, Ben Fox and 2 more", "Run this project. Each gets a notice in the app."],
    ["the people who work on posts", { to: ["Ben Fox", "Mia Lund"], toKind: "workers" }, "Ben Fox and Mia Lund", "Work on posts here. Each gets a notice in the app."],
  ])("says before sending that it goes to %s", async (_who, over, names, why) => {
    await show(thread(over));
    const w = await openWindow();
    expect(w.getByText(names)).toBeTruthy();
    expect(w.getByText(why)).toBeTruthy();
    expect(w.getByText("Your name and a link to this post go with it. The post itself doesn’t change.")).toBeTruthy();
    expect(document.activeElement).toBe(text());
  });

  it("sends once, closes, shows the message and says who got it", async () => {
    await show(thread());
    await openWindow();
    write("  The size is wrong ");
    await press("Send");
    expect(sent).toEqual([{ text: "The size is wrong", requestId: expect.any(String) }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("The size is wrong")).toBeTruthy();
    expect(screen.getByText("Sent to Cleo Check.")).toBeTruthy();
    expect(button().textContent).toBe("Write another message");
    expect(document.activeElement).toBe(button());
    await openWindow();
    expect(text().value).toBe("");
  });

  it("asks for a text", async () => {
    await show(thread());
    await openWindow();
    await press("Send");
    expect(screen.getByRole("alert").textContent).toBe("Write your message.");
    expect(sent).toEqual([]);
  });

  it("keeps the text after a failure and a close, and sends it again as the same message; changed, as a new one", async () => {
    await show(thread());
    answers = [refuse(500, "x"), refuse(500, "x")];
    await openWindow();
    write("Wrong size");
    await press("Send");
    expect(screen.getByRole("alert").textContent).toBe("We couldn’t send your message. It’s still here; try again in a moment.");
    await press("Cancel");
    expect(screen.queryByRole("dialog")).toBeNull();
    await openWindow();
    expect(text().value).toBe("Wrong size");
    await press("Send");
    write("Wrong size!");
    await press("Send");
    const ids = sent.map((b) => b.requestId);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("the same text later on is a new message", async () => {
    await show(thread());
    for (let i = 0; i < 2; i++) {
      await openWindow();
      write("Hello");
      await press("Send");
    }
    expect(sent[1]!.requestId).not.toBe(sent[0]!.requestId);
  });

  it("a deleted post says so and keeps the text", async () => {
    await show(thread());
    answers = [refuse(404, "Post not found")];
    await openWindow();
    write("Wrong size");
    await press("Send");
    expect(screen.getByRole("alert").textContent).toBe("This post was deleted, so your message wasn’t sent. Copy it if you still need it.");
    expect(text().value).toBe("Wrong size");
  });

  it("tells the team that clients don't see it once a client has written; never tells a client so", async () => {
    await show(thread({ messages: [fromClient("m1", { answerTo: null })] }));
    expect((await openWindow()).getByText(/Only your team sees this\. Clients don’t\./)).toBeTruthy();
    cleanup();
    url = `${base}/content/p${++post}/messages`;
    await show(thread({ messages: [fromClient("m1", { mine: true, answerTo: null })] }));
    expect((await openWindow()).queryByText(/Clients don’t/)).toBeNull();
  });

  it("a session that ends doesn't take the page away while the window is open, nor after closing it with a text", async () => {
    await show(thread());
    const signedOut = async () => {
      vi.mocked(fetch).mockResolvedValueOnce(json({}, 401));
      await act(async () => void (await request("/api/v1/bell").catch(() => undefined)));
    };
    await openWindow();
    await signedOut();
    write("Wrong size");
    await press("Cancel");
    await signedOut();
    expect(left).not.toHaveBeenCalled();
    await openWindow();
    write("");
    await press("Cancel");
    await signedOut();
    expect(left).toHaveBeenCalled();
  });

  it("isn't there when nobody would get it, nor with an older server", async () => {
    await show(thread({ to: [] }));
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    url = `${base}/content/p${++post}/messages`;
    const { container } = await show(404);
    expect(container.textContent).toBe("");
  });
});

describe("the messages", () => {
  it("show as plain text, with who wrote them, who got mine and what a client can see", async () => {
    const { container } = await show(thread({ messages: [
      msg("a", { body: "<b>bold</b>\nnext" }),
      toClient("b"),
      msg("c", { mine: true, by: "Me", to: null, answerTo: null }),
    ] }));
    expect(container.querySelector("b")).toBeNull();
    expect(screen.getByText(/<b>bold<\/b>/).className).toContain("whitespace-pre-wrap");
    const [a, b, c] = screen.getAllByRole("listitem");
    expect(a!.textContent).toContain("Vera Viewer·11:42");
    expect(b!.textContent).toContain("Clara Client can see this");
    expect(c!.textContent).toContain("You·11:42·sent to the team");
  });
  it("tag a client, and say who isn't on the business any more", async () => {
    await show(thread({ messages: [fromClient("a"), msg("b", { by: "A team member", gone: true, answerTo: null })] }));
    const [a, b] = screen.getAllByRole("listitem");
    expect(a!.textContent).toContain("Clara ClientClient");
    expect(b!.textContent).toContain("A team member(no longer on this business)");
  });
  it("only the newest three at first, then all", async () => {
    await show(thread({ more: true, messages: ["1", "2", "3", "4", "5"].map((n) => msg(n)) }));
    expect(screen.getAllByRole("listitem").map((l) => l.textContent!.match(/text \d/)![0])).toEqual(["text 3", "text 4", "text 5"]);
    expect(screen.queryByText("Only the newest 200 messages show.")).toBeNull();
    await press("Show earlier messages (2)");
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("Only the newest 200 messages show.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Messages" }));
  });
  it("a failed read says so and can be tried again", async () => {
    await show(500);
    expect(screen.getByRole("alert").textContent).toContain("Couldn’t load the messages.");
    current = thread({ messages: [msg("a")] });
    await press("Try again");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("the answer box", () => {
  it("starts on the newest message to answer, and names who reads it", async () => {
    await show(thread({ messages: [msg("a"), fromClient("b")] }));
    expect(line()).toBe("Answer to Clara Client (client). Clara Client will see this.");
    answer("206 is right");
    await press("Send");
    expect(sent).toEqual([{ text: "206 is right", requestId: expect.any(String), replyTo: "b", client: true }]);
    expect(box()!.value).toBe("");
  });
  it("never starts on a colleague's message to a client; its Answer button names the client", async () => {
    await show(thread({ messages: [msg("a"), toClient("b")] }));
    expect(line()).toBe("Answer to Vera Viewer");
    cleanup();
    url = `${base}/content/p${++post}/messages`;
    await show(thread({ messages: [toClient("b")] }));
    expect(box()).toBeNull();
    await press("Answer Clara Client");
    expect(line()).toBe("Answer to Clara Client (client). Clara Client will see this.");
    expect(document.activeElement).toBe(box());
  });
  it("isn't there for someone who can't answer", async () => {
    await show(thread({ messages: [msg("a", { answerTo: null })] }));
    expect(box()).toBeNull();
    expect(screen.queryByRole("button", { name: /^Answer/ })).toBeNull();
  });
  it("for a client: an answer to the person who wrote to them", async () => {
    await show(thread({ messages: [msg("a", { by: "Max Manager", answerTo: { names: ["Max Manager"], client: false } })] }));
    expect(box()!.placeholder).toBe("Write an answer to Max Manager");
    answer("260");
    await press("Send");
    expect(sent[0]).toMatchObject({ replyTo: "a", client: false });
  });
  it("a client's message that arrives while typing doesn't take the answer over", async () => {
    await show(thread({ messages: [msg("a")] }));
    answer("Between us: ");
    arrives(thread({ messages: [msg("a"), fromClient("b")] }));
    expect(line()).toBe("Answer to Vera Viewer");
    await press("Send");
    expect(sent[0]).toMatchObject({ replyTo: "a", client: false });
  });
  it.each([
    ["a colleague became a client", false, true],
    ["a client became a colleague", true, false],
  ])("%s while typing: the text stays, nobody is chosen and Send sends nothing until Answer is pressed", async (_why, before, after) => {
    await show(thread({ messages: [msg("a", { answerTo: { names: ["Vera Viewer"], client: before } })] }));
    answer("Between us");
    const now = thread({ messages: [msg("a", { answerTo: { names: ["Vera Viewer"], client: after } })] });
    arrives(now);
    current = now;
    expect(box()!.value).toBe("Between us");
    expect(line()).toBe(CHOOSE_ANSWER);
    await press("Send");
    expect(sent).toEqual([]);
    expect(screen.getByRole("alert").textContent).toBe(CHOOSE_ANSWER);
    // What was true before is true again: still only a press decides.
    arrives(thread({ messages: [msg("a", { answerTo: { names: ["Vera Viewer"], client: before } })] }));
    expect(line()).not.toContain("Answer to");
    arrives(now);
    await press("Answer Vera Viewer");
    await press("Send");
    expect(sent).toEqual([{ text: "Between us", requestId: expect.any(String), replyTo: "a", client: after }]);
  });
  it.each([[false], [true]])("the server says who it goes to has changed (client before: %s): the same", async (before) => {
    await show(thread({ messages: [msg("a", { answerTo: { names: ["Vera Viewer"], client: before } })] }));
    answer("Between us");
    answers = [refuse(409, "Who gets this answer has changed. Check it, then send again.")];
    await press("Send");
    expect(box()!.value).toBe("Between us");
    expect(screen.getByRole("alert").textContent).toBe("Who gets this answer has changed. Check it, then send again.");
    expect(line()).toBe(CHOOSE_ANSWER);
    await press("Send");
    expect(sent).toHaveLength(1);
  });
  it("someone who may no longer answer: what they may not see goes, the text stays, and nothing asks for a button that isn't there", async () => {
    const GONE = "You can’t answer here any more. Copy your text if you still need it.";
    await show(thread({ messages: [msg("a"), fromClient("b")], clients: [{ ...clara, email: "clara@example.com" }] }));
    answer("Between us");
    answers = [refuse(403, "You can't answer or write to this person here.")];
    current = thread({ messages: [msg("mine", { mine: true, byClient: true, answerTo: null })] });
    await press("Send");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByText("text a")).toBeNull();
    expect(box()!.value).toBe("Between us");
    expect(line()).toBe(GONE);
    await press("Send");
    expect(sent).toHaveLength(1);
    // Nothing left to read at all: still the text.
    arrives(thread());
    expect(box()!.value).toBe("Between us");
    expect(screen.getByRole("alert").textContent).toBe(GONE);
    answer("");
    expect(box()).toBeNull();
    expect(screen.queryByRole("heading", { name: "Messages" })).toBeNull();
  });
  it("a retry is the same message", async () => {
    await show(thread({ messages: [msg("a")] }));
    answers = [refuse(500, "x")];
    answer("Yes");
    await press("Send");
    await press("Send");
    expect(sent[1]).toEqual(sent[0]);
  });
});

describe("writing to a client first", () => {
  const withClients = (over: Partial<PostMessagesDto> = {}) => thread({ clients: [clara, carl], ...over });
  const radio = (name: RegExp) => screen.getByRole("radio", { name }) as HTMLInputElement;
  const checked = () => (screen.getAllByRole("radio") as HTMLInputElement[]).filter((r) => r.checked).map((r) => r.value);

  it("no choice without clients", async () => {
    await show(thread());
    const w = await openWindow();
    expect(w.queryByRole("radio")).toBeNull();
    expect(w.getByRole("heading", { name: "Tell the team" })).toBeTruthy();
  });

  it.each<[Partial<PostMessagesDto>, RegExp]>([
    [{}, /^The team\s*Goes to Cleo Check, who looks after this post$/],
    [{ to: ["Asha Rao", "Ben Fox"], toKind: "admins" }, /^The team\s*Goes to Asha Rao and Ben Fox, who run this project$/],
    [{ to: ["Ben Fox", "Mia Lund"], toKind: "workers" }, /^The team\s*Goes to Ben Fox and Mia Lund, who work on posts here$/],
  ])("says who the team is (%#)", async (over, name) => {
    await show(withClients(over));
    const w = await openWindow();
    expect(w.getByRole("heading", { name: "Write a message" })).toBeTruthy();
    expect(radio(name).checked).toBe(true);
    expect(document.activeElement).toBe(text());
  });

  it("starts on the team at every opening, also with a text left, and changes the note and the button with the choice", async () => {
    await show(withClients());
    await openWindow();
    expect(screen.getByText("Only your team sees this. Clients don’t.").getAttribute("role")).toBe("status");
    write("Which size?");
    fireEvent.click(radio(/^Clara Client/));
    expect(screen.getByText("Clara Client will read this. Other clients won’t see it.").getAttribute("role")).toBe("status");
    expect(screen.getByRole("button", { name: "Send to Clara Client" })).toBeTruthy();
    await press("Cancel");
    await openWindow();
    expect(text().value).toBe("Which size?");
    expect(checked()).toEqual(["team"]);
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
    fireEvent.click(radio(/^Clara Client/));
    await press("Send to Clara Client");
    expect(sent).toEqual([{ text: "Which size?", requestId: expect.any(String), clientId: "c1" }]);
  });

  it("close, open, the same client and text: the same message; another person: a new one", async () => {
    await show(withClients());
    answers = [refuse(500, "x"), refuse(500, "x"), refuse(500, "x")];
    await openWindow();
    write("Which size?");
    fireEvent.click(radio(/^Clara Client/));
    await press("Send to Clara Client");
    await press("Cancel");
    await openWindow();
    fireEvent.click(radio(/^Clara Client/));
    await press("Send to Clara Client");
    fireEvent.click(radio(/^Carl Client/));
    await press("Send to Carl Client");
    const ids = sent.map((b) => b.requestId);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("two clients with one name: the address in the choice, the note and the button's name, nowhere else", async () => {
    await show(withClients({ clients: [{ ...clara, email: "clara@example.com" }, { id: "c2", name: "Clara Client", email: "clara@other.example" }] }));
    await openWindow();
    fireEvent.click(radio(/clara@example\.com · Gets a notice and can answer here/));
    expect(screen.getByText("Clara Client (clara@example.com) will read this. Other clients won’t see it.")).toBeTruthy();
    const button = screen.getByRole("button", { name: "Send to Clara Client, clara@example.com" });
    expect(button.textContent).toBe("Send to Clara Client");
    write("Hi");
    answers = [() => json(withClients({ messages: [msg("n", { mine: true, forClient: true, to: "Clara Client", answerTo: { names: ["Clara Client"], client: true } })] }), 201)];
    await press("Send to Clara Client, clara@example.com");
    expect(screen.getByText("Sent to Clara Client.")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("@example.com");
  });

  it("the client is gone when it is sent: the text stays, nothing is chosen and Send doesn't send", async () => {
    const gone = "This person isn't a client on this project any more, so your message wasn't sent.";
    await show(withClients());
    await openWindow();
    write("Which size?");
    fireEvent.click(radio(/^Clara Client/));
    answers = [refuse(409, gone)];
    current = thread(); // no client is left at all
    await press("Send to Clara Client");
    expect(screen.getByRole("alert").textContent).toBe(gone);
    expect(text().value).toBe("Which size?");
    expect(checked()).toEqual([]);
    await press("Send");
    expect(sent).toHaveLength(1);
    fireEvent.click(radio(/^The team/));
    await press("Send");
    expect(sent[1]).toEqual({ text: "Which size?", requestId: expect.any(String) });
  });

  it("someone who may no longer write to clients: their names go, the text stays, and it isn't sent to the team by itself", async () => {
    await show(withClients());
    await openWindow();
    write("Which size?");
    fireEvent.click(radio(/^Clara Client/));
    answers = [refuse(403, "You can't answer or write to this person here.")];
    current = thread();
    await press("Send to Clara Client");
    expect(screen.queryByText("Clara Client")).toBeNull();
    expect(text().value).toBe("Which size?");
    expect(checked()).toEqual([]);
    await press("Send");
    expect(sent).toHaveLength(1);
  });

  it("the client leaves the list while the window is open: the same", async () => {
    await show(withClients());
    await openWindow();
    write("Which size?");
    fireEvent.click(radio(/^Clara Client/));
    arrives(withClients({ clients: [carl] }));
    expect(checked()).toEqual([]);
    expect(screen.getByText("Choose who it’s for.")).toBeTruthy();
    await press("Send");
    expect(sent).toEqual([]);
    expect(screen.getByRole("alert").textContent).toBe("Choose who it’s for.");
  });

  it("alone with a client: the button is there, and Send asks to choose the client", async () => {
    await show(withClients({ to: [], clients: [clara] }));
    await openWindow();
    expect(radio(/^The team\s*Nobody else works on this post yet$/).checked).toBe(true);
    write("Which size?");
    await press("Send");
    expect(sent).toEqual([]);
    expect(screen.getByRole("alert").textContent).toBe("Choose who it’s for.");
  });

  it("the window stays with its text when nobody is left to get it", async () => {
    await show(withClients({ to: [], clients: [clara] }));
    await openWindow();
    write("Which size?");
    arrives(thread({ to: [] }));
    expect(text().value).toBe("Which size?");
  });
});

describe("the form of Report a problem", () => {
  it("is as it was without the new options", () => {
    const Form = () => <ReportForm report={useReport(async () => undefined, "")} label="What happened?" hint="h" />;
    const { container } = render(<Form />);
    const send = screen.getByRole("button");
    expect(send.outerHTML).toMatch(/^<button class="[^"]*self-end[^"]*" type="submit" aria-busy="false">Send<\/button>$/);
    expect(send.parentElement).toBe(container.querySelector("form"));
    fireEvent.click(send);
    expect(screen.getByRole("alert").textContent).toBe("Write what happened.");
  });
});

it("reads again when asked to, not on a timer", async () => {
  await show(thread());
  const reads = () => vi.mocked(fetch).mock.calls.length;
  expect(reads()).toBe(1);
  await act(async () => void (await fetchShared(url, true)));
  expect(reads()).toBe(2);
});
