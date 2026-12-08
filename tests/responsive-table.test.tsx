import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResponsiveTable, Table } from "@/components/ui/responsive-table";

/** The admin tables' markup, recorded before Table moved to components/ui: the move must not change it. */
describe("admin Table markup", () => {
  it("three columns or fewer", () => {
    expect(renderToStaticMarkup(createElement(Table, { head: ["A", "B", "C"], rows: [["a", "b", "c"], ["d", "e", "f"]], empty: "none" }))).toMatchInlineSnapshot(`"<div class="@container"><div class="hidden overflow-x-auto rounded-xl border border-border bg-card @md:block"><table class="w-full text-left text-sm"><thead class="border-b border-border text-xs text-muted-foreground"><tr><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">A</th><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">B</th><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">C</th></tr></thead><tbody class="divide-y divide-border"><tr class="align-top transition-colors hover:bg-muted/40"><td class="px-3 py-2.5">a</td><td class="px-3 py-2.5">b</td><td class="px-3 py-2.5">c</td></tr><tr class="align-top transition-colors hover:bg-muted/40"><td class="px-3 py-2.5">d</td><td class="px-3 py-2.5">e</td><td class="px-3 py-2.5">f</td></tr></tbody></table></div><ul class="divide-y divide-border rounded-xl border border-border bg-card @md:hidden"><li class="flex flex-col gap-2.5 px-4 py-3 text-sm"><div class="min-w-0 break-words">a</div><dl class="grid grid-cols-2 gap-x-4 gap-y-2 @md:grid-cols-3"><div class="min-w-0"><dt class="text-xs text-muted-foreground">B</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">b</dd></div><div class="min-w-0"><dt class="text-xs text-muted-foreground">C</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">c</dd></div></dl></li><li class="flex flex-col gap-2.5 px-4 py-3 text-sm"><div class="min-w-0 break-words">d</div><dl class="grid grid-cols-2 gap-x-4 gap-y-2 @md:grid-cols-3"><div class="min-w-0"><dt class="text-xs text-muted-foreground">B</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">e</dd></div><div class="min-w-0"><dt class="text-xs text-muted-foreground">C</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">f</dd></div></dl></li></ul></div>"`);
  });
  it("four or more, with a numeric column", () => {
    expect(renderToStaticMarkup(createElement(Table, { head: ["A", "B", "C", "D", "E"], rows: [["a", "b", "c", "d", "e"]], empty: "none", numeric: [4] }))).toMatchInlineSnapshot(`"<div class="@container"><div class="hidden overflow-x-auto rounded-xl border border-border bg-card @3xl:block"><table class="w-full text-left text-sm"><thead class="border-b border-border text-xs text-muted-foreground"><tr><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">A</th><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">B</th><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">C</th><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">D</th><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium text-right">E</th></tr></thead><tbody class="divide-y divide-border"><tr class="align-top transition-colors hover:bg-muted/40"><td class="px-3 py-2.5">a</td><td class="px-3 py-2.5">b</td><td class="px-3 py-2.5">c</td><td class="px-3 py-2.5">d</td><td class="px-3 py-2.5 whitespace-nowrap text-right tabular-nums">e</td></tr></tbody></table></div><ul class="divide-y divide-border rounded-xl border border-border bg-card @3xl:hidden"><li class="flex flex-col gap-2.5 px-4 py-3 text-sm"><div class="min-w-0 break-words">a</div><dl class="grid grid-cols-2 gap-x-4 gap-y-2 @md:grid-cols-3"><div class="min-w-0"><dt class="text-xs text-muted-foreground">B</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">b</dd></div><div class="min-w-0"><dt class="text-xs text-muted-foreground">C</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">c</dd></div><div class="min-w-0"><dt class="text-xs text-muted-foreground">D</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">d</dd></div><div class="min-w-0"><dt class="text-xs text-muted-foreground">E</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">e</dd></div></dl></li></ul></div>"`);
  });
  it("wide", () => {
    expect(renderToStaticMarkup(createElement(Table, { head: ["A", "B", "C", "D", "E"], rows: [["a", "b", "c", "d", "e"]], empty: "none", wide: true }))).toMatchInlineSnapshot(`"<div class="@container"><div class="hidden overflow-x-auto rounded-xl border border-border bg-card @4xl:block"><table class="w-full text-left text-sm"><thead class="border-b border-border text-xs text-muted-foreground"><tr><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">A</th><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">B</th><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">C</th><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">D</th><th scope="col" class="whitespace-nowrap px-3 py-2.5 font-medium">E</th></tr></thead><tbody class="divide-y divide-border"><tr class="align-top transition-colors hover:bg-muted/40"><td class="px-3 py-2.5">a</td><td class="px-3 py-2.5">b</td><td class="px-3 py-2.5">c</td><td class="px-3 py-2.5">d</td><td class="px-3 py-2.5">e</td></tr></tbody></table></div><ul class="divide-y divide-border rounded-xl border border-border bg-card @4xl:hidden"><li class="flex flex-col gap-2.5 px-4 py-3 text-sm"><div class="min-w-0 break-words">a</div><dl class="grid grid-cols-2 gap-x-4 gap-y-2 @md:grid-cols-3"><div class="min-w-0"><dt class="text-xs text-muted-foreground">B</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">b</dd></div><div class="min-w-0"><dt class="text-xs text-muted-foreground">C</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">c</dd></div><div class="min-w-0"><dt class="text-xs text-muted-foreground">D</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">d</dd></div><div class="min-w-0"><dt class="text-xs text-muted-foreground">E</dt><dd class="mt-0.5 break-words tabular-nums [&amp;_.items-end]:items-start">e</dd></div></dl></li></ul></div>"`);
  });
  it("empty", () => {
    expect(renderToStaticMarkup(createElement(Table, { head: ["A"], rows: [], empty: "none" }))).toMatchInlineSnapshot(`"<p class="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">none</p>"`);
  });
});

describe("ResponsiveTable in a Settings tab", () => {
  const html = renderToStaticMarkup(
    createElement(ResponsiveTable, {
      head: ["Member", "Role", { label: "Actions", srOnly: true }],
      rows: [["Ann", "Admin", "x"], ["Bo", "Member", "y"]],
      container: "settings",
      at: "@3xl",
      bare: true,
      columnClass: ["", "w-44", "w-24"],
      rowKey: (i) => ["m1", "m2"][i]!,
      rowLabel: (i) => ["Ann", "Bo"][i]!,
    }),
  );
  it("reads the tab's width, with no container of its own", () => {
    expect(html).toContain("@3xl/settings:block");
    expect(html).toContain("@3xl/settings:hidden");
    expect(html).not.toContain('class="@container"');
  });
  it("bare: no border or card background, rows edge to edge", () => {
    expect(html).not.toContain("rounded-xl");
    expect(html).toContain("-mx-5");
    expect(html).toContain('class="px-5 py-3"');
  });
  it("an sr-only header, column widths and named cards", () => {
    expect(html).toContain('<span class="sr-only">Actions</span>');
    expect(html).toContain('<dt class="text-xs text-muted-foreground sr-only">Actions</dt>');
    expect(html).toContain("w-44");
    expect(html).toContain('aria-label="Ann"');
    expect(html).toContain("[content-visibility:auto]");
  });
  it("no rows and no empty text: nothing", () => {
    expect(renderToStaticMarkup(createElement(ResponsiveTable, { head: ["A"], rows: [], container: "settings" }))).toBe("");
  });
});
