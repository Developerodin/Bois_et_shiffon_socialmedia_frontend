// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
// The approval note's unsaved guard: whether the last render asked for the Unsaved bar.
const guard = vi.hoisted(() => ({ dirty: false }));
vi.mock("@/components/context/unsaved", async (original) => ({
  ...(await original<object>()),
  useUnsavedGuard: (dirty: boolean) => {
    guard.dirty = dirty;
  },
}));
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }),
}));

import { ReleasePanel } from "@/components/workspace/release-panel";
import { SlotsContext } from "@/components/workspace/peek";

/**
 * The draft editor and the alt text suspend the approve form: it stays mounted (a typed note survives Cancel) but is
 * hidden and inert, and nothing it renders goes through the peek's footer portal, which sits outside the hidden wrapper.
 */
const release = (needsBoard = false) => ({
  latestVersion: 1, approvalValid: true, approveRefusal: null,
  requirements: { provider: needsBoard ? "PINTEREST" : "INSTAGRAM", needsImage: true, minImages: 1, maxImages: 10, needsVideo: false, needsBoard },
  accounts: [{ id: "c1", displayName: "@bois" }], decisions: [], attempts: [], productIssues: [], campaign: null,
  boards: needsBoard ? { c1: [{ id: "b1", name: "Spring" }] } : undefined, plannedBoard: null,
});

let footerEl: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  footerEl = document.createElement("div");
  document.body.appendChild(footerEl);
});
afterEach(() => {
  cleanup();
  footerEl.remove();
  vi.unstubAllGlobals();
});

type Props = { editing?: boolean; altEditing?: boolean; status?: string; perms?: string[]; version?: number; ownSaveFrom?: number | null };
const panel = ({ editing = false, altEditing = false, status = "AWAITING_APPROVAL", perms = ["content.approve"], version = 1, ownSaveFrom = null }: Props) => (
  <SlotsContext.Provider value={{ header: null, footer: footerEl, status: null, setTitle: () => {} }}>
    <ReleasePanel base="/api/v1/workspaces/w/brands/b" id="p1" status={status} version={version} packageHash={`h${version}`} ownSaveFrom={ownSaveFrom} qualityBlocked={false} perms={perms} onChanged={() => {}} editing={editing} altEditing={altEditing} />
  </SlotsContext.Provider>
);
const actions = /^(Approve v\d+|Request changes|Reject)$/;
const buttonsIn = (el: HTMLElement) => within(el).queryAllByRole("button", { hidden: true }).filter((b) => actions.test(b.textContent?.trim() ?? ""));

describe("ReleasePanel while the draft editor or the alt text is open", () => {
  it("keeps a typed note across opening and cancelling the draft editor", () => {
    job.data = release();
    const { rerender } = render(panel({}));
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Shorter caption please" } });
    act(() => rerender(panel({ editing: true })));
    act(() => rerender(panel({})));
    expect((screen.getByLabelText("Note") as HTMLTextAreaElement).value).toBe("Shorter caption please");
  });

  for (const open of [{ editing: true }, { altEditing: true }, { editing: true, altEditing: true }]) {
    it(`renders no Approve, Request changes or Reject, in the footer nor inline (${JSON.stringify(open)})`, () => {
      job.data = release();
      const { container } = render(panel(open));
      expect(buttonsIn(footerEl)).toEqual([]);
      expect(buttonsIn(container)).toEqual([]);
      // The form itself is still there, hidden and inert.
      const wrapper = container.querySelector("textarea#approval-note")!.closest("[hidden]")!;
      expect(wrapper).not.toBeNull();
      expect(wrapper.hasAttribute("inert")).toBe(true);
    });
  }

  it("brings the actions back into the footer once both close", () => {
    job.data = release();
    const { rerender } = render(panel({ editing: true, altEditing: true }));
    act(() => rerender(panel({ altEditing: true })));
    expect(buttonsIn(footerEl)).toEqual([]);
    act(() => rerender(panel({})));
    expect(buttonsIn(footerEl).map((b) => b.textContent?.trim())).toEqual(["Approve v1", "Request changes", "Reject"]);
  });
});

describe("the approval note after the person's own save", () => {
  it("is cleared when their save moves the pin to the new version, with nothing left unsaved", () => {
    job.data = release();
    const { rerender } = render(panel({}));
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Shorter caption please" } });
    expect(guard.dirty).toBe(true);
    act(() => rerender(panel({ editing: true })));
    // Saved: v2 arrives straight at approval (the poll skipped DRAFT_REVIEW), made on top of v1 by this person.
    job.data = { ...release(), latestVersion: 2 };
    act(() => rerender(panel({ version: 2, ownSaveFrom: 1 })));
    expect((screen.getByLabelText("Note") as HTMLTextAreaElement).value).toBe("");
    expect(guard.dirty).toBe(false);
    expect(buttonsIn(footerEl).map((b) => b.textContent?.trim())).toEqual(["Approve v2", "Request changes", "Reject"]);
  });
});

describe("PlannedBoard follows EDITABLE", () => {
  const perms = ["content.create", "content.approve", "publish.execute"];
  it("is editable at APPROVED", () => {
    job.data = release(true);
    render(panel({ status: "APPROVED", perms }));
    expect(screen.getByLabelText("Planned board").tagName).toBe("SELECT");
  });
  it("is not editable at SCHEDULED", () => {
    job.data = release(true);
    render(panel({ status: "SCHEDULED", perms }));
    expect(screen.queryByLabelText("Planned board")).toBeNull();
  });
});
