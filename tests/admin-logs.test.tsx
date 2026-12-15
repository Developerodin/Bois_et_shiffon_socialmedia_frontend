import { renderToReadableStream } from "react-dom/server.edge";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminLogRow, AdminLogsResponse, LogKind } from "@/shared";

const sf = vi.hoisted(() => ({ serverFetch: vi.fn() }));
vi.mock("@/lib/server-fetch", () => sf);

import { LogsView } from "@/components/admin/logs-view";

const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const base = { at: "2020-12-15T10:00:00Z", brandId: null, brand: null, userId: null, who: null, workspaceId: null, workspace: null };
const job = (extra: object): AdminLogRow => ({ ...base, id: "j1", job: "data.sync", status: "DEAD_LETTER", due: "2020-12-15T10:00:00Z", changed: "2020-12-15T11:00:00Z", tries: 3, maxTries: 3, error: null, textHidden: false, ...extra });
async function view(kind: LogKind, rows: AdminLogRow[], query: object = {}, extra: Partial<AdminLogsResponse> = {}, workspaceId?: string) {
  sf.serverFetch.mockResolvedValue({ kind, status: null, filters: [], rows, total: rows.length, capped: false, pages: 1, next: null, usdInr: null, workspaces: workspaceId ? null : [{ id: "w1", name: "Lisbon Ceramics" }], ...extra } satisfies AdminLogsResponse);
  const stream = await renderToReadableStream(await LogsView({ path: "/admin/logs", query: { log: kind, ...query }, workspaceId }));
  await stream.allReady;
  return new Response(stream).text();
}
beforeEach(() => vi.clearAllMocks());

describe("the Jobs log", () => {
  it("holds a workspace's error back behind a link that picks the workspace", async () => {
    const html = await view("jobs", [job({ workspaceId: "w1", workspace: "Lisbon Ceramics", textHidden: true })], { days: "7" });
    expect(words(html)).toMatch(/data\.sync Lisbon Ceramics - gave up 3 of 3/);
    expect(html).toContain('href="/admin/logs?log=jobs&amp;ws=w1&amp;days=7"');
    expect(words(html)).toContain("Pick the workspace to see it");
  });

  it("says when a waiting job is due, and doesn't call a finished job's old error a failure", async () => {
    const html = await view("jobs", [job({ status: "PENDING", tries: 0 }), job({ id: "j2", status: "COMPLETED", error: "Moved to another time" })]);
    expect(words(html)).toContain("waiting due 15 Dec 2020, 10:00 UTC");
    expect(html).toMatch(/text-muted-foreground" title="Moved to another time"/);
  });

  it("has no person box, and drops the person on the way in", async () => {
    expect(await view("jobs", [])).not.toContain('id="pick-who"');
    expect(await view("audit", [], { who: "ann", ws: "w1" })).toContain('href="/admin/logs?ws=w1&amp;log=jobs"');
  });
});

describe("the E-mail log", () => {
  const mail = (extra: object): AdminLogRow => ({ ...base, id: "e1", to: "ann@x.test", about: "password-reset", status: "FAILED", tries: 2, sentAt: null, error: "550 rejected", ...extra });
  it("says to whom, what kind and how it went", async () => {
    const text = words(await view("email", [mail({}), mail({ id: "e2", to: null, about: "digest", status: "SENT", error: null })]));
    expect(text).toMatch(/ann@x\.test Password reset failed 2 - 550 rejected/);
    expect(text).toMatch(/not kept Weekly digest sent/);
  });

  it("filters by address, not by workspace", async () => {
    const html = await view("email", []);
    expect(html).not.toContain('id="pick-ws"');
    expect(words(html)).toContain("Sent to");
    expect(await view("audit", [], { ws: "w1", who: "ann" })).toContain('href="/admin/logs?who=ann&amp;log=email"');
  });

  it("isn't offered on a workspace's own page", async () => {
    const text = words(await view("jobs", [], {}, {}, "w1"));
    expect(text).toContain("Jobs");
    expect(text).not.toContain("E-mail");
  });
});

describe("every log", () => {
  it.each([
    ["audit", "Kept for good."],
    ["events", "Kept 90 days."],
    ["jobs", "Finished jobs are kept 30 days; jobs that gave up are never deleted."],
    ["email", "Kept 30 days."],
  ] as const)("says how long the %s log is kept", async (kind, kept) => {
    expect(words(await view(kind, []))).toContain(kept);
  });

  it("marks a count that stopped early", async () => {
    expect(words(await view("audit", [], {}, { total: 1000, capped: true }))).toContain("1,000+ entries");
    expect(words(await view("audit", [], {}, { total: 1000 }))).toContain("1,000 entries");
  });
});
