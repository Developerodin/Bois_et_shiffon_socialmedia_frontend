import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  attachUnsavedHost,
  discardFromBar,
  getUnsaved,
  guardedNavigate,
  isReloadKey,
  keepEditing,
  okToDiscard,
  onReloadKey,
  registerUnsaved,
  resolvePrompt,
  saveFromBar,
  setUnsaved,
  withdrawAgreement,
} from "@/components/context/unsaved";

const confirm = vi.fn(() => false);
const reload = vi.fn();
const listeners = { add: vi.fn(), remove: vi.fn() };
// A tiny event target, so a test can dispatch beforeunload and see whether the guard answers.
const handlers = new Map<string, (e: unknown) => void>();
const target = {
  addEventListener: (type: string, fn: unknown, ...rest: unknown[]) => (listeners.add(type, fn, ...rest), handlers.set(type, fn as (e: unknown) => void)),
  removeEventListener: (type: string, fn: unknown, ...rest: unknown[]) => (listeners.remove(type, fn, ...rest), handlers.delete(type)),
};
const body = { style: { pointerEvents: "" } };
const doc = { ...target, body, activeElement: null as unknown };
vi.stubGlobal("window", { confirm, location: { reload }, ...target });
vi.stubGlobal("document", doc);
// True when closing the tab would warn: dispatches beforeunload through whatever the code attached.
const guardsAttached = () => {
  const e = { preventDefault: vi.fn() };
  handlers.get("beforeunload")?.(e);
  return e.preventDefault.mock.calls.length > 0;
};
type Key = KeyboardEvent & { preventDefault: ReturnType<typeof vi.fn> };
const key = (k: Partial<KeyboardEvent>) => ({ key: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: vi.fn(), ...k }) as unknown as Key;

const a = Symbol("caption");
const b = Symbol("release");
let detachHost: (() => void) | null = null;
const withHost = () => (detachHost = attachUnsavedHost(vi.fn()));

afterEach(() => {
  if (getUnsaved().prompt) resolvePrompt("stay");
  setUnsaved(a, false);
  setUnsaved(b, false);
  detachHost?.();
  detachHost = null;
  body.style.pointerEvents = "";
  confirm.mockClear();
  reload.mockClear();
});

describe("unsaved changes, per editor", () => {
  it("doesn't ask when nothing is dirty", () => {
    expect(okToDiscard()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("still asks when one of two dirty owners clears", () => {
    setUnsaved(a, true);
    setUnsaved(b, true);
    setUnsaved(a, false);
    expect(okToDiscard()).toBe(false);
    expect(confirm).toHaveBeenCalledWith("You have unsaved changes. Leave without saving?");
  });

  it("doesn't ask once both clear, and clearing twice is harmless", () => {
    setUnsaved(a, true);
    setUnsaved(b, true);
    setUnsaved(a, false);
    setUnsaved(b, false);
    setUnsaved(b, false);
    expect(okToDiscard()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("returns true when the person agrees to discard (no site dialog mounted)", () => {
    confirm.mockReturnValueOnce(true);
    setUnsaved(a, true);
    expect(okToDiscard()).toBe(true);
  });

  it("unmounting one editor leaves the other's warning and the guards in place", () => {
    const offA = registerUnsaved(a);
    const offB = registerUnsaved(b);
    expect(guardsAttached()).toBe(true);
    offA();
    expect(guardsAttached()).toBe(true);
    expect(okToDiscard()).toBe(false);
    offB();
    expect(guardsAttached()).toBe(false);
    expect(okToDiscard()).toBe(true);
  });

  it("attaches the guards once for two editors and removes them once", () => {
    listeners.add.mockClear();
    listeners.remove.mockClear();
    const offA = registerUnsaved(a);
    const offB = registerUnsaved(b);
    expect(listeners.add).toHaveBeenCalledTimes(3); // beforeunload, click and keydown, once each
    expect(listeners.add).toHaveBeenCalledWith("keydown", onReloadKey, true);
    offA();
    offB();
    expect(listeners.remove).toHaveBeenCalledTimes(3);
  });
});

describe("the store behind the bar and the dialog", () => {
  it("lists each dirty editor with its label and what it can do", () => {
    setUnsaved(a, true, () => ({ label: "this draft", save: () => true, discard: () => undefined }));
    setUnsaved(b, true);
    expect(getUnsaved().entries.map((e) => [e.label, e.canSave, e.canDiscard])).toEqual([
      ["this draft", true, true],
      ["this editor", false, false],
    ]);
  });

  it("returns the same snapshot until something changes", () => {
    const before = getUnsaved();
    expect(getUnsaved()).toBe(before);
    setUnsaved(a, true);
    expect(getUnsaved()).not.toBe(before);
  });

  it("runs the continuation at once when nothing is unsaved", () => {
    withHost();
    const go = vi.fn();
    guardedNavigate(go);
    expect(go).toHaveBeenCalledOnce();
    expect(getUnsaved().prompt).toBeNull();
  });

  it("opens the site's dialog instead of window.confirm, and runs the continuation only on Discard", () => {
    withHost();
    setUnsaved(a, true);
    const go = vi.fn();
    const stay = vi.fn();
    guardedNavigate(go, stay);
    expect(confirm).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
    expect(getUnsaved().prompt).not.toBeNull();
    resolvePrompt("discard");
    expect(go).toHaveBeenCalledOnce();
    expect(stay).not.toHaveBeenCalled();
    expect(getUnsaved().prompt).toBeNull();
  });

  it("Keep editing runs `stay` and never the continuation", () => {
    withHost();
    setUnsaved(a, true);
    const go = vi.fn();
    const stay = vi.fn();
    expect(okToDiscard(go, stay)).toBe(false);
    resolvePrompt("stay");
    expect(stay).toHaveBeenCalledOnce();
    expect(go).not.toHaveBeenCalled();
  });

  it("doesn't ask twice inside a continuation the person agreed to, and hides the agreed editors from the bar", () => {
    withHost();
    setUnsaved(a, true);
    let inner: boolean | null = null;
    guardedNavigate(() => void (inner = okToDiscard(vi.fn())));
    resolvePrompt("discard");
    expect(inner).toBe(true);
    expect(getUnsaved().entries).toEqual([]);
    // Still dirty until it unmounts, so the tab guard holds and a later request asks again.
    expect(okToDiscard(vi.fn())).toBe(false);
  });

  it("remembers what had focus when the dialog opened", () => {
    withHost();
    setUnsaved(a, true);
    doc.activeElement = { id: "caption" };
    guardedNavigate(vi.fn());
    expect(getUnsaved().prompt?.returnFocus).toEqual({ id: "caption" });
    doc.activeElement = null;
  });

  it("an agreed action that failed lists the editors again, and Save and Discard follow what the bar shows", async () => {
    withHost();
    const save = vi.fn(async () => true);
    const discard = vi.fn();
    setUnsaved(a, true, () => ({ save, discard }));
    guardedNavigate(vi.fn());
    resolvePrompt("discard");
    expect(getUnsaved().entries).toEqual([]);
    // Agreed to leave: the bar shows nothing, so its Save and Discard do nothing either.
    expect(await saveFromBar()).toBe(false);
    discardFromBar();
    expect(save).not.toHaveBeenCalled();
    expect(discard).not.toHaveBeenCalled();
    // The switch failed: still here, still dirty.
    withdrawAgreement();
    expect(getUnsaved().entries.map((e) => e.owner)).toEqual([a]);
    expect(await saveFromBar()).toBe(true);
  });

  it("Keep editing on the bar hides it until another editor gets dirty", () => {
    setUnsaved(a, true);
    keepEditing();
    expect(getUnsaved().dismissed).toBe(true);
    setUnsaved(a, true); // the same editor again: still hidden
    expect(getUnsaved().dismissed).toBe(true);
    setUnsaved(b, true);
    expect(getUnsaved().dismissed).toBe(false);
  });

  it("Save saves the one dirty editor; a failed save says so", async () => {
    const save = vi.fn(async () => false);
    setUnsaved(a, true, () => ({ save }));
    expect(await saveFromBar()).toBe(false);
    save.mockResolvedValueOnce(true);
    expect(await saveFromBar()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it("Save does nothing when two editors are dirty", async () => {
    const save = vi.fn();
    setUnsaved(a, true, () => ({ save }));
    setUnsaved(b, true, () => ({ save }));
    expect(await saveFromBar()).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it("Discard calls every editor's discard, and only when each has one", () => {
    const da = vi.fn();
    const db = vi.fn();
    setUnsaved(a, true, () => ({ discard: da }));
    setUnsaved(b, true);
    discardFromBar();
    expect(da).not.toHaveBeenCalled();
    setUnsaved(b, true, () => ({ discard: db }));
    discardFromBar();
    expect(da).toHaveBeenCalledOnce();
    expect(db).toHaveBeenCalledOnce();
  });
});

describe("reload keys", () => {
  it("knows F5, Ctrl+F5, Ctrl+R, Cmd+R and Ctrl+Shift+R, and nothing else", () => {
    for (const k of [{ key: "F5" }, { key: "F5", ctrlKey: true }, { key: "r", ctrlKey: true }, { key: "r", metaKey: true }, { key: "R", ctrlKey: true, shiftKey: true }]) expect(isReloadKey(key(k))).toBe(true);
    for (const k of [{ key: "r" }, { key: "R", shiftKey: true }, { key: "r", ctrlKey: true, altKey: true }, { key: "s", ctrlKey: true }, { key: "F4" }, { key: "Enter", ctrlKey: true }]) expect(isReloadKey(key(k))).toBe(false);
  });

  it("does nothing while nothing is unsaved", () => {
    withHost();
    const e = key({ key: "r", ctrlKey: true });
    onReloadKey(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(getUnsaved().reload).toBe(false);
  });

  it("while dirty, stops the reload and shows the bar in reload mode", () => {
    withHost();
    setUnsaved(a, true);
    keepEditing();
    const e = key({ key: "F5" });
    onReloadKey(e);
    expect(e.preventDefault).toHaveBeenCalledOnce();
    expect(getUnsaved()).toMatchObject({ reload: true, dismissed: false, prompt: null });
  });

  it("never traps other keys while dirty", () => {
    withHost();
    setUnsaved(a, true);
    for (const k of [{ key: "r" }, { key: "s", ctrlKey: true }, { key: "Escape" }]) {
      const e = key(k);
      onReloadKey(e);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    expect(getUnsaved().reload).toBe(false);
  });

  it("leaves the reload to the browser's own prompt when no site dialog is mounted", () => {
    setUnsaved(a, true);
    const e = key({ key: "r", ctrlKey: true });
    onReloadKey(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it("inside a modal dialog, asks with the styled dialog; Discard and reload drops the tab guard first", () => {
    withHost();
    const off = registerUnsaved(a);
    body.style.pointerEvents = "none";
    onReloadKey(key({ key: "r", ctrlKey: true }));
    expect(getUnsaved().prompt?.reload).toBe(true);
    resolvePrompt("discard");
    expect(reload).toHaveBeenCalledOnce();
    expect(guardsAttached()).toBe(false);
    off();
  });

  it("an editor with a save bar of its own, which the shell's bar doesn't show: asks with the dialog", () => {
    withHost();
    setUnsaved(a, true, () => ({ bar: false }));
    onReloadKey(key({ key: "F5" }));
    expect(getUnsaved().prompt?.reload).toBe(true);
  });

  it("a good Save after a reload key reloads", async () => {
    withHost();
    setUnsaved(a, true, () => ({ save: async () => true }));
    onReloadKey(key({ key: "F5" }));
    await saveFromBar();
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe("every in-app guard uses the site's dialog", () => {
  it("no component calls okToDiscard without a continuation (that would fall back to window.confirm)", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, f.name);
        if (f.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f.name)) files.push(p);
      }
    };
    for (const d of ["app", "components", "lib"]) walk(path.join(process.cwd(), d));
    const bare = files.filter((f) => !f.endsWith(path.join("context", "unsaved.ts")) && fs.readFileSync(f, "utf8").includes("okToDiscard()"));
    expect(bare).toEqual([]);
  });
});
