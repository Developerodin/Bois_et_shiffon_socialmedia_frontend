import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ListRow as Reexported } from "@/components/ui/list-detail";
import { ListRow } from "@/components/ui/list-row";

const noop = () => {};

describe("ListRow", () => {
  it("is the same component from list-detail", () => expect(Reexported).toBe(ListRow));

  it("renders a ListCard row (Quotes) as it always has", () => {
    const row = (selected: boolean) => renderToStaticMarkup(<ListRow selected={selected} onSelect={noop} className="flex-col gap-1">Q-1</ListRow>);
    const base = "flex w-full px-5 py-3 text-left text-sm transition-colors ";
    const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:py-3.5";
    expect(row(false)).toBe(`<li><button type="button" class="${base}hover:bg-muted ${focus} flex-col gap-1">Q-1</button></li>`);
    expect(row(true)).toBe(`<li><button type="button" aria-current="true" class="${base}${focus} bg-accent hover:bg-accent flex-col gap-1">Q-1</button></li>`);
  });

  it("keeps a button in trailing beside the row's own button, never inside it", () => {
    const html = renderToStaticMarkup(<ListRow onSelect={noop} leading={<i />} meta="Meta" trailing={<button type="button">Run</button>}>Title</ListRow>);
    expect(html).toMatch(/<button[^>]*>(?:(?!<button).)*Title(?:(?!<button).)*Meta(?:(?!<button).)*<\/button><div[^>]*><button type="button">Run<\/button><\/div><\/li>$/);
  });

  it("is a link with href, and marks the open row", () => {
    const html = renderToStaticMarkup(<ListRow href="/context" selected>Brand</ListRow>);
    expect(html).toMatch(/<a [^>]*href="\/context"/);
    expect(html).toContain('aria-current="true"');
    expect(html).toContain("ring-control");
    expect(html).not.toContain("<button");
  });

  it("is plain text with neither href nor onSelect, slots or not", () => {
    for (const row of [<ListRow key="a" meta="Not drafted">Brand</ListRow>, <ListRow key="b">Brand</ListRow>]) expect(renderToStaticMarkup(row)).not.toMatch(/<button|<a |hover:/);
  });

  it("keeps the rounded shape when its only slot is null", () => {
    expect(renderToStaticMarkup(<ListRow onSelect={noop} trailing={null}>Brand</ListRow>)).toContain("rounded-control");
  });

  it("takes presses on a disabled button in trailing, so they don't open the row", () => {
    expect(renderToStaticMarkup(<ListRow onSelect={noop} trailing={<button type="button" disabled />}>Brand</ListRow>)).toContain("[&amp;_button:disabled]:pointer-events-auto");
  });
});
