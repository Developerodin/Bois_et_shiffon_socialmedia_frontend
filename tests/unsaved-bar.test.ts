import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { UnsavedEntry } from "@/components/context/unsaved";

// Radix renders its dialog in a portal, which a static render leaves empty: plain elements stand in for it.
vi.mock("@/components/ui/dialog", () => {
  const pass = (tag: string) => {
    const Pass = ({ children }: { children?: ReactNode }) => createElement(tag, null, children);
    Pass.displayName = `Mock(${tag})`;
    return Pass;
  };
  return {
    Dialog: ({ open, children }: { open: boolean; children?: ReactNode }) => (open ? createElement("div", { role: "dialog" }, children) : null),
    DialogContent: pass("div"),
    DialogHeader: pass("div"),
    DialogFooter: pass("footer"),
    DialogTitle: pass("h2"),
    DialogDescription: pass("p"),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const { UnsavedBarView, UnsavedDialog, unsavedAnnouncement, unsavedDescription } = await import("@/components/shell/unsaved-bar");

const entry = (label: string, canSave = true, canDiscard = true): UnsavedEntry => ({ owner: Symbol(label), label, canSave, canDiscard });
const noop = () => {};
const bar = (entries: UnsavedEntry[], reload = false, extra: { busy?: boolean; error?: string | null } = {}) =>
  renderToStaticMarkup(
    createElement(UnsavedBarView, { entries, reload, busy: extra.busy ?? false, error: extra.error ?? null, onSave: noop, onDiscard: noop, onDiscardAndReload: noop, onKeep: noop }),
  );
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

describe("the unsaved-changes bar", () => {
  it("offers Keep editing, Discard and Save for one editor that can save and discard", () => {
    const html = bar([entry("this draft")]);
    expect(html).toContain("Unsaved changes");
    expect(buttons(html)).toEqual(["Keep editing", "Discard", "Save"]);
  });

  it("leaves Save out when two editors are dirty, and Discard out when one can't discard", () => {
    expect(buttons(bar([entry("this draft"), entry("the note")]))).toEqual(["Keep editing", "Discard"]);
    expect(buttons(bar([entry("this draft"), entry("the note", false, false)]))).toEqual(["Keep editing"]);
    expect(buttons(bar([entry("the note", false, true)]))).toEqual(["Keep editing", "Discard"]);
  });

  it("after a reload key: Discard and reload, and says why", () => {
    const html = bar([entry("this draft")], true);
    expect(buttons(html)).toEqual(["Keep editing", "Discard and reload", "Save"]);
    expect(html).toContain("Reloading now would lose them.");
    // Discard and reload is there even for an editor without its own discard: reloading discards it anyway.
    expect(buttons(bar([entry("the note", false, false)], true))).toEqual(["Keep editing", "Discard and reload"]);
  });

  it("shows Saving… and disables every button while saving, and shows a failed save", () => {
    const html = bar([entry("this draft")], false, { busy: true });
    expect(buttons(html)).toContain("Saving…");
    expect(html.match(/disabled=""/g)).toHaveLength(3);
    expect(bar([entry("this draft")], false, { error: "Couldn't save. Try again." })).toContain("Couldn&#x27;t save. Try again.");
  });

  it("has no live region of its own: only the announcement text is live", () => {
    expect(bar([entry("this draft")])).not.toContain("aria-live");
    expect(unsavedAnnouncement(false, false, null)).toBe("");
    expect(unsavedAnnouncement(true, false, null)).toBe("Unsaved changes.");
    expect(unsavedAnnouncement(true, true, null)).toBe("Unsaved changes. Reloading now would lose them.");
    expect(unsavedAnnouncement(true, true, "Couldn't save. Try again.")).toBe("Unsaved changes. Couldn't save. Try again.");
  });

  it("gives every button a 44 px target on touch screens", () => {
    for (const b of bar([entry("this draft")]).match(/<button[^>]*>/g) ?? []) expect(b).toContain("pointer-coarse:min-h-11");
  });
});

describe("the unsaved-changes dialog", () => {
  it("asks in the site's own dialog, naming the one editor", () => {
    const html = renderToStaticMarkup(createElement(UnsavedDialog, { open: true, reload: false, entries: [entry("this draft")] }));
    expect(html).toContain('role="dialog"');
    expect(html).toContain("Discard unsaved changes?");
    expect(html).toContain("Your changes to this draft aren&#x27;t saved.");
    expect(buttons(html)).toEqual(["Keep editing", "Discard changes"]);
  });

  it("says Discard and reload after a reload key, and renders nothing while closed", () => {
    expect(buttons(renderToStaticMarkup(createElement(UnsavedDialog, { open: true, reload: true, entries: [] })))).toEqual(["Keep editing", "Discard and reload"]);
    expect(renderToStaticMarkup(createElement(UnsavedDialog, { open: false, reload: false, entries: [] }))).toBe("");
  });

  it("speaks generally when several editors, or an unnamed one, hold changes", () => {
    expect(unsavedDescription([entry("this draft"), entry("the note")])).toBe("Your changes aren't saved. If you leave now, they're lost.");
    expect(unsavedDescription([entry("this editor")])).toBe("Your changes aren't saved. If you leave now, they're lost.");
  });
});
