// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The Business context page: the documents beside the chosen one, and the competitor block only for who may see competitors. */
vi.mock("@/components/shell/brand-zone", () => ({
  useBrandTimes: () => ({ zones: { brand: "UTC", viewer: "UTC" }, fmt: () => "", yours: () => "", hint: () => "" }),
}));
vi.mock("@/components/shell/use-plan-credits", () => ({ useRunPrice: () => null }));
const doc = (kind: string, title: string) => ({
  kind,
  title,
  latest: { id: kind, version: 1, status: "DRAFT", markdown: "## Audience\n\nPeople.", sources: [], createdAt: "2026-12-01T00:00:00Z", createdBy: "agent", confirmedAt: null },
  confirmed: null,
});
vi.mock("@/components/context/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/context/api")>()),
  fetchContextDocs: async () => ({ docs: [doc("product-information", "Product information"), doc("brand-voice", "Brand voice")], research: null }),
}));
const request = vi.hoisted(() => vi.fn<(url: string) => Promise<unknown>>());
vi.mock("@/components/settings/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/settings/api")>()), request }));

const { ContextBoard } = await import("@/components/context/context-board");
let brand = 0;
const board = (perms: string[]) => createElement(ContextBoard, { workspaceId: "w1", brandId: `b${brand}`, brandName: "Bois & Chiffons", website: "https://www.example.fr/", perms });

beforeEach(() => {
  brand += 1; // the shared response store is keyed by URL
  request.mockReset();
  request.mockResolvedValue({ competitors: ["One", "Two", "Three", "Four", "Five", "Six"].map((name) => ({ id: name, name })) });
});
afterEach(cleanup);

describe("Business context", () => {
  it("names the brand and its site, and marks the open document", async () => {
    render(board(["agents.read"]));
    expect(await screen.findByRole("heading", { level: 2, name: "Bois & Chiffons" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "example.fr" })).toBeTruthy();
    const list = within(screen.getByRole("navigation", { name: "Source documents" }));
    expect(list.getAllByRole("button").map((b) => b.getAttribute("aria-current"))).toEqual(["true", null]);
    // Its status is part of the name, though the badge sits beside the button.
    expect(list.getByRole("button", { name: /^Brand voice\s*, In use$/ })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Product information" })).toBeTruthy();
  });

  it.each([[["agents.read"]], [["agents.read", "brand.read"]], [["agents.read", "analytics.read"]]])("no competitor block, and no request for it, with only %j", async (perms) => {
    render(board(perms));
    await screen.findByRole("navigation", { name: "Source documents" });
    expect(screen.queryByText("Competitor research")).toBeNull();
    expect(screen.queryByRole("link", { name: "Manage competitors" })).toBeNull();
    expect(request.mock.calls.filter(([url]) => url.includes("/competitors"))).toEqual([]);
  });

  it("someone who sees competitors gets the first five names and the way to the page", async () => {
    render(board(["agents.read", "brand.read", "analytics.read"]));
    const block = within(await screen.findByRole("region", { name: "Competitor research" }));
    expect(await block.findByText("Five")).toBeTruthy();
    expect(block.queryByText("Six")).toBeNull();
    expect(block.getByText("and 1 more")).toBeTruthy();
    expect(request.mock.calls.filter(([url]) => url.endsWith("/competitors"))).toHaveLength(1);
    expect(block.getByRole("link", { name: "Manage competitors" }).getAttribute("href")).toBe("/competitors");
  });
});
