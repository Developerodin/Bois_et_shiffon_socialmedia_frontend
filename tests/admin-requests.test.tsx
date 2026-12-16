// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminRequests } from "@/shared";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/admin/requests" }));
const sf = vi.hoisted(() => ({ serverFetch: vi.fn() }));
vi.mock("@/lib/server-fetch", () => sf);

import AdminRequestsPage from "@/app/(console)/admin/requests/page";
import { RequestActions } from "@/components/admin/request-actions";
import { clearToasts, currentToasts } from "@/components/ui/toast";

type Row = AdminRequests["rows"][number];
const row = (id: string, over: Partial<Row> = {}): Row => ({
  id, createdAt: "2026-12-10T10:00:00Z", message: `Message ${id}`, page: "/calendar",
  person: { id: `u-${id}`, name: "Ana", email: "ana@example.com", status: "ACTIVE" }, canReactivate: false,
  workspace: { id: "w1", name: "Ana’s shop" }, resolvedAt: null, resolvedBy: null, ...over,
});
const list = (over: Partial<AdminRequests> = {}): AdminRequests => ({ page: 1, status: "open", total: 1, pages: 1, next: null, rows: [row("a")], ...over });
const page = async (data: AdminRequests, q: { status?: string; page?: string } = {}) => {
  sf.serverFetch.mockResolvedValue(data);
  return render(await AdminRequestsPage({ searchParams: Promise.resolve(q) }));
};
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const stub = (reply: () => Response | Promise<Response>) => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => reply());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

beforeEach(() => {
  vi.clearAllMocks();
  clearToasts();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }); // the filter's sliding pill
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the Requests page", () => {
  it("shows who wrote, where and what, with links to the person and the workspace", async () => {
    await page(list());
    expect(sf.serverFetch).toHaveBeenCalledWith("/api/v1/admin/requests");
    const card = screen.getByRole("article", { name: "Ana" });
    expect(card.textContent).toContain("ana@example.com");
    expect(card.textContent).toContain("/calendar");
    expect(within(card).getByRole("link", { name: "Ana" }).getAttribute("href")).toBe("/admin/people/u-a");
    expect(within(card).getByRole("link", { name: "Ana’s shop" }).getAttribute("href")).toBe("/admin/workspaces/w1");
    expect(within(card).getAllByRole("link")).toHaveLength(2); // the page path is plain text
    expect(card.textContent).not.toContain("suspended");
  });

  it("shows the message as text, with its line breaks and its own direction", async () => {
    const message = "<b>Bold</b> <script>alert(1)</script>\nhttps://evil.example [x](y)";
    await page(list({ rows: [row("a", { message })] }));
    const text = screen.getByText((_, el) => el?.tagName === "P" && el.textContent === message);
    expect(text.children).toHaveLength(0);
    expect(text.getAttribute("dir")).toBe("auto");
    expect(text.className).toMatch(/whitespace-pre-wrap.*break-words/);
  });

  it("offers Reactivate only when the server allows it, and names a suspended account", async () => {
    const off = { id: "u", name: null, email: "off@example.com", status: "DISABLED" };
    await page(list({ rows: [row("a"), row("b", { person: off, canReactivate: true, workspace: null, page: null }), row("c", { person: off })] }));
    const [a, b, c] = screen.getAllByRole("article");
    expect(within(a!).queryByRole("button", { name: "Reactivate" })).toBeNull();
    expect(within(b!).getByRole("button", { name: "Reactivate" })).toBeTruthy();
    expect(b!.textContent).toContain("suspended");
    expect(within(c!).queryByRole("button", { name: "Reactivate" })).toBeNull();
    for (const card of [a, b, c]) expect(within(card!).getByRole("button", { name: "Mark as resolved" })).toBeTruthy();
  });

  it("says who resolved a resolved one, and offers nothing more", async () => {
    await page(list({ status: "resolved", rows: [row("a", { resolvedAt: "2026-12-11T10:00:00Z", resolvedBy: "admin@example.com" })] }), { status: "resolved" });
    expect(sf.serverFetch).toHaveBeenCalledWith("/api/v1/admin/requests?status=resolved");
    expect(screen.getByRole("article").textContent).toMatch(/Resolved .* by admin@example.com/);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Resolved" }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("link", { name: "Open" }).getAttribute("href")).toBe("/admin/requests");
  });

  it("says when there is nothing, and leads back from a page past the end", async () => {
    const none = { total: 0, pages: 0, rows: [] };
    const empty = await page(list(none));
    expect(empty.container.textContent).toContain("No open requests.When a customer reports a problem, it shows here.");
    cleanup();
    expect((await page(list({ ...none, status: "resolved" }))).container.textContent).toContain("No resolved requests.");
    cleanup();
    await page(list({ status: "resolved", page: 4, total: 60, pages: 2, rows: [] }), { status: "resolved", page: "4" });
    expect(screen.getByRole("link", { name: "Go to page 1" }).getAttribute("href")).toBe("/admin/requests?status=resolved");
    expect(screen.queryByText(/No resolved/)).toBeNull();
  });

  it("pages within the filter", async () => {
    await page(list({ status: "resolved", total: 120, pages: 3, next: "2", rows: [row("a", { resolvedAt: "2026-12-11T10:00:00Z" })] }), { status: "resolved" });
    expect(screen.getAllByRole("link", { name: /2/ })[0]!.getAttribute("href")).toBe("/admin/requests?status=resolved&page=2");
  });
});

describe("Mark as resolved", () => {
  const button = () => screen.getByRole("button", { name: "Mark as resolved" });

  it("sends one request however fast it is pressed, then reads the page again", async () => {
    let done: (r: Response) => void = () => {};
    const fetch = stub(() => new Promise<Response>((r) => (done = r)));
    render(<RequestActions request={row("r/1")} />);
    const b = button();
    fireEvent.click(b);
    fireEvent.click(b);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe("/api/v1/admin/requests/r%2F1/resolve");
    expect(fetch.mock.calls[0]![1]?.method).toBe("POST");
    expect(router.refresh).not.toHaveBeenCalled();
    done(answer(200, { ok: true }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(currentToasts()).toEqual([]);
  });

  it.each([[409, "Another admin already resolved this."], [404, "This request no longer exists."]])("a %s is said in a toast and the list is read again", async (status, detail) => {
    stub(() => answer(status, { detail }));
    render(<RequestActions request={row("a")} />);
    fireEvent.click(button());
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(currentToasts()).toMatchObject([{ title: detail, tone: "warning" }]);
  });

  it("any other failure is said too, and it can be pressed again", async () => {
    const fetch = stub(() => answer(503, { detail: "Try again in a moment." }));
    render(<RequestActions request={row("a")} />);
    fireEvent.click(button());
    await waitFor(() => expect(currentToasts()).toMatchObject([{ title: "Try again in a moment." }]));
    expect(router.refresh).not.toHaveBeenCalled();
    fireEvent.click(button());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it("moves the focus to the next card, or to the page when it was the only one", async () => {
    stub(() => answer(200, { ok: true }));
    const one = (id: string) => <li key={id}><a href={`#${id}`}>{id}</a><RequestActions request={row(id)} /></li>;
    render(<main id="content" tabIndex={-1}><ul>{one("a")}{one("b")}</ul></main>);
    const [first] = screen.getAllByRole("button", { name: "Mark as resolved" });
    first!.focus();
    fireEvent.click(first!);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("link", { name: "b" })));
    cleanup();
    render(<main id="content" tabIndex={-1}><ul>{one("a")}</ul></main>);
    button().focus();
    fireEvent.click(button());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("main")));
  });

  it("takes the focus when Reactivate goes away under it", () => {
    const off = row("a", { canReactivate: true });
    const view = render(<RequestActions request={off} />);
    screen.getByRole("button", { name: "Reactivate" }).focus();
    view.rerender(<RequestActions request={{ ...off, canReactivate: false }} />);
    expect(document.activeElement).toBe(button());
  });
});
