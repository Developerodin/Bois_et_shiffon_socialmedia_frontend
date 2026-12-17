// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ signIn: vi.fn(), signOut: vi.fn(), getProviders: vi.fn(), getSession: vi.fn() }));
vi.mock("next-auth/react", () => auth);
const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/calendar" }));
const left = vi.hoisted(() => vi.fn());
vi.mock("@/lib/recent", () => ({ clearAllRecent: left }));

import { LoginForm } from "@/components/auth/login-form";
import { request } from "@/components/settings/api";
import { ReportProblemButton } from "@/components/support/report-problem";
import { SUPPORT_MESSAGE_MAX } from "@/shared";

const answer = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const stub = (reply: () => Response | Promise<Response>) => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => reply());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
const sentBody = (fetch: ReturnType<typeof stub>) => JSON.parse(String(fetch.mock.calls.at(-1)![1]?.body));
const box = () => screen.getByLabelText("What happened?") as HTMLTextAreaElement;
const write = (text: string) => fireEvent.change(box(), { target: { value: text } });
const send = () => {
  const button = screen.getByRole("button", { name: "Send" });
  button.focus();
  fireEvent.click(button);
};
const FAILED = "We couldn’t send your message. It’s still here; try again in a moment.";

beforeEach(() => {
  vi.clearAllMocks();
  auth.getProviders.mockResolvedValue({ google: {} });
  auth.getSession.mockResolvedValue(null);
  window.history.replaceState(null, "", "/calendar?q=secret");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the dialog", () => {
  const open = (workspaceId: string | null = "w1") => {
    render(<ReportProblemButton workspaceId={workspaceId} />);
    fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    return screen.getByRole("dialog");
  };

  it("sends the text with the path and the workspace, once, and says so in the dialog itself", async () => {
    let done: (r: Response) => void = () => {};
    const fetch = stub(() => new Promise<Response>((r) => (done = r)));
    const dialog = open();
    expect(dialog.textContent).toContain("Report a problemTell us what went wrong and what you were doing.");
    expect(dialog.textContent).toContain("We also send the page you’re on and your workspace’s name.");
    write(" It broke\ntwice ");
    send();
    const button = screen.getByRole("button", { name: "Sending…" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(box().readOnly).toBe(true); // words added now would go with the rest, unsent
    fireEvent.submit(box().form!);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe("/api/v1/support-requests");
    expect(sentBody(fetch)).toEqual({ message: "It broke\ntwice", page: "/calendar", workspaceId: "w1" });
    // Not closed while it is on its way: a refusal after that would be seen by nobody.
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBe(dialog);
    done(answer(200, { ok: true }));
    await waitFor(() => expect(dialog.textContent).toContain("Your message was sent.Our team will read it. We don’t answer by e-mail."));
    const close = within(dialog).getAllByRole("button", { name: "Close" })[0]!;
    await waitFor(() => expect(document.activeElement).toBe(close));
    fireEvent.click(close);
    // The next one starts empty.
    fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    expect(box().value).toBe("");
  });

  it("names no workspace for a person without one", async () => {
    const fetch = stub(() => answer(200, { ok: true }));
    expect(open(null).textContent).toContain("We also send the page you’re on.");
    write("m");
    send();
    await screen.findByText("Your message was sent.");
    expect(sentBody(fetch)).toEqual({ message: "m", page: "/calendar" });
  });

  it.each([
    [429, "You've sent several messages already. Try again tomorrow.", "You've sent several messages already. Try again tomorrow."],
    [403, "Platform admin accounts can't send requests.", "Platform admin accounts can't send requests."],
    [401, "Sign in required", "You’ve been signed out. Copy your message, then sign in again."],
    [500, "Internal", FAILED],
    [404, "Not found", FAILED], // a server older than the form
  ])("keeps the text after a %s and says what happened", async (status, detail, said) => {
    stub(() => answer(status, { detail }));
    open();
    write("my words");
    send();
    expect((await screen.findByRole("alert")).textContent).toBe(said);
    expect(box().value).toBe("my words");
    expect(box().getAttribute("aria-invalid")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(box()));
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("keeps the text when there is no answer, also after closing the dialog", async () => {
    stub(() => Promise.reject(new TypeError("network")));
    const dialog = open();
    write("my words");
    send();
    expect((await screen.findByRole("alert")).textContent).toBe(FAILED);
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    expect(box().value).toBe("my words");
  });

  it("opened from Settings: asks which page and sends none", async () => {
    const fetch = stub(() => answer(200, { ok: true }));
    render(<ReportProblemButton workspaceId="w1" askPage />);
    fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    expect(screen.getByRole("dialog").textContent).toContain("on which page");
    expect(screen.getByRole("dialog").textContent).not.toContain("page you’re on");
    write("It broke");
    send();
    await screen.findByText("Your message was sent.");
    expect(sentBody(fetch)).toEqual({ message: "It broke", workspaceId: "w1" });
  });

  it("asks for a text that isn't empty or too long, without sending", async () => {
    const fetch = stub(() => answer(200, { ok: true }));
    open();
    write("  \n ");
    send();
    expect((await screen.findByRole("alert")).textContent).toBe("Write what happened.");
    write("x".repeat(SUPPORT_MESSAGE_MAX + 1));
    send();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Keep it under 2,000 characters."));
    expect(fetch).not.toHaveBeenCalled();
    write(`${"x".repeat(SUPPORT_MESSAGE_MAX)}\n`);
    send();
    await screen.findByText("Your message was sent.");
  });

  // clearAllRecent runs right before the page goes to sign-in (jsdom itself can't leave).
  it("stays on the page at a 401 while it is open, its own and a poll's; afterwards a 401 goes to sign-in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    stub(() => answer(401));
    const dialog = open();
    write("my words");
    send();
    await screen.findByRole("alert");
    await expect(request("/api/v1/poll")).rejects.toMatchObject({ status: 401 });
    expect(left).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await expect(request("/api/v1/poll")).rejects.toMatchObject({ status: 401 });
    expect(left).toHaveBeenCalledTimes(1);
  });
});

describe("a suspended person on the sign-in page", () => {
  const EXPIRED = "For your safety this form closes after 30 minutes. Sign in again to send your message. With Google, copy it first: going there leaves this page.";
  const form = (error?: string) => render(<LoginForm next="/calendar" error={error} expired={false} notice={null} />);
  const signInAs = async (email: string | null) => {
    if (email) fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "right password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByLabelText("What happened?");
  };
  beforeEach(() => auth.signIn.mockResolvedValue({ error: "CredentialsSignin", code: "disabled" }));

  it("gets the message box in place of the fields after the right password", async () => {
    const fetch = stub(() => answer(200, { ok: true }));
    const { container } = form();
    await signInAs("ana@example.com");
    expect(container.textContent).toContain("This account is suspended. Tell us what happened and our team will read it.");
    expect(container.textContent).not.toMatch(/Contact support|New here/);
    expect(screen.queryByLabelText("Email")).toBeNull();
    expect(screen.queryByRole("button", { name: /Google/ })).toBeNull();
    expect(document.activeElement?.textContent).toContain("This account is suspended.");
    write("Please\nhelp");
    send();
    await screen.findByText("Your message was sent.");
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(["/api/v1/auth/suspended-report"]);
    expect(sentBody(fetch)).toEqual({ message: "Please\nhelp" });
    expect(container.textContent).toContain("Our team will read it. We don’t answer messages by e-mail. If we restore your account, we’ll e-mail you and you can sign in here again.");
    expect(document.activeElement?.textContent).toContain("Your message was sent.");
  });

  it("gets it on the way back from Google too, and Use another account clears it from the address", async () => {
    window.history.replaceState(null, "", "/login?error=disabled&next=%2Fcalendar");
    form("disabled");
    write("my words");
    fireEvent.click(screen.getByRole("button", { name: "Use another account" }));
    expect(window.location.search).toBe("?next=%2Fcalendar");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText("Email"));
    await signInAs("ben@example.com");
    expect(box().value).toBe(""); // not the other person's words
  });

  it("keeps the text when the form has expired, through signing in again", async () => {
    const fetch = stub(() => answer(401, { detail: "x" }));
    form();
    await signInAs("ana@example.com");
    write("my words");
    send();
    expect((await screen.findByRole("alert")).textContent).toBe(EXPIRED);
    expect(box().value).toBe("my words");
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    const password = screen.getByLabelText("Password") as HTMLInputElement;
    expect(password.value).toBe(""); // gone once the box showed
    expect(document.activeElement).toBe(password);
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("ana@example.com");
    await signInAs(null);
    expect(box().value).toBe("my words");
    expect(screen.queryByRole("alert")).toBeNull();
    fetch.mockResolvedValue(answer(200, { ok: true }));
    send();
    await screen.findByText("Your message was sent.");
  });

  it("doesn't hand one person's text to the next who signs in", async () => {
    stub(() => answer(401));
    form();
    await signInAs("ana@example.com");
    write("my words");
    send();
    fireEvent.click(await screen.findByRole("button", { name: "Sign in again" }));
    await signInAs("ben@example.com");
    expect(box().value).toBe("");
  });

  it("doesn't hand the text of the one Google sent back to the next who signs in with a password", async () => {
    stub(() => answer(401));
    form("disabled");
    write("my words");
    send();
    fireEvent.click(await screen.findByRole("button", { name: "Sign in again" }));
    await signInAs("ben@example.com");
    expect(box().value).toBe("");
  });

  it("says when the account works again, and leads to signing in", async () => {
    stub(() => answer(409, { detail: "Your account works again. Sign in to continue." }));
    form();
    await signInAs("ana@example.com");
    write("my words");
    send();
    expect((await screen.findByRole("alert")).textContent).toBe("Your account works again. Sign in to continue.");
    expect(box().value).toBe("my words");
    auth.signIn.mockResolvedValue({ ok: true });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "right password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/calendar"));
  });

  it("still says a wrong password is one, with the fields in place", async () => {
    auth.signIn.mockResolvedValue({ error: "CredentialsSignin", code: "credentials" });
    form();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Email or password is incorrect.");
    expect(screen.queryByLabelText("What happened?")).toBeNull();
  });
});
