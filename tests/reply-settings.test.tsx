// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Answers by URL (and method); a function answer may throw. Every call is kept. */
const api = vi.hoisted(() => ({ calls: [] as { url: string; method: string; body?: unknown }[], answers: {} as Record<string, unknown> }));
vi.mock("@/components/settings/api", async (orig) => {
  const real = await orig<typeof import("@/components/settings/api")>();
  return {
    ...real,
    request: vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      api.calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const a = api.answers[`${method} ${url}`];
      if (a === undefined) throw new real.ApiError(500, `no answer for ${method} ${url}`);
      return typeof a === "function" ? (a as (body: unknown) => unknown)(init?.body ? JSON.parse(String(init.body)) : undefined) : a;
    }),
  };
});
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ zones: { brand: "UTC", viewer: "UTC" } }) }));

import { ReplySettingsPanel, settingsChange } from "@/components/reviews/reply-settings";
import { ApiError } from "@/components/settings/api";
import type { ReplySettings } from "@/lib/google-business";

const S = "/api/v1/workspaces/w/brands/b/google/review-replies/settings";
const settings = (over: Partial<ReplySettings> = {}): ReplySettings => ({
  mode: "OFF", effectiveMode: "OFF", autoStars: [4, 5], ratingOnly: true, signature: null, holdMinutes: 60, dailyCap: 10, since: null, version: 0,
  consent: { valid: false, at: null, version: null, by: null }, consentText: { version: 1, text: "server text", language: "en", approved: false }, ...over,
});
const form = { mode: "OFF" as const, stars: [4, 5], ratingOnly: true, signature: "", hold: "60", cap: "10", agree: false };

const panel = (canEdit = true) => render(<ReplySettingsPanel w="w" b="b" canEdit={canEdit} />);
beforeEach(() => {
  api.calls = [];
  api.answers = { [`GET ${S}`]: { settings: settings() } };
});
afterEach(cleanup);

describe("what a save sends", () => {
  it("sends only the changed fields with the version", () => {
    expect(settingsChange(settings({ version: 3 }), form)).toEqual({ version: 3 });
    expect(settingsChange(settings({ version: 3 }), { ...form, mode: "APPROVAL", signature: "  L'équipe  ", hold: "30" })).toEqual({ version: 3, mode: "APPROVAL", signature: "L'équipe", holdMinutes: 30 });
    expect(settingsChange(settings({ signature: "x" }), { ...form, signature: " " })).toEqual({ version: 0, signature: null });
    expect(settingsChange(settings(), { ...form, stars: [5] })).toEqual({ version: 0, autoStars: [5] });
  });
  it("adds consent with the server's text version only when AUTO is picked and agreed", () => {
    expect(settingsChange(settings(), { ...form, mode: "AUTO", agree: true })).toEqual({ version: 0, mode: "AUTO", consent: true, consentVersion: 1 });
    expect(settingsChange(settings(), { ...form, mode: "AUTO" })).toEqual({ version: 0, mode: "AUTO" });
    expect(settingsChange(settings({ mode: "AUTO", effectiveMode: "AUTO", consent: { valid: true, at: "2026-12-20T10:00:00Z", version: 1, by: null } }), { ...form, mode: "AUTO", agree: true })).toEqual({ version: 0 });
  });
  it("refuses values the server refuses", () => {
    for (const bad of [{ hold: "-1" }, { hold: "1441" }, { hold: "1.5" }, { cap: "0" }, { cap: "51" }, { cap: "" }, { signature: "x".repeat(81) }]) expect(settingsChange(settings(), { ...form, ...bad })).toBeNull();
  });
});

describe("the Reply settings panel", () => {
  it("turns on approval mode and shows the saved answer", async () => {
    api.answers[`PUT ${S}`] = (body: { version: number }) => ({ settings: settings({ mode: "APPROVAL", effectiveMode: "APPROVAL", version: body.version + 1, since: "2026-12-22T10:00:00Z" }) });
    const view = panel();
    fireEvent.click(await view.findByLabelText("Approve each reply"));
    fireEvent.click(view.getByRole("button", { name: "Save reply settings" }));
    await waitFor(() => expect(api.calls.find((c) => c.method === "PUT")?.body).toEqual({ version: 0, mode: "APPROVAL" }));
    await view.findByText(/a person approves, edits or skips it/);
    expect((view.getByRole("button", { name: "Save reply settings" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks for consent before automatic replies, shows the draft wording in English and French, and sends consent", async () => {
    api.answers[`PUT ${S}`] = () => ({ settings: settings({ mode: "AUTO", effectiveMode: "AUTO", version: 1, consent: { valid: true, at: "2026-12-22T10:00:00Z", version: 1, by: { id: "u", name: "Prakhar" } } }) });
    const view = panel();
    fireEvent.click(await view.findByLabelText("Automatic"));
    expect(view.getByText("server text")).toBeTruthy();
    expect(view.getByText(/Draft wording: not yet approved/)).toBeTruthy();
    const save = view.getByRole("button", { name: "Save reply settings" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(view.getByLabelText("I agree to this on behalf of the business"));
    fireEvent.click(save);
    await waitFor(() => expect(api.calls.find((c) => c.method === "PUT")?.body).toEqual({ version: 0, mode: "AUTO", consent: true, consentVersion: 1 }));
    await view.findByText(/Given by Prakhar on/);
    expect(view.getByRole("button", { name: "Withdraw consent" })).toBeTruthy();
  });

  it("says 'Consent needed again' when AUTO runs as approval", async () => {
    api.answers[`GET ${S}`] = { settings: settings({ mode: "AUTO", effectiveMode: "APPROVAL", version: 4, consent: { valid: false, at: "2026-12-01T10:00:00Z", version: 0, by: null } }) };
    const view = panel();
    await view.findByText("Consent needed again");
    expect(view.getByText(/given on .* for an earlier text/)).toBeTruthy();
  });

  it("withdraws consent with only consent: false and the version", async () => {
    api.answers[`GET ${S}`] = { settings: settings({ mode: "AUTO", effectiveMode: "AUTO", version: 2, consent: { valid: true, at: "2026-12-20T10:00:00Z", version: 1, by: null } }) };
    api.answers[`PUT ${S}`] = () => ({ settings: settings({ mode: "APPROVAL", effectiveMode: "APPROVAL", version: 3 }) });
    const view = panel();
    await view.findByText(/Given by a former member/);
    fireEvent.click(view.getByRole("button", { name: "Withdraw consent" }));
    await waitFor(() => expect(api.calls.find((c) => c.method === "PUT")?.body).toEqual({ version: 2, consent: false }));
  });

  it("shows a stale version (409) with Refresh", async () => {
    api.answers[`PUT ${S}`] = () => { throw new ApiError(409, "These settings changed. Refresh and try again."); };
    const view = panel();
    fireEvent.click(await view.findByLabelText("Approve each reply"));
    fireEvent.click(view.getByRole("button", { name: "Save reply settings" }));
    const alert = await view.findByRole("alert");
    expect(alert.textContent).toContain("These settings changed. Refresh and try again.");
    fireEvent.click(within(alert).getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(api.calls.filter((c) => c.method === "GET")).toHaveLength(2));
  });

  it("shows only the server's approved text, in the brand's language, with no draft line", async () => {
    const fr = "Nous acceptons que l'application publie des réponses à nos avis Google.";
    api.answers[`GET ${S}`] = { settings: settings({ mode: "AUTO", effectiveMode: "APPROVAL", consentText: { version: 2, text: fr, language: "fr", approved: true } }) };
    const view = panel();
    const text = await view.findByText(fr);
    expect(text.getAttribute("lang")).toBe("fr");
    expect(view.queryByText(/Draft wording/)).toBeNull();
    expect(view.queryByText(/We agree that the app may post replies/)).toBeNull();
  });

  it("is read-only without workspace.manage", async () => {
    api.answers[`GET ${S}`] = { settings: settings({ mode: "APPROVAL", effectiveMode: "APPROVAL", version: 1 }) };
    const view = panel(false);
    await view.findByText(/Only people who manage the workspace/);
    expect(view.getByLabelText("Automatic").matches(":disabled")).toBe(true);
    expect(view.queryByRole("button", { name: "Save reply settings" })).toBeNull();
  });

  it("shows a load error with retry, and a 403", async () => {
    api.answers[`GET ${S}`] = () => { throw new ApiError(500, "Server down"); };
    let view = panel();
    await view.findByText("Server down");
    cleanup();
    api.answers[`GET ${S}`] = () => { throw new ApiError(403, "Forbidden"); };
    view = panel();
    await view.findByText("You can't see this business's reply settings.");
  });
});
