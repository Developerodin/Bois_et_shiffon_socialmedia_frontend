// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn(async (..._: unknown[]): Promise<unknown> => ({ madeMain: { version: 4, from: 2, status: "AWAITING_APPROVAL", approvalKept: false } })));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: send }));
vi.mock("@/components/workflow/post-timeline", () => ({ PostTimeline: () => null }));

import { DetailsPanel, PostHistory } from "@/components/workspace/post-preview/preview-page";
import type { PreviewResponse } from "@/components/workspace/post-preview/types";

const data = (canMakeMain?: boolean) => ({ item: { id: "p1", status: "AWAITING_APPROVAL" }, canMakeMain, versions: [{ version: 3, state: "none", from: 1 }, { version: 2, state: "none" }, { version: 1, state: "approvedEarlier" }] }) as unknown as PreviewResponse;
const rows = () => screen.getAllByRole("listitem").map((l) => l.textContent);
afterEach(cleanup);

describe("the preview's versions", () => {
  it("marks the main one and what it was taken from, and offers every other older one", async () => {
    const done = vi.fn();
    render(<PostHistory base="/b" data={data(true)} onMadeMain={done} />);
    expect(rows()[0]).toContain("v3 · Main version · taken from v1");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Make this the main version (v2)"]);
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByRole("button", { name: "Make v2 the main version" }));
    await waitFor(() => expect(done).toHaveBeenCalledOnce());
    expect(JSON.parse((send.mock.calls[0]![1] as { body: string }).body)).toEqual({ action: "makeMain", version: 3, from: 2 });
  });
  it("offers nothing on an unsaved edit, without the right, or from an older server", () => {
    render(<PostHistory base="/b" data={data(true)} />);
    render(<PostHistory base="/b" data={data(false)} onMadeMain={() => {}} />);
    render(<PostHistory base="/b" data={data()} onMadeMain={() => {}} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the preview's Checks and Brief", () => {
  it("are read again once another version is the latest, and a late answer about the old one is dropped", async () => {
    const answers: ((v: unknown) => void)[] = [];
    send.mockReset();
    send.mockImplementation(() => new Promise((r) => answers.push(r)));
    const panel = (latest: number) => <DetailsPanel base="/b" data={{ ...data(), versions: [{ version: latest, state: "none" }], item: { id: "p1", status: "AWAITING_APPROVAL", channel: "FACEBOOK_POST" } } as unknown as PreviewResponse} view={null} saved={null} unsaved={false} byHand={false} onMadeMain={() => {}} />;
    const post = (note: string) => ({ items: [{ id: "p1", brief: null, latest: { version: 1, check: { overall: "WARN", results: [{ check: "Tone", status: "warn", note }] } } }] });
    const { rerender } = render(panel(3));
    fireEvent.click(screen.getByRole("tab", { name: "Checks" }));
    expect(answers).toHaveLength(1);
    rerender(panel(4));
    expect(answers).toHaveLength(2);
    answers[0]!(post("old"));
    answers[1]!(post("new"));
    await waitFor(() => expect(screen.getByText("new")).toBeTruthy());
    expect(screen.queryByText("old")).toBeNull();
    rerender(panel(5));
    expect(screen.queryByText("new")).toBeNull();
    expect(answers).toHaveLength(3);
  });
});
