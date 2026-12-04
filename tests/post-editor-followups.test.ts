import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProductPicker } from "@/components/workflow/product-picker";

/**
 * Owner follow-ups to the post editor (2026-12-04). The web's tests render without a DOM, so what needs effects or
 * layout (the alt text field opening, the Overview's drawer) is pinned from the source.
 */
const src = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8");

describe("product picker touch targets", () => {
  const html = renderToStaticMarkup(
    createElement(ProductPicker, { base: "/api/w/b", value: [{ id: "p1", title: "Oak table", imageUrl: null, sku: "OAK-1" }], onChange: () => {}, max: 10 }),
  );
  it("a chip's Remove is 44px on a coarse pointer and keeps its compact size for a mouse", () => {
    const remove = html.match(/<button[^>]*aria-label="Remove Oak table"[^>]*>/)?.[0] ?? "";
    expect(remove).toContain("size-7");
    expect(remove).toContain("pointer-coarse:size-11");
  });
  it("the search box is 44px tall on a coarse pointer", () => {
    const search = html.match(/<input[^>]*type="search"[^>]*>/)?.[0] ?? "";
    expect(search).toContain("pointer-coarse:min-h-11");
    expect(search).toContain("h-9");
  });
  it("can shrink inside a narrow column (no sideways scroll at 320px)", () => {
    expect(html.startsWith('<div class="flex min-w-0 flex-col gap-2">')).toBe(true);
    expect(html).toMatch(/<li class="flex max-w-full [^"]*"/);
    expect(html).toMatch(/<span class="min-w-0 truncate">Oak table<\/span>/);
  });
});

describe("Approve hides while the drawer's alt text is open", () => {
  it("AltText tells its caller when it opens and, on close or unmount, that it closed", () => {
    const s = src("components/workspace/post-review/preview-section.tsx");
    expect(s).toContain("onOpenChange?.(true);");
    expect(s).toContain("return () => onOpenChange?.(false);");
    expect(s).toContain("onOpenChange={onAltEditing}");
  });
  it("the drawer hands an open alt text field to the release panel apart from the draft editor", () => {
    const s = src("components/workspace/content-panels.tsx");
    expect(s).toContain("onAltEditing={setAltEditing}");
    expect(s).toContain("editing={editing} altEditing={altEditing}");
  });
  it("the alt text form scrolls whole into view when it opens, so Save is reachable on a phone", () => {
    const s = src("components/workspace/post-review/preview-section.tsx");
    expect(s).toContain('formRef.current?.scrollIntoView({ block: "nearest" })');
  });
});

describe("Overview drawer: Open full page leads to the full-page editor", () => {
  it("the Overview page passes the posteditor flag", () => {
    expect(src("app/(shell)/page.tsx")).toContain('editorOn={featureOn("posteditor", shell.activeWorkspaceId)}');
  });
  it("takes the link from the listed post or the post the drawer read, with the Calendar's rule", () => {
    const s = src("components/workspace/workspace.tsx");
    expect(s).toContain("offersFullEditor(post ?? (readPost?.id === view.id ? readPost : undefined), perms, editorOn)");
    expect(s).toContain("editable ? postEditorHref(view.id) : undefined");
    expect(s).toMatch(/setReadPost\(\(r\) => \(r && r\.id === p\.id && r\.channel === p\.channel && r\.status === p\.status && r\.studio === p\.studio \? r :/);
  });
});

describe("full-page editor on a phone", () => {
  it("a focused field scrolls clear of the sticky Save row", () => {
    expect(src("components/workspace/draft-editor.tsx")).toContain('page && "[&_textarea]:scroll-mb-32 [&_input:not([type=checkbox])]:scroll-mb-32"');
  });
});

describe("the full page keeps carousel notes beside their pictures through every change", () => {
  it("remove then move: notes A,B,C,D on k0..k3, remove k1, move the new #3 (k3) up, saves k0:A, k3:D, k2:C", async () => {
    const { notesAfter } = await import("@/components/workspace/post-editor/media-manager");
    let keys = ["k0", "k1", "k2", "k3"];
    let notes = "A\nB\nC\nD";
    notes = notesAfter(notes, keys.length, { kind: "remove", at: 1 });
    keys = keys.filter((_, n) => n !== 1);
    notes = notesAfter(notes, keys.length, { kind: "move", from: 2, to: 1 });
    keys = [keys[0], keys[2], keys[1]];
    const saved = notes.split("\n");
    expect(Object.fromEntries(keys.map((k, n) => [k, saved[n]]))).toEqual({ k0: "A", k3: "D", k2: "C" });
  });
  it("the editor applies removals to the notes too, not only moves", () => {
    const s = src("components/workspace/draft-editor.tsx");
    expect(s).toContain("setSlides((s) => notesAfter(s, photoKeys.length, op));");
    expect(s).not.toContain("setMoved");
  });
});

describe("one editor at a time in the drawer: no Edit while the alt text is open", () => {
  const s = src("components/workspace/content-panels.tsx");
  it("the checks, the next step, the needs-attention fix and the draft's own Edit all wait for the alt text", () => {
    expect(s).toContain("canEdit={canEdit && !editing && !altEditing} canSeeConnections");
    expect(s).toContain("onEdit={() => setEditing(true)} altEditing={altEditing} />");
    expect(s).toContain("{step.edit && canEdit && !altEditing && (");
    expect(s).toContain("editPaused={altEditing}");
    expect(s).toMatch(/editing=\{editing\}\s+canEdit=\{canEdit && !altEditing\}/);
  });
  it("NeedsAttention hides Fix it yourself while paused, without claiming the role can't edit", async () => {
    const { NeedsAttention } = await import("@/components/workspace/needs-attention");
    const props = { base: "/api/w/b", itemId: "p1", version: 1, results: [{ rule: "caption.length", severity: "WARN", message: "Long" }], canRewrite: false, canEdit: true, onEdit: () => {}, onChanged: () => {} };
    const open = renderToStaticMarkup(createElement(NeedsAttention, props as never));
    const paused = renderToStaticMarkup(createElement(NeedsAttention, { ...props, editPaused: true } as never));
    expect(open).toContain("Fix it yourself");
    expect(paused).not.toContain("Fix it yourself");
    expect(paused).not.toContain("can&rsquo;t change this post");
  });
});
