// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
const send = vi.hoisted(() => vi.fn(async (..._: unknown[]): Promise<unknown> => ({})));
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }),
}));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: send }));

import { ApiError } from "@/components/settings/api";
import { clearToasts, currentToasts } from "@/components/ui/toast";
import { madeMainDetail } from "@/components/workspace/make-main";
import { ReleasePanel } from "@/components/workspace/release-panel";

const decision = (verdict: string, version: number, over: object = {}) => ({ id: `${verdict}${version}`, verdict, note: null, by: "Asha", at: `2026-12-16T1${version}:00:00Z`, current: false, version, override: null, ...over });
const release = (over: object = {}) => ({
  latestVersion: 3, approvalValid: false, approveRefusal: null,
  requirements: { provider: "INSTAGRAM", needsImage: true, minImages: 1, maxImages: 10, needsVideo: false, needsBoard: false },
  accounts: [], attempts: [], productIssues: [], campaign: null, canMakeMain: true, mainVersions: [],
  decisions: [decision("REJECTED", 3), decision("APPROVED", 1), decision("CHANGES_REQUESTED", 1, { at: "2026-12-16T09:00:00Z" })], ...over,
});
const panel = (over: { version?: number; editing?: boolean; status?: string } = {}) => (
  <ReleasePanel base="/b" id="p1" status={over.status ?? "AWAITING_APPROVAL"} version={over.version ?? 3} packageHash={`h${over.version ?? 3}`} editing={over.editing} qualityBlocked={false} perms={["content.approve", "content.create"]} onChanged={() => {}} />
);
const buttons = () => screen.queryAllByRole("button", { name: /the main version/ });
const posts = () => send.mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === "POST").map((c) => JSON.parse((c[1] as { body: string }).body));

beforeEach(() => { send.mockReset(); send.mockImplementation(async () => ({})); clearToasts(); });
afterEach(cleanup);

describe("Make this the main version", () => {
  it("is offered once per older version, and says which version is the main one", () => {
    job.data = release();
    render(panel());
    expect(screen.getByText("Main version:").textContent).toBe("Main version: v3");
    expect(buttons().map((b) => b.textContent)).toEqual(["Make this the main version (v1)"]);
  });

  it("is absent without the right, while editing, and from an older server", () => {
    job.data = release({ canMakeMain: false });
    const { rerender } = render(panel());
    expect(buttons()).toEqual([]);
    job.data = release();
    rerender(panel({ editing: true }));
    expect(buttons()).toEqual([]);
    job.data = release({ canMakeMain: undefined, mainVersions: undefined });
    rerender(panel());
    expect(buttons()).toEqual([]);
    expect(screen.queryByText(/Main version:/)).toBeNull();
  });

  it("asks first, then sends the version shown and the older one, and moves focus to the history", async () => {
    job.data = release();
    send.mockImplementation(async () => ({ madeMain: { version: 4, from: 1, status: "APPROVED", approvalKept: true } }));
    const { rerender } = render(panel());
    fireEvent.click(buttons()[0]!);
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("v1 becomes the version that goes out. v3 stays in the history.");
    expect(posts()).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Make v1 the main version" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(posts()).toEqual([{ action: "makeMain", version: 3, from: 1 }]);
    await waitFor(() => expect(document.activeElement?.id).toBe("history-h"));
    expect(currentToasts()[0]).toMatchObject({ title: "v1 is the main version now", detail: "Saved as v4. Its approval is kept: schedule it when you're ready." });
    // The copy is this person's own: the decision moves to it instead of announcing a newer version.
    job.data = release({ latestVersion: 4 });
    rerender(panel({ version: 4 }));
    expect(screen.getByRole("button", { name: "Approve v4" })).toBeTruthy();
    expect(screen.queryByText(/arrived while you were reviewing/)).toBeNull();
  });

  it("sends the version the dialog opened on, not one a colleague saved meanwhile", async () => {
    job.data = release();
    const { rerender } = render(panel());
    fireEvent.click(buttons()[0]!);
    job.data = release({ latestVersion: 4 });
    rerender(panel({ version: 4 }));
    expect(screen.getByRole("alertdialog").textContent).toContain("v3 stays in the history");
    fireEvent.click(screen.getByRole("button", { name: "Make v1 the main version" }));
    await waitFor(() => expect(posts()).toEqual([{ action: "makeMain", version: 3, from: 1 }]));
  });

  it("lists every version on request, also one nobody decided on and without any other history", async () => {
    job.data = release({ decisions: [] });
    send.mockImplementation(async () => ({ versions: [{ version: 3, state: "none" }, { version: 2, state: "none" }, { version: 1, state: "approvedEarlier" }] }));
    render(panel());
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Show all versions" }));
    await waitFor(() => expect(buttons().map((b) => b.textContent)).toEqual(["Make this the main version (v2)", "Make this the main version (v1)"]));
    expect(send.mock.calls.map((c) => c[0])).toEqual(["/b/content/p1/preview"]);
    expect(screen.getByText("On hold: v3 is newer")).toBeTruthy();
    fireEvent.click(buttons()[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Make v2 the main version" }));
    await waitFor(() => expect(posts()).toEqual([{ action: "makeMain", version: 3, from: 2 }]));
  });

  it("says when the versions can't be read, and tries again", async () => {
    job.data = release();
    send.mockImplementation(async () => { throw new ApiError(500, "x"); });
    render(panel());
    fireEvent.click(screen.getByRole("button", { name: "Show all versions" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Try again|Retry/ })).toBeTruthy());
  });

  it("keeps the dialog open with the server's reason when it is refused", async () => {
    job.data = release();
    send.mockImplementation(async () => { throw new ApiError(409, "Someone saved a newer draft meanwhile. Reload the post and choose again.", "draft.changed"); });
    render(panel());
    fireEvent.click(buttons()[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Make v1 the main version" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Someone saved a newer draft"));
    expect(currentToasts()).toEqual([]);
  });

  it("afterwards: who did it, the approval it kept, no button for the copied version, and the way back to the replaced one", () => {
    job.data = release({
      latestVersion: 4, approvalValid: true,
      mainVersions: [{ by: "Ravi", version: 4, from: 1, replaced: 3, at: "2026-12-16T15:00:00Z", approvalKept: true }],
      decisions: [decision("APPROVED", 4, { current: true, carriedFrom: 1 }), decision("APPROVED", 1)],
    });
    render(panel({ version: 4, status: "APPROVED" }));
    expect(screen.getByText(/^Main version:/).textContent).toBe("Main version: v4, taken from v1");
    expect(screen.getByText(/Ravi made v1 the main version \(as v4\)/)).toBeTruthy();
    expect(screen.getByText(/v4, kept from v1/)).toBeTruthy();
    expect(screen.queryByText(/On hold|no longer valid/)).toBeNull();
    expect(buttons().map((b) => b.textContent)).toEqual(["Make v3 the main version"]);
  });

  it("a type change has its own line", () => {
    job.data = release({ decisions: [], typeChanges: [{ by: "Ravi", version: 3, from: "INSTAGRAM_POST", to: "INSTAGRAM_CAROUSEL", at: "2026-12-16T15:00:00Z" }] });
    render(panel());
    expect(screen.getByText(/Ravi changed it from a post to a carousel \(v3\)/)).toBeTruthy();
  });

  it("says what comes next", () => {
    const made = { version: 4, from: 1, approvalKept: false };
    expect(madeMainDetail({ ...made, status: "AWAITING_APPROVAL" })).toBe("Saved as v4. It waits for approval.");
    expect(madeMainDetail({ ...made, status: "DRAFT_REVIEW" })).toBe("Saved as v4. The quality check or an approver's decision comes first.");
  });
});
